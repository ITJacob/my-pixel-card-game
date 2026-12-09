# CLAUDE.md

本仓库是 MyPixelCardGame 里程碑 v3：**网页游戏实现（`play/`）+ 规格文档（`docs/`）**。v2 的纯设计文档库与卡池已整体归档至 `archive/v2-20261209/`，只读可追溯。

## 铁律

1. **CardGame 仓库（`D:/Projects/CardGame`）是只读参考源**——旧里程碑含旧 IP 与 22 条旧职业轴全量；取数对照可以，**绝不写入**。
2. IP 占位符期：派系「派系·壹…玖」、英雄「英雄·壹…肆」、卡 id 用 code name；**全库禁出现旧 IP 专名**（诡秘/源堡/序列/愚者/魔药/教会/塔罗等）。
3. **`play/src/sim.ts` 是确定性模拟层，不得 import 任何 Pixi 模块**；逻辑层只用整数与定点坐标，表现层插值不写回 `Battle`，概率只在 `createBattle`（Setup 期）抽样并登记 `docs/02`。
4. `docs/` 是 v3 规格，`play/` 是实现事实源；两者不一致时以代码为准并把文档判为待修。新增数值锚点必须标 `[PLACEHOLDER]` 并登记 `docs/09`，无 rationale 不填。
5. 卡面 `describe` 必须含触发条件 + 档位 + 效果数值，与 `policy` / `effects` / `triggers` 对齐；不一致按真实 bug 处理。
6. `archive/` 与 `play/public/wiki/` 是冻结资产，只读；后续重构用替换整个目录的方式，不在其上继续生成。

## 架构大图（v3）

- **纯观战 auto-battler**：准备阶段（编队 / 站位 / 策略三选一 / 种子）→ 对局纯观战 → 战报归因 → 再来一局。战斗内零决策输入。
- **出手策略**是技能自带维度：`when`（条件谓词）+ 封闭四档 `band`（反制 / 生产 / 兑现 / 基础）+ 槽位稳定序；Def 给缺省、装配态给实例值，一起进 Setup 冻结。
- **开放战场**：表现层连续插值、逻辑层整数定点 + 8 向离散角度槽；粘滞寻敌、射程内驻留、前后排基线。
- **确定性契约**：`结果 = f(CombatSetup, 种子)`；固定 120ms/tick；推进与授予严格分离；`b.log` 是唯一事件流。
- **视觉**：简笔画风格（米黄纸底 / 扁平色块 / 粗墨描边 / 有限色板 / 几何化轮廓），程序化 `Graphics` + 补间，零图片资产。

## 文档地图

```
docs/README.md              文档地图、边界、归档索引
docs/01-玩法规格.md         品类、三阶段状态机、战外循环、切片范围、10 条待定
docs/02-确定性契约.md       不变量精简集、R1–R6 映射、tick 顺序、复现验证
docs/03-出手策略.md         when / band / slotOrder / fallback、条件词表、describe 纪律
docs/04-开放战场.md         两层坐标、粘滞寻敌、射程驻留、角度槽、局面信号
docs/05-观战与反馈.md       意图预告、战报归因、四项观战控件
docs/06-视觉与特效.md       简笔画风格定义、Pixi 图层、五类特效、2.5D
docs/07-工程与部署.md       技术栈、目录、构建、Pages 链路、wiki 子项
docs/08-数据资产与迁移债.md 旧卡池结构、逐字段失效对照、语义转换方向
docs/09-归档与未决.md       全库迁移清单、[PLACEHOLDER] 台账、待裁项
```

## 站点发布契约（v3）

- **唯一链路**：`play/`（源）→ `npm ci && npm run build`（Vite）→ `play/dist/`（产物）→ `upload-pages-artifact` → Pages。
- 首页 `/` 是游戏，`/wiki/` 是旧设计资料库的冻结静态快照（104 页相对链接，后续重构时整目录替换）。`Vite base: './'` 保证项目子路径可用。
- `play/dist/` 是生成产物，不入库、禁止手改；`_site/` 是 v2 的本地历史产物，同样不入库、不再参与发布。
- `.github/workflows/pages.yml` 不再调用 Python / `build_wiki.py` / 概念地图锚点校验——这些随 v2 文档库一起归档。
- 改 `play/src/**` 后跑 `npm run build`（内含 `tsc --noEmit`）；改模拟层后另跑同种子复现与 30 组种子分布验证。
- push main 由 Actions 全量重建并部署；**push 需主人明确要求**。

## Git 方式

- 中文路径用 `git -c core.quotePath=false ...`；commit message 中文 + conventional 前缀，避免反引号（用单引号或 -F）。
- 只 commit 指定文件，不动并行未提交改动；**只 commit；push 需主人明确要求**。
