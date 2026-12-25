# Extraction — how the unit data is stored and decrypted

This documents the full reverse-engineering result so the pipeline can be
maintained without re-discovering it.

## Rebuilding the library

Run `pnpm install --frozen-lockfile` and `pnpm test` from the repository root.
The compiler reads the 24 tables, English and Chinese maps, release and evidence
records, manifest and optional replay observations for each build. The historical
index supplies aliases and input hashes. Later snapshots carry their own
`hashes.json`. Hashes use LF line endings. The archived lookup files are used in
regression tests only. The compiler uses [pinned icon names and model mappings](../raw/ba-icons.json)
and the [local asset index](../raw/icons/index.json). For builds with missing references,
it checks the verified asset catalog for that build before assigning HUD icons.
Generation requires no clock, credentials or remote resources.

## Adding a verified release

1. Install the [Python requirements](../requirements.txt) and identify the active
   database and languages for the build as described below. Use a clean AssetRipper
   export with the selected database at `Assets/Resources/DataBaseCompiled.asset`,
   language arrays in `Assets/TextAsset` and the original project settings.
2. Run `pnpm extract --root <ExportedProject>`. The validated result goes to
   `raw/staging/<version>/`. The version comes from the project settings.
   Individual tools still accept explicit output paths.
3. Supply [release.json](../raw/versions/1.5.0.2/release.json) and
   [evidence.json](../raw/versions/1.5.0.2/evidence.json) in that directory using
   the new build's verified sources. Include the release date, Steam build,
   branch, depot, manifest ID as a string, PlayerSettings version and resource
   verification records. Set `channel` to `openbeta` for PTE versions.
   Keep any `observed-loadouts.json` specific to this build and consistent with
   the observation counts in the evidence. Replay prices must be nonnegative
   integers and each choice must belong to a distinct slot on the given unit.
   The archive command checks the supplied evidence for consistency. It cannot
   establish authenticity or obtain Steam evidence on its own.
4. Run `pnpm archive <version>`, then `pnpm test:raw` and `pnpm test`.
   Extraction and archiving refuse to overwrite an existing version. Commit the
   resulting `raw/versions/<version>/` directory. The compiler discovers it
   without changes to historical lookups, balance reports or image catalogs.

## Versioned snapshots

The [1.5.0.2 manifest](../raw/versions/1.5.0.2/manifest.json) identifies the local Steam build and active ResourceManager entry. Use the startup version and the active `databasecompiled` resource when selecting a database. Bundled replay profiles can refer to other builds. Keep each build's tables and translations together under `raw/versions/<version>/`.

For a historical Steam build, match the depot manifest to the release and verify the version in Unity PlayerSettings. Resolve the active database through that build's ResourceManager. Some builds use `resources.assets`, others use `globalgamemanagers.assets`. Check the selected archive chunks and the full localization bundle against the depot manifest. Record their hashes and the resource location in [steamVerification](../raw/versions/1.2.0/evidence.json). The archive hash is supplied by the manifest. Only the ranges listed in `verifiedChunks` were checked locally.

In the Steam exports, `source_object_sha256` covers the serialized Unity object. `source_sha256` covers the field export passed to the database and manifest tools. It contains the 24 fields in `FIELD_TO_TABLE` order followed by `Level` when present, one `  field: value` line per field, encoded as UTF-8 with LF endings. Earlier upstream manifests retain their original YAML hashes. Compare their tables and language maps with the Steam export. The re-exported field digest is stored separately in `steamVerification.exportSha256`.

In 1.0.7.p and 1.0.8.rc2 the database has no trailing `Level`. Read the three `localizations/keys`, `localizations/eng` and `localizations/chi` TextAssets through ResourceManager. Their digests cover the text bytes. The strict database validator reports dangling references in both original builds. Keep the original rows and compare the complete list of unresolved references with the per-build evidence in the version tests.

Keep the `openbeta` branch distinct from `public`. The [December test snapshot](../raw/versions/1.2.2.1.3.PTEVLD3/evidence.json) uses the version from PlayerSettings. Only add a build to the index after verifying the database and language resources for that build. Keep incomplete builds out of the timeline and loadout history.

## Versioned icons

Match the icon catalog to the same Steam manifest as the tables. Verify whole bundles or the selected UnityFS chunks against the manifest. Early builds store portraits and HUD icons in ResourceManager. Later builds split them across the base and DLC bundles. Preserve original names, sprite atlas regions, transparency and size variants. Keep the Windows icon group and each embedded resolution. Resolve nonempty table references within the same build and record unresolved values explicitly.

