# BA-Units

[English](README.md) · [原始档案](VERSIONS.md) · [数据来源与授权](NOTICE.md)

`@ba/units` 提供《断箭》的分版本单位、配装、武器、弹药和补给数据。React 和自动化程序共用同一份类型与数据。当前收录 21 个正式版和 1 个 PTE，均为 A 级快照。

## 安装与使用

使用 Node.js 22.12+ 和 pnpm。从 GitHub 安装后，通过包名 `@ba/units` 导入。如需固定本次发布版本，在安装地址末尾加上 `#v1.4.1`。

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

- `versions` 只包含实际收录的版本。可按完整版本号、Steam Build ID 或收录的别名加载。省略版本或传入 `'latest'` 均精确命中最新正式版，适用于 `strategy: 'exact'`。
- 按版本懒加载，返回值按只读数据共享。同一 ID 的含义以当前版本为准。缺失单项返回 `undefined`，未绑定的武器弹药返回空数组。
- 配装只采用显式选择，每槽最多一项，拒绝无归属或跨单位选项。`cost` 优先取同版回放实付价，否则取单位基础价加选项价格。

## 版本回退

```ts
const options = { sameSeriesOnly: true }
const match = resolveVersion('1.0.12', options)
const units = await loadVersion(match.requestedVersion, options)
```

`resolveVersion` 只查元数据。`loadVersion`、`getLoadout`、`useUnits` 和 `useLoadout` 都保留相同的匹配信息。例中 `requestedVersion` 为 `1.0.12`，实际 `version` 为 `1.0.8.rc2`，`fallback` 和 `sameSeries` 均为 `true`，`direction` 为 `older`。回退时所有数值和回放价格均来自实际版本。自行读取 JSON 时将原请求传给 `createCatalog(data, selector)`。

| 策略 | 选择规则 |
| --- | --- |
| `nearest`（默认） | 优先前两段相同的系列，逐段比较数字。按相邻候选首个不同段的距离选择。同系列等距取旧版，跨系列等距取较新系列的首个快照。 |
| `previous` | 仅允许精确匹配或较早版本，适用于不能引用后续补丁的历史统计。 |
| `exact` | 仅允许精确匹配，适用于严格数值对比。 |

例如游戏版本 `1.4.0` 在现有档案中会匹配到 `1.5.0`。传入 `{ crossSeriesTieBreak: 'older' }` 时得到 `1.3.0.1`。要排除后续补丁，使用 `{ strategy: 'previous' }`。设置 `sameSeriesOnly: true` 时只允许前两段相同的快照，找不到合格快照就抛出 `RangeError`。可以同时使用这两项限制。React 的 `UnitsProvider` 同样支持上述选项，其 `fallback` 属性仍是加载占位内容。结果的 `direction` 可为 `exact`、`older` 或 `newer`。

- 已知别名和 Build ID 先转换为正式记录的版本号，按精确命中处理。只提供前两段时按该系列末尾匹配。正式版与 PTE（`openbeta`）独立选择。未知 Build ID、无效格式和策略下没有候选均抛出 `RangeError`。
- 运行 `pnpm analyze:fallback` 可逐个隐藏正式版或隐藏整个系列，比较价格和补给参数。`missingSeriesOlder` 和 `missingSeries` 分别使用旧、新等距规则。`matchPercent` 按目标记录数计算，缺项计为未匹配。`unionPercent` 还将候选独有的记录计入分母。单位与弹药按 ID 核对，选项另核对所属单位和槽位。回放部分只覆盖有记录的版本，整套补给按各版本原表计算。回退不增加原始快照或证据等级。

## 配装与补给

```ts
const viper = catalog.getLoadout(86, [166])
const jagm = viper.weapons.find(w => w.weaponId === 611)
```

在 1.5.0.2 中，`jagm` 的两个挂架各带 4 枚，共 8 枚，`jagm.fullSupplyCost` 为 1,200 kg。计入固定机炮后，`viper.supply.weapons` 为 1,320 kg。再计入诱饵弹，`viper.fullSupplyCost` 为 2,320 kg。

