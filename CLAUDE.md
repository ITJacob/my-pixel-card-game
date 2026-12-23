# CLAUDE.md

本仓库是**网页游戏实现（`play/`）+ 玩法规格（`docs/`）**。规格与代码不一致时以代码为准，文档判为待修。

## 铁律

1. **CardGame 仓库（`D:/Projects/CardGame`）是只读参考源**：取数对照可以，绝不写入。
2. **IP 占位符期**：派系「派系·壹…玖」、英雄「英雄·壹…肆」、技能与状态用 code name；全库禁出现旧 IP 专名。
3. **逻辑层是六边形格盘**：事件流记 offset 格坐标 `(col,row)`（`col∈0..8`，奇数行左错半格，内部按 `q = col − floor((row+1)/2)`、`r = row` 换算 axial/cube 计距与邻接），距离按格步数、攻击距离按格数；像素位置由格中心派生，不写回 `Battle`、不进事件流。`sim` 不得 import 任何 Pixi 模块；概率只在整备期与 `createBattle`（Setup 期）抽样。**整数化不等于格子**。
4. 格盘规格：`9 列 × 12 行`、每方 `6×9` 格；射程封闭档 `{1,3,4}`；破平一律投影到阵营局部坐标；每 tick 轮换先手起点、击杀在 tick 边界失活；`line=1` 后排不越中线、够不到目标时压到本方半区边界（INV-14）。
5. 数值锚点必须写 rationale 并登记 `docs/ddd/00-上下文地图.md` §五；**没有 rationale 的数不填**。
6. 技能 `describe` 必须含触发条件 + 档位 + 效果数值，与 `policy` / `effects` / `triggers` 对齐；`effects[]` 成员覆盖批级 `target` / `shape` 时须逐成员写清命中口径，不一致按真实 bug 处理。
7. `archive/` 只读冻结；`play/public/wiki/` 是冻结发布快照，禁止在目录内逐文件手改，后续改动用整目录替换：静态页源放仓库根 `wiki/`，在 `play/` 运行 `npm run build:wiki`（数据由 `play/proto/build-wiki-entities.cjs` 直读 `play/src/sim/content/` 与 `labels.ts` 生成，SVG 取自 `docs/assets/hex-field.svg`），脚本自检后整目录替换快照。

## 架构大图

- **单人 PVE 战役循环**：开局随机 3 选 1 选英雄 → 对局纯观战 → 金币 + 利息结算 → 整备期（看情报 / 买英雄 / 买技能 / 调站位 / 花金币刷新）→ 下一轮；生命 `10` 归零或第 `50` 轮 Boss 通关为终局。上场 `1..4` 人、上限 `4`，主种子跨轮派生。战斗内零决策输入。
- **4 槽装配**：天赋槽 0 随英雄自带、不可替换；槽 `1..3` 由整备期购买技能填入；`slotOrder` = 槽位号。`SkillDef` 是独立资产类，`HeroDef` 字段集不变。
- **风味分层**：派系 = 共同信号 + 共享代价，家族 = 机制位签名，技能 = 签名下的字面量；同派系家族读同一信号但命中动作必须不同（`08`）。
- **评价与稀有度**：8 维权重（正 `76` / 负 `24`）把 `SkillDef` 字面量与 30 种子实测量折成分数 `0..100`；技能产生的状态另有 **7 子维状态子评分**（同构正 `76` / 负 `24`），作为 `D3` 的一半归一接入，8 维与分数域不变。5 层稀有度决定价格 / 出现权重 / 轮次 / 刷新 / 配额；组合技潜力权重 `18` 且受跨槽依赖折扣。**稀有度只作用整备期获取侧**，不改 `HeroDef` 数值、不改 `slotOrder`、不设属性维度；四条门槛属内核验收层，不进分数（`09`）。
- **效果与状态分工**：`target`（阵营 / 范围 / 排序键 / 上限 / 破平）与 `shape`（`single` / `ring` / `line`）是**结算批级**字段，`SkillDef` / `StatusDef` 各持一份缺省，`effects[]` 成员可带可选覆盖且只收窄不扩张；命中集整批只解析一次，不改粘滞目标。**触发时点归 `StatusDef.trigger`**，状态是自治触发逻辑的唯一持有者，响应式触发走结算期登记 + tick 边界落账，不新增求值入口。
- **出手策略**是技能自带维度：`when`（封闭谓词）+ 五档 `band`（反制 / 布设 / 生产 / 兑现 / 基础）+ 槽位稳定序；`SkillDef` 给缺省、装配态给实例值，一起进 Setup 冻结。
- **格盘战场**：表现层连续插值 2.5D；逻辑层六邻域格坐标、格距按步数、攻击距离按格数；一格一单位占位扇面、粘滞寻敌、每 tick 走 1 格、后排受阵线约束。
- **确定性契约**：`结果 = f(Setup, 种子)`；固定 `TICK_MS=200`；推进世界严格先于授予机会；`log` 是唯一事件流。
- **视觉**：简笔画风格（米黄纸底 / 扁平色块 / 粗墨描边 / 有限色板 / 几何化轮廓），程序化 `Graphics` + 补间，零图片资产。

