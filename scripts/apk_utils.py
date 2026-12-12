#!/usr/bin/env python3
"""APK utilities for Track B locale stripping and APK icon extraction."""

from __future__ import annotations

import argparse
import io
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


def _run_aapt2(aapt2: str, args: list[str]) -> str | None:
    try:
        res = subprocess.run([aapt2, *args], capture_output=True, text=True, timeout=180)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return res.stdout if res.returncode == 0 else None


def _parse_dump_resources(text: str):
    """Parse `aapt2 dump resources` into id -> entry and name -> id maps."""
    by_id: dict[str, dict] = {}
    by_name: dict[str, str] = {}
    current: dict | None = None
    for line in text.splitlines():
        m = re.match(r"\s*resource (0x[0-9a-fA-F]+) (\S+)\s*$", line)
        if m:
            current = {"name": m.group(2), "files": [], "value": None}
            by_id[m.group(1).lower()] = current
            by_name[m.group(2)] = m.group(1).lower()
            continue
        if current is None:
            continue
        m = re.match(r"\s*\(([^)]*)\)\s+(?:\(file\)\s+(\S+)\s+type=(\S+)|([#@]\S+))", line)
        if m:
            cfg, fpath, _ftype, val = m.groups()
            if fpath:
                current["files"].append((cfg, fpath))
            elif val:
                current["value"] = val
    return by_id, by_name


def _hex_to_rgba(value: str) -> tuple[int, int, int, int] | None:
    h = value.lstrip("#")
    try:
        if len(h) == 8:
            return (int(h[2:4], 16), int(h[4:6], 16), int(h[6:8], 16), int(h[0:2], 16))
        if len(h) == 6:
            return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)
    except ValueError:
        return None
    return None


def _resolve_color(value: str | None, by_id: dict, by_name: dict, depth: int = 0):
    if not value or depth > 6:
        return None
    if value.startswith("#"):
        return _hex_to_rgba(value)
    if value.startswith("@0x"):
        entry = by_id.get(value[1:].lower())
        return _resolve_color(entry["value"] if entry else None, by_id, by_name, depth + 1)
    if value.startswith("@"):
        rid = by_name.get(value[1:])
        entry = by_id.get(rid) if rid else None
        return _resolve_color(entry["value"] if entry else None, by_id, by_name, depth + 1)
    return None


def _adaptive_part_id(xmltree_text: str, part: str) -> str | None:
    """Resource id referenced by an adaptive-icon <foreground>/<background>."""
    lines = xmltree_text.splitlines()
    target_indent: int | None = None
    for line in lines:
        stripped = line.lstrip()
        indent = len(line) - len(stripped)
        m = re.match(r"E: (\w+)", stripped)
        if m and target_indent is not None and indent <= target_indent:
            break
        if target_indent is None and m and m.group(1) == part:
            target_indent = indent
            continue
        if target_indent is not None:
            m2 = re.search(r"@(0x[0-9a-fA-F]+)", line)
            if m2 and ("drawable" in line or "src" in line or "foreground" in line):
                return m2.group(1).lower()
    return None


