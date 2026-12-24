#!/usr/bin/env python3
"""Add the five knowledge lists to the Wikipedia selection ZIM.

Each list contributes articles that are not already in the source ZIM.
Article HTML and a few pictures come from English Wikipedia. Existing
articles, pictures, and styles are copied, and the search index is rebuilt.
"""

from __future__ import annotations

import argparse
import hashlib
import html
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

UA = "nestbox-fetch/1.0"
REST = "https://en.wikipedia.org/api/rest_v1/page/html/"
MAX_IMAGE_BYTES = 1_500_000
MAX_IMAGES = 8
LISTS = [
    "world-history.txt",
    "us-history.txt",
    "earth-science.txt",
    "inventions.txt",
    "literature.txt",
]
SKIP_MIMES = {
    "application/octet-stream+xapian",
    "application/octet-stream+zimlisting",
}
IMG_RE = re.compile(r"""<(?:img|source)\b[^>]*>""", re.IGNORECASE)
ATTR_RE = re.compile(r"""\b(src|srcset)=["']([^"']+)["']""", re.IGNORECASE)
BASE_RE = re.compile(r"""<base\b[^>]*>""", re.IGNORECASE)
STYLE_RE = re.compile(r"""<link\b[^>]*rel=["']stylesheet["'][^>]*>""", re.IGNORECASE)
HREF_RE = re.compile(r"""\bhref=["']\./([^"']+)["']""", re.IGNORECASE)


def load_titles(path: Path) -> list[str]:
    titles = []
    for line in path.read_text(encoding="utf-8").splitlines():
        title = line.strip()
        if title and not title.startswith("#"):
            titles.append(title)
    return titles


def zim_path(title: str) -> str:
    return title.replace(" ", "_")


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    delay = 2
    for _ in range(8):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                payload = response.read()
            time.sleep(1.0)
            return payload
        except urllib.error.HTTPError as exc:
            if exc.code != 429:
                raise
            print(f"Wikipedia asked us to slow down. Waiting {delay}s.", flush=True)
            time.sleep(delay)
            delay = min(delay * 2, 60)
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as exc:
            print(f"Download interrupted ({exc}). Waiting {delay}s.", flush=True)
            time.sleep(delay)
            delay = min(delay * 2, 60)
    raise SystemExit(f"Wikipedia kept refusing {url}")


def cached(cache: Path, key: str, url: str) -> bytes:
    path = cache / key
    if path.exists():
        return path.read_bytes()
    payload = fetch(url)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(payload)
    return payload


def image_urls(tag: str) -> list[str]:
    found: list[str] = []
    for attr, value in ATTR_RE.findall(tag):
        if attr.lower() == "src":
            found.append(value)
            continue
        for piece in value.split(","):
            url = piece.strip().split(" ", 1)[0]
            if url:
                found.append(url)
    return found


def absolute_image(url: str) -> str | None:
    url = html.unescape(url).strip()
    if url.startswith("//"):
        url = "https:" + url
    if not url.startswith(("https://upload.wikimedia.org/", "https://thumb.wikimedia.org/")):
        return None
    return url.split("?", 1)[0]


def local_image_path(url: str) -> str:
    name = urllib.parse.unquote(url.rsplit("/", 1)[-1])
    digest = hashlib.sha1(url.encode("utf-8")).hexdigest()[:12]
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", name) or "image"
    return f"_assets_/knowledge/{digest}/{safe}"


def mime_for(path: str, payload: bytes) -> str:
    lower = path.lower()
    if lower.endswith(".png") or payload.startswith(b"\x89PNG"):
        return "image/png"
    if lower.endswith(".gif") or payload.startswith(b"GIF"):
        return "image/gif"
    if lower.endswith(".webp") or payload[8:12] == b"WEBP":
        return "image/webp"
    if lower.endswith(".svg") or payload.lstrip().startswith(b"<svg") or payload.lstrip().startswith(b"<?xml"):
        return "image/svg+xml"
    return "image/jpeg"


