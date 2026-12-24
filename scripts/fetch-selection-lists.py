#!/usr/bin/env python3
"""Download the article titles for the Wikipedia selection.

Important knowledge is the Level 4 vital-article list. Survival and fun are
category members that are not already on that list. The subset script stops
at about 15 GB, so these lists are the priority order, not a promise that
every title fits.

--knowledge writes five more lists of 100 titles each: world history, US
history, earth science, inventions, and literature. Those lists skip
articles already stored in the current selection ZIM.
"""

from __future__ import annotations

import argparse
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "selection"
API = "https://en.wikipedia.org/w/api.php"
UA = "nestbox-fetch/1.0"

VITAL_PAGES = [
    "Wikipedia:Vital articles/Level 4/People",
    "Wikipedia:Vital articles/Level 4/History",
    "Wikipedia:Vital articles/Level 4/Geography",
    "Wikipedia:Vital articles/Level 4/Arts",
    "Wikipedia:Vital articles/Level 4/Everyday life",
    "Wikipedia:Vital articles/Level 4/Philosophy and religion",
    "Wikipedia:Vital articles/Level 4/Society and social sciences",
    "Wikipedia:Vital articles/Level 4/Biology and health sciences",
    "Wikipedia:Vital articles/Level 4/Physical sciences",
    "Wikipedia:Vital articles/Level 4/Mathematics",
    "Wikipedia:Vital articles/Level 4/Technology",
]

SURVIVAL_CATEGORIES = [
    "First aid",
    "Survival skills",
    "Wilderness survival",
    "Disaster preparedness",
    "Emergency management",
    "Drinking water",
    "Water purification",
    "Food preservation",
    "Edible plants",
    "Knots",
    "Firelighting",
    "Navigation",
    "Natural disasters",
    "Shelters",
    "Weather hazards",
]

FUN_CATEGORIES = [
    "Summer Olympic sports",
    "National Football League teams",
    "National Basketball Association teams",
    "Major League Baseball teams",
    "Formula One Grands Prix",
    "Board games",
    "Card games",
    "Video game franchises",
    "Pixar animated films",
    "Studio Ghibli",
    "Musical instruments",
    "Film genres",
    "Hobbies",
    "Cuisine",
]

CATEGORY_CAP = 400
KNOWLEDGE_CAP = 100
DEFAULT_ZIM = Path("/Volumes/Nestbox/content/wikipedia/wikipedia_en_selection_maxi.zim")
SKIP_PREFIXES = ("Outline of ", "Index of ", "List of ", "Timeline of ", "Glossary of ")
SKIP_TITLE = re.compile(
    r"^(\d+|\d{3,4}s|\d+(st|nd|rd|th) century( BC| BCE)?( in .+)?)$",
    re.IGNORECASE,
)
WIKI_HREF = re.compile(r'href="\./([^"#?]+)"')

KNOWLEDGE = [
    {
        "file": "world-history.txt",
        "outlines": ["Outline of history"],
        "categories": [
            "World history",
            "Historical eras",
            "Ancient history",
            "Medieval history",
            "Early modern period",
            "Modern history",
        ],
    },
    {
        "file": "us-history.txt",
        "outlines": ["Outline of United States history"],
        "categories": [
            "History of the United States",
            "American Revolution",
            "American Civil War",
            "Presidents of the United States",
        ],
    },
    {
        "file": "earth-science.txt",
        "outlines": ["Outline of earth science"],
        "categories": [
            "Geology",
            "Meteorology",
            "Oceanography",
            "Climate",
            "Plate tectonics",
            "Volcanoes",
            "Earthquakes",
        ],
    },
    {
        "file": "inventions.txt",
        "outlines": ["Timeline of historic inventions"],
        "categories": ["Inventions", "History of technology"],
    },
    {
        "file": "literature.txt",
        "outlines": ["Outline of literature"],
        "categories": [
            "Literary genres",
            "Nobel laureates in Literature",
            "Literary movements",
            "Epic poems",
        ],
    },
]


