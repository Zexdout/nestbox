#!/usr/bin/env python3
"""Add the articles linked from the Wikipedia selection landing page.

The Kiwix landing page links to topic articles that the small selection
does not contain. This script downloads those missing articles, adds
redirects when the landing title already resolves to an article in the
ZIM, and rebuilds the search index.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path
from urllib.parse import unquote

_spec = importlib.util.spec_from_file_location(
    "add_knowledge",
    Path(__file__).resolve().parent / "add-knowledge.py",
)
add_knowledge = importlib.util.module_from_spec(_spec)
assert _spec.loader is not None
_spec.loader.exec_module(add_knowledge)

MAX_IMAGE_BYTES = add_knowledge.MAX_IMAGE_BYTES
REST = add_knowledge.REST
UA = add_knowledge.UA
cached = add_knowledge.cached
collect_images = add_knowledge.collect_images
local_image_path = add_knowledge.local_image_path
mime_for = add_knowledge.mime_for
rewrite_article = add_knowledge.rewrite_article
stylesheet_links = add_knowledge.stylesheet_links
zim_path = add_knowledge.zim_path
fetch = add_knowledge.fetch

LANDING = "User:The_other_Kiwix_guy/Landing"
SKIP_MIMES = {
    "application/octet-stream+xapian",
    "application/octet-stream+zimlisting",
}
METADATA_PATHS = {
    "Counter",
    "Creator",
    "Date",
    "Description",
    "Flavour",
    "Language",
    "Name",
    "Publisher",
    "Scraper",
    "Source",
    "Tags",
    "Title",
}


def landing_paths(archive) -> list[str]:
    html = bytes(archive.get_entry_by_path(LANDING).get_item().content).decode("utf-8", "replace")
    paths: list[str] = []
    seen: set[str] = set()
    for href in re.findall(r"""href=["']([^"']+)["']""", html):
        if not href.startswith("../") or href.startswith("../_"):
            continue
        path = unquote(href[3:].split("#", 1)[0])
        if path and path not in seen:
            seen.add(path)
            paths.append(path)
    return paths


def resolve_titles(paths: list[str]) -> dict[str, str]:
    resolved: dict[str, str] = {}
    for start in range(0, len(paths), 40):
        batch = paths[start : start + 40]
        query = urllib.parse.urlencode(
            {
                "action": "query",
                "titles": "|".join(path.replace("_", " ") for path in batch),
                "redirects": "1",
                "format": "json",
            }
        )
        data = json.loads(fetch(f"https://en.wikipedia.org/w/api.php?{query}"))
        redirects = {item["from"]: item["to"] for item in data.get("query", {}).get("redirects", [])}
        normalized = {item["from"]: item["to"] for item in data.get("query", {}).get("normalized", [])}
        present = {page["title"] for page in data.get("query", {}).get("pages", {}).values() if "missing" not in page}
        for path in batch:
            title = path.replace("_", " ")
            title = normalized.get(title, title)
            title = redirects.get(title, title)
            if title not in present:
                raise SystemExit(f"Wikipedia has no article for {path}")
            resolved[path] = title
    return resolved


def run(source: Path, output: Path, cache: Path) -> None:
    from libzim.reader import Archive
    from libzim.writer import Creator, Hint, Item, StringProvider

    class CopiedItem(Item):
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
    missing = [path for path in landing_paths(archive) if not archive.has_entry_by_path(path)]
    resolved = resolve_titles(missing)
    print(f"Landing links missing: {len(missing)}", flush=True)

    sample_html = b""
    existing_paths: set[str] = set()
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
    new_redirects: list[tuple[str, str, str]] = []
    downloaded: set[str] = set()

    for path in missing:
        title = resolved[path]
        canon = zim_path(title)
        if archive.has_entry_by_path(canon):
            new_redirects.append((path, path.replace("_", " "), canon))
            print(f"redirect {path} -> {canon}", flush=True)
            continue
        if canon in downloaded:
            if path != canon:
                new_redirects.append((path, path.replace("_", " "), canon))
            continue
        raw = cached(cache / "html", f"{canon}.html", REST + urllib.parse.quote(canon, safe=""))
        chosen: dict[str, str] = {}
        for image_url in collect_images(raw):
            local = local_image_path(image_url)
            try:
                payload = cached(cache / "images", local.replace("/", "_"), image_url)
            except Exception as exc:
                print(f"  skip image {image_url}: {exc}", flush=True)
                continue
            if len(payload) > MAX_IMAGE_BYTES or not payload:
                continue
            chosen[image_url] = local
            new_images[local] = (mime_for(local, payload), payload)
        new_articles.append((canon, title, rewrite_article(raw, styles, chosen)))
        downloaded.add(canon)
        if path != canon:
            new_redirects.append((path, path.replace("_", " "), canon))
        print(f"article {len(downloaded)} {title} ({len(chosen)} pictures)", flush=True)

    if output.exists():
        output.unlink()
    output.parent.mkdir(parents=True, exist_ok=True)
    main_path = archive.main_entry.path
    if archive.main_entry.is_redirect:
        main_path = archive.main_entry.get_redirect_entry().path

    keep_paths = set(existing_paths)
    keep_paths.update(path for path, _, _ in new_articles)
    keep_paths.update(new_images)
    keep_paths.update(path for path, _, _ in new_redirects)

    redirects: list[tuple[str, str, str]] = []
    written = 0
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

        copied_paths: set[str] = set()
        for index in range(archive.all_entry_count):
            entry = archive._get_entry_by_id(index)
            path = entry.path
            if path in METADATA_PATHS or path.startswith(("M/", "-/", "Illustration_")):
                continue
            if path in copied_paths:
                continue
            if entry.is_redirect:
                target = entry.get_redirect_entry().path
                if target in keep_paths or target.startswith(("_mw_/", "_res_/")):
                    redirects.append((path, entry.title, target))
                    copied_paths.add(path)
                continue
            item = entry.get_item()
            mime = item.mimetype.split(";", 1)[0]
            if mime in SKIP_MIMES:
                continue
            front = mime.startswith("text/html") and not path.startswith("_")
            creator.add_item(CopiedItem(path, entry.title, item.mimetype, bytes(item.content), front))
            copied_paths.add(path)
            written += 1

        for path, title, page in new_articles:
            creator.add_item(CopiedItem(path, title, "text/html", page, True))
            written += 1
        for path, (mime, payload) in new_images.items():
            if path in existing_paths:
                continue
            creator.add_item(CopiedItem(path, path.rsplit("/", 1)[-1], mime, payload, False))
            written += 1
        written_redirects: set[str] = set()
        for path, title, target in redirects + new_redirects:
            if path in written_redirects or path in {item[0] for item in new_articles}:
                continue
            creator.add_redirection(path, title, target, {Hint.FRONT_ARTICLE: 0})
            written_redirects.add(path)

    print(f"Wrote {output} ({output.stat().st_size} bytes, {written} items)", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--cache", type=Path, default=Path("/tmp/nestbox-knowledge"))
    args = parser.parse_args()
    run(args.source, args.output, args.cache)


if __name__ == "__main__":
    main()
