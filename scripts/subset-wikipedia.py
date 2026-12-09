#!/usr/bin/env python3
"""Write a pictured Wikipedia ZIM of about 15 GB.

Articles are taken from scripts/selection, in this order, until each share
is full: important knowledge, survival, then fun. Pictures are kept only
when a selected article still uses them. The full-text index is rebuilt.
"""

from __future__ import annotations

import argparse
import re
import sys
import time
from pathlib import Path

GIB = 1024 ** 3
IMPORTANT_BYTES = 8 * GIB
SURVIVAL_BYTES = 4 * GIB
FUN_BYTES = 3 * GIB
SUPPORT_PREFIXES = ("_mw_/", "_res_/")
SKIP_MIMES = {
    "application/octet-stream+xapian",
    "application/octet-stream+zimlisting",
}
REFRESH_RE = re.compile(
    br"""http-equiv=["']refresh["'][^>]*URL=["']([^"']+)["']""",
    re.IGNORECASE,
)
REF_RE = re.compile(br"""(?:href|src)\s*=\s*["']([^"']+)["']""", re.IGNORECASE)
SRCSET_RE = re.compile(br"""srcset\s*=\s*["']([^"']+)["']""", re.IGNORECASE)


def normalize(title: str) -> str:
    title = title.replace("_", " ").strip().casefold()
    return " ".join(title.split())


def load_titles(path: Path) -> list[str]:
    if not path.exists():
        raise SystemExit(f"Missing {path}. Run scripts/fetch-selection-lists.py first.")
    titles = []
    seen: set[str] = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        title = line.strip()
        if not title or title.startswith("#"):
            continue
        key = normalize(title)
        if key in seen:
            continue
        seen.add(key)
        titles.append(key)
    return titles


def resolve_ref(base: str, link: str) -> str | None:
    link = link.split("#", 1)[0].split("?", 1)[0].strip()
    if not link or link.startswith(("#", "mailto:", "javascript:", "data:")):
        return None
    lowered = link.lower()
    if lowered.startswith(("http://", "https://", "//")):
        return None
    base_dir = base.rsplit("/", 1)[0] if "/" in base else ""
    joined = link.lstrip("/") if link.startswith("/") else (f"{base_dir}/{link}" if base_dir else link)
    parts: list[str] = []
    for part in joined.split("/"):
        if part in ("", "."):
            continue
        if part == "..":
            if parts:
                parts.pop()
            continue
        parts.append(part)
    if not parts:
        return None
    return "/".join(parts)


def asset_path(path: str) -> bool:
    return path.startswith(("_assets_/", "_webp_/")) or path.startswith(SUPPORT_PREFIXES)


def support_path(path: str) -> bool:
    return path.startswith(SUPPORT_PREFIXES)


def refresh_target(payload: bytes) -> str | None:
    match = REFRESH_RE.search(payload[:800])
    if not match:
        return None
    return match.group(1).decode("utf-8", "replace")


def linked_assets(base: str, payload: bytes) -> set[str]:
    found: set[str] = set()
    for raw in REF_RE.findall(payload):
        path = resolve_ref(base, raw.decode("utf-8", "replace"))
        if path and asset_path(path):
            found.add(path)
    for raw in SRCSET_RE.findall(payload):
        for piece in raw.decode("utf-8", "replace").split(","):
            url = piece.strip().split(" ", 1)[0]
            path = resolve_ref(base, url)
            if path and asset_path(path):
                found.add(path)
    return found


def self_test() -> None:
    if normalize("African_Americans") != "african americans":
        raise SystemExit("normalize failed")
    if resolve_ref("Earth", "./_assets_/foo.webp") != "_assets_/foo.webp":
        raise SystemExit("resolve failed")
    print("self-test ok")