def get(params: dict) -> dict:
    query = urllib.parse.urlencode(params)
    request = urllib.request.Request(f"{API}?{query}", headers={"User-Agent": UA})
    delay = 2
    for _ in range(8):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                payload = json.load(response)
            time.sleep(0.4)
            return payload
        except urllib.error.HTTPError as exc:
            if exc.code != 429:
                raise
            print(f"Wikipedia asked us to slow down. Waiting {delay}s.", flush=True)
            time.sleep(delay)
            delay = min(delay * 2, 60)
    raise SystemExit("Wikipedia kept refusing the title list.")


def page_links(title: str) -> list[str]:
    titles: list[str] = []
    token: dict[str, str] = {}
    while True:
        data = get(
            {
                "action": "query",
                "titles": title,
                "redirects": "1",
                "prop": "links",
                "plnamespace": "0",
                "pllimit": "500",
                "format": "json",
                **token,
            }
        )
        for page in data.get("query", {}).get("pages", {}).values():
            for link in page.get("links", []):
                titles.append(link["title"])
        if "continue" not in data:
            return titles
        token = data["continue"]


def category_members(name: str, cap: int) -> list[str]:
    titles: list[str] = []
    token: dict[str, str] = {}
    while len(titles) < cap:
        data = get(
            {
                "action": "query",
                "list": "categorymembers",
                "cmtitle": f"Category:{name}",
                "cmnamespace": "0",
                "cmtype": "page",
                "cmlimit": "500",
                "format": "json",
                **token,
            }
        )
        batch = data.get("query", {}).get("categorymembers", [])
        if not batch:
            break
        for member in batch:
            titles.append(member["title"])
            if len(titles) >= cap:
                break
        if "continue" not in data:
            break
        token = data["continue"]
    return titles


def normalize(title: str) -> str:
    return " ".join(title.replace("_", " ").split()).casefold()


def existing_titles(zim: Path) -> set[str]:
    from libzim.reader import Archive

    archive = Archive(zim)
    titles: set[str] = set()
    for index in range(archive.all_entry_count):
        entry = archive._get_entry_by_id(index)
        if entry.path.startswith("_") or entry.path in {"index", "fulltext", "listing", "title"}:
            continue
        titles.add(normalize(entry.title or entry.path))
        titles.add(normalize(entry.path))
    return titles


def usable(title: str) -> bool:
    if ":" in title:
        return False
    if title.startswith(SKIP_PREFIXES):
        return False
    return SKIP_TITLE.match(title) is None


def outline_links(title: str) -> list[str]:
    data = get({"action": "query", "titles": title, "redirects": "1", "format": "json"})
    pages = data.get("query", {}).get("pages", {})
    resolved = next(iter(pages.values())).get("title", title)
    url = "https://en.wikipedia.org/api/rest_v1/page/html/" + urllib.parse.quote(resolved.replace(" ", "_"), safe="")
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=90) as response:
        html = response.read().decode("utf-8", "replace")
    time.sleep(0.4)
    titles: list[str] = []
    seen: set[str] = set()
    for raw in WIKI_HREF.findall(html):
        link = urllib.parse.unquote(raw).replace("_", " ")
        key = normalize(link)
        if key in seen or not usable(link):
            continue
        seen.add(key)
        titles.append(link)
    return titles


