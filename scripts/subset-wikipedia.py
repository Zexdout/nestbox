#!/usr/bin/env python3
"""Write a pictured Wikipedia ZIM of about 15 GB.

Articles are taken from scripts/selection, in this order, until each share
is full: important knowledge, survival, then fun. Pictures are kept only
when a selected article still uses them. The full-text index is rebuilt.

--readable-bytes is for a partial archive. Clusters that end past that
byte are left out, so an article is kept only when its page and pictures
are both inside the downloaded prefix.
"""

from __future__ import annotations

import argparse
import array
import re
import struct
import sys
import time
from pathlib import Path

GIB = 1024 ** 3
IMPORTANT_BYTES = 8 * GIB
SURVIVAL_BYTES = 4 * GIB
FUN_BYTES = 3 * GIB
SUPPORT_PREFIXES = ("_mw_/", "_res_/")
REDIRECT_MIME = 0xFFFF
LINKTARGET_MIME = 0xFFFE
DELETED_MIME = 0xFFFD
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


def readable_cluster_flags(offsets: list[int], limit: int, last_end: int) -> list[bool]:
    """A cluster is readable when its bytes end at or before limit."""
    flags = [False] * len(offsets)
    for index in range(len(offsets) - 1):
        start = offsets[index]
        end = offsets[index + 1]
        if start <= end <= limit:
            flags[index] = True
    if offsets and offsets[-1] <= last_end <= limit:
        flags[-1] = True
    return flags


class Dirent:
    __slots__ = ("mime", "namespace", "path", "title", "cluster", "redirect_index")

    def __init__(self, mime, namespace, path, title, cluster, redirect_index):
        self.mime = mime
        self.namespace = namespace
        self.path = path
        self.title = title
        self.cluster = cluster
        self.redirect_index = redirect_index

    @property
    def is_redirect(self) -> bool:
        return self.mime == REDIRECT_MIME


