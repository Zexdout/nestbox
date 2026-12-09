#!/usr/bin/env python3
"""Download the Nestbox public-domain shelf.

Literature is six Project Gutenberg ZIMs. Music, films, and television come
from Internet Archive items whose metadata says public domain. Sheet music is
the Mutopia Project scores marked Public Domain.

The full Rocky Jones episode upload is not included: that item does not
declare a public-domain license. The two Rocky Jones features that do are.
"""

from __future__ import annotations

import html
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MEDIA = ROOT / "content" / "media"
MANIFEST = ROOT / "scripts" / "media-manifest.json"
GUTENBERG = "https://download.kiwix.org/zim/gutenberg"
MUTOPIA_START = "https://www.mutopiaproject.org/cgibin/make-table.cgi?startat=0&preview=0"
UA = "nestbox-fetch/1.0"
MAX_VIDEO = 1700 * 1024 * 1024
MIN_VIDEO = 8 * 1024 * 1024
MIN_AUDIO = 50_000


def main() -> None:
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    print("Checking Internet Archive licenses", flush=True)
    archive_items = resolve_archive(manifest["archive"])
    print("Listing Mutopia public-domain scores", flush=True)
    scores = list_mutopia()
    print(f"{len(scores)} public-domain scores", flush=True)

    catalog: list[dict] = []
    for item in archive_items:
        dest = MEDIA / item["filename"]
        download(item["url"], dest)
        catalog.append(item["record"])
    sheet_failures = 0
    for score in scores:
        try:
            catalog.extend(fetch_score(score))
        except subprocess.CalledProcessError as exc:
            sheet_failures += 1
            print(f"Warning: sheet music failed ({score['title']}): {exc}", flush=True)
        except OSError as exc:
            sheet_failures += 1
            print(f"Warning: sheet music failed ({score['title']}): {exc}", flush=True)

    catalog_path = MEDIA / "catalog.json"
    catalog_path.parent.mkdir(parents=True, exist_ok=True)
    catalog_path.write_text(
        json.dumps({"items": catalog}, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {catalog_path} ({len(catalog)} items)", flush=True)
    for entry in manifest["literature"]:
        dest = MEDIA / "literature" / entry["file"]
        download(f"{GUTENBERG}/{entry['file']}", dest)
    if sheet_failures:
        print(f"{sheet_failures} sheet-music downloads failed", flush=True)
        sys.exit(1)


def resolve_archive(entries: list[dict]) -> list[dict]:
    chosen: list[dict] = []
    for entry in entries:
        identifier = entry["identifier"]
        meta, files = archive_metadata(identifier)
        if not is_public_domain(meta):
            raise SystemExit(
                f"{identifier} is not marked public domain "
                f"(license={meta.get('licenseurl')!r})"
            )
        picked = pick_files(files, entry["select"])
        if not picked:
            raise SystemExit(f"{identifier} has no suitable public-domain file")
        kind = entry["kind"]
        folder = {"music": "music", "movie": "movies", "television": "television"}[kind]
        source = f"https://archive.org/details/{identifier}"
        creator = entry.get("creator") or flat(meta.get("creator"))
        year = entry.get("year") or year_of(meta)
        collection = entry.get("collection") or ""
        for info in sorted(picked, key=lambda f: f.get("name") or ""):
            name = info["name"]
            rel = "/".join([folder, identifier, *safe_parts(name)])
            title = entry.get("title") or ""
            if entry["select"] != "video-one":
                title = clean_title(name)
            record = {
                "id": slug(rel),
                "title": title,
                "creator": creator,
                "year": year if kind != "music" else entry.get("year", ""),
                "collection": collection,
                "kind": kind,
                "filename": rel,
                "source": source,
                "rights": "Public domain",
            }
            chosen.append(
                {
                    "filename": rel,
                    "url": archive_download_url(identifier, name),
                    "record": record,
                }
            )
        print(f"  {identifier}: {len(picked)} file(s)", flush=True)
    return chosen


def archive_metadata(identifier: str) -> tuple[dict, list]:
    url = "https://archive.org/metadata/" + urllib.parse.quote(identifier)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=90) as resp:
        data = json.load(resp)
    return data.get("metadata") or {}, data.get("files") or []


def is_public_domain(meta: dict) -> bool:
    parts: list[str] = []
    for key in ("usage", "rights", "possible-copyright-status", "copyright-status", "licenseurl"):
        val = meta.get(key)
        if isinstance(val, list):
            parts.extend(str(v) for v in val)
        elif val:
            parts.append(str(val))
    blob = " ".join(parts).lower()
    return "public domain" in blob or "publicdomain" in blob


def pick_files(files: list, mode: str) -> list:
    if mode == "audio":
        mp3 = [f for f in files if str(f.get("name", "")).lower().endswith(".mp3")]
        flac = [f for f in files if str(f.get("name", "")).lower().endswith(".flac")]
        pool = mp3 or flac
        return [f for f in pool if int(f.get("size") or 0) >= MIN_AUDIO and "thumb" not in str(f.get("name", "")).lower()]
    ranked = []
    for info in files:
        rank = rank_video(info)
        if rank is not None:
            ranked.append((rank, info))
    if not ranked:
        return []
    if mode == "video-one":
        ranked.sort(key=lambda pair: pair[0], reverse=True)
        return [ranked[0][1]]
    best: dict[str, tuple] = {}
    for rank, info in ranked:
        key = stem_key(info.get("name") or "")
        if key not in best or rank > best[key][0]:
            best[key] = (rank, info)
    return [pair[1] for pair in best.values()]


def rank_video(info: dict):
    name = str(info.get("name") or "")
    low = name.lower()
    if not low.endswith((".mp4", ".m4v")) or name.endswith("/"):
        return None
    if any(bad in low for bad in ("thumb", "trailer", "sample", "video_ts", "vts_", "_ipod", "_iphone", "_psp", "yts", "bluray", "brrip", "bdrip")):
        return None
    try:
        size = int(info.get("size") or 0)
    except (TypeError, ValueError):
        return None
    if size < MIN_VIDEO or size > MAX_VIDEO:
        return None
    fmt = str(info.get("format") or "").lower()
    if "h.264" in fmt and "ia" not in fmt:
        tier = 4
    elif "512" in fmt:
        tier = 2
    else:
        tier = 3
    closeness = -abs(size - 600 * 1024 * 1024)
    ia_penalty = 1 if ".ia." in low else 0
    return (tier, closeness, -ia_penalty)


def stem_key(name: str) -> str:
    base = os.path.splitext(os.path.basename(name))[0]
    base = re.sub(r"(_512kb|\.ia)$", "", base, flags=re.IGNORECASE)
    return base.lower()


def list_mutopia() -> list[dict]:
    url = MUTOPIA_START
    seen: set[str] = set()
    found: list[dict] = []
    while url and url not in seen:
        seen.add(url)
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=90) as resp:
            page = html.unescape(resp.read().decode("utf-8", "replace"))
        pieces, nxt = parse_mutopia_page(page)
        found.extend(pieces)
        if not nxt:
            break
        url = urllib.parse.urljoin(url, nxt)
    if not found:
        raise SystemExit("Mutopia listing returned no public-domain scores")
    return found


