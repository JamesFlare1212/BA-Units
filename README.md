# BA-Units

[简体中文](README_CN.md) · [Archive conventions](VERSIONS.md) · [Sources and rights](NOTICE.md)

`@ba/units` provides versioned Broken Arrow units, loadouts, weapons, ammunition and supply data for React and automation. The archive contains 21 public builds and one PTE build, all verified as grade A snapshots.

## Installation

Use Node.js 22.12+ and pnpm. Install from GitHub and import the package as `@ba/units`. Append `#v1.4.1` to pin this release.

```sh
pnpm add github:JamesFlare1212/BA-Units
```

```ts
import { loadVersion, resolveVersion, versions } from '@ba/units/core'

const catalog = await loadVersion(27569374)
const unit = catalog.getUnit(11)
const loadout = catalog.getLoadout(22, [15, 1894])
const [round] = catalog.getWeaponAmmo(11, 10)
```

- `versions` lists archived releases only. Select by full version, Steam build ID or recorded alias. Omitting the selector or passing `'latest'` selects the latest public release as an exact match, even with `strategy: 'exact'`.
- Each version loads on demand. Treat cached data as read-only and scope IDs to one build. Missing entities return `undefined`. Unbound weapon and unit pairs return an empty array.
- Supply explicit choices, at most one per slot. Orphan and foreign options are rejected. For `cost`, an exact replay observation takes priority over base cost plus option costs.

## Version fallback

```ts
const options = { sameSeriesOnly: true }
const match = resolveVersion('1.0.12', options)
const units = await loadVersion(match.requestedVersion, options)
```

`resolveVersion` reads metadata only. The same match fields appear on the results of `loadVersion`, `getLoadout`, `useUnits` and `useLoadout`. In this example `requestedVersion` is `1.0.12`, `version` is `1.0.8.rc2`, `fallback` and `sameSeries` are both `true`, and `direction` is `older`. All stats and replay observations belong to the selected snapshot. When loading JSON directly, pass the original request to `createCatalog(data, selector)`.

| Strategy | Selection rule |
| --- | --- |
| `nearest` (default) | Prefer the same two-part series. Compare distances at the first numeric segment where the neighbors differ. Ties favor the older release within a series and the first snapshot of the newer series across series. |
| `previous` | Accept exact or older snapshots only for analyses that exclude subsequent patches. |
| `exact` | Require an exact match for strict comparisons. |

With the current archive, game version `1.4.0` resolves to `1.5.0`. Pass `{ crossSeriesTieBreak: 'older' }` to select `1.3.0.1`. Use `{ strategy: 'previous' }` to exclude future releases. Set `sameSeriesOnly: true` to require the same two-part series. Both restrictions can be combined, and a missing eligible snapshot throws `RangeError`. React's `UnitsProvider` accepts the same options. Its `fallback` prop remains the loading placeholder. The result's `direction` is `exact`, `older` or `newer`.

- Recorded aliases and Steam build IDs normalize to their canonical version and count as exact matches. A two-part selector targets the end of that series. Public releases and PTE (`openbeta`) stay separate. Unknown build IDs, invalid formats and missing eligible candidates throw `RangeError`.
- Run `pnpm analyze:fallback` to hide each public release or its entire series. Compare `missingSeriesOlder` with `missingSeries` for the old and new tie rules. The denominator of `matchPercent` includes all target records, including missing matches. `unionPercent` also counts records unique to the candidate. Units and ammunition match by ID. Options must also match the unit and slot. Replay samples cover only recorded releases. Full supply is calculated from each snapshot's tables. Fallback leaves the archive and evidence grades unchanged.

## Equipment and supply

```ts
const viper = catalog.getLoadout(86, [166])
const jagm = viper.weapons.find(w => w.weaponId === 611)
```

In 1.5.0.2 the two JAGM racks carry four rounds each. The eight rounds cost 1,200 kg to refill (`jagm.fullSupplyCost`). Including the fixed gun brings `viper.supply.weapons` to 1,320 kg. Including decoys brings `viper.fullSupplyCost` to 2,320 kg.

