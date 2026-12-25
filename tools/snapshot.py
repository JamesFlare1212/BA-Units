import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import date
from pathlib import Path

from validate_database import validate

TOOLS = Path(__file__).resolve().parent
RAW = TOOLS.parent / "raw"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def extract(root, out):
    def run(tool, *args):
        subprocess.run([sys.executable, TOOLS / tool, *args], check=True)

    asset = root / "Assets/Resources/DataBaseCompiled.asset"
    run("extract_database.py", "--asset", asset, "--out", out)
    for lang in ("eng", "chi"):
        run("extract_localization.py", "--text-dir", root / "Assets/TextAsset",
            "--lang", lang, "--out", out / "localization")
    run("extract_manifest.py", "--root", root, "--out", out)
    validate(out, asset)


def archive(source, out, version):
    release = read(source / "release.json")
    evidence = read(source / "evidence.json")
    manifest = read(source / "manifest.json")
    build = evidence["steamBuild"]
    verification = evidence["steamVerification"]
    channel = release.get("channel", "public")
    declared = release.get("evidence")
    fields = {
        "steam_app_id": build["appId"], "steam_build_id": build["buildId"],
        "steam_manifest_id": build["manifestId"], "unity_version": verification["unityVersion"],
        "source_object_sha256": verification["objectSha256"],
        "localization_bundle_sha256": verification.get("localizationSha256"),
        "localization_keys": verification["localizationKeys"],
    }
    if (evidence["version"] != version or verification["version"] != version
            or verification["playerSettings"]["version"] != version
            or manifest["game_version"] != version or release.get("clientVersion", version) != version
            or (declared and (declared["level"] != evidence["level"] or declared["referenceVersion"] != version))
            or any(manifest[key] != value for key, value in fields.items() if key in manifest)
            or ("steam_manifest_id" in manifest and manifest["source_sha256"] != verification["exportSha256"])
            or evidence["level"] != "A" or build["buildId"] != release["steamBuildId"]
            or type(build["buildId"]) is not int or build["buildId"] <= 0
            or build["appId"] != 1604270 or build["depotId"] != 1604271
            or not re.fullmatch(r"\d+", build["manifestId"])
            or channel not in ("public", "openbeta")
            or (".pte" in version.lower() and channel != "openbeta")
            or date.fromisoformat(release["releaseDate"]).isoformat() != release["releaseDate"]
            or not verification["verifiedChunks"] or not verification["resource"]
            or not (verification.get("localizationAssets") or verification.get("localizationSha256"))):
        raise ValueError("Incomplete or inconsistent release evidence")
    if any(read(path)["steamBuildId"] == build["buildId"] for path in (RAW / "versions").glob("*/release.json")):
        raise ValueError("Steam build is already archived")
    paths = ["manifest.json", "release.json", "evidence.json", "localization/eng.json", "localization/chi.json"]
    paths.extend("tables/" + path.name for path in (source / "tables").glob("*.json"))
    observations = evidence.get("observedLoadouts")
    if (source / "observed-loadouts.json").is_file():
        replay = read(source / "observed-loadouts.json")
        if (replay["version"] != version or not isinstance(replay["loadouts"], list)
                or type(replay["matches"]) is not int or replay["matches"] <= 0
                or replay["source"] != "Official replay UnitInfos"
                or (observations and (observations["version"] != version
                    or observations["matches"] != replay["matches"]
                    or observations["count"] != len(replay["loadouts"])))):
            raise ValueError("Replay evidence mismatch")
        paths.append("observed-loadouts.json")
    elif observations and observations["count"]:
        raise ValueError("Missing observed loadouts")
    hashes = {}
    for name in sorted(paths):
        target = out / name
        target.parent.mkdir(exist_ok=True)
        shutil.copyfile(source / name, target)
        hashes[name] = hashlib.sha256(target.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
    validate(out)
    keys = read(out / "localization/eng.json").keys()
    if len(keys) != verification["localizationKeys"] or keys != read(out / "localization/chi.json").keys():
        raise ValueError("Localization keys differ")
    (out / "hashes.json").write_text(json.dumps(hashes, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("extract").add_argument("--root", type=Path, default=Path("ExportedProject"))
    commands.add_parser("archive").add_argument("version")
    args = parser.parse_args()
    staging = RAW / "staging"
    staging.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=staging) as tmp:
        out = Path(tmp) / "snapshot"
        out.mkdir()
        if args.command == "extract":
            extract(args.root, out)
            version = read(out / "manifest.json")["game_version"]
            destination = staging
        else:
            version = args.version
            destination = RAW / "versions"
        if not isinstance(version, str) or not re.fullmatch(r"\d+\.\d+\.\d+[.\w-]*", version):
            raise ValueError("Invalid game version")
        target = destination / version
        if target.exists():
            raise FileExistsError(f"Snapshot already exists: {target}")
        if args.command == "archive":
            archive(staging / version, out, version)
        out.rename(target)
        print(f"Saved {target}")


if __name__ == "__main__":
    try:
        main()
    except (KeyError, OSError, TypeError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(f"ERROR: {error}")
