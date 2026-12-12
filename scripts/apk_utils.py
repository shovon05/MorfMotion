#!/usr/bin/env python3
"""APK utilities for Track B locale stripping and APK icon extraction."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

LOCALE_SPLIT_RE = re.compile(
    r"^(?:split_)?config\.([a-z]{2,3}(?:[_-](?:r?[A-Z]{2}|[A-Za-z0-9]{2,4}))?)\.apk$",
    re.IGNORECASE,
)
NON_LOCALE_SPLITS = {
    "arm64_v8a",
    "armeabi_v7a",
    "armeabi",
    "x86",
    "x86_64",
    "ldpi",
    "mdpi",
    "hdpi",
    "xhdpi",
    "xxhdpi",
    "xxxhdpi",
    "tvdpi",
    "nodpi",
    "anydpi",
}
DPI_RANK = {
    "xxxhdpi": 6,
    "xxhdpi": 5,
    "xhdpi": 4,
    "hdpi": 3,
    "mdpi": 2,
    "anydpi": 1,
}


def is_kept_locale_split(entry_name: str, keep: set[str]) -> bool:
    name = Path(entry_name.replace("\\", "/")).name
    m = LOCALE_SPLIT_RE.match(name)
    if not m:
        return True
    token = m.group(1).lower()
    if token in NON_LOCALE_SPLITS or token.endswith("dpi"):
        return True
    lang = re.split(r"[_-]", token)[0]
    return lang in keep


def strip_bundle_locales(archive_path: Path, keep_langs: tuple[str, ...] = ("en", "bn")) -> dict:
    keep = {lang.lower() for lang in keep_langs}
    if not archive_path.exists() or not zipfile.is_zipfile(archive_path):
        return {"stripped": 0, "kept": 0, "reason": "not-a-zip"}

    with zipfile.ZipFile(archive_path, "r") as zin:
        names = zin.namelist()
        if "AndroidManifest.xml" in names and not any(n.endswith(".apk") for n in names):
            return {"stripped": 0, "kept": len(names), "reason": "single-apk"}

        removed = [n for n in names if not is_kept_locale_split(n, keep)]
        if not removed:
            return {"stripped": 0, "kept": len(names), "reason": "none-to-strip"}

        removed_basenames = {Path(n.replace("\\", "/")).name for n in removed}
        tmp_path = archive_path.with_suffix(archive_path.suffix + ".localestrip.tmp")
        with zipfile.ZipFile(tmp_path, "w", compression=zipfile.ZIP_DEFLATED) as zout:
            for info in zin.infolist():
                if info.filename in removed:
                    continue
                data = zin.read(info.filename)
                if info.filename == "manifest.json":
                    try:
                        manifest = json.loads(data.decode("utf-8"))
                        if isinstance(manifest.get("split_apks"), list):
                            manifest["split_apks"] = [
                                item for item in manifest["split_apks"]
                                if Path(str(item.get("file", ""))).name not in removed_basenames
                            ]
                        if isinstance(manifest.get("split_configs"), list):
                            manifest["split_configs"] = [
                                cfg for cfg in manifest["split_configs"]
                                if f"{cfg}.apk" not in removed_basenames
                            ]
                        data = json.dumps(manifest, separators=(",", ":")).encode("utf-8")
                    except Exception:  # noqa: BLE001
                        pass
                zout.writestr(info, data)

        tmp_path.replace(archive_path)
        return {
            "stripped": len(removed),
            "kept": len(names) - len(removed),
            "removed": sorted(removed_basenames),
        }


def _find_aapt2() -> str | None:
    found = shutil.which("aapt2")
    if found:
        return found
    for env_key in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        root = Path(env_val) if (env_val := (Path(sys.executable).parent if False else __import__("os").environ.get(env_key))) else None
        if root and (root / "build-tools").exists():
            candidates = sorted((root / "build-tools").glob("*/aapt2"), reverse=True)
            if candidates:
                return str(candidates[0])
    return None


def _icon_score(entry: str, preferred_paths: set[str]) -> tuple[int, int, int, int]:
    low = entry.lower()
    in_aapt = 1 if entry in preferred_paths else 0
    is_png = 1 if low.endswith(".png") else 0
    dpi = 0
    for k, score in DPI_RANK.items():
        if k in low:
            dpi = score
            break
    name = Path(low).name
    is_exact = 2 if re.match(r"^(ic_launcher|app_icon|icon)\.(png|webp)$", name) else (1 if "ic_launcher" in name else 0)
    penalty = -10 if any(bad in name for bad in ("_background", "_foreground", "_monochrome", "_round_bg")) else 0
    return (in_aapt, is_exact + penalty, dpi, is_png)


def _convert_to_png_if_needed(raw_bytes: bytes, entry_name: str, out_path: Path) -> bool:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if entry_name.lower().endswith(".png"):
        out_path.write_bytes(raw_bytes)
        return True

    tmp_in = out_path.with_suffix(".webp.tmp")
    tmp_in.write_bytes(raw_bytes)
    try:
        for tool, cmd in (
            ("dwebp", ["dwebp", str(tmp_in), "-o", str(out_path)]),
            ("ffmpeg", ["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp_in), str(out_path)]),
            ("sips", ["sips", "-s", "format", "png", str(tmp_in), "--out", str(out_path)]),
        ):
            if shutil.which(tool):
                try:
                    res = subprocess.run(cmd, capture_output=True, timeout=120)
                except (OSError, subprocess.TimeoutExpired):
                    continue
                if res.returncode == 0 and out_path.exists() and out_path.stat().st_size > 0:
                    return True
        # Fall back to Pillow (declared in requirements.txt). If no converter
        # works, report failure instead of writing non-PNG bytes to a .png file.
        try:
            from PIL import Image  # type: ignore
            with Image.open(tmp_in) as im:
                im.save(out_path, "PNG")
            return True
        except Exception:  # noqa: BLE001
            return False
    finally:
        tmp_in.unlink(missing_ok=True)


def extract_apk_icon(apk_path: Path, out_path: Path) -> str | None:
    if not apk_path.exists() or not zipfile.is_zipfile(apk_path):
        return None

    preferred: set[str] = set()
    aapt2 = _find_aapt2()
    if aapt2:
        try:
            res = subprocess.run(
                [aapt2, "dump", "badging", str(apk_path)],
                capture_output=True, text=True, timeout=120,
            )
        except (OSError, subprocess.TimeoutExpired):
            res = None
        if res is not None and res.returncode == 0:
            for m in re.finditer(r"application-icon-\d+:'([^']+)'", res.stdout):
                p = m.group(1)
                if p.lower().endswith((".png", ".webp")):
                    preferred.add(p)
            m = re.search(r"application:[^\n]*icon='([^']+)'", res.stdout)
            if m and m.group(1).lower().endswith((".png", ".webp")):
                preferred.add(m.group(1))

    with zipfile.ZipFile(apk_path, "r") as zf:
        candidates = [
            n for n in zf.namelist()
            if (n in preferred or (
                re.match(r"^res/(?:mipmap|drawable)[^/]*/.*\.(png|webp)$", n, re.I)
                and any(tok in Path(n).name.lower() for tok in ("ic_launcher", "app_icon", "launcher"))
            ))
        ]
        if not candidates:
            return None
        best = max(candidates, key=lambda n: _icon_score(n, preferred))
        if _convert_to_png_if_needed(zf.read(best), best, out_path):
            return best
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_strip = sub.add_parser("strip-locales", help="Strip non-en/bn split APKs from a bundle")
    p_strip.add_argument("--input", required=True)
    p_strip.add_argument("--keep", default="en,bn")

    p_icon = sub.add_parser("extract-icon", help="Extract highest-res app icon PNG from an APK")
    p_icon.add_argument("--apk", required=True)
    p_icon.add_argument("--out", required=True)

    args = parser.parse_args()
    if args.cmd == "strip-locales":
        keep = tuple(s.strip() for s in args.keep.split(",") if s.strip())
        res = strip_bundle_locales(Path(args.input), keep)
        print(json.dumps(res))
        return 0
    if args.cmd == "extract-icon":
        picked = extract_apk_icon(Path(args.apk), Path(args.out))
        if not picked:
            print(json.dumps({"ok": False}))
            return 1
        print(json.dumps({"ok": True, "entry": picked, "out": args.out}))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