Catalog paths are relative to [raw/icons/index.json](../raw/icons/index.json). Use the SHA-256 of the exported file bytes to share identical PNG and ICO files. Unity path IDs are local to the source asset file. Keep them as decimal strings.

## Upstream export, game 1.3.0

The startup log and the downloaded replay model both identify client 1.3.0.
UnityPlayer.dll reports 6000.3.24f1. AssetRipper 1.3.12 found five objects named
`DataBaseCompiled`. The `databasecompiled` entry in the ResourceManager of
`globalgamemanagers` points to path ID **54830** in `globalgamemanagers.assets`.
The companion `gameconfig` entry points to **54834**. These IDs apply to this build.

The selected export in `C:/Users/jinha/Desktop/Temp/ba-refresh-20261201/ExportedProject`
contains the database YAML, UTF-8 language arrays, UI textures and fonts.
The manifest hashes the exported YAML bytes. All 24 table fields decrypted and
the validator checked 16,829 rows, table joins and the combined database.

| Compared with 1.2.2.1 | New rows | Changed existing rows |
|---|---:|---:|
| Units | 2 | 0 |
| Weapons | 3 | 30 |
| Ammunitions | 1 | 44 |
| Options | 0 | 12 |

Both new units, ESTSOF Officer (718) and USMC Officer (719), have
`DisplayInArmory=false`. The updated tables include firing intervals, ammunition
supply costs and Su-25SM pylon options. For example, the guided 227 mm HE row's
`SupplyCost` changed from 165 to 660. Specialization and transport availability
rows are identical across these two builds.

The shipped `keys`, `eng` and `chi` TextAssets each have 5,571 entries. Against
the previous export, 60 keys entered the base arrays and 631 left, including
628 starting with `dlc_3_`. The published maps follow the current base arrays.
AssetRipper also reported errors for unrelated Unity objects. This selected
export does not depend on those objects.

Database extraction decrypts and validates every table before writing any
output. Missing fields, malformed tables, duplicate IDs or a decryption failure
return a nonzero exit code and preserve the previous dump. An existing
`database.json` is refreshed even when `--combined` is omitted. The manifest
tool imports the table order without importing the AES dependency.

Localization extraction rejects unequal array lengths and duplicate keys
instead of silently truncating/overwriting translations. A `null` translation
is preserved: it is a legitimate untranslated entry in this build.

After extracting the database, localization and manifest, validate the dump:

```sh
python tools/validate_database.py --out raw/staging --asset <export>/Assets/Resources/DataBaseCompiled.asset
python -m unittest discover -s tests -v
```

The validator checks all 24 tables, unique IDs, foreign keys, manifest counts,
the optional source hash and combined database. To refresh BA-ReCard and
BA-DeckEditor, copy the same table files, `eng.json`, `chi.json`, manifest and
any existing combined database; keep the web projects' JSON formatting. Then
run each project's asset extraction, `npm run verify` and `npm run build`.

## 1. Where the data lives

The entire unit database ships inside one Unity ScriptableObject:

```
ExportedProject/Assets/Resources/DataBaseCompiled.asset
```

Class: `BrokenArrow.Shared.Ecs.DataBaseCompiled` (a `ScriptableObject`). It has
**24 string fields**, each an encrypted JSON array for one relational table:

```
Units, AbilitiesJson, UnitAbilitiesJson, AmmunitionsJson, ArmorsJson,
MobilityJson, FlyPresetsJson, UnitPropulsionsJson, CountriesJson, TurretsJson,
TurretUnitsJson, WeaponsJson, TurretWeaponsJson, WeaponAmmunitionsJson,
SensorUnitsJson, SensorsJson, SquadMembersJson, SquadWeaponsJson,
ModificationsJson, OptionsJson, UnitArmorsJson,
SpecializationAvailabilitiesJson, SpecializationsJson, TransportAvailabilitiesJson
```

(There is also an `int Level` field — a content/version marker, value `2` in the
analysed build. It is not part of the data.)

The original authoring source is a SQLite database (`DataBaseSourceData` uses
`SQLite4Unity3d`), but the *shipped* form is the encrypted blobs above. No
plaintext DB or JSON is shipped, hence the decryption step.

## 2. The blob format

Each field is processed by `DataBaseCompiled.DeserializeCrypt<T>(string)`, which
is simply:

```
FromBase64String  ->  EncryptedFileManager.DecryptAllBytes  ->  UTF8.GetString  ->  JsonConvert.DeserializeObject<T>
```

