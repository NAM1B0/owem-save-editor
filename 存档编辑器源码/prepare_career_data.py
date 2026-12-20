"""Prepare offline data from six newly created game saves and the public world roster.

The fixture directory contains fresh-{cn,kr,jp,pac,na,emea}.json (a JSON
summary/state pair or a single-record database export), world-data.txt
(data/world.json.js) and bonds-data.txt (story/bonds.json.js).
No session or cloud data is used.

The six regional templates use the original opening snapshots (57118bfc). Validated against v0.14.72 (55c95634).
https://www.bilibili.com/toy/lp3mYlLgix06CRkk
The public roster credits Liquipedia Overwatch (CC BY-SA 3.0 for text).
We retain display handles, overseas pricing and domestic roster eligibility.
Each region uses its own fresh teams, players, staff, fixtures and mail. No personal save is distributed.
"""
import argparse
import gzip
import json
from pathlib import Path

ASSETS = Path(__file__).resolve().parent / "assets"
REGIONS = ("cn", "kr", "jp", "pac", "na", "emea")
# These players still appear in pre-update saves before the game sets lastDeal.
# Keep historical lookups separate from the six playable rosters.
LAST_DEAL = (
    "lp-119868", "lp-117868", "rs-19caxj0", "lp-120731", "lp-124018",
    "lp-128229", "lp-120375", "lp-129125", "lp-122568", "lp-131087", "lp-106602",
)


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


DOMESTIC = {"china", "cn", "taiwan", "tw", "hong kong", "hk", "macau", "mo"}


def overseas_players(world, players):
    countries = {row["id"]: (row.get("country") or "").strip().casefold()
                 for row in world["players"]}
    return [pid for pid in players if countries[pid] and countries[pid] not in DOMESTIC]


def domestic_players(world):
    # The import quota falls back to original region when nationality is missing.
    # The pricing rule above does not use that fallback.
    regions = {team["id"]: team["region"] for team in world["teams"]}
    result = []
    for player in world["players"] + world.get("owl", []):
        country = (player.get("country") or "").strip().casefold()
        region = regions.get(player["team"]) if player.get("team") else player.get("region")
        if country in DOMESTIC or (not country and region == "cn"):
            result.append(player["id"])
    return result


def relationships(directory, world):
    wrapped = (directory / "bonds-data.txt").read_text(encoding="utf-8").strip()
    prefix = '__owemData("story/bonds.json",'
    if not wrapped.startswith(prefix) or not wrapped.endswith(");"):
        raise ValueError("Unexpected bonds format")
    bonds = json.loads(wrapped[len(prefix):-2])
    ids = bonds["ids"]
    def pair(a, b):
        return "|".join(sorted((a, b)))
    scores = {}
    reunions = {}
    for a, b, count, *national in bonds["mates"]:
        key = pair(ids[a], ids[b])
        entry = scores.setdefault(key, [0, 0])
        entry[0] = max(entry[0], 40 if count >= 6 else 20 if count >= 3 else 0)
        if any(national):
            entry[1] = 10
        # Coaching affects the relationship score but cannot qualify a pair
        # for a reunion. Keep the actual teammate criteria separately.
        events = [kind for kind, applies in (("duo", entry[0] >= 40), ("mate", entry[0] >= 20),
                                            ("flag", entry[1])) if applies]
        if events:
            reunions[key] = events
    for a, b, count in bonds["coached"]:
        entry = scores.setdefault(pair(ids[a], ids[b]), [0, 0])
        entry[0] = max(entry[0], 25 if count >= 3 else 15 if count else 0)
    return {
        "reunions": reunions,
        "former": bonds["former"],
        "history": {key: min(45, v + n) for key, (v, n) in scores.items() if v or n},
        "blocked": [pair(a, b) for a, b in bonds["blocked"]],
        "person": {p["id"]: p["owl"]["person"] for p in world["owl"]},
        "seasons": {i: [f"{y}|{club}" for y, clubs in p["teams"].items() for club in clubs]
                    for i, p in world["owlPeople"].items()},
    }