def _flatten_path_data(data: str):
    """Flatten SVG path data to polygons. Raises ValueError on unsupported
    commands (arcs) so callers can bail out instead of rendering wrongly."""
    tokens = re.findall(r"[MmLlHhVvCcSsQqTtZz]|[-+]?(?:[0-9]*\.[0-9]+|[0-9]+\.?)(?:[eE][-+]?[0-9]+)?", data)
    pos = [0]
    subs: list[list[tuple[float, float]]] = []
    cur: list[tuple[float, float]] | None = None
    start = (0.0, 0.0)
    point = (0.0, 0.0)
    prev_cubic_ctrl: tuple[float, float] | None = None
    prev_quad_ctrl: tuple[float, float] | None = None
    cmd: str | None = None

    def take() -> float:
        value = float(tokens[pos[0]])
        pos[0] += 1
        return value

    def cubic(p0, p1, p2, p3, steps=24):
        pts = []
        for i in range(1, steps + 1):
            t = i / steps
            mt = 1 - t
            x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
            y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
            pts.append((x, y))
        return pts

    def quad(p0, p1, p2, steps=16):
        pts = []
        for i in range(1, steps + 1):
            t = i / steps
            mt = 1 - t
            pts.append((mt**2 * p0[0] + 2 * mt * t * p1[0] + t**2 * p2[0],
                        mt**2 * p0[1] + 2 * mt * t * p1[1] + t**2 * p2[1]))
        return pts

    while pos[0] < len(tokens):
        tok = tokens[pos[0]]
        if re.fullmatch(r"[A-Za-z]", tok):
            cmd = tok
            pos[0] += 1
            if cmd in ("Z", "z"):
                if cur:
                    cur.append(start)
                point = start
                prev_cubic_ctrl = prev_quad_ctrl = None
                cmd = None
            continue
        if cmd is None:
            raise ValueError("path data without command")
        rel = cmd.islower()
        op = cmd.upper()
        if op == "M":
            x, y = take(), take()
            if rel:
                x, y = point[0] + x, point[1] + y
            point = start = (x, y)
            cur = [point]
            subs.append(cur)
            cmd = "l" if rel else "L"
        elif op == "L":
            x, y = take(), take()
            if rel:
                x, y = point[0] + x, point[1] + y
            point = (x, y)
            if cur is None:
                cur = [point]
                subs.append(cur)
                start = point
            else:
                cur.append(point)
        elif op == "H":
            x = take()
            point = (point[0] + x if rel else x, point[1])
            cur.append(point)
        elif op == "V":
            y = take()
            point = (point[0], point[1] + y if rel else y)
            cur.append(point)
        elif op == "C":
            x1, y1, x2, y2, x3, y3 = take(), take(), take(), take(), take(), take()
            if rel:
                x1, y1, x2, y2, x3, y3 = (point[0] + x1, point[1] + y1, point[0] + x2,
                                          point[1] + y2, point[0] + x3, point[1] + y3)
            cur.extend(cubic(point, (x1, y1), (x2, y2), (x3, y3)))
            prev_cubic_ctrl = (x2, y2)
            prev_quad_ctrl = None
            point = (x3, y3)
        elif op == "S":
            x2, y2, x3, y3 = take(), take(), take(), take()
            if rel:
                x2, y2, x3, y3 = point[0] + x2, point[1] + y2, point[0] + x3, point[1] + y3
            p1 = (2 * point[0] - prev_cubic_ctrl[0], 2 * point[1] - prev_cubic_ctrl[1]) if prev_cubic_ctrl else point
            cur.extend(cubic(point, p1, (x2, y2), (x3, y3)))
            prev_cubic_ctrl = (x2, y2)
            prev_quad_ctrl = None
            point = (x3, y3)
        elif op == "Q":
            x1, y1, x2, y2 = take(), take(), take(), take()
            if rel:
                x1, y1, x2, y2 = point[0] + x1, point[1] + y1, point[0] + x2, point[1] + y2
            cur.extend(quad(point, (x1, y1), (x2, y2)))
            prev_quad_ctrl = (x1, y1)
            prev_cubic_ctrl = None
            point = (x2, y2)
        elif op == "T":
            x2, y2 = take(), take()
            if rel:
                x2, y2 = point[0] + x2, point[1] + y2
            p1 = (2 * point[0] - prev_quad_ctrl[0], 2 * point[1] - prev_quad_ctrl[1]) if prev_quad_ctrl else point
            cur.extend(quad(point, p1, (x2, y2)))
            prev_quad_ctrl = p1
            prev_cubic_ctrl = None
            point = (x2, y2)
        else:
            raise ValueError(f"unsupported path command {cmd!r}")
        if op not in ("C", "S"):
            prev_cubic_ctrl = None
        if op not in ("Q", "T"):
            prev_quad_ctrl = None
    return [s for s in subs if len(s) >= 2]


