"""Verify and resolve the published JSON history of Broken Arrow unit data."""

import argparse
from datetime import date
import hashlib
import json
import math
from pathlib import Path
import re
import sys


ROOT = Path(__file__).resolve().parent / "versions"
INDEX = ROOT / "index.json"


def version_key(value):
    if not re.fullmatch(r"[0-9]{1,5}(?:\.[0-9]{1,5}){2,3}", value):
        raise ValueError(f"Invalid version {value!r}")
    return tuple(map(int, value.split(".")))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_bytes())


def digest(path):
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def table(folder, name):
    data = read(folder / "tables" / f"{name}.json")
    rows = {row["Id"]: row for row in data}
    require(len(rows) == len(data), f"{folder.name}/{name} contains duplicate IDs")
    return rows


def snapshot(folder):
    if not (folder / "manifest.json").exists():
        require(not (folder / "tables").exists(), f"Missing manifest in {folder}")
        return []
    manifest = read(folder / "manifest.json")
    counts = manifest["row_counts"]
    require(manifest["game_version"] == folder.name, f"{folder} version mismatch")
    require(manifest["tables"] == len(counts) and manifest["total_rows"] == sum(counts.values()),
            f"Incorrect manifest totals in {folder}")
    require(re.fullmatch("[a-f0-9]{64}", manifest["source_sha256"]), f"Missing source in {folder}")
    require(set(counts) == {p.stem for p in (folder / "tables").glob("*.json")}, f"{folder} tables")
    tables = {name: table(folder, name) for name in counts}
    for name, rows in tables.items():
        require(len(rows) == counts[name], f"{folder.name}/{name} row count mismatch")
    for row in tables["Modifications"].values():
        require(row["UnitId"] in tables["Units"], f"Unknown option chassis in {folder}")
    for row in tables["Options"].values():
        require(row["ModificationId"] in tables["Modifications"], f"Unknown option slot in {folder}")
    for name, fields in (("Units", ["Cost"]), ("Options", ["Cost"]),
                         ("Ammunitions", ["SupplyCost", "ResupplyTime"])):
        for row in tables[name].values():
            require(all(math.isfinite(row[f]) and row[f] >= 0 for f in fields),
                    f"Invalid {name} values in {folder}")
    return sorted(tables)


def observations(folder):
    path = folder / "observed-loadouts.json"
    if not path.exists():
        return 0
    doc = read(path)
    require(set(doc) == {"version", "source", "matches", "loadouts"}
            and doc["version"] == folder.name and doc["matches"] > 0
            and doc["source"] == "Official replay UnitInfos", f"{path} metadata")
    seen = set()
    for row in doc["loadouts"]:
        require(set(row) == {"UnitId", "Options", "Cost"}
                and all(type(n) is int and n >= 0 for n in [row["UnitId"], row["Cost"], *row["Options"]]),
                f"Unexpected observation in {path}")
        key = row["UnitId"], tuple(sorted(row["Options"]))
        require(key not in seen, f"Conflicting or duplicate observation {key} in {path}")
        seen.add(key)
    return len(seen)


def apply_changes(rows, changes, name):
    for change in changes:
        if change["table"] != name:
            continue
        for row_id in change["ids"]:
            field = change["field"]
            require(rows[row_id][field] == change["before"], f"{name}/{row_id}/{field} mismatch")
            rows[row_id][field] = change["after"]


def verify_changes(folder, release):
    doc = read(folder / "changes.json")
    version = doc["basis"]
    require(doc["source"] == release["steam"] and version_key(version) < version_key(folder.name),
            f"Invalid change provenance in {folder}")
    for name in {change["table"] for change in doc["changes"]}:
        require(name.isalpha(), f"Invalid table name {name}")
        rows = table(ROOT / version, name)
        apply_changes(rows, doc["changes"], name)
        if (folder / "manifest.json").exists():
            target = table(folder, name)
            for change in doc["changes"]:
                if change["table"] == name:
                    for key in change["ids"]:
                        require(target[key][change["field"]] == change["after"],
                                f"{folder.name}/{name}/{key} update not confirmed")


