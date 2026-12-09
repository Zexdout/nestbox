#!/usr/bin/env python3
"""Download the article titles for the 15 GB Wikipedia selection.

Important knowledge is the Level 4 vital-article list. Survival and fun are
category members that are not already on that list. The subset script stops
at about 15 GB, so these lists are the priority order, not a promise that
every title fits.
"""

from __future__ import annotations

import json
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
    OUT.mkdir(parents=True, exist_ok=True)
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


if __name__ == "__main__":
    main()