def parse_mutopia_page(page: str) -> tuple[list[dict], str]:
    pieces = []
    parts = page.split('<table class="table-bordered result-table">')[1:]
    for part in parts:
        if "legal.html#publicdomain" not in part:
            continue
        title_m = re.search(r"<tr><td>(.*?)</td>", part, re.S)
        title = re.sub(r"<[^>]+>", "", title_m.group(1) if title_m else "")
        title = re.sub(r"\s+", " ", title).strip()
        creator_m = re.search(r"<td>\s*by\s+([^<]+?)\s*(?:\([^)]*\))?\s*</td>", part)
        creator = creator_m.group(1).strip() if creator_m else "Unknown"
        pdfs = []
        zips = []
        for href, text in re.findall(r'<a href="([^"]+)">([^<]*)</a>', part):
            if "Letter" not in text:
                continue
            lower = href.lower()
            if lower.endswith(".pdf"):
                pdfs.append(href)
            elif ".zip" in lower:
                zips.append(href)
        if not title or (not pdfs and not zips):
            continue
        pieces.append({"title": title, "creator": creator, "pdfs": pdfs, "zips": zips})
    next_m = re.search(r'href="(make-table\.cgi\?[^"]+)"[^>]*>\s*Next', page)
    return pieces, next_m.group(1) if next_m else ""


