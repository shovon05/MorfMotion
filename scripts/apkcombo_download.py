#!/usr/bin/env python3
"""Download an exact app version from APKCombo without extra Node dependencies."""

from __future__ import annotations

import argparse
import json
import os
import re
import secrets
import sys
import urllib.parse
import zipfile
from pathlib import Path

import cloudscraper
from bs4 import BeautifulSoup


USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"


def build_old_version_url(slug: str, package_name: str, version: str) -> str:
    clean_slug = urllib.parse.quote(slug.strip("/"), safe="-_")
    clean_pkg = urllib.parse.quote(package_name.strip(), safe=".")
    clean_ver = urllib.parse.quote(version.strip(), safe=".-_")
    return f"https://apkcombo.com/{clean_slug}/{clean_pkg}/old-versions/{clean_ver}/"


def extract_download_token(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    field = soup.find("input", attrs={"name": "soqplay_download_file"})
    value = field.get("value", "").strip() if field else ""
    if not value:
        raise RuntimeError("APKCombo download token was not present")
    return value


def parse_content_disposition_filename(header_value: str) -> str:
    if not header_value:
        return ""
    match = re.search(r"filename\*?=(?:UTF-8''|\")?([^\";]+)", header_value, re.IGNORECASE)
    if not match:
        return ""
    return Path(urllib.parse.unquote(match.group(1)).replace("\\", "/")).name


def inspect_bundle_manifest(path: Path) -> tuple[str, str, str]:
    """Return (package_name, version_name, version_code) from an XAPK manifest if present."""
    try:
        with zipfile.ZipFile(path, "r") as zf:
            if "manifest.json" not in zf.namelist():
                return "", "", ""
            meta = json.loads(zf.read("manifest.json").decode("utf-8", "replace"))
            return (
                str(meta.get("package_name") or "").strip(),
                str(meta.get("version_name") or "").strip(),
                str(meta.get("version_code") or "").strip(),
            )
    except Exception:  # noqa: BLE001
        return "", "", ""


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app-name", required=True)
    parser.add_argument("--package-name", required=True)
    parser.add_argument("--slug", required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--out-dir", required=True)
    args = parser.parse_args()

    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    scraper = cloudscraper.create_scraper()
    page_url = build_old_version_url(args.slug, args.package_name, args.version)
    page_resp = scraper.get(
        page_url,
        headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"},
        timeout=60,
    )
    if page_resp.status_code != 200:
        raise RuntimeError(f"APKCombo page returned HTTP {page_resp.status_code} for {page_url}")

    token = extract_download_token(page_resp.text)
    post_resp = scraper.post(
        page_url,
        data={
            "soqplay_download_file": token,
            "soqplay_download_request": secrets.token_hex(16),
        },
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml",
            "Content-Type": "application/x-www-form-urlencoded",
            "Referer": page_url,
        },
        allow_redirects=False,
        timeout=60,
    )
    direct_url = post_resp.headers.get("location", "")
    if post_resp.status_code not in (301, 302, 303, 307, 308) or not direct_url:
        raise RuntimeError(f"APKCombo did not return a download redirect (HTTP {post_resp.status_code})")

    file_resp = scraper.get(direct_url, headers={"User-Agent": USER_AGENT}, stream=True, timeout=180)
    if file_resp.status_code != 200:
        raise RuntimeError(f"APKCombo CDN returned HTTP {file_resp.status_code}")

    cd_name = parse_content_disposition_filename(file_resp.headers.get("content-disposition", ""))
    ext = Path(cd_name).suffix.lower() if Path(cd_name).suffix.lower() in {".apk", ".xapk", ".apkm", ".apks"} else ".xapk"
    safe_ver = re.sub(r"[^A-Za-z0-9._-]+", "_", args.version).strip("._-") or "version"
    destination = out_dir / f"{args.package_name}-{safe_ver}{ext}"

    with destination.open("wb") as handle:
        for chunk in file_resp.iter_content(chunk_size=1024 * 1024):
            if chunk:
                handle.write(chunk)

    if not destination.exists() or destination.stat().st_size == 0 or not zipfile.is_zipfile(destination):
        destination.unlink(missing_ok=True)
        raise RuntimeError("APKCombo downloaded an invalid or empty archive")

    pkg, ver, code = inspect_bundle_manifest(destination)
    if pkg and pkg != args.package_name:
        destination.unlink(missing_ok=True)
        raise RuntimeError(f"APKCombo package mismatch: got {pkg}, expected {args.package_name}")
    if ver and ver != args.version:
        destination.unlink(missing_ok=True)
        raise RuntimeError(f"APKCombo version mismatch: got {ver}, expected {args.version}")

    print(json.dumps({
        "appName": args.app_name,
        "packageName": args.package_name,
        "sourcePage": page_url,
        "downloadUrl": direct_url,
        "path": str(destination),
        "filename": destination.name,
        "version": ver or args.version,
        "versionCode": code,
        "fileType": ext.lstrip(".").upper(),
        "size": str(destination.stat().st_size),
        "source": "apkcombo",
    }))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:  # noqa: BLE001
        print(f"APKCombo download failed: {error}", file=sys.stderr)
        raise SystemExit(1)