class ZimDirectory:
    """Path index for a ZIM whose later clusters may be missing."""

    def __init__(self, path: Path, readable_bytes: int):
        if sys.byteorder != "little":
            raise SystemExit("ZIM pointers are little-endian")
        self.readable_bytes = readable_bytes
        self._fh = path.open("rb")
        self._cache: dict[int, Dirent] = {}
        header = self._read_at(0, 80)
        magic = struct.unpack_from("<I", header, 0)[0]
        if magic != 72173914:
            raise SystemExit(f"{path} is not a ZIM file")
        self.entry_count, self.cluster_count = struct.unpack_from("<II", header, 24)
        self.path_ptr_pos, _, self.cluster_ptr_pos, _ = struct.unpack_from("<QQQQ", header, 32)
        cluster_blob = self._read_at(self.cluster_ptr_pos, self.cluster_count * 8)
        self.cluster_offsets = list(struct.unpack(f"<{self.cluster_count}Q", cluster_blob))
        pointer_blob = self._read_at(self.path_ptr_pos, self.entry_count * 8)
        self.path_offsets = array.array("Q")
        self.path_offsets.frombytes(pointer_blob)
        if len(self.path_offsets) != self.entry_count:
            raise SystemExit("Path pointer list is the wrong size")
        last_end = min(self.path_offsets) if self.entry_count else 0
        self.readable = readable_cluster_flags(self.cluster_offsets, readable_bytes, last_end)
        self.readable_count = sum(self.readable)

    def _read_at(self, offset: int, size: int) -> bytes:
        self._fh.seek(offset)
        data = self._fh.read(size)
        if len(data) != size:
            raise SystemExit(f"Short read at {offset}: wanted {size}, got {len(data)}")
        return data

    def dirent(self, index: int) -> Dirent:
        cached = self._cache.get(index)
        if cached is not None:
            return cached
        self._fh.seek(int(self.path_offsets[index]))
        mime = struct.unpack("<H", self._fh.read(2))[0]
        param_len = struct.unpack("<B", self._fh.read(1))[0]
        namespace = self._fh.read(1).decode("latin1")
        self._fh.read(4)
        cluster = None
        redirect_index = None
        if mime == REDIRECT_MIME:
            redirect_index = struct.unpack("<I", self._fh.read(4))[0]
        elif mime in (LINKTARGET_MIME, DELETED_MIME):
            self._fh.read(4)
        else:
            cluster = struct.unpack("<I", self._fh.read(4))[0]
            self._fh.read(4)
        path = self._cstring()
        title = self._cstring()
        if param_len:
            self._fh.read(param_len)
        found = Dirent(mime, namespace, path, title, cluster, redirect_index)
        if len(self._cache) < 300_000:
            self._cache[index] = found
        return found

    def _cstring(self) -> str:
        chunks = []
        while True:
            block = self._fh.read(256)
            if not block:
                raise SystemExit("Unterminated directory string")
            end = block.find(b"\0")
            if end >= 0:
                chunks.append(block[:end])
                self._fh.seek(end + 1 - len(block), 1)
                break
            chunks.append(block)
        return b"".join(chunks).decode("utf-8", "replace")

    def cluster_ok(self, cluster: int | None) -> bool:
        return cluster is not None and 0 <= cluster < len(self.readable) and self.readable[cluster]

    def entry_readable(self, index: int) -> bool:
        item = self.dirent(index)
        if item.is_redirect:
            return True
        if item.mime >= LINKTARGET_MIME:
            return False
        return self.cluster_ok(item.cluster)

    def find(self, namespace: str, path: str) -> Dirent | None:
        target = namespace.encode("latin1") + path.encode("utf-8")
        lo = 0
        hi = self.entry_count - 1
        while lo <= hi:
            mid = (lo + hi) // 2
            item = self.dirent(mid)
            key = item.namespace.encode("latin1") + item.path.encode("utf-8")
            if key == target:
                return item
            if key < target:
                lo = mid + 1
            else:
                hi = mid - 1
        return None

    def locate(self, path: str) -> Dirent | None:
        for namespace in ("C", "M", "W", "X"):
            found = self.find(namespace, path)
            if found is not None:
                return found
        return None

    def content_state(self, path: str) -> str:
        """Return ok, missing, or unreadable for the bytes behind path."""
        seen: set[int] = set()
        current = self.locate(path)
        for _ in range(8):
            if current is None:
                return "missing"
            if current.is_redirect:
                index = current.redirect_index
                if index is None or index in seen or not 0 <= index < self.entry_count:
                    return "missing"
                seen.add(index)
                current = self.dirent(index)
                continue
            if current.mime >= LINKTARGET_MIME:
                return "missing"
            return "ok" if self.cluster_ok(current.cluster) else "unreadable"
        return "missing"

    def verify(self, archive) -> None:
        samples = [0, 1, 2, 10, 1000]
        if self.entry_count:
            samples.append(self.entry_count // 2)
            samples.append(self.entry_count - 1)
        for index in samples:
            if index >= self.entry_count:
                continue
            entry = archive._get_entry_by_id(index)
            item = self.dirent(index)
            if entry.path != item.path or bool(entry.is_redirect) != item.is_redirect:
                raise SystemExit(
                    "Directory parser mismatch at "
                    f"{index}: libzim path={entry.path!r} redirect={entry.is_redirect}; "
                    f"parsed ns={item.namespace!r} path={item.path!r} redirect={item.is_redirect}"
                )
            found = self.find(item.namespace, item.path)
            if found is None or found.path != item.path:
                raise SystemExit(f"Path lookup failed for {item.namespace}{item.path!r}")
        print(
            f"Readable clusters {self.readable_count} of {self.cluster_count}",
            flush=True,
        )


def self_test() -> None:
    if normalize("African_Americans") != "african americans":
        raise SystemExit("normalize failed")
    if resolve_ref("Earth", "./_assets_/foo.webp") != "_assets_/foo.webp":
        raise SystemExit("resolve failed")
    if readable_cluster_flags([0, 100, 250], 250, 400) != [True, True, False]:
        raise SystemExit("cluster flags failed")
    if readable_cluster_flags([0, 50], 80, 80) != [True, True]:
        raise SystemExit("last cluster flags failed")
    if readable_cluster_flags([0, 60], 50, 60) != [False, False]:
        raise SystemExit("boundary flags failed")
    print("self-test ok")


def run(source: Path, output: Path, selection: Path, budgets: dict[str, int], readable_bytes: int) -> None:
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
    layout = ZimDirectory(source, readable_bytes) if readable_bytes else None
    if layout is not None:
        layout.verify(archive)
    print(
        f"Reading {source} entries={archive.all_entry_count} articles={archive.article_count}",
        flush=True,
    )
    found: dict[str, list[tuple[int, str]]] = {name: [] for name in names}
    skipped_unreadable = 0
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
        if layout is not None and not layout.entry_readable(index):
            skipped_unreadable += 1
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
    if layout is not None:
        print(f"skipped unreadable matches {skipped_unreadable}", flush=True)

    selected: list[str] = []
    selected_set: set[str] = {"index"}
    referenced: set[str] = set()
    asset_size: dict[str, int] = {}
    used = {name: 0 for name in names}
    started = time.time()

    def size_of(path: str) -> int:
        if path in asset_size:
            return asset_size[path]
        if layout is not None:
            state = layout.content_state(path)
            if state == "missing":
                asset_size[path] = 0
                return 0
            if state != "ok":
                asset_size[path] = -1
                return -1
        elif not archive.has_entry_by_path(path):
            asset_size[path] = 0
            return 0
        entry = archive.get_entry_by_path(path)
        if layout is None and entry.is_redirect:
            asset_size[path] = 0
            return 0
        while entry.is_redirect:
            entry = entry.get_redirect_entry()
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
            blocked = False
            for asset in linked_assets(path, payload):
                if asset in referenced or support_path(asset):
                    continue
                amount = size_of(asset)
                if amount < 0:
                    blocked = True
                    break
                new_assets.append(asset)
                extra += amount
            if blocked or used[bucket] + extra > cap:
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

    main_path = "index"
    if layout is not None and layout.content_state("index") != "ok" and archive.has_main_entry:
        main = archive.main_entry
        for _ in range(8):
            if not main.is_redirect:
                break
            main = main.get_redirect_entry()
        if layout.content_state(main.path) == "ok":
            main_path = main.path
            selected_set.add(main_path)
            print(f"main page {main_path}", flush=True)

    def final_target(path: str) -> str:
        seen: set[str] = set()
        current = path
        for _ in range(8):
            if current in seen:
                return current
            seen.add(current)
            if layout is not None and layout.content_state(current) != "ok":
                return current
            if not archive.has_entry_by_path(current):
                return current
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
        creator.set_mainpath(main_path)
        try:
            illustration_sizes = sorted(archive.get_illustration_sizes())
        except Exception as exc:
            print(f"Skipping illustrations: {exc}", flush=True)
            illustration_sizes = []
        for size in illustration_sizes:
            illustration = archive.get_illustration_item(size)
            if layout is not None and layout.content_state(illustration.path) != "ok":
                print(f"Skipping illustration {size}", flush=True)
                continue
            creator.add_illustration(size, bytes(illustration.content))
        if layout is not None and layout.content_state("Language") != "ok":
            language = "eng"
        else:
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
            if meta not in set(archive.metadata_keys):
                continue
            if layout is not None and layout.content_state(meta) != "ok":
                continue
            creator.add_metadata(meta, archive.get_metadata(meta))

        keep_lookup = selected_set | referenced
        interesting = keep_lookup | {main_path, "index"}
        for index in range(archive.all_entry_count):
            entry = archive._get_entry_by_id(index)
            if index and index % 2000000 == 0:
                print(f"writing scan {index}", flush=True)
            path = entry.path
            if entry.is_redirect:
                current = entry.get_redirect_entry()
                final = current.path
                seen = {path}
                for _ in range(8):
                    if final in seen:
                        break
                    seen.add(final)
                    if not current.is_redirect:
                        break
                    current = current.get_redirect_entry()
                    final = current.path
                if final in interesting or support_path(final):
                    redirects.append((path, entry.title, final))
                continue
            if path not in interesting and not support_path(path):
                continue
            if layout is not None and not layout.entry_readable(index):
                continue
            item = entry.get_item()
            mime = item.mimetype.split(";", 1)[0]
            if mime in SKIP_MIMES:
                continue
            front = mime.startswith("text/html") and (path in selected_set or path in {main_path, "index"})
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
    parser.add_argument("--readable-bytes", type=int, default=0)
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
        args.readable_bytes,
    )


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