## 文档地图

```
docs/README.md                    总览、五条地基、边界与纪律
docs/ddd/00-上下文地图.md         限界上下文、通用语言、INV 总表、数值台账、验收门槛
docs/ddd/01-对局上下文.md         生命周期、领域事件、tick 执行序、终局
docs/ddd/02-战场上下文.md         格盘规格、格距索敌、占位扇面、逐格移动与阵线约束、射程、验证
docs/ddd/03-出手策略上下文.md     policy 契约、五档、裁决链、谓词域、describe 纪律
docs/ddd/04-编目与装配上下文.md    HeroDef/SkillDef/StatusDef→Grant→Instance、准备阶段决策、SkillDef 策略链、结算批 target/shape（成员可覆盖）、效果闭集、状态 trigger、资产准入、风味红线
docs/ddd/05-观战与反馈上下文.md    意图预告、可见集、战报归因、观战控件
docs/ddd/06-随机性治理.md          主种子跨轮派生、零随机、相位时钟、逐位复现、验证路径
docs/ddd/07-战役循环上下文.md      大循环、Run/Round/Battle 三层、4 槽装配、整备期决策面、结算与终局、敌方情报
docs/ddd/08-派系与家族风味.md      派系共同信号、家族机制位签名、撞车裁判、风味准入卡
docs/ddd/09-技能评价与稀有度.md    8 维评分权重、状态子评分、组合技潜力、分数→稀有度→获取难度、配额与失败信号
docs/ddd/10-L2L3铺量方案.md        双路铺量方案、12 条护栏、拍板参数（D=L4/N=12/out=2/主辅对+弹性）
docs/ddd/11-档位扩展方案.md        四档→五档扩展方案、44 签名映射、三类系统性问题
docs/备选区.md                     原语与状态候选、字段缺口、红线语素改造评估
docs/assets/hex-field.svg         格盘配图（纯 SVG 矢量）
wiki/                             Wiki 静态页源目录（entities.js 与 SVG 由 build-wiki 生成后整包替换）
docs/assets/rarity-axis.svg       稀有度分数轴配图（纯 SVG 矢量）
docs/assets/status-subscore.svg   状态子评分链路配图（纯 SVG 矢量）
play/proto/skill-defs.cjs         技能与状态字面量、评分元数据（派系·壹 / 派系·贰）
play/proto/skill-score.cjs        评价打分器（8 维 + 状态子评分，实测量由 SCORE=1 探针注入）
```

## 站点发布契约

- **当前发布链路**：`.github/workflows/pages.yml` 执行 `npm ci && npm run build`，将首页游戏与 `play/public/wiki` 复制出的 `/wiki/` 快照整包发布。
- 首页 `/` 是游戏，`/wiki/` 是设计资料库快照（相对链接，由 `npm run build:wiki` 从 `wiki/` 源整目录替换生成）。`Vite base: './'` 保证项目子路径可用。Wiki 页面的「返回游戏」按钮由 `play/vite.config.ts` 在构建写盘与 dev 服务时注入（逻辑在 `play/src/wiki-back-link.ts`），不改快照源文件。
- `play/dist/` 是生成产物，不入库、禁止手改。
- 改 `play/src/**` 后跑 `npm run build`（内含 `tsc --noEmit`）；改模拟层后另跑同种子复现与 30 组种子分布验证。
- `play/src/` 已实现模拟、战役、观战与整备框架；改 `play/src/**` 后跑 `npm test` 与 `npm run build`（内含 `tsc --noEmit`）。改模拟层后另跑同种子复现与 30 组种子分布验证。
- push main 由 Actions 全量重建并部署；**push 需主人明确要求**。

## Git 方式

- 中文路径用 `git -c core.quotePath=false ...`；commit message 中文 + conventional 前缀，避免反引号（用单引号或 `-F`）。
- 只 commit 指定文件，不动并行未提交改动；**只 commit；push 需主人明确要求**。
