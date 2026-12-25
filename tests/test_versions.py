import hashlib
import json
import sys
import unittest
from itertools import pairwise
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
ROOT = PROJECT / "raw" / "versions"
sys.path.insert(0, str(PROJECT / "tools"))
from table_schema import FIELD_TO_TABLE
from validate_database import REFERENCES, validate


def read(path):
    return json.loads(path.read_bytes())


class VersionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index = read(ROOT / "index.json")
        cls.data = {v: read(ROOT / path) for v, path in cls.index["lookups"].items()}

    def test_sources_and_digests(self):
        versions = [entry["version"] for entry in self.index["versions"]]
        folders = {p.name for p in ROOT.iterdir() if p.is_dir()}
        self.assertTrue(set(versions) <= folders)
        for version in folders.difference(versions):
            folder = ROOT / version
            validate(folder)
            self.assertEqual(read(folder / "manifest.json")["game_version"], version)
            hashes = {p.relative_to(folder).as_posix(): hashlib.sha256(
                p.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
                for p in folder.rglob("*") if p.is_file() and p != folder / "hashes.json"}
            self.assertEqual(hashes, read(folder / "hashes.json"))
        self.assertEqual(versions, list(self.data))
        order = [(e["releaseDate"], e["steamBuildId"]) for e in self.index["versions"]]
        self.assertEqual(order, sorted(order))
        self.assertEqual(len(self.index["builds"]), len(versions))
        self.assertEqual(self.index["builds"], {str(e["steamBuildId"]): e["version"] for e in self.index["versions"]})
        self.assertEqual(self.index["latest"], self.index["channels"]["public"][-1])
        for channel in ("public", "openbeta"):
            self.assertEqual(self.index["channels"][channel],
                             [e["version"] for e in self.index["versions"] if e["channel"] == channel])
        for alias, version in self.index["aliases"].items():
            self.assertIn(version, self.data)
            self.assertNotIn(alias, self.data)
        balance = self.index["balance"]
        self.assertEqual(hashlib.sha256((ROOT / balance["path"]).read_bytes()).hexdigest(), balance["sha256"])
        for entry in self.index["versions"]:
            version = entry["version"]
            folder = ROOT / version
            self.assertEqual(self.index["lookups"][version], f"{version}/lookup.json")
            self.assertEqual(self.data[version]["version"], version)
            self.assertEqual(self.data[version]["kind"], entry["kind"])
            for key, value in read(folder / "release.json").items():
                self.assertEqual(entry[key], value)
            files = {p.relative_to(folder).as_posix(): hashlib.sha256(
                p.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
                for p in folder.rglob("*") if p.is_file()}
            self.assertEqual(files, entry["files"])
            self.assertTrue(all(name.endswith(".json") for name in files))
            self.assertEqual(sorted(p.stem for p in (folder / "tables").glob("*.json")), entry["tables"])
            if entry["kind"] in ("snapshot", "profile"):
                if version not in ("1.0.7.p", "1.0.8.rc2"):
                    validate(folder)
                self.assertEqual(read(folder / "manifest.json")["game_version"], version)
            if (folder / "localization").exists():
                self.assertEqual(read(folder / "localization/chi.json").keys(),
                                 read(folder / "localization/eng.json").keys())

    def test_launch_snapshot_references(self):
        for version in ("1.0.7.p", "1.0.8.rc2"):
            folder = ROOT / version
            manifest = read(folder / "manifest.json")
            tables = {name: read(folder / "tables" / f"{name}.json") for name in FIELD_TO_TABLE.values()}
            ids = {name: {row["Id"] for row in rows} for name, rows in tables.items()}
            counts = {name: len(rows) for name, rows in tables.items()}
            self.assertEqual(counts, {name: len(keys) for name, keys in ids.items()})
            self.assertEqual(counts, manifest["row_counts"])
            self.assertEqual(sum(counts.values()), manifest["total_rows"])
            unresolved = {}
            for name, fields in REFERENCES.items():
                for field, target in fields.items():
                    bad = {str(row["Id"]): row[field] for row in tables[name]
                           if (row[field] or 0) > 0 and row[field] not in ids[target]}
                    if bad:
                        unresolved[f"{name}.{field}"] = {"target": target, "byId": bad}
            self.assertEqual(unresolved, read(folder / "evidence.json")["unresolvedReferences"])
            self.assertEqual({key: len(group["byId"]) for key, group in unresolved.items()}, {
                "Options.ModificationId": 228, "Options.ReplaceUnitId": 8,
                "TransportAvailabilities.SpecializationAvailabilityId": 312,
            })
            options = self.data[version]["options"]
            self.assertEqual({str(row["Id"]) for row in tables["Options"]}, options.keys())
            self.assertEqual({k for k, row in options.items() if row["UnitId"] is None},
                             {str(r["Id"]) for r in tables["Options"] if r["ModificationId"] not in ids["Modifications"]})

    def test_provenance_and_timeline(self):
        balance = read(ROOT / self.index["balance"]["path"])
        self.assertEqual(balance["evidenceLevels"], self.index["evidenceLevels"])
        self.assertEqual(self.index["evidenceLevels"], {"A": "releaseSnapshot", "B": "clientCompatibilityProfile"})
        self.assertEqual(list(balance["timeline"]), list(self.data))
        self.assertEqual(balance["m72a10ByUnit"].keys(), self.data.keys())
        self.assertEqual(set(balance["releaseNotes"]), {
            e["releaseDate"] for e in self.index["versions"] if e["channel"] == "public"
        })
        for channel, key in (("public", "snapshots"), ("openbeta", "testSnapshots")):
            self.assertEqual(balance[key], [v for v in self.index["channels"][channel]
                                            if self.data[v]["kind"] == "snapshot"])
        previous = {}
        for entry in self.index["versions"]:
            version = entry["version"]
            sources = self.data[version]["sources"]
            evidence = read(ROOT / version / "evidence.json")
            level = evidence["level"]
            self.assertEqual(evidence["version"], version)
            self.assertEqual(evidence["steamBuild"]["buildId"], entry["steamBuildId"])
            self.assertEqual(evidence["releaseNotes"], entry["steam"])
            self.assertEqual(evidence["method"], self.index["evidenceLevels"][level])
            self.assertEqual(sources["evidence"], entry["evidence"])
            self.assertEqual(sources["evidence"]["level"], level)
            point = balance["timeline"][version]
            self.assertEqual(point["evidence"], entry["evidence"])
            self.assertEqual(point["channel"], entry["channel"])
            series = entry.get("testSeries", entry["channel"])
            prior = previous.get(series)
            self.assertEqual(point.get("previous"), prior)
            if prior is None:
                self.assertNotIn("lookupDifferenceCounts", point)
            else:
                for name, counts in point["lookupDifferenceCounts"].items():
                    table, field = name.split(".")
                    before = self.data[prior][table]
                    after = self.data[version][table]
                    pairs = [(before[i][field], after[i][field]) for i in before.keys() & after.keys()
                             if before[i][field] is not None and after[i][field] is not None]
                    self.assertEqual(counts, {"matched": len(pairs), "increased": sum(a < b for a, b in pairs),
                                              "decreased": sum(a > b for a, b in pairs)}, (version, name))
            previous[series] = version
            self.assertEqual(entry["kind"], {"A": "snapshot", "B": "profile"}[level])
            for domain in ("catalog", "equipment"):
                source = sources[domain]
                self.assertEqual(source["version"], version)
                self.assertFalse(source["fallback"])
            if level == "B":
                manifest = read(ROOT / version / "manifest.json")
                self.assertEqual(manifest["profile"], f"ConfigProfile_{version}")
                self.assertEqual(manifest["client_version"], evidence["clientVersion"])
                self.assertEqual(self.index["builds"][str(manifest["steam_build_id"])], evidence["clientVersion"])
            if "changes.json" in entry["files"]:
                changes = read(ROOT / version / "changes.json")
                self.assertEqual(changes["source"], entry["steam"])
                self.assertEqual(sources["equipment"]["patches"], {})
                for change in changes["changes"]:
                    table = change["table"].lower()
                    for key in map(str, change["ids"]):
                        self.assertEqual(self.data[changes["basis"]][table][key][change["field"]], change["before"])
                        self.assertEqual(self.data[version][table][key][change["field"]], change["after"])
        self.assertEqual(self.data["1.2.0"]["units"]["229"]["Cost"], 80)
        self.assertEqual(self.data["1.2.0.1"]["units"]["229"]["Cost"], 60)
        self.assertNotIn("3341", self.data["1.2.0"]["options"])
        self.assertNotIn("710", self.data["1.2.1"]["units"])
        self.assertIn("710", self.data["1.2.2"]["units"])
        self.assertNotIn("760", self.data["1.5.0"]["units"])
        self.assertIn("760", self.data["1.5.0.1"]["units"])
        self.assertEqual(self.data["1.5.0.1"]["sources"]["equipment"]["version"], "1.5.0.1")
        self.assertEqual(self.data["1.5.0.1"]["ammunitions"]["995"]["SupplyCost"], 500)

    def test_historical_releases_match_steam_builds(self):
        balance = read(ROOT / self.index["balance"]["path"])
        snapshots = balance["snapshots"]
        self.assertEqual(balance["adjacentComparisons"], [f"{a}..{b}" for a, b in pairwise(snapshots)])
        endpoints = {".".join(v.split(".")[:2]): v for v in snapshots}
        self.assertEqual(balance["seriesEndpoints"], endpoints)
        self.assertEqual(balance["majorComparisons"], [f"{a}..{b}" for a, b in pairwise(endpoints.values())])
        for name in balance["majorComparisons"] + balance["adjacentComparisons"] + balance["additionalComparisons"] + balance["testComparisons"]:
            comparison = balance["comparisons"][name]
            self.assertEqual(name, f"{comparison['from']}..{comparison['to']}")
            self.assertIn(comparison["from"], snapshots)
            self.assertIn(comparison["to"], balance["testSnapshots"] if name in balance["testComparisons"] else snapshots)
        versions = self.index["channels"]["public"]
        history = versions[versions.index("1.1.0.2"):versions.index("1.5.0.2") + 1]
        self.assertEqual(len(history), 19)
        self.assertTrue(set(history).issubset(snapshots))
        for version in snapshots + balance["testSnapshots"]:
            folder = ROOT / version
            evidence = read(folder / "evidence.json")
            self.assertEqual(evidence["level"], "A")
            timeline = balance["timeline"][version]
            for table in ("units", "options", "ammunitions"):
                self.assertEqual(timeline[table], len(self.data[version][table]))
            verification = evidence["steamVerification"]
            self.assertEqual(verification["version"], version)
            self.assertEqual(verification["playerSettings"]["version"], version)
            self.assertTrue(verification["verifiedChunks"])
            manifest = read(folder / "manifest.json")
            self.assertEqual(manifest["tables"], 24)
            self.assertEqual(verification["unityVersion"], manifest["unity_version"])
            if "steam_manifest_id" in manifest:
                self.assertEqual(manifest["steam_manifest_id"], evidence["steamBuild"]["manifestId"])
                self.assertEqual(manifest["steam_build_id"], evidence["steamBuild"]["buildId"])
                self.assertEqual(manifest["source_object_sha256"], verification["objectSha256"])
                self.assertEqual(manifest["source_sha256"], verification["exportSha256"])
                if version in ("1.0.7.p", "1.0.8.rc2"):
                    self.assertEqual(set(verification["localizationAssets"]), {"keys", "eng", "chi"})
                    self.assertEqual(manifest["localization_assets"], verification["localizationAssets"])
                else:
                    self.assertEqual(manifest["localization_bundle_sha256"], verification["localizationSha256"])
            for lang in ("eng", "chi"):
                self.assertEqual(len(read(folder / "localization" / f"{lang}.json")), verification["localizationKeys"])
            for domain in ("catalog", "equipment", "labels"):
                source = self.data[version]["sources"][domain]
                self.assertEqual((source["version"], source["level"], source["fallback"]), (version, "A", False))
        self.assertEqual(self.data["1.1.1"]["units"]["453"]["Cost"], 145)
        self.assertEqual(self.data["1.2.0"]["units"]["227"]["Cost"], 325)
        self.assertEqual(self.data["1.2.0.1"]["units"]["227"]["Cost"], 300)

    def test_public_and_openbeta_builds_are_distinct(self):
        for build, version in (("18917578", "1.0.7.p"), ("19180043", "1.0.8.rc2"), ("27097349", "1.2.2.1.3.PTEVLD3")):
            self.assertEqual(self.index["builds"][build], version)
            self.assertEqual(self.data[version]["kind"], "snapshot")
        self.assertEqual(self.data["1.2.2.1.3.PTEVLD3"]["ammunitions"]["15"]["SupplyCost"], 660)
        self.assertEqual(self.data["1.2.2.1"]["ammunitions"]["15"]["SupplyCost"], 165)
        self.assertEqual(self.data["1.2.1"]["ammunitions"]["215"]["ResupplyTime"], 18)
        self.assertNotIn("503", self.data["1.0.8.rc2"]["units"])
        self.assertIn("503", self.data["1.1.0.2"]["units"])
        self.assertEqual(self.data["1.0.8.rc2"]["units"]["383"]["InfantrySlots"], 6)
        self.assertEqual(self.data["1.1.0.2"]["units"]["383"]["InfantrySlots"], 7)

    def test_loadout_history_matches_each_release(self):
        for option, case in read(ROOT / self.index["balance"]["path"])["loadoutsByWeaponOption"].items():
            self.assertEqual(case["byVersion"].keys(), self.data.keys())
            for version, row in case["byVersion"].items():
                data = self.data[version]
                unit = data["units"][str(case["unitId"])]
                parts = [data["options"][str(i)] for i in case["optionIds"]]
                self.assertEqual(row["evidenceLevel"], data["sources"]["evidence"]["level"])
                self.assertEqual(row["referenceCost"], unit["Cost"] + sum(p["Cost"] for p in parts))
                self.assertEqual(data["options"][option]["WeaponIds"], [row["weaponId"]])
                ammo, = unit["WeaponAmmunitions"][str(row["weaponId"])]
                for key in ("AmmunitionId", "Quantity", "SupplyCost", "ResupplyTime", "FullSupplyCost"):
                    self.assertEqual(ammo[key], row[key[0].lower() + key[1:]])

    def test_icon_catalogs_match_steam_builds_and_table_references(self):
        link = self.index["icons"]
        path = (ROOT / link["path"]).resolve()
        self.assertEqual(path, ROOT.parent / "icons" / "index.json")
        self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), link["sha256"])
        icons = read(path)
        for key in ("builds", "channels", "aliases", "latest"):
            self.assertEqual(icons[key], self.index[key])
        self.assertEqual(list(icons["lookups"]), list(self.data))
        self.assertEqual([e["version"] for e in icons["versions"]], list(self.data))
        fields = {
            "Units": ("ThumbnailFileName", "PortraitFileName"),
            "Options": ("OptionPicture", "ThumbnailOverride", "PortraitOverride"),
            "Modifications": ("ThumbnailFileName",),
            "Weapons": ("HUDIcon",),
            "Ammunitions": ("HUDIcon",),
            "Countries": ("FlagFileName",),
            "Specializations": ("Icon",),
        }
        files = set()
        for entry in icons["versions"]:
            version = entry["version"]
            self.assertEqual(icons["lookups"][version], entry["path"])
            catalog = path.parent / entry["path"]
            self.assertEqual(hashlib.sha256(catalog.read_bytes()).hexdigest(), entry["sha256"])
            data = read(catalog)
            steam = read(ROOT / version / "evidence.json")["steamBuild"]
            self.assertEqual(data["version"], version)
            self.assertEqual(data["channel"], entry["channel"])
            self.assertIn(version, icons["channels"][data["channel"]])
            self.assertEqual(entry["steamBuildId"], steam["buildId"])
            self.assertEqual(entry["steamManifestId"], steam["manifestId"])
            self.assertEqual(data["steamBuildId"], steam["buildId"])
            self.assertEqual(data["steamManifestId"], steam["manifestId"])
            self.assertEqual(data["steamDepotId"], steam["depotId"])
            self.assertEqual(data["counts"], entry["counts"])
            self.assertEqual(data["counts"]["assets"], len(data["assets"]))
            missing = {(r["table"], str(r["id"]), r["field"]): r["value"] for r in data["unresolved"]}
            self.assertEqual(missing, {("Weapons", "290", "HUDIcon"): "FLOKS"} if version == "1.1.1" else {})
            references = 0
            for table, names in fields.items():
                section = data["byId"][table[0].lower() + table[1:]]
                rows = read(ROOT / version / "tables" / f"{table}.json")
                expected = {(str(r["Id"]), key): r[key] for r in rows for key in names if r.get(key)}
                actual = {(i, k) for i, row in section.items() for k in row}
                absent = {(i, k) for t, i, k in missing if t == table}
                self.assertEqual(actual, expected.keys() - absent)
                for i, key in absent:
                    self.assertEqual(expected[i, key], missing[table, i, key])
                references += len(expected)
                for i, key in actual:
                    self.assertTrue(section[i][key])
                    reference = expected[i, key].replace("\\", "/").strip().casefold()
                    base = reference.rsplit("/", 1)[-1]
                    for asset_key in section[i][key]:
                        asset = data["assets"][asset_key]
                        name = asset["name"].casefold()
                        if key in ("PortraitFileName", "PortraitOverride"):
                            self.assertIn(name, (base, base + "_basic", base + "_hover"))
                        else:
                            self.assertEqual(name, base)
                        if reference.startswith("outline/"):
                            self.assertEqual(asset["variant"], "outline")
                        if key == "OptionPicture" and "/" in reference:
                            self.assertEqual(asset["category"], reference.split("/")[0])
            self.assertEqual(data["counts"]["references"], references)
            self.assertEqual(data["counts"]["matched"], references - len(missing))
            for asset in data["assets"].values():
                self.assertIn(asset["source"], data["sources"])
                files.add(asset["file"])
                if "original" in asset:
                    files.add(asset["original"])
        for ext, count in icons["counts"].items():
            saved = {p.relative_to(path.parent).as_posix() for p in (path.parent / ext).rglob(f"*.{ext}")}
            self.assertEqual(len(saved), count)
            self.assertEqual(saved, {f for f in files if f.endswith("." + ext)})
        for name in files:
            file = path.parent / name
            self.assertEqual(hashlib.sha256(file.read_bytes()).hexdigest(), file.stem)

    def test_recorded_loadouts_match_only_their_version(self):
        for entry in self.index["versions"]:
            version = entry["version"]
            data = self.data[version]
            path = ROOT / version / "observed-loadouts.json"
            expected = {}
            if path.exists():
                doc = read(path)
                self.assertEqual(doc["version"], version)
                self.assertEqual(doc["source"], "Official replay UnitInfos")
                self.assertEqual(len(doc["loadouts"]), entry["observations"])
                for row in doc["loadouts"]:
                    key = str(row["UnitId"])
                    signature = ",".join(map(str, sorted(row["Options"])))
                    records = expected.setdefault(key, {})
                    self.assertNotIn(signature, records)
                    records[signature] = row["Cost"]
                    parts = [data["options"][str(i)] for i in row["Options"]]
                    self.assertTrue(all(p["UnitId"] == row["UnitId"] for p in parts))
                    self.assertEqual(len({p["ModificationId"] for p in parts}), len(parts))
                    self.assertEqual(data["units"][key]["Cost"] + sum(p["Cost"] for p in parts), row["Cost"])
            self.assertEqual(data["observedLoadouts"], expected)

    def test_ammunition_rows_keep_quantities_and_distinct_bindings(self):
        for version, data in self.data.items():
            for member in data["squadMembers"].values():
                for field in ("PrimaryWeaponId", "SpecialWeaponId"):
                    if member[field]:
                        self.assertIn(str(member[field]), data["weapons"])
            expected = read(ROOT / version / "tables" / "WeaponAmmunitions.json")
            actual = []
            for unit_id, unit in data["units"].items():
                for weapon_id, rows in (unit["WeaponAmmunitions"] or {}).items():
                    self.assertIn(weapon_id, data["weapons"])
                    for row in rows:
                        ammo = data["ammunitions"][str(row["AmmunitionId"])]
                        for field in ("SupplyCost", "ResupplyTime", "HUDMultiplier"):
                            self.assertEqual(row[field], ammo[field])
                        self.assertAlmostEqual(row["FullSupplyCost"], row["Quantity"] * row["SupplyCost"])
                        actual.append({"UnitId": int(unit_id), "WeaponId": int(weapon_id),
                                       **{k: row[k] for k in ("Id", "Order", "Quantity", "AmmunitionId")}})
            self.assertCountEqual(actual, expected)
        for version, cost in (("1.2.2.1", 165), ("1.3.0", 660), ("1.5.0.2", 660)):
            data = self.data[version]
            self.assertEqual(data["options"]["110"]["WeaponIds"], [10])
            ammo = data["units"]["11"]["WeaponAmmunitions"]["10"][0]
            self.assertEqual((ammo["AmmunitionId"], ammo["SupplyCost"], ammo["ResupplyTime"]), (928, cost, 30))