def stylesheet_links(source_html: bytes) -> str:
    text = source_html.decode("utf-8", "replace")
    links = re.findall(r"""<link[^>]+href=["']\./_mw_/[^"']+["'][^>]*>""", text)
    if links:
        return "\n".join(links)
    return '<link rel="stylesheet" href="./_mw_/site.styles.css">'


def rewrite_article(raw: bytes, styles: str, images: dict[str, str]) -> bytes:
    text = raw.decode("utf-8", "replace")
    text = BASE_RE.sub("", text)
    text = STYLE_RE.sub("", text)
    text = text.replace("</head>", styles + "\n</head>", 1)

    def replace_attr(match: re.Match[str]) -> str:
        attr, value = match.group(1), match.group(2)
        if attr.lower() == "src":
            absolute = absolute_image(value)
            local = images.get(absolute or "")
            return f'{attr}="{local}"' if local else match.group(0)
        pieces = []
        for piece in value.split(","):
            bit = piece.strip()
            if not bit:
                continue
            url, _, descriptor = bit.partition(" ")
            absolute = absolute_image(url)
            local = images.get(absolute or "")
            pieces.append(f"{local} {descriptor}".strip() if local else bit)
        return f'{attr}="{", ".join(pieces)}"'

    def replace_tag(match: re.Match[str]) -> str:
        return ATTR_RE.sub(replace_attr, match.group(0))

    text = IMG_RE.sub(replace_tag, text)

    def replace_href(match: re.Match[str]) -> str:
        target = html.unescape(match.group(1))
        if target.startswith(("http:", "https:", "//")):
            return match.group(0)
        return f'href="{target}"'

    text = HREF_RE.sub(replace_href, text)
    return text.encode("utf-8")


def collect_images(raw: bytes) -> list[str]:
    text = raw.decode("utf-8", "replace")
    ordered: list[str] = []
    seen: set[str] = set()
    for tag in IMG_RE.findall(text):
        for url in image_urls(tag):
            absolute = absolute_image(url)
            if not absolute or absolute in seen:
                continue
            size = re.search(r"/(\d+)px-", absolute)
            if size and int(size.group(1)) < 80:
                continue
            seen.add(absolute)
            ordered.append(absolute)
            if len(ordered) >= MAX_IMAGES:
                return ordered
    return ordered