`BrokenArrow.Core.Security.EncryptedFileManager` defines the byte layout. After
Base64-decoding, every blob is:

```
+----------------+------------------+-----------------------------------+
| marker (8 B)   | IV (16 B)        | AES-256-CBC ciphertext (PKCS7)    |
| "fhk3s0g3"     | random per blob  | PKCS7( UTF8( json ) )             |
+----------------+------------------+-----------------------------------+
```

- **Cipher:** AES-256-CBC, PKCS7 padding.
- **Key:** UTF-8 bytes of the literal `09234237536700238099172758697347`
  (32 ASCII chars → 32-byte / 256-bit key).
- **Marker:** ASCII `fhk3s0g3`, used to detect "is this encrypted".
- **IV:** the 16 bytes immediately after the marker (generated per blob at
  encrypt time, so it differs for every field).
- **Ciphertext length** is always a multiple of 16 (e.g. Units: 273664 B = 17104
  blocks), confirming CBC + block padding.

Decrypting gives a UTF-8 JSON array, e.g. `Countries`:

```json
[{"Id":1,"Name":"Russia","UIName":"Russia","FlagFileName":"rus flag",
  "MaxPoints":10000,"Hidden":false,"ContentMembership":-1}, ...]
```

## 3. Reproducing the decrypt (`tools/extract_database.py`)

The script:
1. Reads each `FieldName: <base64>` line out of the YAML asset (no YAML parser
   needed — each value is a single line).
2. For each: Base64-decode → check/strip the 8-byte marker → split IV(16) +
   ciphertext → AES-256-CBC decrypt → PKCS7-unpad → `json.loads`.
3. Writes `raw/staging/tables/<Table>.json` (+ optional combined `database.json`).

Key + marker are CLI options (`--key`, `--marker`) defaulting to the values
above, so a key rotation needs no code change.

## 4. How the key was recovered (and how to redo it)

The key/marker are **not** in the Unity assets — they are baked into native
code. Recovery used [Il2CppDumper](https://github.com/Perfare/Il2CppDumper):

1. `Il2CppDumper.exe GameAssembly.dll il2cpp_data/Metadata/global-metadata.dat out/`
   → produces `dump.cs` (RVAs), `script.json` (address→name, address→string),
   and dummy DLLs. Metadata/IL2CPP version = **31**.
2. In `dump.cs`, `DeserializeCrypt<object>` (RVA `0x1151320`) tail-calls
   `Convert.FromBase64String`, `EncryptedFileManager.DecryptAllBytes`,
   `Encoding.UTF8`, `JsonConvert.DeserializeObject<object>` — that established
   the pipeline.
3. `EncryptedFileManager..cctor` (RVA `0x768230`) builds the key/marker via
   `Encoding.UTF8.GetBytes(<string literal>)`. Disassembling it (capstone) gives
   two RIP-relative literal loads; resolving those data slots against
   `script.json`'s `ScriptString` map yields the literal values:
   - `09234237536700238099172758697347` → `Key`
   - `fhk3s0g3` → `EncryptedMarker`

`tools/recover_key.py` automates step 3: give it `GameAssembly.dll` and the
Il2CppDumper `script.json` and it prints the key + marker.

## Updating after a patch

Most patches only change the **data**, not the encryption:

```bash
# 1. Re-export with AssetRipper, replace DataBaseCompiled.asset locally.
# 2. Just re-run:
python tools/extract_database.py --combined
```

If `extract_database.py` reports *"blob does not start with marker"*, the key
and/or marker were rotated. Re-recover them:

```bash
# 1. Run Il2CppDumper on the new GameAssembly.dll + global-metadata.dat
Il2CppDumper.exe GameAssembly.dll il2cpp_data/Metadata/global-metadata.dat il2cpp_out

# 2. Recover key + marker (no guessing)
python tools/recover_key.py --dll GameAssembly.dll --script il2cpp_out/script.json

# 3. Re-extract with the new values
python tools/extract_database.py --combined --key <KEY> --marker <MARKER>
```

If the *class* was renamed, update `CCTOR_NAME` in `recover_key.py` (search
`dump.cs` for `Encoding.UTF8.GetBytes` near an `EncryptedMarker`/`Key` field).

## Tooling notes

- `pip install -r requirements.txt` (pycryptodome for decrypt; capstone + pefile
  only for `recover_key.py`).
- Il2CppDumper net7/net8 builds run on a newer .NET via
  `DOTNET_ROLL_FORWARD=LatestMajor`. It waits on a keypress at the end — that's
  cosmetic; the output files are already written.