def fetch_score(score: dict) -> list[dict]:
    records = []
    pdfs = score["pdfs"] or []
    zips = [] if pdfs else score["zips"]
    for href in pdfs:
        rel = mutopia_rel(href)
        if rel is None:
            continue
        dest = MEDIA / "sheet-music" / rel
        download(absolute_mutopia(href), dest)
        records.append(score_record(score, rel, href))
    for href in zips:
        rel = mutopia_rel(href)
        if rel is None:
            continue
        dest_dir = MEDIA / "sheet-music" / str(Path(rel).parent)
        archive = dest_dir / Path(rel).name
        download(absolute_mutopia(href), archive)
        extracted = extract_pdfs(archive, dest_dir)
        archive.unlink(missing_ok=True)
        for pdf in extracted:
            pdf_rel = str(pdf.relative_to(MEDIA / "sheet-music"))
            records.append(score_record(score, pdf_rel, href))
    return records


def score_record(score: dict, rel: str, href: str) -> dict:
    filename = "sheet-music/" + rel.replace("\\", "/")
    title = score["title"]
    return {
        "id": slug(filename),
        "title": title,
        "creator": score["creator"],
        "year": "",
        "collection": "",
        "kind": "sheet-music",
        "filename": filename,
        "source": absolute_mutopia(href),
        "rights": "Public domain",
    }


def extract_pdfs(archive: Path, dest_dir: Path) -> list[Path]:
    dest_dir.mkdir(parents=True, exist_ok=True)
    written: list[Path] = []
    with zipfile.ZipFile(archive) as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            base = Path(info.filename).name
            if not base.lower().endswith(".pdf") or base.startswith("."):
                continue
            if ".." in Path(info.filename).parts:
                continue
            target = dest_dir / base
            if not target.exists() or target.stat().st_size == 0:
                target.write_bytes(zf.read(info))
            written.append(target)
    return written


def mutopia_rel(href: str) -> str | None:
    marker = "/ftp/"
    i = href.find(marker)
    if i < 0:
        return None
    rel = href[i + len(marker) :]
    try:
        parts = safe_parts(urllib.parse.unquote(rel))
    except ValueError:
        return None
    return "/".join(parts)


def absolute_mutopia(href: str) -> str:
    if href.startswith("http://") or href.startswith("https://"):
        return href
    return urllib.parse.urljoin("https://www.mutopiaproject.org/cgibin/", href)


def download(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 0:
        print(f"Already have {dest.name}", flush=True)
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    partial = dest.with_name(dest.name + ".partial")
    print(f"Fetching {dest.name}", flush=True)
    subprocess.run(
        ["curl", "-fL", "--retry", "3", "--retry-delay", "2", "-A", UA, "-C", "-", "-o", str(partial), url],
        check=True,
    )
    partial.replace(dest)


def archive_download_url(identifier: str, name: str) -> str:
    parts = [urllib.parse.quote(part) for part in name.split("/")]
    return f"https://archive.org/download/{urllib.parse.quote(identifier)}/{'/'.join(parts)}"


def safe_parts(name: str) -> list[str]:
    parts = []
    for seg in name.replace("\\", "/").split("/"):
        if seg in ("", ".", ".."):
            raise ValueError(f"unsafe path {name!r}")
        parts.append(seg)
    if not parts:
        raise ValueError("empty path")
    return parts


def clean_title(name: str) -> str:
    base = os.path.splitext(os.path.basename(name))[0]
    base = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", base)
    base = re.sub(r"(?<=[A-Z])(?=[A-Z][a-z])", " ", base)
    base = base.replace("_", " ").replace(".", " ")
    base = re.sub(r"\s+", " ", base).strip(" -")
    return base or os.path.basename(name)


def slug(text: str) -> str:
    out = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return out[:96] or "item"


def flat(val) -> str:
    if isinstance(val, list):
        return str(val[0]) if val else ""
    return str(val or "")


def year_of(meta: dict) -> str:
    raw = flat(meta.get("year") or meta.get("date"))
    match = re.search(r"\d{4}", raw)
    return match.group(0) if match else ""


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
