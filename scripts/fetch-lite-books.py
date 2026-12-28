#!/usr/bin/env python3
"""Download 100 public-domain books as PDFs for Nestbox lite.

The fetcher prefers an official Project Gutenberg PDF. If that file is
missing, it downloads the Gutenberg HTML and prints it to PDF with Chrome.
"""

from __future__ import annotations

import argparse
import html
import os
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

UA = "nestbox-lite/1.0"
CHROME = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
LIMIT_BYTES = 10 * 1024 * 1024 * 1024


def load_books(path: Path) -> list[tuple[str, str, str]]:
    books: list[tuple[str, str, str]] = []
    seen: set[str] = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        gutenberg_id, title, creator = line.split("\t")
        if gutenberg_id in seen:
            raise SystemExit(f"duplicate Gutenberg ID {gutenberg_id}")
        seen.add(gutenberg_id)
        books.append((gutenberg_id, title, creator))
    if len(books) != 100:
        raise SystemExit(f"{path} has {len(books)} books, expected 100")
    return books


def fetch(url: str) -> bytes | None:
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    delay = 2
    for _ in range(6):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                payload = response.read()
            time.sleep(0.4)
            return payload
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return None
            if exc.code != 429:
                raise
            print(f"Gutenberg asked us to slow down. Waiting {delay}s.", flush=True)
            time.sleep(delay)
            delay = min(delay * 2, 30)
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as exc:
            print(f"Download interrupted ({exc}). Waiting {delay}s.", flush=True)
            time.sleep(delay)
            delay = min(delay * 2, 30)
    raise SystemExit(f"Gutenberg kept refusing {url}")


def looks_like_pdf(payload: bytes | None) -> bool:
    return bool(payload) and payload.startswith(b"%PDF")


def official_pdf(gutenberg_id: str) -> bytes | None:
    urls = [
        f"https://www.gutenberg.org/cache/epub/{gutenberg_id}/pg{gutenberg_id}.pdf",
        f"https://www.gutenberg.org/cache/epub/{gutenberg_id}/pg{gutenberg_id}-images.pdf",
        f"https://www.gutenberg.org/files/{gutenberg_id}/{gutenberg_id}-pdf.pdf",
        f"https://www.gutenberg.org/ebooks/{gutenberg_id}.pdf.noimages",
    ]
    for url in urls:
        payload = fetch(url)
        if looks_like_pdf(payload):
            return payload
    return None


def gutenberg_html(gutenberg_id: str) -> bytes:
    urls = [
        f"https://www.gutenberg.org/ebooks/{gutenberg_id}.html.noimages",
        f"https://www.gutenberg.org/cache/epub/{gutenberg_id}/pg{gutenberg_id}.html",
        f"https://www.gutenberg.org/files/{gutenberg_id}/{gutenberg_id}-h/{gutenberg_id}-h.htm",
        f"https://www.gutenberg.org/cache/epub/{gutenberg_id}/pg{gutenberg_id}-images.html",
        f"https://www.gutenberg.org/ebooks/{gutenberg_id}.html.images",
    ]
    for url in urls:
        payload = fetch(url)
        if payload and b"<html" in payload[:4000].lower():
            return payload
    text = fetch(f"https://www.gutenberg.org/cache/epub/{gutenberg_id}/pg{gutenberg_id}.txt")
    if not text:
        text = fetch(f"https://www.gutenberg.org/ebooks/{gutenberg_id}.txt.utf-8")
    if not text:
        text = fetch(f"https://www.gutenberg.org/files/{gutenberg_id}/{gutenberg_id}-0.txt")
    if not text:
        raise SystemExit(f"No HTML or text for Gutenberg {gutenberg_id}")
    body = html.escape(text.decode("utf-8", "replace"))
    return (
        "<!doctype html><html><head><meta charset='utf-8'>"
        "<style>body{font-family:Georgia,serif;line-height:1.45;margin:1.2in;}"
        "pre{white-space:pre-wrap;font-family:Georgia,serif;}</style>"
        f"</head><body><pre>{body}</pre></body></html>"
    ).encode("utf-8")


