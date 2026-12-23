# Broken Arrow 游戏数据版本

从 [versions/index.json](versions/index.json) 读取各版本的证据和文件摘要。应用应固定仓库提交，更新前检查对应目录和 Steam 公告。所有数据读取均支持离线使用。游戏数据的权利归各自所有人。

## 版本与来源

- `snapshot` 目录来自 [BA-Units](https://github.com/JohnJinHM/BA-Units) 的公开 JSON 导出。每个版本保留 24 张原表、英文和简中本地化，以及去掉机器路径的清单。索引中的 `source` 固定了原始提交。
- `partial` 只拥有列出的资料。`observed-loadouts.json` 只保留官方回放中的单位编号、选项集合与实付总价，同版本相同装配去重。不能把若干实测装配外推到同版本的整张表。
- [1.5.0.1 的 BAX 目录](https://github.com/JohnJinHM/BAX/blob/f1aca730d7646dd027421289a11034a2172761b0/NOTICE.md) 提供基础价及选项加价。`catalog.json` 的 `options` 各行第 1、2、4 项分别是单位编号、槽编号、加价。`replay-tables.json` 的弹药摘要不含补给参数。
- [1.3.0 公告](https://steamcommunity.com/games/1604270/announcements/detail/690901203842763213) 的火箭补给成本同时与改动前后两份快照比对。[1.5.0 公告](https://steamcommunity.com/games/1604270/announcements/detail/703288005436113090) 可唯一对应到已知行的装填、瞄准、烟幕时间单独保存为补丁。近似倍率、依赖人数的参数和逻辑修复保留在 `unresolved`。武器装填时间与弹药补给时间分别处理。公告未提到的数值不视为已验证。

## 查询

需要 Python 3.10 或更新版本，无第三方依赖。

```sh
python versions.py check
python versions.py price 1.5.0.2 3 469 473
python versions.py price 1.5.0.2 712
python versions.py resolve 1.5.0.2 Ammunitions
```

- `price` 依次接收游戏版本、单位编号和可选的装配选项编号。相同版本、相同配置的 `observed` 总价优先。其余返回 `reference` 参考价。缺少选项、跨单位或同槽重复会报错。
- `resolve` 选用不晚于请求版本的最近完整表，按顺序应用可核对的公告差量。返回 `rows`、请求版本 `requested`、基础快照 `source`、已应用的 `patches` 和 `fallback`。部分资料不替代完整表。缺少更早快照时停止。
- 应用使用真实对局记录的数值优先。当使用旧版参考数据时保留对局版本，显式标出数据来源和回退状态。

## 维护规则

1. 以客户端完整版本号新建 `versions/<version>/`，在 `release.json` 记录发布日期、Steam 公告和来源。完整导出使用同一次发布的 `manifest.json`、`tables/` 与 `localization/`，保留旧版文件。
2. 只有具体补丁说明时，把能定位到表、行和字段的改动写入 `changes.json`，记录依据版本 `basis`、原值 `before` 与目标值 `after`。新快照替代推算后，重新核查依赖旧基线的差量。
3. 运行 `python versions.py index` 并审阅差异。索引中的文件摘要基于换行统一为 LF 后的 SHA-256。运行 `python versions.py check` 和 `python -m unittest discover -s tests -p test_versions.py`。提交后由下游更新固定引用。