def _rasterize_vector(xmltree_text: str, by_id: dict, by_name: dict):
    """Rasterize a fill-only vector drawable from `dump xmltree` output.
    Returns a 432x432 RGBA image, or None for anything we cannot render
    faithfully (groups/transforms, strokes, gradients, arcs)."""
    if re.search(r"E: group\b", xmltree_text):
        return None
    vw_m = re.search(r"viewportWidth\(0x[0-9a-fA-F]+\)=([0-9.]+)", xmltree_text)
    vh_m = re.search(r"viewportHeight\(0x[0-9a-fA-F]+\)=([0-9.]+)", xmltree_text)
    if not vw_m or not vh_m:
        return None
    vw, vh = float(vw_m.group(1)), float(vh_m.group(1))
    if vw <= 0 or vh <= 0:
        return None
    paths: list[tuple] = []
    current: dict | None = None
    for line in xmltree_text.splitlines():
        if re.search(r"E: path\b", line):
            current = {"fill": None, "data": None, "stroke": False}
            paths.append(current)
            continue
        if current is None:
            continue
        m = re.search(r"fillColor\(0x[0-9a-fA-F]+\)=(\S+)", line)
        if m:
            current["fill"] = m.group(1)
        m = re.search(r'strokeColor\(0x[0-9a-fA-F]+\)=(\S+)', line)
        if m:
            current["stroke"] = True
        m = re.search(r'pathData\(0x[0-9a-fA-F]+\)="([^"]*)"', line)
        if m:
            current["data"] = m.group(1)
    try:
        from PIL import Image, ImageDraw  # type: ignore
    except Exception:  # noqa: BLE001
        return None
    rendered: list[tuple] = []
    for p in paths:
        if not p["data"]:
            continue
        fill = p["fill"]
        if fill is None:
            if p["stroke"]:
                continue
            fill = "#ff000000"
        rgba = _hex_to_rgba(fill) if fill.startswith("#") else _resolve_color(fill, by_id, by_name)
        if rgba is None:
            return None  # gradient/drawable fills etc: bail rather than approximate
        if rgba[3] == 0:
            continue  # transparent fill (e.g. clip path): nothing to draw
        if p["stroke"]:
            return None  # stroked paths are not rendered faithfully
        try:
            subs = _flatten_path_data(p["data"])
        except (ValueError, IndexError):
            return None
        rendered.append((subs, rgba))
    if not rendered:
        return None
    supersample = 4
    out_size = 432 * supersample
    scale = out_size / max(vw, vh)
    canvas_w, canvas_h = max(1, round(vw * scale)), max(1, round(vh * scale))
    img = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    for subs, rgba in rendered:
        for sub in subs:
            draw.polygon([(x * scale, y * scale) for x, y in sub], fill=rgba)
    return img.resize((432, 432), Image.LANCZOS)


def _image_for_resource_id(rid, zf, by_id, by_name, aapt2, apk_path, depth=0):
    """Resolve a resource id to (PIL RGBA image, kind) where kind is
    "raster", "solid", or "vector"; None when unresolvable."""
    if not rid or depth > 6:
        return None
    entry = by_id.get(rid.lower())
    if not entry:
        return None
    if entry["value"]:
        rgba = _resolve_color(entry["value"], by_id, by_name)
        if rgba is None:
            return None
        from PIL import Image  # type: ignore
        return Image.new("RGBA", (432, 432), rgba), "solid"
    raster_files = [(cfg, p) for cfg, p in entry["files"] if p.lower().endswith((".png", ".webp"))]
    if raster_files:
        def density(cfg: str) -> int:
            for key, score in DPI_RANK.items():
                if key in cfg:
                    return score
            return 0
        _cfg, best = max(raster_files, key=lambda cp: density(cp[0]))
        if best not in zf.namelist():
            return None
        try:
            from PIL import Image  # type: ignore
            with Image.open(io.BytesIO(zf.read(best))) as im:
                return im.convert("RGBA"), "raster"
        except Exception:  # noqa: BLE001
            return None
    for _cfg, path in entry["files"]:
        if path.lower().endswith(".xml"):
            tree = _run_aapt2(aapt2, ["dump", "xmltree", "--file", path, apk_path])
            if tree and re.search(r"E: vector\b", tree):
                img = _rasterize_vector(tree, by_id, by_name)
                return (img, "vector") if img is not None else None
            return None
    return None