def canonical_titles(titles: list[str]) -> list[str]:
    resolved: list[str] = []
    for start in range(0, len(titles), 40):
        batch = titles[start : start + 40]
        data = get(
            {
                "action": "query",
                "titles": "|".join(batch),
                "redirects": "1",
                "prop": "pageprops",
                "ppprop": "disambiguation",
                "format": "json",
            }
        )
        pages = data.get("query", {}).get("pages", {})
        by_from = {item["from"]: item["to"] for item in data.get("query", {}).get("redirects", [])}
        normalized = {item["from"]: item["to"] for item in data.get("query", {}).get("normalized", [])}
        present = {}
        for page in pages.values():
            if "missing" in page or "invalid" in page:
                continue
            if page.get("ns", 0) != 0:
                continue
            if "disambiguation" in page.get("pageprops", {}):
                continue
            present[page["title"]] = page["title"]
        for title in batch:
            current = normalized.get(title, title)
            current = by_from.get(current, current)
            canonical = present.get(current)
            if canonical and usable(canonical):
                resolved.append(canonical)
    return resolved


def knowledge_candidates(spec: dict) -> list[str]:
    titles: list[str] = []
    for outline in spec["outlines"]:
        found = outline_links(outline)
        print(f"  {outline}: {len(found)}", flush=True)
        titles.extend(found)
    for name in spec["categories"]:
        found = category_members(name, CATEGORY_CAP)
        print(f"  Category:{name}: {len(found)}", flush=True)
        titles.extend(found)
    return titles


def write_knowledge(zim: Path) -> None:
    if not zim.exists():
        raise SystemExit(f"Missing selection ZIM: {zim}")
    taken = existing_titles(zim)
    print(f"Skipping {len(taken)} titles already in {zim.name}", flush=True)
    for spec in KNOWLEDGE:
        chosen: list[str] = []
        seen: set[str] = set()
        pending: list[str] = []

        def absorb(batch: list[str]) -> None:
            for title in canonical_titles(batch):
                key = normalize(title)
                if key in taken:
                    continue
                taken.add(key)
                chosen.append(title)
                if len(chosen) >= KNOWLEDGE_CAP:
                    return

        for title in knowledge_candidates(spec):
            key = normalize(title)
            if key in taken or key in seen or not usable(title):
                continue
            seen.add(key)
            pending.append(title)
            if len(pending) >= 40:
                absorb(pending)
                pending = []
                if len(chosen) >= KNOWLEDGE_CAP:
                    break
        if len(chosen) < KNOWLEDGE_CAP and pending:
            absorb(pending)
        if len(chosen) < KNOWLEDGE_CAP:
            raise SystemExit(f"{spec['file']} only found {len(chosen)} titles")
        write_list(OUT / spec["file"], chosen)


def write_list(path: Path, titles: list[str]) -> None:
    seen: set[str] = set()
    ordered: list[str] = []
    for title in titles:
        key = title.casefold()
        if key in seen:
            continue
        seen.add(key)
        ordered.append(title)
    path.write_text("\n".join(ordered) + ("\n" if ordered else ""), encoding="utf-8")
    print(f"{path.name}: {len(ordered)} titles", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--knowledge", action="store_true", help="Write only the five knowledge lists")
    parser.add_argument("--zim", type=Path, default=DEFAULT_ZIM)
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if args.knowledge:
        write_knowledge(args.zim)
        return
    important: list[str] = []
    for page in VITAL_PAGES:
        found = page_links(page)
        print(f"  {page}: {len(found)}", flush=True)
        important.extend(found)
    write_list(OUT / "important.txt", important)
    important_keys = {title.casefold() for title in important}

    def extra(categories: list[str]) -> list[str]:
        titles: list[str] = []
        for name in categories:
            found = category_members(name, CATEGORY_CAP)
            print(f"  Category:{name}: {len(found)}", flush=True)
            for title in found:
                if title.casefold() not in important_keys:
                    titles.append(title)
        return titles

    print("Survival categories", flush=True)
    write_list(OUT / "survival.txt", extra(SURVIVAL_CATEGORIES))
    print("Fun categories", flush=True)
    write_list(OUT / "fun.txt", extra(FUN_CATEGORIES))
    print("Knowledge categories", flush=True)
    write_knowledge(args.zim)


if __name__ == "__main__":
    main()