def build():
    entries = []
    for folder in sorted((d for d in ROOT.iterdir() if d.is_dir()), key=lambda d: version_key(d.name)):
        release = read(folder / "release.json")
        date.fromisoformat(release["releaseDate"])
        files = {path.relative_to(folder).as_posix(): digest(path) for path in sorted(folder.rglob("*.json"))}
        tables = snapshot(folder)
        count = observations(folder)
        if "changes.json" in files:
            verify_changes(folder, release)
        for name in ("catalog.json", "replay-tables.json"):
            if name in files:
                require(read(folder / name)["version"] == folder.name, f"{folder}/{name} version mismatch")
        kind = "snapshot" if tables else ("partial" if count or "catalog.json" in files else "notes")
        entries.append({"version": folder.name, "kind": kind, **release,
                        "tables": tables, "observations": count, "files": files})
    return {"schemaVersion": 1, "versions": entries}


def resolve(index, version, name):
    target = version_key(version)
    eligible = [e for e in index["versions"] if version_key(e["version"]) <= target]
    base = next((e for e in reversed(eligible) if name in e["tables"]), None)
    require(base, f"No earlier or exact data for {name} at {version}")
    source = base["version"]
    rows = table(ROOT / source, name)
    applied = []
    for item in eligible[eligible.index(base) + 1:]:
        if "changes.json" not in item["files"]:
            continue
        patch = read(ROOT / item["version"] / "changes.json")
        if not any(c["table"] == name for c in patch["changes"]):
            continue
        require(patch["basis"] == source, "Recheck the change set against the new base")
        apply_changes(rows, patch["changes"], name)
        applied.append(item["version"])
    return {"requested": version, "source": source, "fallback": source != version,
            "patches": applied, "table": name, "rows": list(rows.values())}


def price(index, version, unit, options):
    target = version_key(version)
    for entry in reversed(index["versions"]):
        key = entry["version"]
        if version_key(key) > target:
            continue
        folder = ROOT / key
        source = {"requested": version, "source": key, "fallback": key != version}
        if key == version and entry["observations"]:
            for row in read(folder / "observed-loadouts.json")["loadouts"]:
                if row["UnitId"] == unit and sorted(row["Options"]) == sorted(options):
                    return {**source, "kind": "observed", "cost": row["Cost"]}
        if "catalog.json" in entry["files"]:
            catalog = read(folder / "catalog.json")
            base = catalog["units"][str(unit)]["base_cost"]
            parts = [(v[0], v[1], v[3]) for v in (catalog["options"][str(i)] for i in options)]
        elif entry["kind"] == "snapshot":
            base = table(folder, "Units")[unit]["Cost"]
            slots = table(folder, "Modifications")
            choices = table(folder, "Options")
            parts = [(slots[slot]["UnitId"], slot, choices[i]["Cost"])
                     for i in options for slot in [choices[i]["ModificationId"]]]
        else:
            continue
        require(all(p[0] == unit for p in parts), "Option belongs to another unit")
        require(len(set(p[1] for p in parts)) == len(parts), "Duplicate slot")
        return {**source, "kind": "reference", "cost": base + sum(p[2] for p in parts)}
    raise ValueError(f"No compatible price data for {version}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("index", help="Rebuild the version index after reviewing new JSON exports")
    sub.add_parser("check", help="Check table references, versions, changes, observations and digests")
    get = sub.add_parser("resolve", help="Read a versioned table with explicit source and fallback")
    get.add_argument("version")
    get.add_argument("table")
    query = sub.add_parser("price", help="Look up a replay loadout or compute a reference price")
    query.add_argument("version")
    query.add_argument("unit", type=int)
    query.add_argument("options", type=int, nargs="*")
    args = parser.parse_args()
    index = build()
    if args.action == "index":
        INDEX.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    else:
        require(index == read(INDEX), "Version index does not match the data")
        if args.action == "price":
            print(json.dumps(price(index, args.version, args.unit, args.options)))
            return
        if args.action == "resolve":
            print(json.dumps(resolve(index, args.version, args.table)))
            return
    print(f"Validated {len(index['versions'])} versions")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError) as error:
        sys.exit(str(error))