def _extract_adaptive_icon(apk_path: Path, out_path: Path, aapt2: str, xml_icon_paths: list[str], zf) -> str | None:
    """Resolve adaptive-icon XML (obfuscated names, vector/PNG foregrounds)
    through aapt2 resource ids into a composited PNG."""
    resources_text = _run_aapt2(aapt2, ["dump", "resources", str(apk_path)])
    if not resources_text:
        return None
    by_id, by_name = _parse_dump_resources(resources_text)
    try:
        from PIL import Image  # type: ignore
    except Exception:  # noqa: BLE001
        return None
    for xml_path in xml_icon_paths:
        tree = _run_aapt2(aapt2, ["dump", "xmltree", "--file", xml_path, str(apk_path)])
        if not tree or "adaptive-icon" not in tree:
            continue
        fg_res = _image_for_resource_id(_adaptive_part_id(tree, "foreground"), zf, by_id, by_name, aapt2, str(apk_path))
        if fg_res is None:
            continue
        fg, fg_kind = fg_res
        if fg_kind == "solid":
            continue
        bg_res = _image_for_resource_id(_adaptive_part_id(tree, "background"), zf, by_id, by_name, aapt2, str(apk_path))
        bg = bg_res[0] if bg_res else None
        if bg is None and fg_kind == "vector":
            # A vector glyph without its background (e.g. gradient bg we
            # cannot rasterize) can be invisible (white on white). Bail and
            # keep whatever icon is already in the repo.
            continue
        canvas = Image.new("RGBA", (432, 432), (0, 0, 0, 0))
        if bg is not None:
            canvas.alpha_composite(bg.resize((432, 432), Image.LANCZOS))
        canvas.alpha_composite(fg.resize((432, 432), Image.LANCZOS))
        # Sanity guard: never overwrite a good icon with a near-uniform image.
        extrema = canvas.getextrema()
        if all(lo == hi for lo, hi in extrema):
            continue
        out_path.parent.mkdir(parents=True, exist_ok=True)
        canvas.save(out_path, "PNG")
        return xml_path
    return None


def extract_apk_icon(apk_path: Path, out_path: Path) -> str | None:
    if not apk_path.exists() or not zipfile.is_zipfile(apk_path):
        return None

    preferred: set[str] = set()
    xml_icons: list[str] = []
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
                elif p.lower().endswith(".xml") and p not in xml_icons:
                    xml_icons.append(p)
            m = re.search(r"application:[^\n]*icon='([^']+)'", res.stdout)
            if m and m.group(1).lower().endswith((".png", ".webp")):
                preferred.add(m.group(1))
            elif m and m.group(1).lower().endswith(".xml") and m.group(1) not in xml_icons:
                xml_icons.append(m.group(1))

    with zipfile.ZipFile(apk_path, "r") as zf:
        candidates = [
            n for n in zf.namelist()
            if (n in preferred or (
                re.match(r"^res/(?:mipmap|drawable)[^/]*/.*\.(png|webp)$", n, re.I)
                and any(tok in Path(n).name.lower() for tok in ("ic_launcher", "app_icon", "launcher"))
            ))
        ]
        if candidates:
            best = max(candidates, key=lambda n: _icon_score(n, preferred))
            if _convert_to_png_if_needed(zf.read(best), best, out_path):
                return best
        # Adaptive-icon XML (incl. fully obfuscated resource names) can only
        # be resolved through aapt2 resource ids.
        if aapt2 and xml_icons:
            resolved = _extract_adaptive_icon(apk_path, out_path, aapt2, xml_icons, zf)
            if resolved:
                return resolved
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