def html_to_pdf(html_bytes: bytes, dest: Path, work: Path) -> None:
    if not CHROME.exists():
        raise SystemExit("Google Chrome is required to convert Gutenberg HTML to PDF")
    work.mkdir(parents=True, exist_ok=True)
    source = work / "book.html"
    source.write_bytes(html_bytes)
    tmp_pdf = work / "book.pdf"
    if tmp_pdf.exists():
        tmp_pdf.unlink()
    command = [
        str(CHROME),
        "--headless=new",
        "--disable-gpu",
        "--no-pdf-header-footer",
        f"--print-to-pdf={tmp_pdf}",
        source.resolve().as_uri(),
    ]
    try:
        subprocess.run(
            command,
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=180,
        )
    except subprocess.TimeoutExpired as exc:
        raise SystemExit(f"Chrome timed out converting {dest.name}") from exc
    if not tmp_pdf.exists() or tmp_pdf.stat().st_size < 1000:
        raise SystemExit(f"Chrome did not write a PDF for {dest.name}")
    dest.write_bytes(tmp_pdf.read_bytes())


def safe_name(title: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in " ._-" else " " for ch in title)
    return " ".join(cleaned.split()) or "book"


def tree_size(root: Path) -> int:
    total = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [name for name in dirnames if not name.startswith(".")]
        for name in filenames:
            if name.startswith(".") or name.endswith(".partial"):
                continue
            total += (Path(dirpath) / name).stat().st_size
    return total


def write_catalog(dest: Path, books: list[tuple[str, str, str]]) -> None:
    items = []
    for gutenberg_id, title, creator in books:
        filename = f"literature/{safe_name(title)}.pdf"
        items.append(
            {
                "id": f"gutenberg-{gutenberg_id}",
                "title": title,
                "creator": creator,
                "collection": "Public-domain books",
                "kind": "literature",
                "filename": filename,
                "source": f"https://www.gutenberg.org/ebooks/{gutenberg_id}",
                "rights": "Public domain",
            }
        )
    payload = {"items": items}
    import json

    dest.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list", type=Path, default=Path(__file__).resolve().parent / "lite-books.txt")
    parser.add_argument("--content", type=Path, required=True)
    parser.add_argument("--cache", type=Path, default=Path("/tmp/nestbox-lite-books"))
    args = parser.parse_args()

    books = load_books(args.list)
    literature = args.content / "media" / "literature"
    literature.mkdir(parents=True, exist_ok=True)
    args.cache.mkdir(parents=True, exist_ok=True)

    kept = 0
    for gutenberg_id, title, creator in books:
        dest = literature / f"{safe_name(title)}.pdf"
        if dest.exists() and dest.stat().st_size > 1000:
            kept += 1
            print(f"{kept}/100 {title} (already present)", flush=True)
            continue
        cached = args.cache / f"{gutenberg_id}.pdf"
        if cached.exists() and cached.stat().st_size > 1000:
            payload = cached.read_bytes()
        else:
            payload = official_pdf(gutenberg_id)
            if payload is None:
                print(f"converting {title}", flush=True)
                html_to_pdf(gutenberg_html(gutenberg_id), cached, args.cache / gutenberg_id)
                payload = cached.read_bytes()
            else:
                cached.write_bytes(payload)
        dest.write_bytes(payload)
        size = tree_size(args.content)
        if size > LIMIT_BYTES:
            dest.unlink()
            raise SystemExit(f"Adding {title} would exceed the 10 GB lite limit")
        kept += 1
        print(f"{kept}/100 {title} ({len(payload)} bytes, library {size} bytes)", flush=True)

    write_catalog(args.content / "media" / "catalog.json", books)
    pdfs = list(literature.glob("*.pdf"))
    if len(pdfs) != 100:
        raise SystemExit(f"literature has {len(pdfs)} PDFs, expected 100")
    print(f"Wrote 100 PDF books under {literature}", flush=True)


if __name__ == "__main__":
    main()