def country_groups(world):
    # The three-country achievement counts distinct in-game labels. Unlike the
    # import quota, it ignores missing countries and never infers from a team.
    aliases = {"cn": "china", "tw": "taiwan", "hk": "hong kong", "mo": "macau",
               "kr": "south korea", "korea": "south korea", "jp": "japan",
               "au": "australia", "us": "united states", "usa": "united states", "th": "thailand"}
    # v0.14.72 still applies these country corrections after loading the base roster.
    overrides = {"rs-1i1ein7": "china", "rs-1i95ryq": "china"}
    groups = {}
    for p in world["players"] + world.get("owl", []):
        country = (p.get("country") or overrides.get(p["id"], "")).strip().casefold()
        if country:
            groups[p["id"]] = aliases.get(country, country)
    return groups


def lookup_data(world):
    teams = {t["id"]:t["region"] for t in world["teams"]}
    return {
        "staff": {p["id"]:{k:p[k] for k in ("handle","rating","salary","off") if k in p}
                  for p in world["staff"] if p.get("role") in ("coach","analyst")},
        "regions": {p["id"]:teams.get(p.get("team")) or p.get("region") for p in world["players"]+world["owl"]},
        "countries": country_groups(world),
        "service": [p["id"] for p in world["players"] if p.get("country") in ("kr", "Korea", "South Korea")
                    and p["id"] != "lp-112342" and not p.get("off")],
        "open": [p["id"] for p in world["players"] if p.get("openSigning")],
        "owl": {p["id"]:p["handle"] for p in world["owl"]},
    }


def prepare(directory):
    wrapped = (directory / "world-data.txt").read_text(encoding="utf-8").strip()
    prefix = '__owemData("data/world.json",'
    if not wrapped.startswith(prefix) or not wrapped.endswith(");"):
        raise ValueError("Unexpected public world-data format")
    world = json.loads(wrapped[len(prefix):-2])
    names = {row["id"]: row["handle"] for row in world["players"]}
    regions = {}
    base = None
    for region in REGIONS:
        save = json.loads((directory / f"fresh-{region}.json").read_bytes())
        if "saves" in save:
            save, = save["saves"]
        state = save["state"]
        team = state["teams"]["club"]
        if (team["region"] != region or state["week"] != 1 or state["history"]
                or state["negotiations"] or state["trophies"] or any(state["counters"].values())
                or any(p["teamId"] == "club" for p in state["players"].values())
                or any(match["winner"] or match["maps"] for match in state["series"].values())):
            raise ValueError(f"Not a fresh {region} save")
        if not base:
            base = save
        if state["players"].keys() != base["state"]["players"].keys():
            raise ValueError(f"Player IDs differ for {region}")
        opening = {key: state.pop(key) for key in ("inbox", "events", "series")}
        for message in opening["inbox"]:
            for key in ("title", "body"):
                message[key] = message[key].replace(team["name"], "{club}")
        if region != REGIONS[0]:
            for key in ("players", "staff", "teams"):
                opening[key] = state[key]
        regions[region] = opening

    active = base["state"]["players"]
    former = [pid for pid in LAST_DEAL if pid not in active]
    roster = {key: names[key] for key in (*active, *former)}
    if not all(roster.values()):
        raise ValueError("Every career player needs a display name")
    data = {"info": lookup_data(world), "base": base, "regions": regions,
            "relations": relationships(directory, world),
            "overseasPlayers": overseas_players(world, active),
            "lastDealPlayers": former,
            "formerOverseas": overseas_players(world, former),
            "domesticPlayers": domestic_players(world)}
    (ASSETS / "career-opening.json.gz").write_bytes(gzip.compress(compact(data), mtime=0))
    (ASSETS / "player-handles.json").write_bytes(compact(roster))
    print(f"{len(regions)} regions, {len(active)} active players, {len(former)} historical handles")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    prepare(parser.parse_args().directory)