def run(source: Path, output: Path, selection: Path, budgets: dict[str, int]) -> None:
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

    lists = {
        "important": load_titles(selection / "important.txt"),
        "survival": load_titles(selection / "survival.txt"),
        "fun": load_titles(selection / "fun.txt"),
    }
    rank: dict[str, tuple[int, int]] = {}
    names = ("important", "survival", "fun")
    for bucket_index, name in enumerate(names):
        for order, title in enumerate(lists[name]):
            rank.setdefault(title, (bucket_index, order))

    archive = Archive(source)
    print(
        f"Reading {source} entries={archive.all_entry_count} articles={archive.article_count}",
        flush=True,
    )
    found: dict[str, list[tuple[int, str]]] = {name: [] for name in names}
    for index in range(archive.all_entry_count):
        entry = archive._get_entry_by_id(index)
        if index and index % 200000 == 0:
            print(f"scanned {index} entries", flush=True)
        path = entry.path
        if entry.is_redirect or path.startswith("_") or path in {"fulltext", "listing", "title"}:
            continue
        placed = rank.get(normalize(path))
        if placed is None or path == "index":
            continue
        item = entry.get_item()
        mime = item.mimetype.split(";", 1)[0]
        if not mime.startswith("text/html"):
            continue
        if item.size < 4096 and refresh_target(bytes(item.content[:800])):
            continue
        found[names[placed[0]]].append((placed[1], path))

    for bucket in found:
        found[bucket].sort()
    print(
        "matches " + ", ".join(f"{name}={len(found[name])}" for name in names),
        flush=True,
    )

    selected: list[str] = []
    selected_set: set[str] = {"index"}
    referenced: set[str] = set()
    asset_size: dict[str, int] = {}
    used = {name: 0 for name in names}
    started = time.time()

    def size_of(path: str) -> int:
        if path in asset_size:
            return asset_size[path]
        if not archive.has_entry_by_path(path):
            asset_size[path] = 0
            return 0
        entry = archive.get_entry_by_path(path)
        if entry.is_redirect:
            asset_size[path] = 0
            return 0
        amount = entry.get_item().size
        asset_size[path] = amount
        return amount

    carry = 0
    for bucket in names:
        kept = 0
        cap = budgets[bucket] + carry
        for _, path in found[bucket]:
            entry = archive.get_entry_by_path(path)
            item = entry.get_item()
            payload = bytes(item.content)
            extra = item.size
            new_assets = []
            for asset in linked_assets(path, payload):
                if asset in referenced or support_path(asset):
                    continue
                new_assets.append(asset)
                extra += size_of(asset)
            if used[bucket] + extra > cap:
                continue
            selected.append(path)
            selected_set.add(path)
            used[bucket] += extra
            referenced.update(new_assets)
            kept += 1
        carry = cap - used[bucket]
        print(f"{bucket}: {kept} articles, about {used[bucket] / GIB:.2f} GiB", flush=True)

    output.parent.mkdir(parents=True, exist_ok=True)
    if output.exists():
        raise SystemExit(f"{output} already exists. Remove it before writing a new snapshot.")

    def final_target(path: str) -> str:
        seen: set[str] = set()
        current = path
        for _ in range(8):
            if current in seen or not archive.has_entry_by_path(current):
                return current
            seen.add(current)
            entry = archive.get_entry_by_path(current)
            if not entry.is_redirect:
                item = entry.get_item()
                if item.mimetype.startswith("text/html") and item.size < 4096:
                    target = refresh_target(bytes(item.content[:800]))
                    resolved = resolve_ref(current, target) if target else None
                    if resolved:
                        current = resolved
                        continue
                return current
            current = entry.get_redirect_entry().path
        return current

    redirects: list[tuple[str, str, str]] = []
    written = 0
    with Creator(output).config_indexing(True, "eng").config_verbose(True).config_nbworkers(2) as creator:
        creator.set_mainpath("index")
        for size in sorted(archive.get_illustration_sizes()):
            illustration = archive.get_illustration_item(size)
            creator.add_illustration(size, bytes(illustration.content))
        language = archive.get_metadata("Language").decode("utf-8", "replace").strip() or "eng"
        creator.add_metadata("Language", language)
        creator.add_metadata("Title", "Wikipedia selection")
        creator.add_metadata(
            "Description",
            "Important knowledge, survival, and fun from English Wikipedia, with pictures.",
        )
        creator.add_metadata("Creator", "Nestbox")
        creator.add_metadata("Publisher", "Nestbox")
        creator.add_metadata("Name", "wikipedia_en_selection_maxi")
        for meta in ("Date", "Source", "Tags", "Scraper", "Flavour"):
            if meta in set(archive.metadata_keys):
                creator.add_metadata(meta, archive.get_metadata(meta))

        keep_lookup = selected_set | referenced
        for index in range(archive.all_entry_count):
            entry = archive._get_entry_by_id(index)
            path = entry.path
            if entry.is_redirect:
                target = final_target(entry.get_redirect_entry().path)
                if target in keep_lookup or support_path(target):
                    redirects.append((path, entry.title, target))
                continue
            item = entry.get_item()
            mime = item.mimetype.split(";", 1)[0]
            if mime in SKIP_MIMES:
                continue
            keep = support_path(path) or path in keep_lookup
            front = False
            if not keep and mime.startswith("text/html") and not path.startswith("_"):
                soft = refresh_target(bytes(item.content[:800])) if item.size < 4096 else None
                if soft:
                    target = final_target(resolve_ref(path, soft) or soft)
                    keep = target in selected_set
                elif path == "index":
                    keep = True
                    front = True
            elif path in selected_set or path == "index":
                front = mime.startswith("text/html")
                keep = True
            if not keep:
                continue
            creator.add_item(Copied(path, entry.title, item.mimetype, bytes(item.content), front))
            written += 1
        for path, title, target in redirects:
            creator.add_redirection(path, title, target, {Hint.FRONT_ARTICLE: 0})

    elapsed = time.time() - started
    print(
        f"Wrote {output} ({output.stat().st_size} bytes, {written} items, {len(redirects)} redirects) in {elapsed:.0f}s",
        flush=True,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--source", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--selection", type=Path, default=Path(__file__).resolve().parent / "selection")
    parser.add_argument("--important-bytes", type=int, default=IMPORTANT_BYTES)
    parser.add_argument("--survival-bytes", type=int, default=SURVIVAL_BYTES)
    parser.add_argument("--fun-bytes", type=int, default=FUN_BYTES)
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if not args.source or not args.output:
        parser.error("--source and --output are required")
    run(
        args.source,
        args.output,
        args.selection,
        {
            "important": args.important_bytes,
            "survival": args.survival_bytes,
            "fun": args.fun_bytes,
        },
    )


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