- Choices override the default equipment of `effectiveUnit` by mount position. Fixed guns and child turrets of active parents remain equipped. Unselected slots add no purchases. Infantry counts follow each member's primary and special weapons.
- `weapons` groups by weapon ID. Each entry provides the `weapon`, `count` and individual `mounts`. Each row of `ammo` retains its binding ID. `quantityPerWeapon` is per instance, while `quantity` and `fullSupplyCost` already include the count. For one unit and weapon, identical ammunition ID, order and quantity count once. Duplicate rows reference the first binding in `duplicateOf` and contribute zero to totals. Distinct mounts still count separately. Use `getWeaponAmmo` for the original single-weapon values.
- `armor`, `mobility` and `flightPreset` reflect the resolved configuration. Explicit armor and mobility choices take precedence, followed by the first default in association order. Missing records yield `null`.
- `fullSupplyCost` estimates the kg needed to refill all weapons and defensive consumables from empty. The breakdown is available under `supply` as `weapons`, `smoke`, `aps` and `decoys`. Selected defensive abilities override defaults of the same kind. Missing bindings make the weapon subtotal and loadout total `null`. See `supply.missingWeaponIds` for affected weapons.
- `supplyCost` measures in-game supply consumption. Projectile mass has no separate field. `resupplyTime` is in seconds.

## React and BA-icons

Use React 18.3 or 19. Install [BA-icons](https://github.com/JamesFlare1212/BA-icons) separately for this example with `pnpm add github:JamesFlare1212/BA-icons#v3.2.1`.

```tsx
import { UnitsProvider, useLoadout } from '@ba/units'
import { Icon } from '@ba/unit-icons/dynamic'
import { matchIcon } from '@ba/unit-icons/match'

function Vehicle() {
  const loadout = useLoadout(22, [15, 1894])
  const icon = matchIcon(loadout)
  return icon ? <Icon {...icon} aria-label={loadout.name} /> : <span>{loadout.name}</span>
}

export function App() {
  return <UnitsProvider version="1.5.0.2" fallback="Loading"><Vehicle /></UnitsProvider>
}
```

Let BA-Units resolve the request once. Both the catalog and each loadout carry the selected `version` and Steam `buildId`. Pass the loadout to `matchIcon` or the catalog to `iconsFor` from `@ba/unit-icons/match` so BA-icons can verify the build and select its artwork. Keep `requestedVersion` for reporting fallback.

For SSR, preload with `loadVersion` from `@ba/units/core` and pass `<UnitsProvider catalog={catalog}>`. Async loading accepts `errorFallback` or propagates errors to the nearest error boundary. The core entry works without React.

| Subject | Reference |
| --- | --- |
| Base unit, configured unit | `unit.icon`, `loadout.icon` |
| Option picture, unit thumbnail override | `option.icon`, `option.unitIcon` |
| Weapon, ammunition, flag | `weapon.icon`, `ammunition.icon`, `country.icon` |
| Game references | `thumbnail`, `thumbnailOverride`, `picture`, `hudIcon`, `flag`, specialization `iconKey` |

An icon reference may be `null`. Its `name` is a BA-icons component name and `key` is the corresponding asset key. Use `match` to distinguish an asset, model, attribute, mounted weapon, ammunition or generic fallback. Filter to `asset` and `model` for direct matches. Check `isIconName` when using another BA-icons version. The package contains no images or renderer.

`EMPTY` leaves the option icon `null`. For display, `iconsFor(catalog).option(idOrRow)` in BA-icons 3.2.1 can replace a generic modification icon with the unit override or replacement unit. It preserves generic ammunition icons. Use `option.icon` for the original selection.

## Reproduction and updates

Use `git clone` for maintenance. GitHub download archives omit `raw/`. Commit the `dist/` files updated by `pnpm build` alongside source or data changes so consumers can import the package directly.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

- [raw/versions](raw/versions/) holds the original tables, localizations, build evidence and replay observations. The archived lookups and balance reports are for comparison. [raw/icons](raw/icons/) holds the source art, and [raw/output](raw/output/) retains the legacy export.
- `pnpm generate` compiles the tables and [pinned icon names](raw/ba-icons.json) offline. `pnpm check:data` verifies generated bytes. `pnpm build` also produces ESM, CommonJS and TypeScript declarations.
- JSON clients can start at `@ba/units/data/index.json`. Each release has a relative `path`, for example `1.5.0.2.json`. The format uses `schemaVersion` and decimal ID keys.
- Follow the [extraction and archiving rules](docs/EXTRACTION.md) for `pnpm extract --root <ExportedProject>` and `pnpm archive <version>`. Install the [Python requirements](requirements.txt) to run `pnpm test:raw`.
- Run `pnpm sync:icons ../BA-icons` only to update the pinned names, labels and internal model mappings. Review the input hashes and rebuild BA-Units before refreshing the BA-icons version index. Regular builds work offline without Python, neighboring checkouts or the generated BA-icons version index.