- 以 `effectiveUnit` 的默认装备为基础，按挂点应用选项，保留未替换的固定武器和当前主炮塔的子炮塔。未选槽位不自动购买选项。步兵按实际成员的主武器与特殊武器计数。
- `weapons` 按武器 ID 汇总。`weapon` 给出武器数据，`count` 和 `mounts` 给出数量和来源。`ammo` 保留各弹药关联行，`quantityPerWeapon` 是单件携弹量，`quantity` 和 `fullSupplyCost` 已计入件数。同一单位和武器下，弹药 ID、顺序和单件数量完全相同的关联按一份计算，重复行的 `duplicateOf` 指向首行，汇总贡献为零。独立挂架仍逐个计数。`getWeaponAmmo` 保留原始单件数据。
- `armor`、`mobility`、`flightPreset` 给出实际配置。装甲和机动性以选项覆盖为准，未指定时按关联顺序取首个默认值。缺少对应记录时为 `null`。
- `fullSupplyCost` 按原表计算全部武器弹药、烟幕弹、主动防护弹和诱饵弹从空到满的消耗（kg）。分项为 `supply.weapons`、`smoke`、`aps`、`decoys`。同类防护能力以所选配置覆盖默认值。武器缺少弹药绑定时，武器小计和整套总量为 `null`，缺失项见 `supply.missingWeaponIds`。
- `supplyCost` 表示游戏内补给消耗，`resupplyTime` 的单位为秒。游戏没有单独的弹体质量字段。

## React 与手绘图标

使用 React 18.3 或 19。图标由 [BA-icons](https://github.com/JamesFlare1212/BA-icons) 单独提供，示例使用 `pnpm add github:JamesFlare1212/BA-icons#v3.2.1`。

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
  return <UnitsProvider version="1.5.0.2" fallback="加载中"><Vehicle /></UnitsProvider>
}
```

由 BA-Units 统一解析版本。目录和配装结果均携带实际选中的 `version` 和 Steam `buildId`。可将配装传给 `@ba/unit-icons/match` 的 `matchIcon`，或将目录传给 `iconsFor`，由 BA-icons 核验构建并选择对应图稿。`requestedVersion` 用于说明回退来源。

服务端渲染可先用 `@ba/units/core` 的 `loadVersion` 加载，再传入 `<UnitsProvider catalog={catalog}>`。异步加载支持 `errorFallback`，默认向错误边界抛出异常。纯数据入口无需 React。

| 需求 | 字段 |
| --- | --- |
| 原始单位、配装后的单位 | `unit.icon`、`loadout.icon` |
| 选项图片、选项覆盖的单位缩略图 | `option.icon`、`option.unitIcon` |
| 武器、弹药、国旗 | `weapon.icon`、`ammunition.icon`、`country.icon` |
| 原始资源引用 | `thumbnail`、`thumbnailOverride`、`picture`、`hudIcon`、`flag`、专精的 `iconKey` |

`icon` 可为 `null`。`name` 是 BA-icons 组件名，`key` 是该库的素材键。`match` 区分素材、具体型号、属性、挂载武器、弹药和通用占位。只接受精确映射时可筛选 `asset` 和 `model`。使用不同版图标库时用其 `isIconName` 校验。包内不含图片或图标渲染器。

`EMPTY` 选项的图标为 `null`。展示时可用 BA-icons 3.2.1 的 `iconsFor(catalog).option(idOrRow)`，将通用改装图标替换为选项指定的单位缩略图或替换后的单位图标。通用弹药图标会保留。原始匹配结果可从 `option.icon` 读取。

## 复现与更新

维护时请使用 `git clone` 获取完整的 `raw/`。GitHub 下载归档省略原始数据。提交源代码或数据变更时，请一并提交 `pnpm build` 更新的 `dist/`，供消费项目直接导入。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

- [raw/versions](raw/versions/) 保存原表、中英本地化、版本证据与回放。旧 `lookup.json` 和 `balance.json` 供核对。原图在 [raw/icons](raw/icons/)，上游旧导出在 [raw/output](raw/output/)。
- `pnpm generate` 根据原表和 [图标名称映射](raw/ba-icons.json) 离线生成独立结构。`pnpm check:data` 逐字节核对已生成的结果。`pnpm build` 同时构建 ESM、CommonJS 与类型声明。
- JSON 消费方可读取 `@ba/units/data/index.json`，其中每个版本的 `path` 相对于该索引。例如 `@ba/units/data/1.5.0.2.json`。JSON 格式遵循 `schemaVersion`，按十进制 ID 索引。
- 新版本按[提取与归档规则](docs/EXTRACTION.md)执行 `pnpm extract --root <ExportedProject>` 和 `pnpm archive <版本号>`。安装 [Python 依赖](requirements.txt) 后可运行 `pnpm test:raw` 核验档案。
- 仅在更新 BA-icons 的素材名、显示名和内部型号映射时运行 `pnpm sync:icons ../BA-icons`。核对来源摘要后，先构建 BA-Units，再刷新 BA-icons 版本索引。常规构建可离线完成，无需 Python、相邻仓库或 BA-icons 生成的版本索引。
