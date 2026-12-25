# Broken Arrow 原始档案约定

本文记录迁入 `raw/` 的历史导出格式。库的版本清单以 `@ba/units/data/index.json` 为准。程序接入和编译流程见[中文说明](README_CN.md)。

[版本索引](raw/versions/index.json) 和所有版本目录只包含 UTF-8 JSON。`builds` 按 Steam Build ID 字符串给出索引键，`lookups` 按键给出相对路径。`channels.public` 和 `channels.openbeta` 分列正式和公开测试构建，`latest` 只指向最新正式版。`versions` 按发布日期和 Build ID 排序，`files` 的键相对于该版本目录，值为换行统一为 LF 后的 SHA-256。

索引键使用完整版本号，保留 `.p`、`.rc2` 和 PTE 后缀。`aliases` 兼容早期公告中的简写，测试批次见 `testSeries`。没有对应快照的构建不占位。库在读取时根据[版本回退策略](README_CN.md#版本回退)选择快照，返回的 `fallback` 仅描述本次匹配，不更改下文的原始证据。

## 证据等级

索引条目的 `evidence.level` 与各版本 `lookup.json` 的 `sources.evidence.level` 一致。当前收录 21 份正式版和 1 份测试版，全部为 A 级。B 级定义保留用于兼容旧索引。

| 等级 | 来源 | 使用规则 |
| --- | --- | --- |
| A | 原版快照 | 同版本客户端的 24 张表及中英文本地化，可用于严格的版本差异统计。 |
| B | 兼容配置 | 从 1.5.0.2 内置的同名历史配置直接提取 24 张表。兼容配置可能已修订，译名另有来源。 |

`sources.catalog`、`sources.equipment` 和 `sources.labels` 分别标明定价、装备及译名来源。每份快照的三项来源均指向对应版本，`fallback` 均为 `false`。

每版的 [evidence.json](raw/versions/1.2.0/evidence.json) 在 `steamBuild` 下记录构建、Depot 和清单编号。`steamVerification.playerSettings.version` 是客户端内置版本号，`resource` 指向实际加载的数据库。`archiveManifestSha1` 取自 Steam 清单，`verifiedChunks` 逐项列出实际核验的数据块偏移、大小和 SHA-1。数据库对象、字段导出和本地化资源另存 SHA-256。

[1.0.7.p](raw/versions/1.0.7.p/evidence.json) 和 [1.0.8.rc2](raw/versions/1.0.8.rc2/evidence.json) 的本地化在 `resources.assets` 内，摘要按 `localizationAssets` 的三个文本资源记录。两个构建各有 228 个选项引用缺失的改装槽，另有 37 个选项的槽位 ID 为 0。这些选项的 `UnitId` 均为 `null`，不能作为可用配装。原始表保留全部行，`unresolvedReferences` 列出无对应目标的正数引用，`unavailableFields` 列出旧表没有的字段。

## 每个版本的 lookup.json

各集合以十进制 ID 字符串为键，行内引用保留整数 ID。原表字段沿用游戏命名。缺失资料用 `null` 表示，数值 0、空数组和空对象保留原本含义。

| 集合 | 关系与单位 |
| --- | --- |
| `units` | `Cost` 是基础价，`Weight` 是单位重量。`ModificationIds` 指向改装槽。`TurretIds`、`AbilityIds`、`SquadWeaponIds` 和 `SquadMemberIds` 是原表关联。 |
| `modifications` | `UnitId` 指向所属单位，`OptionIds` 列出该槽的选项。 |
| `options` | `UnitId`、`ModificationId` 标明所属单位与槽位。`Cost` 是加价。`ReplaceUnitId` 为正时，装备取自替换单位。`WeaponIds` 按显式炮塔挂点展开，保留重复挂载。 |
| `turrets`、`squadMembers` | 分别保留父炮塔与武器关联、步兵的主武器和特殊武器关联。 |
| `weapons` | 弹匣容量、装填和瞄准时间。装填时间与补给时间是不同参数。 |
| `ammunitions` | `SupplyCost` 是游戏内补给消耗量（kg），`ResupplyTime` 是补给时间（秒）。弹体物理质量没有独立字段。 |
| `abilities` | 烟幕弹、主动防护、诱饵弹的数量与补给参数，以及补给范围和容量。 |
| `observedLoadouts` | 一级键为单位 ID，二级键为选项 ID 按数值升序、以英文逗号连接的字符串，无选项用空字符串。值为该版本官方回放中的实付总价。 |

`units` 中的 `WeaponAmmunitions` 按武器 ID 分组。每组保留原始弹药关联行的数组，即使弹药 ID 相同也保留各自的行 ID。每行的 `FullSupplyCost` 等于 `Quantity` 乘以 `SupplyCost`。`HUDMultiplier` 仅用于显示。单位可能有多种互斥配装，不能将所有候选行直接相加。

价格优先采用同版本、同单位、同选项集合的回放记录。参考价为基础价加所选选项的加价，每槽至多一个选项。回放覆盖范围限于实际记录。

## 分版本图标

[图标索引](raw/icons/index.json)与[版本索引](raw/versions/index.json)共用 `builds`、`channels`、`aliases` 和版本键。图标索引的 `lookups` 指向各版本独立的 JSON。图片统一存放在 `raw/icons/` 内。`raw/versions/` 只保存 JSON。

[每版图标目录](raw/icons/1.5.0.2.json)的 `byId` 按集合名、十进制 ID 和原表字段名列出资源键数组。数组中的键指向本版的 `assets`。同名图片可能对应不同的路径、尺寸或变体，不能只按图片名称跨版本匹配。

| 集合 | 原表字段 |
| --- | --- |
| `units` | `ThumbnailFileName` 为单位标识，`PortraitFileName` 为立绘。 |
| `options` | `OptionPicture` 为选项图片，`ThumbnailOverride` 和 `PortraitOverride` 为选项替换的标识和立绘。 |
| `modifications` | `ThumbnailFileName` 为改装槽图片。 |
| `weapons`、`ammunitions` | `HUDIcon` 为武器或弹药图标。 |
| `countries`、`specializations` | `FlagFileName` 为旗帜，`Icon` 为专精图标。 |

原表为空时省略字段，无法解析的非空引用列入 `unresolved`。启动图标、指令、技能、光标、编辑器和其他界面资源也可从 `assets` 按 `category`、`name` 读取。没有直接图片引用的能力不推测 ID 对应关系。

[1.1.1](raw/icons/1.1.1.json) 的武器 290 在原表中指定 `FLOKS`，同版资源目录缺少这张图。保留该记录的原始字段值和未匹配状态，不套用前后版本的 `2A80_VENA`。

`variant` 区分默认、描边、小图和立绘状态等变体。`file` 是相对于本版 JSON 的 PNG 路径，启动图标的 `original` 指向保留多种尺寸的 ICO。图片文件名是完整文件的 SHA-256。相同内容共用文件，无须借用其他版本的资源索引。

`source` 指向同一 JSON 的 `sources`，记录原始文件路径、字节数和 Steam 清单 SHA-1。按块读取的资源另列 `verifiedChunks`。Unity 的 `pathId`、`spritePathId` 和 Steam Manifest ID 用字符串保存，避免整数精度丢失。

## 跨版本数值变化

索引的 `balance` 记录[数值对比文件](raw/versions/balance.json)的相对路径和 SHA-256。`timeline` 的 `previous` 指向同一分支或测试批次中上一份已收录快照。`lookupDifferenceCounts` 统计两份查找表共有 ID 的差异。相邻快照之间可能存在未收录的补丁。正式版 `snapshots` 和测试版 `testSnapshots` 只收录 A 级。每个大版本以该系列最后一份正式 A 级快照为准，1.0 系列当前止于 1.0.8.rc2。`majorComparisons` 列出 4 组大版本比较，`adjacentComparisons` 列出 20 组相邻正式快照比较，`additionalComparisons` 保留旧区间。`testComparisons` 单列 PTE V.3 与 1.2.2.1 和 1.3.0.1 的对比。每组仅反映端点净变化，重叠区间不能累加。

- `comparisons` 按 `旧版本..新版本` 索引。`tables` 下每张表按相同 ID 比对，增删、改名和引用变化单列。`fields` 中的 `byId` 给出原值、现值和差值。武器弹药绑定更换单位、武器或弹药时列入 `reboundIds`，不计入携弹量变化。
- `armoryBaseCost` 只统计两端均在军械库显示的单位。`repricedOptionsWithNewNameOrReferences` 标记同时改名或换装的调价选项。`unitsByChangedAmmunitionField` 取目标版本中关联到这些弹药的单位，包含可选配装。
- `loadoutsByWeaponOption` 按武器选项 ID 保存代表性配装在各版本的参考总价、主武器弹药数量、补满该种弹药的消耗和单次补给时间。每条记录附 `evidenceLevel`。`observedPriceChecks` 只核对两版官方回放中都出现的相同单位与选项集合。`m72a10ByUnit` 单列同名武器按小队拆分后的装填时间。

## 版本与来源

- 每份 `snapshot` 包含同一发布的 24 张原表、英文和简中本地化以及构建清单。1.1.0.2、1.1.1.1、1.2.0.3、1.2.2.1 和 1.3.0 保留 [BA-Units](https://github.com/JohnJinHM/BA-Units) 公开导出，[1.5.0.2](raw/versions/1.5.0.2/manifest.json) 保留本地构建 27569374 的导出。这 6 份原表和译文均与对应 Steam 构建逐项核对一致，其余 16 份直接取自 Steam 构建。
- `sources.observedLoadouts` 只记录本版本的回放覆盖量。[1.5.0.1 的 BAX 目录](https://github.com/JohnJinHM/BAX/blob/f1aca730d7646dd027421289a11034a2172761b0/NOTICE.md) 和回放摘要保留为独立佐证。该版查找表的定价、装备和译名均取自 1.5.0.1 快照。
- [1.3.0](raw/versions/1.3.0/changes.json) 和 [1.5.0](raw/versions/1.5.0/changes.json) 的公告差量用于核对原值和现值。快照已经包含这些变化，禁止重复套用。

## 更新规则

历史索引、查找表、图标索引和对比报告随原始快照保留。新增构建按[归档流程](docs/EXTRACTION.md)写入 `raw/versions/<版本号>/`，在本版目录用 `hashes.json` 记录文件摘要。编译器合并历史索引和新增目录，在 `dist/data/` 生成独立的索引和分版数据。新快照无需补写历史查找表和图标目录。