def run(source: Path, output: Path, selection: Path, cache: Path) -> None:
    from libzim.reader import Archive
    from libzim.writer import Creator, Hint, Item, StringProvider

    class Copied(Item):
        def __init__(self, path: str, title: str, mimetype: str, content: bytes, front: bool):
            super().__init__()
            self._path = path
            self._title = title
            self._mime = mimetype
            self._content = content
            self._front = front

        def get_path(self) -> str:
            return self._path

        def get_title(self) -> str:
            return self._title

        def get_mimetype(self) -> str:
            return self._mime

        def get_contentprovider(self):
            return StringProvider(self._content)

        def get_hints(self):
            hints = {Hint.COMPRESS: 1}
            if self._front:
                hints[Hint.FRONT_ARTICLE] = 1
            return hints

    archive = Archive(source)
    existing_paths: set[str] = set()
    sample_html = b""
    for index in range(archive.all_entry_count):
        entry = archive._get_entry_by_id(index)
        existing_paths.add(entry.path)
        if not sample_html and not entry.is_redirect and not entry.path.startswith("_") and entry.path != "index":
            item = entry.get_item()
            if item.mimetype.startswith("text/html"):
                sample_html = bytes(item.content)
    styles = stylesheet_links(sample_html)

    new_articles: list[tuple[str, str, bytes]] = []
    new_images: dict[str, tuple[str, bytes]] = {}
    for name in LISTS:
        titles = load_titles(selection / name)
        if len(titles) != 100:
            raise SystemExit(f"{name} has {len(titles)} titles, expected 100")
        kept = 0
        for title in titles:
            path = zim_path(title)
            if path in existing_paths:
                raise SystemExit(f"{title} is already in the selection")
            url = REST + urllib.parse.quote(path, safe="")
            raw = cached(cache / "html", f"{path}.html", url)
            chosen: dict[str, str] = {}
            for image_url in collect_images(raw):
                local = local_image_path(image_url)
                try:
                    payload = cached(cache / "images", local.replace("/", "_"), image_url)
                except urllib.error.HTTPError as exc:
                    print(f"  skip image {image_url}: {exc}", flush=True)
                    continue
                if len(payload) > MAX_IMAGE_BYTES or not payload:
                    continue
                chosen[image_url] = local
                new_images[local] = (mime_for(local, payload), payload)
            page = rewrite_article(raw, styles, chosen)
            new_articles.append((path, title, page))
            kept += 1
            print(f"{name}: {kept}/100 {title} ({len(chosen)} pictures)", flush=True)
        if kept != 100:
            raise SystemExit(f"{name} stored {kept} articles")

    if output.exists():
        output.unlink()
    output.parent.mkdir(parents=True, exist_ok=True)
    main_path = archive.main_entry.path
    if archive.main_entry.is_redirect:
        main_path = archive.main_entry.get_redirect_entry().path

    redirects: list[tuple[str, str, str]] = []
    written = 0
    keep_paths = set(existing_paths)
    keep_paths.update(path for path, _, _ in new_articles)
    keep_paths.update(new_images)
    with Creator(output).config_indexing(True, "eng").config_verbose(True).config_nbworkers(2) as creator:
        creator.set_mainpath(main_path)
        try:
            for size in sorted(archive.get_illustration_sizes()):
                illustration = archive.get_illustration_item(size)
                creator.add_illustration(size, bytes(illustration.content))
        except Exception as exc:
            print(f"Skipping illustrations: {exc}", flush=True)
        creator.add_metadata("Language", "eng")
        creator.add_metadata("Title", "Wikipedia selection")
        creator.add_metadata(
            "Description",
            "Important knowledge, survival, fun, world history, US history, earth science, inventions, and literature from English Wikipedia, with pictures.",
        )
        creator.add_metadata("Creator", "Nestbox")
        creator.add_metadata("Publisher", "Nestbox")
        creator.add_metadata("Name", "wikipedia_en_selection_maxi")
        for meta in ("Date", "Source", "Tags", "Scraper", "Flavour"):
            if meta in set(archive.metadata_keys):
                creator.add_metadata(meta, archive.get_metadata(meta))

        for index in range(archive.all_entry_count):
            entry = archive._get_entry_by_id(index)
            path = entry.path
            if entry.is_redirect:
                target = entry.get_redirect_entry().path
                if target in keep_paths or target.startswith(("_mw_/", "_res_/")):
                    redirects.append((path, entry.title, target))
                continue
            item = entry.get_item()
            mime = item.mimetype.split(";", 1)[0]
            if mime in SKIP_MIMES:
                continue
            front = mime.startswith("text/html") and not path.startswith("_")
            creator.add_item(Copied(path, entry.title, item.mimetype, bytes(item.content), front))
            written += 1

        for path, title, page in new_articles:
            creator.add_item(Copied(path, title, "text/html", page, True))
            written += 1
        for path, (mime, payload) in new_images.items():
            creator.add_item(Copied(path, path.rsplit("/", 1)[-1], mime, payload, False))
            written += 1
        for path, title, target in redirects:
            if path in keep_paths:
                continue
            creator.add_redirection(path, title, target, {Hint.FRONT_ARTICLE: 0})

    print(f"Wrote {output} ({output.stat().st_size} bytes, {written} items)", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--selection", type=Path, default=Path(__file__).resolve().parent / "selection")
    parser.add_argument("--cache", type=Path, default=Path("/tmp/nestbox-knowledge"))
    args = parser.parse_args()
    run(args.source, args.output, args.selection, args.cache)


if __name__ == "__main__":
    main()
