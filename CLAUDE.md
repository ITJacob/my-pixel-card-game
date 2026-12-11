# CLAUDE.md

本仓库是**网页游戏实现（`play/`）+ 玩法规格（`docs/`）**。规格与代码不一致时以代码为准，文档判为待修。

## 铁律

1. **CardGame 仓库（`D:/Projects/CardGame`）是只读参考源**：取数对照可以，绝不写入。
2. **IP 占位符期**：派系「派系·壹…玖」、英雄「英雄·壹…肆」、技能与状态用 code name；全库禁出现旧 IP 专名。
3. **逻辑层是六边形格盘**：事件流只记 axial 格坐标 `(q,r)`，距离按格步数、攻击距离按格数；像素位置由格中心派生，不写回 `Battle`、不进事件流。`sim` 不得 import 任何 Pixi 模块；概率只在 `createBattle`（Setup 期）抽样。**整数化不等于格子**。
4. 格盘规格：`9 列 × 12 行`、每方 `6×9` 格；射程封闭档 `{1,3,4}`；破平一律投影到阵营局部坐标；每 tick 轮换先手起点、击杀在 tick 边界失活；`line=1` 后排不越中线、够不到目标时压到本方半区边界（INV-14）。
5. 数值锚点必须写 rationale 并登记 `docs/ddd/00-上下文地图.md` §五；**没有 rationale 的数不填**。
6. 技能 `describe` 必须含触发条件 + 档位 + 效果数值，与 `policy` / `effects` / `triggers` 对齐；不一致按真实 bug 处理。
7. `archive/` 与 `play/public/wiki/` 是冻结资产，只读；后续改动用整目录替换的方式。

## 架构大图

- **纯观战 auto-battler**：准备阶段（编队 / 格位 / 策略装配 / 种子）→ 对局纯观战 → 战报归因 → 再来一局。战斗内零决策输入。
- **出手策略**是技能自带维度：`when`（封闭谓词）+ 四档 `band`（反制 / 生产 / 兑现 / 基础）+ 槽位稳定序；Def 给缺省、装配态给实例值，一起进 Setup 冻结。
- **格盘战场**：表现层连续插值 2.5D；逻辑层六邻域格坐标、格距按步数、攻击距离按格数；一格一单位占位扇面、粘滞寻敌、每 tick 走 1 格、后排受阵线约束。
- **确定性契约**：`结果 = f(Setup, 种子)`；固定 `TICK_MS=200`；推进世界严格先于授予机会；`log` 是唯一事件流。
- **视觉**：简笔画风格（米黄纸底 / 扁平色块 / 粗墨描边 / 有限色板 / 几何化轮廓），程序化 `Graphics` + 补间，零图片资产。

## 文档地图

```
docs/README.md                    总览、五条地基、边界与纪律
docs/ddd/00-上下文地图.md         限界上下文、通用语言、INV 总表、数值台账、验收门槛
docs/ddd/01-对局上下文.md         生命周期、领域事件、tick 执行序、终局
docs/ddd/02-战场上下文.md         格盘规格、格距索敌、占位扇面、逐格移动与阵线约束、射程、验证
docs/ddd/03-出手策略上下文.md     policy 契约、四档、裁决链、谓词域、describe 纪律
docs/ddd/04-编目与装配上下文.md    Def→Grant→Instance、准备阶段决策、Def 策略链、效果闭集、英雄准入、风味红线
docs/ddd/05-观战与反馈上下文.md    意图预告、可见集、战报归因、观战控件
docs/ddd/06-随机性治理.md          种子、零随机、相位时钟、逐位复现、验证路径
docs/assets/hex-field.svg         格盘配图（纯 SVG 矢量）
```

## 站点发布契约

- **唯一链路**：`play/`（源）→ `npm ci && npm run build`（Vite）→ `play/dist/`（产物）→ `upload-pages-artifact` → Pages。
- 首页 `/` 是游戏，`/wiki/` 是设计资料库冻结快照（相对链接，整目录替换）。`Vite base: './'` 保证项目子路径可用。
- `play/dist/` 是生成产物，不入库、禁止手改。
- 改 `play/src/**` 后跑 `npm run build`（内含 `tsc --noEmit`）；改模拟层后另跑同种子复现与 30 组种子分布验证。
- `play/src/` 目前为空，`npm run build` 会失败；纸面验收四条全过，重建实现后恢复。不要为让 CI 变绿而塞占位入口。
- push main 由 Actions 全量重建并部署；**push 需主人明确要求**。

## Git 方式

- 中文路径用 `git -c core.quotePath=false ...`；commit message 中文 + conventional 前缀，避免反引号（用单引号或 `-F`）。
- 只 commit 指定文件，不动并行未提交改动；**只 commit；push 需主人明确要求**。
