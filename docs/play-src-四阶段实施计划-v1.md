# `play/src` 四阶段实施计划 v1

- 制定日期：2026-12-22
- 当前状态：**四阶段游戏框架已完成；P0–P2 核心一致性、观战/整备闭环与 Wiki 整包同步已落地（2026-12-23）；正式稀有度定档、扩池、护壁 Boss 与 50 轮平衡标定留待 P3**
- 核对基线：初版计划基线仓库 `88d2f2d`（当时 `play/src/` 为空）；**2026-12-23 回填基线**：提交 `0f1da17` 及复检补修（基于 `4d46e10`），`npm test` 与 `npm run build` 全绿
- 实施范围：`play/src/sim/` → `play/src/run/` → `play/src/view/` → 整备 UI 与 Pages 全量发布
- 追踪方式：完成任务后把对应 `[ ]` 改为 `[x]`，并在文末“执行记录”补日期、提交、验证命令和结果；测试未过不得勾完成。

## 一、事实基线与实施边界

### 1.1 已核对的当前原型

| 来源 | 本次承接内容 | 当前验证结果 |
|---|---|---|
| `play/proto/battle-probe.cjs` | 六边形格盘、4 槽与五档裁决、封闭谓词、相位/影辉、结算批与成员覆盖、吟唱、格域/旧标记、护壁、事件流与四门槛 | 四门槛全过；基准 `141.3 tick = 28.3s`，超时 `0/30` |
| `play/proto/mvp-slice.cjs` | 6 名差异化英雄、12 张 L2/L4 后继、多状态实例、精确类别、自治触发、推/拉/换位、治疗/反照/引爆、WARD、MIX | 三套纯派系 + 两套混编镜像均 `0:0:30`；WARD 四组对照与确定性通过 |
| `play/proto/run-probe.cjs` | 主种子派生、50 轮、生命/金币/利息、敌方曲线、稀有度五旋钮、前置升级替换 | 作为规则来源；旧经济结论需在新六英雄池重测 |
| `play/proto/skill-defs.cjs` | 40 张保留真卡、20 个状态定义、2 个对策样例 | 264 张生成卡已删除；旧 304 卡分布只作历史标定证据 |
| `docs/ddd/*.md` | 领域契约、不变量、数值 rationale、观战与整备边界 | 实现与文档冲突时先确认真实行为，再按仓库纪律修文档 |

### 1.2 不可突破的约束

1. `sim` 与 `run` 不 import Pixi、DOM 或渲染模块；`step()` 不调用随机数，不读帧时间。
2. 战斗结果只由冻结 Setup 与种子决定；同种子、同整备命令序列逐位复现。
3. 逻辑坐标为 even-r offset `(col,row)`（内部换算 axial/cube 计距与邻接，`q = col − floor((row+1)/2)`、`r = row`）；像素、补间、缩放、y 排序只在表现层。
4. 上场人数为 `1..4`、每单位 4 槽；槽 0 不可替换，槽 `1..3` 可自由覆盖任意已装技能（2026-12-24 G0-S 修订；槽 `1–3` 自由替换，收新卡全价、旧卡不返金）。
5. 非 `damage` 效果与状态触发遵守“结算期登记、tick 边界落账”；击杀在 tick 边界统一失活。
6. 倍速、暂停、跳过、投降只影响观战；跳过与逐 tick 的事件流一致，投降不写战斗 `ended`。
7. 稀有度只影响获取，不改英雄数值、槽序或战斗倍率；新数值必须有 rationale 并登记台账。
8. `archive/` 只读冻结；`play/public/wiki/` 为冻结发布快照，不逐文件手改，修改 `wiki/` 源目录后由 `npm run build:wiki` 自检并整目录替换，发布时由 Vite 构建复制。
9. 不修改 `D:/Projects/CardGame`；只 commit，push 需另行明确要求。

### 1.3 合流原则

- 建立**一个规范 TypeScript 内核**，不保留 `battle` / `mvp` 两套执行器或长期规则开关。
- 旧四英雄与六名 MVP 英雄都作为内容 fixture；初始格位通过 Setup 显式给出，避免把旧原型不同的前/后排初始行写死成两套规则。
- 采用单一交错执行序；移动与推/拉使用 `mvp-slice` 的只读快照预计算、稳定序提交，消除半移动世界偏斜。
- 多状态实例容器是规范实现；旧单 `mark` 资产适配为状态定义，不再并行维护一份只能持有一个标记的状态系统。
- 结算批统一采用 `target + shape`、成员只收窄覆盖、按批级最大命中数折价；效果对各自解析出的全部合法目标生效。
- 吟唱承接登记目标不重选、起吟扣费、起吟当拍不递减、次拍起边界归零结算和每拍边界失效作废；状态自治触发承接 `mvp-slice`，插入顺序由事件 golden test 锁定，不在迁移中顺手重排。
- 对旧基线先记录事件签名，再迁移。若统一快照移动或状态模型造成合法事件差异，必须记录“差异原因 + 四门槛/五镜像复验”，不能把未核对的漂移称为逐位兼容。

## 二、目标目录与依赖方向

```text
play/
├─ index.html                         # 阶段 4 新增
├─ src/
│  ├─ main.ts                         # 仅组合 App，不承载领域规则
│  ├─ styles.css
│  ├─ sim/
│  │  ├─ constants.ts                 # 9×12、75、300、200ms 等已定锚
│  │  ├─ types.ts                     # Def / Setup / Battle / Event 判别联合
│  │  ├─ rng.ts                       # Setup 期哈希；step 不可访问
│  │  ├─ geometry.ts                  # axial/cube、邻域、ring/line、局部破平
│  │  ├─ content/
│  │  │  ├─ baseline.ts               # 四英雄、旧天赋/装配、站位与敌方 fixture
│  │  │  ├─ mvp-heroes.ts             # 六英雄与 12 张后继
│  │  │  ├─ skills.ts                 # 40 张保留真卡与对策样例
│  │  │  └─ statuses.ts               # 状态定义统一表
│  │  ├─ setup.ts                     # 校验、深冻结、实例化、Setup 期抽样
│  │  ├─ predicates.ts                # 注册式谓词与条件理由
│  │  ├─ targeting.ts                 # 粘滞索敌、结算批、成员收窄
│  │  ├─ statuses.ts                  # 实例、叠层、生命周期、自治触发登记
│  │  ├─ effects.ts                   # 效果闭集、快照位移、边界队列
│  │  ├─ policy.ts                    # 五档、slotOrder、唯一 choose
│  │  ├─ battle.ts                    # createBattle / step / runToEnd
│  │  ├─ events.ts                    # 唯一事件流、规范序列化与签名
│  │  ├─ report.ts                    # 纯数据战报聚合
│  │  └─ index.ts                     # 对 run/view 暴露的稳定 API
│  ├─ run/
│  │  ├─ types.ts                     # Run / Round / Prep / 命令与结果
│  │  ├─ config.ts                    # 已标定经济、稀有度五旋钮
│  │  ├─ seed.ts                      # 分域 salt 派生，避免抽样互相污染
│  │  ├─ catalog.ts                   # 新可玩池 manifest、链和稀有度元数据
│  │  ├─ opening.ts                   # 开局 3 选 1
│  │  ├─ shop.ts                      # 可见池、抽样、配额、保底、刷新
│  │  ├─ loadout.ts                   # 购买校验、前置替换、编队与站位
│  │  ├─ enemy.ts                     # 敌方阵容、情报、曲线、Boss
│  │  ├─ economy.ts                   # 连胜败、利息、生命、终局
│  │  ├─ campaign.ts                  # 纯 Run 状态机与 Setup 冻结
│  │  └─ benchmark.ts                 # 六英雄新池 50 轮自动策略实测
│  ├─ view/
│  │  ├─ palette.ts                   # 有限色板与线宽
│  │  ├─ coordinates.ts               # 格中心 → 像素，只属表现层
│  │  ├─ playback.ts                  # 固定 tick 累加器、倍速/暂停/跳过
│  │  ├─ board.ts                     # 9×12 六边形格盘与格域
│  │  ├─ unit-view.ts                 # 程序化单位、阴影、状态与吟唱
│  │  ├─ battle-view.ts               # 事件消费、补间、y 排序、生命周期清理
│  │  ├─ hud.ts                       # 相位、影辉、意图与四项观战控件
│  │  └─ report-panel.ts              # 战报归因展示
│  ├─ ui/
│  │  ├─ app.ts                       # opening/battle/settlement/prep/ended 页面状态
│  │  ├─ opening-screen.ts
│  │  ├─ preparation-screen.ts
│  │  ├─ shop-panel.ts
│  │  ├─ roster-panel.ts
│  │  ├─ formation-editor.ts
│  │  ├─ loadout-editor.ts
│  │  └─ run-end-screen.ts
├─ tests/
│  ├─ sim/                            # 几何、机制、四门槛、五镜像等
│  ├─ run/                            # 种子、商店、前置、结算与 50 轮
│  └─ fixtures/                       # 最小 Setup 与基线签名
├─ tsconfig.test.json                 # 编译 src + tests 供 Node 内置测试器运行
└─ package.json                       # 增加 test 脚本，不引入测试框架依赖
```

依赖方向固定为：

```text
sim.content → sim → run → ui
                  ↑       ↓
                  └────── view → PixiJS
```

更具体地：`sim` 不依赖 `run/view/ui`；`run` 只依赖 `sim`；`view` 可读 `sim` 类型和只读快照；`ui` 组合 `run + view`。测试递归扫描 `src/sim`、`src/run`，发现 `pixi`、`Math.random`、`Date.now`、DOM 全局访问即失败。

### 测试工具约定

当前工程只有 TypeScript/Vite，没有测试运行器。使用现有 `tsc` 编译测试，再使用 Node 内置 `node:test` 与 `assert`，不新增依赖。`.test-dist/` 加入 `play/.gitignore`，测试后由脚本清理或保持为忽略的生成物。

建议脚本：

```bash
npm run test:sim       # 编译并运行 sim 测试
npm run test:run       # 编译并运行 run 测试
npm test               # 全部自动化验证
npm run build          # 阶段 4 起必须通过
```

## 三、阶段 1 · 纯逻辑模拟内核 `play/src/sim/`

### P1.0 冻结迁移基线与测试入口

- [ ] 记录当前原型四门槛、五镜像、WARD、MIX 的机器可读摘要。（2026-12-23 遗留：未另存独立机器摘要文件，测试每次现跑现算并断言阈值）
- [ ] 为基准对局、三派系、混编和 WARD 各选固定种子，保存旧事件流签名作迁移对照。（2026-12-23 遗留：未落盘旧 golden 文件；以同种子双跑 `canonicalSignature` 与 `SKIP_EQUIVALENT` 验证当前逐位一致）
- [x] 建立 TypeScript 测试编译与 `node --test` 入口；测试失败返回非零退出码。
- [x] 增加依赖方向、禁止战斗内随机和禁止浮点血量比较的结构测试。

**完成条件**：空实现前测试工具能运行并正确报告失败；基线数据可追溯至当前原型，而非手填预期。

### P1.1 类型、常量、随机与几何

- [x] 定义 `HeroDef / SkillDef / StatusDef / Effect / Predicate / TargetSpec / ShapeSpec` 判别联合，关闭隐式 `any`。
- [x] 定义 `UnitSetup / TeamSetup / BattleSetup`，显式携带英雄、初始 offset `(col,row)`、`line`、4 槽与 policy。
- [x] 定义结构化 `BattleEvent`，事件载荷只含逻辑事实、单位 id、tick 和格坐标。
- [x] 移植 `COLS=9 / ROWS=12 / GAUGE=75 / MAX_TICKS=300 / TICK_MS=200`、能量、相位与影辉常量。
- [x] 移植 Setup 期 `lcg/hash32` 所需能力；把随机 API 限制在 `createBattle`，`step` 不接收 RNG。
- [x] 实现 offset `(col,row)` ↔ axial/cube 转换、六邻域、格距、镜像、阵营局部坐标、ring/line 格集合。

**单元验证**：邻格距离 `1`、三步距离 `3`、六邻域数量与边界、镜像等距、line 主轴、所有排序破平对称。

### P1.2 内容资产迁移

- [x] 迁移旧四英雄、`t1..t4`、`zone/mark/shift`、三套行站位、四套列阵型与敌方 archetype，供门槛 fixture 使用。
- [x] 逐字迁移六名 MVP 英雄当前白板与 12 张链卡，不从 Wiki 反向复制可能过期的数值。
- [x] 迁移 40 张保留真卡、20 个状态和 `COUNTER_TALENT / COUNTER_WARD_TALENT`，保留 `describe` 与表现 `fx` 的字段边界。 （注：正式客户端 `STATUS_LIST` 后续已扩为 26 个 = 20 legacy + 6 MVP）
- [x] 为 MVP 技能（SkillDef）增加 `prerequisite` 和链层元数据：`talent → L2 → L4`；不把 L4 自动映射为某个稀有度。
- [x] 写资产完整性测试：id 唯一、前置存在、技能数值完整、目标/形状合法、效果注册存在、描述含条件/档位/数值。

### P1.3 索敌、移动、目标与策略裁决

- [x] 实现最近敌索敌、idx 破平、粘滞保持、失效重选；射程外不重选。
- [x] 实现射程环落点、后排本方半区限制与压线推进。
- [x] 移动分三段：统一失效目标校验 → 基于只读占位快照计算一步意向 → 稳定交错序提交。
- [x] 实现批级候选集与形状格集合求交、`stable/nearest/lowest/highest_hp_percent` 排序和 limit。
- [x] 实现成员覆盖的 limit/形状收窄校验，禁止借覆盖扩大命中面或改写粘滞目标。
- [x] 合并旧策略 id 与 MVP 条件谓词到注册表；覆盖 `all_of/any_of/not` 所需组合能力与可读理由。
- [x] 实现唯一 `choose`：射程与资源过滤 → `band → slotOrder → 定义序` → 单位内互斥 → 普攻兜底。
- [x] 普攻重置槽 0 CD；`choose` 同时产出实算行为和 `intent/intentReason/移动目标格`，不另写预告算法。

### P1.4 状态与效果闭集

- [x] 实现多状态实例：`id/category/stacks/remain/age`，支持 `refresh` 与 `independent`。
- [x] 实现精确类别层数读取，不再把 `prey/root/dawn/sewage/affliction/breach` 当成等价 mark。
- [x] 实现 `on_expire/on_tick/on_damaged` 及既有 `on_opportunity/on_applied/on_kill` 的登记入口；空效果状态只供读取。
- [x] 实现伤害、推/拉/换位、格域、挂载状态、量表、治疗、反照、类别引爆、类别额外伤害、自身层数增伤。
- [x] 推/拉/换位遵守占位与 INV-14；推/拉先基于同一坐标/占位快照规划，再提交，交换同时校验双方后排约束。
- [x] 护壁只拦截激活期间打向守方的 damage；在 tick 边界读取存活守方单位的 breach 类别并永久破防。
- [x] 保留格域作为空间条件；`in_zone` 不隐式扩大后续 damage 的 victims。
- [x] 非 damage 效果统一边界写入；触发器不能递归制造同 tick 可见输入，反照不重复触发受击反照。 （另修复持续时长原在次拍机会前提前递减导致 `duration=1` 不可见的问题：持续 N 拍恰好完整可见 N 拍）

### P1.5 Battle 生命周期、事件与战报

- [x] `createBattle` 深拷贝并冻结 Setup，完成全部 Setup 期抽样后初始化单位、占位、相位、状态、护壁和指标。
- [x] `step` 固定执行：时钟/相位 → HP 快照与量表/能量/CD → 护壁读取 → 移动 → 机会与 choose/起吟扣费或即时结算 → 边界状态与格域时长递减/到期登记 → 到期吟唱结算与作废 → 自治触发与非伤害效果/边界治疗防复活/击杀失活循环收口 → 单点终局。
- [x] 上述边界次序用事件 fixture 逐项锁定；若实际承接需调整，先更新本计划和差异记录，再改实现。 （差异已登记并同步 `01` §三：吟唱移至边界效果/死亡收口前结算、状态时长移至行动后边界递减；四门槛与五镜像重跑通过）
- [x] 吟唱命中后登记槽位、目标和剩余 tick；吟唱槽退出候选，施法者/登记目标失活则作废且不重选。
- [x] 死亡统一清理 HP、alive 与 occupied；同 tick 已获机会单位仍能行动；超时按存活 HP 总和裁定。
- [x] 事件覆盖移动、意图、机会、选择、伤害/治疗、状态挂载/触发/到期、位移、破防、死亡、吟唱起/成/废与结束。
- [x] 提供 `canonicalLog` 稳定序列化与签名；字段顺序固定，不包含 Map/对象插入序偶然性。
- [x] 提供 `runToEnd(battle)`，在同一个 Battle 上循环 `step`；提供只读 `getSnapshot` 和纯 `buildReport`。 （已补 `getSnapshot(battle)`，SKIP_EQUIVALENT 同步比对 log、summary 与 snapshot）
- [x] 战报聚合累计伤害前三及代表出手、条件回放、总伤/出手、相位影辉终值、关键位移/破防/状态触发。

### P1.6 阶段 1 自动化验收矩阵

| 验证 | 样本与断言 |
|---|---|
| 四门槛 1a | 三套行站位、统一 P_MIX、30 种子；最高/最低胜场跨度 `≥5` |
| 四门槛 1b | 四套列阵型、同一行配置、30 种子；胜场跨度 `≥5` |
| 四门槛 2 | 基准镜像与翻转先手均 `0:0:30`，同时记录总伤比 |
| 四门槛 3 | 基准平均局长 `25–40s`，超时 `≤3/30` |
| 四门槛 4 | 确定性 true；占位不重叠；基准占用格与粘滞指标不低于原契约；无死亡目标切换 `0` |
| 五镜像 | F2、F7、F9、MIX_A、MIX_B 各 30 种子，全部 `0:0:30` |
| WARD | 无护壁基准 `30/30` 胜；开护壁基准 `0/30`；单破壁 `30/30` 且破防 `30/30`；同值无破壁 `0/30`；结果可复现 |
| MIX | 两混编镜像过线；跨混编出现多类别共存；推/拉/换位、治疗、到期、受击反照、引爆等预期指纹非零；确定性 true |
| `SKIP_EQUIVALENT` | 同 Setup/种子，A 逐 tick 到终局；B 在 tick `0/1/17/50` 及临近终局点调用同一对象 `runToEnd`；规范事件流、最终快照、战报摘要完全相同 |
| 机制单测 | 状态叠层与独立倒计时、三类自治触发、三种位移、吟唱起/成/废、成员覆盖只收窄、边界写入下一 tick 可读、tick 边界死亡、反照不递归 |
| 架构 | `src/sim` 与 `src/run` 无 Pixi/DOM；`step` 无随机与时间读取 |

**阶段 1 出口**：以上测试全绿，`npm run test:sim` 可独立重复运行；所有合流差异已登记，不进入阶段 2 修补内核红灯。

## 四、阶段 2 · 战役循环与整备数据 `play/src/run/`

### P2.0 新池口径与本版内容占位

阶段 1 可先行。本版目标是搭通完整流程，以下口径已于 2026-12-22 确认：

1. **上场人数**：固定上限为 4，实际 `1..4` 人均合法。开局六人池抽 3 供免费选择，选择后名册和初始上场都只有该英雄，不自动补人；后续通过 4 格共享商店中的英雄商品扩充（每次刷新至多 1 名），任何时候都不得复制英雄凑队。
2. **可玩内容池**：以 6 名 MVP 英雄和 52 张技能图鉴资产建立新 manifest；当前商店池为 46 张前置可达卡（34 张旧卡 + 12 张 MVP 后继），前置为旧 `t1..t4` 的 6 张链卡因当前池无对应天赋根而隔离在商店外（图鉴保留并标商店外）。已删除的 264 生成卡与旧 304 卡分布不进入新池。
3. **稀有度占位**：本版不定新池稀有度。框架支持完整五档、配额与保底，并用测试 fixture 验证；正式六英雄 manifest 的稀有度字段允许 `null`，未标定内容走明确标记的占位获取规则，UI 显示“未定档”，不把占位值写成设计事实。12 张 MVP 后继的评分与定档留待后续内容丰富后处理。
4. **Boss 占位**：WARD 保留为 sim 验收 fixture；本版第 50 轮使用普通高难度机制阵容，不启用绝对护壁。可获得的 breach 对策与正式护壁 Boss 留待后续内容处理。

### P2.1 主种子与纯 Run 状态机

- [x] 定义可序列化 `RunState`：`runSeed/mode/round/life/gold/roster/team/loadouts/positions/shop/quota/pity/streak/enemy/history/ended`，`team.length` 合法域为 `1..4`。
- [x] 沿用整数 `derive(runSeed, round, salt)`，为 opening、enemy、battle、shop initial、shop refresh 分配固定 salt 域；新增抽样不能改变其它域结果。
- [x] 所有整备操作实现为命令函数，返回 `{ok, state, reason}`；UI 不直接修改状态。
- [x] 状态流：`opening → battle → settlement → preparation → 下一 battle`；第 1 轮按规格在开局后直接战斗，之后整备下一轮。
- [x] 每轮开战重新深冻结 Setup；战斗对象不保存经济，跨轮成长只经整备命令进入下一 Setup。
- [x] 同主种子 + 同命令列表重放，逐轮 Setup、商店、敌方情报、战斗事件与终局完全一致。

### P2.2 新池目录与稀有度占位

- [x] 建立 `catalog.ts` 显式 manifest：技能 id、链层、前置、所属链、可空稀有度、是否可直购、内容版本。 （补 `shopPool / contentVersion / chainRoot` 元数据）
- [x] 商店框架实现五档权重、价格、最低轮、配额与保底，并用带完整稀有度的测试 fixture 验证各分支。
- [x] 正式六英雄与 MVP 后继保留 `rarity=null / 未定档`；本版以独立的占位获取配置保证流程可玩，配置与代码注释均标明非定档事实。
- [ ] 新池 30 种子评分、12 张 MVP 后继评分元数据与正式稀有度快照留作后续内容任务，本阶段不勾选定档。（2026-12-23 遗留：需先在正式 sim 口径建评分探针并接 7 子维状态分）
- [x] 商店运行时不在开局临时跑评分；占位规则不得改英雄数值、槽序或战斗倍率。

### P2.3 开局、英雄名册与站位

- [x] `createRun(seed)` 无重复抽 3 个开局候选；`chooseOpeningHero` 免费、扣金为 0，名册与初始上场仅含选中的 1 名英雄。
- [x] 为初始英雄生成合法格位和槽 0，不自动补齐其余英雄。
- [x] 商店英雄商品只从本 Run 尚未拥有且合法的英雄中抽取（每次刷新 `35%` 概率出 1 个、随机占 4 格 1 坑）；购买价格锁 `[30,50,75]` 阶梯（第 4 笔起 75 金），支持买齐 6 人名册（G0-S2 修订）。
- [x] 买英雄只扩名册，不增上场人口上限；换上/换下保持 `1..4` 人且同英雄不重复上场，允许下阵到少于 4 人。
- [x] 站位命令校验己方 `6×9` 半区、边界与占位（line 亲和随英雄固定不改写）；交换格位提供 `swapHeroPositions` 原子操作。
- [x] 每名英雄独立保存 4 槽，不能把某英雄的前置用于另一名英雄解锁。

### P2.4 技能商店、配额与保底

- [x] 每个整备轮在公开敌方情报后生成**一个共享的 4 格商店**（技能商品与新英雄商品同店混排；第 1 轮开局直接首战、无整备商店；2026-12-24 G0-S2 取代 G0-S 按英雄分货架）。
- [x] 技能候选按名册全部已拥有英雄（含替补）各自计算：`offer` 绑定 `heroId`，仅纳入适配该英雄（专属链匹配槽 0 天赋、通用链人人适配）+ 该英雄未装备 id + 槽 `1–3` 当前链层推导（低层 + 直接后继并集，无该链装配层取入口）+ 稀有度最低轮次与配额的技能；购买时按 `offer.heroId` 当前 Setup 二次复检。
- [x] 稀有度非空时按 `层权重 × 当前可见层内张数` 抽层再层内抽卡；未定档（`rarity=null`）技能按链层单卡权重 `100/60/30/12` 加权无放回抽「（英雄，技能）对」；同批 `(heroId, skillId)` 对不重复，**不按裸 `skillId` 去重（不同英雄可同批刷出同一 `skillId`）**；空池显示空位而非死循环。
- [x] 每次生成/刷新以 `35%`（`HERO_OFFER_CHANCE_PERCENT`）概率从剩余未拥有英雄中抽 1 名放进随机一坑（每批 `0..1` 个英雄坑，其余坑抽技能；全拥有后全技能坑），价格锁 `heroPrice(purchasedHeroes)`；技能正式价格 `T1..T5=1/2/3/5/8`，未定档链层占位价 `L1/L2/L3/L4=2/3/5/8`；配额 `99/99/6/5/1` 按成功购买次数计。
- [x] 技能购买 `buySkill(state, offerId, targetSlot)` 目标英雄取自 `offer.heroId`（须在名册，替补可预购装配、上阵才进 Setup）；重新校验金币、offer 在共享货架且为 `kind:'skill'`、配额、目标槽 `1–3`、未重复装备同 id 与当前可见性，成功后扣金、消货架该 offer、记一次购买。
- [x] 刷新为 `refreshShop(state)`（不指定英雄），成本 `1`，递增全局 `shopRefresh` 并用独立 `SALT.heroOffer / heroOfferSlot / heroOfferPick` 分域抽样英雄商品，同种子同刷新序号逐位复现。
- [x] 保底 `K=3` 从第 10 轮起按轮记录连续无 T4+；刷新不重复增加“轮次干旱”计数，刷新触发保底或出现高层时清零 `pityDry`，无合法高层时不误计 `pityTriggers`。
- [x] 无可抽高层时保底自然让位，不凭空生成不符合条件的卡。

### P2.5 自由替换与重练（原「前置升级替换」，2026-12-24 G0-S 裁定重写）

- [x] 商店商品可装入指定出战英雄槽 `1..3` 任意格：空槽直装、非空槽覆盖任意旧卡（含 L1/L2/L3/L4 任意层之间互覆盖），新卡收全价、被覆盖旧卡移出不返金；槽 0 永远拒绝替换。本通用规则已吸收并替代同日早些时候的 G0-1 窄例外。
- [x] 链层可见公式与装备联动：装 L1 刷 L2、装 L2 刷 L1+L3、装 L3 刷 L1+L2+L4、装 L4 刷 L1+L2+L3（并排除自身已装备 id），无该链装配层刷入口；L4 被顶且槽内无其它同链层时回退入口重练，另有同链中间层则按剩余层继续刷后继。
- [x] 覆盖后槽位号不变（`slotOrder` 不变）；`prerequisite` 保留为链族谱指针（链归属 `chainRoot`、直接后继、低层可见推导与界面推荐），不限制购买覆盖槽位。
- [x] 非整备期、跨英雄货架 offer、错槽 `0`/越界、同英雄重复 id、金币不足、配额触顶、货架商品因换装备不再满足当前可见层、非适配专属链混入货架等拒绝分支均有单测。
- [x] 共享 4 格混刷与对级去重、每批至多 1 英雄及 35% 出现率区间、名册替补入池与预购装配（上阵才进 Setup）、英雄购买入名册不自动上阵与 `30/50/75` 锁价阶梯均已用单测验证（G0-S2）。

### P2.6 敌方情报、结算与 50 轮终局

- [x] 敌方由六英雄纯派系/混编阵容与机制 Setup 组成；类型差异走阵容、策略、目标/形状、状态和站位，不做纯数值倍率换皮。 （已修敌方去重与第 25 轮起 L4 同槽替换 L2）
- [x] 普通轮沿用 `pHard=1.1t² / pMid=1.8t` 作第一版对照，实测后判断它是否仍适合六英雄新池。
- [x] 情报包含下一轮的阵容、英雄、格位、策略、装配和特殊机制；生成时点早于购买/站位。 （`EnemyUnitIntel` 补 `policies` 字段并在情报卡显示策略；未启用护壁时无特殊机制加成）
- [x] 第 50 轮固定高难度机制阵容 Boss；本版不启用护壁，WARD 只保留验收 fixture。
- [x] 每轮按真实 Battle 结果结算：胜 `+3`、败 `+0`，连胜/连败对称首层边际 `0`、第 2 连胜/连败起每层 `+1` 截断 3 层，利息按本轮结算前持有金币 `floor(g×0.1)≤5`。
- [x] 仅 `winner=0` 为胜；失败或平局扣生命 `1`。生命归零立即失败；只有第 50 轮 Boss 取胜才通关。
- [x] 修正旧探针“任一早期胜场即可令 cleared 为真”的抽象口径，产品终局不得沿用该判断。
- [x] 观战投降仍按实际战斗结果结算；Run 层不能接收“直接判负”命令。

### P2.7 六英雄新池 50 轮成型实测

- [ ] 建立可复现自动策略：不买/只买英雄/只填 L1/主辅对+弹性/有余金就花，所有策略只调用正式 Run 命令。（2026-12-23 遗留：当前 `benchmark.ts` 只有 `autoPrepare` 单一策略（先买英雄再尽量买技能），多策略命令矩阵待 P3）
- [x] 至少跑现有标准 40 主种子，每条最多 50 轮；战斗调用正式 sim，不用查表代替胜负。
- [ ] 输出逐轮轨迹与机器摘要：通关率、失败轮、余命、胜负、金币/利息/支出、英雄买齐轮、3 槽填充满轮、首张 L2/L4 轮、主链 L4 轮、N=12 达成轮。（2026-12-23 遗留：部分完成：已有通关率/均轮/余金/购买数/填槽与 L2/L4 轮次及精简轨迹；主链 L4、N=12 达成轮未单列）
- [ ] 分桶统计敌方类型、稀有度露出/购买、配额触顶、保底触发、链覆盖次数、无法购买原因。（2026-12-23 遗留：多策略与稀有度分桶统计待 P3（当前稀有度全 null））
- [x] 同种子同策略双跑，逐轮命令、Setup、商店、战斗签名和最终汇总完全一致。
- [ ] 将“旧池 30–50% 通关 / 约 25 轮买齐三列”和“新池实测”并列，旧数字只作对照，不预设新池必须复现旧点值。（2026-12-23 遗留：新池旧/新对照表与成型多策略基准未齐）
- [ ] 若成型偏离 `1–10 填槽 / 10–25 起步 / 25–40 L4 / 40–50 验证`，先给出数据与调参建议，另经确认后调内容或经济，不在实现里暗调。（2026-12-23 遗留：当前 40 种子自动策略 0/40、均轮 10.1 偏离目标；按纪律留待 P3 联标，未暗调 HeroDef 或曲线）

**阶段 2 出口**：`npm run test:run` 全绿；六英雄均可经开局面/名册进入战斗，六条 L2→L4 链可购买替换；50 轮实测有机器结果和复现证据，阶段 1 测试仍全绿。

> 2026-12-23 出口核对：框架与测试出口全部通过（`test:run` 16/16、`test:sim` 30/30）；P2.7 的“30–50% 通关与成型节奏”属平衡标定目标而非框架实现，当前 40 种子自动策略基线未达成，按上方未勾项留入 P3。

## 五、阶段 3 · 简笔画 2.5D 观战表现 `play/src/view/`

### P3.1 Pixi 画布与固定步长播放

- [x] 用项目既有 PixiJS 8 API 初始化 Application、根 Container、resize 与销毁流程；零图片资产。
- [x] 建立米黄纸底、扁平色块、粗墨描边、有限色板和统一线宽。
- [x] 固定 `TICK_MS=200` 累加器驱动逻辑；渲染帧只负责插值，低帧率可追 tick，不用帧数代替逻辑时间。
- [x] 明确 Battle 事件按 tick 分组的消费协议；视图不能反写 Battle，也不能为了动画延迟而推迟逻辑事件。
- [x] 所有 Graphics、Text、ticker listener、DOM listener 在切换轮次时释放，避免重复订阅和残留单位。

### P3.2 六边形盘与 2.5D 单位

- [x] 将 9×12 even-r offset `(col,row)` 格中心映射到像素（奇数行左错半格），像素不回写 sim。
- [x] 绘制中线、双方半区、合法格、移动目标格、ring/line 命中预览和格域剩余状态。
- [x] 为六英雄建立可辨识的程序化轮廓、派系色彩和几何小标记；保持简笔画风格，不制作像素贴图。
- [x] 用椭圆阴影、基于 row/屏幕 y 的缩放与 Container 排序形成 2.5D；每帧按视觉 y 稳定排序。
- [x] 移动、推/拉/换位从逻辑 from/to 插值；伤害、治疗、反照、引爆和破防只消费事件，不自行判定命中。
- [x] 死亡在对应逻辑 tick 后播放退场；跳过时不逐条堆积补间。

### P3.3 可读反馈与四项控件

- [x] 单位 HUD 显示 HP、量表、能量/必要 CD、状态类别/层数/剩余 tick。
- [x] 显示下一行为、命中的 when 理由和移动目标格；信息直接取 sim 同一 `choose` 的 intent。
- [x] `castTime>0` 显示槽位与剩余吟唱 tick；完成/作废分别反馈。
- [x] 顶部显示 tick、昼夜、双方影辉和当前轮次。
- [x] 倍速 `1×/2×/4×` 只改累加器乘数；暂停只停推进，当前画面仍渲染。
- [x] 跳过在同一个 Battle 上 `runToEnd`，清空未播动画并进入最终战报；不新建模拟、不丢事件。
- [x] 投降只显示“放弃观战/弃局”确认与战报入口；不写 `ended`，实际结算仍由推进到终局的 Battle 结果决定。 （按钮与战报统一「弃局」文案，触发前弹 `confirm` 确认）
- [x] 战报面板展示伤害前三与代表出手、条件回放、关键状态/位移/破防、总伤/出手、相位影辉与终局原因。

### P3.4 阶段 3 验证

- [x] 自动复跑 `SKIP_EQUIVALENT`，确认接入播放器后没有第二条模拟路径。
- [ ] 手工逐 tick 对照一场 F2 vs F7 和一场 MIX：格位、目标、伤害、状态、吟唱、死亡与事件流一致。（2026-12-23 遗留：自动化逐 tick 与 runToEnd 的事件流及 getSnapshot 等价已在 30 种子验证；人工目视逐 tick 对照未做，保留未勾）
- [x] 分别实测 1×/2×/4×、暂停恢复、任意 tick 跳过、投降；最终签名一致，控件不改变胜负。（2026-12-23 已验：Edge CDP 实测 1×/2×/4×、暂停/恢复、跳过与原生 confirm 弃局取消/接受；跳过与弃局后的 RunState 均与 Node 直接 sim 结算逐字段一致；另有 30 种子多停止点签名与 getSnapshot 等价）
- [ ] 检查窗口缩放、常见桌面与窄屏布局、y 排序、单位重叠可读性和连续多轮资源清理。（2026-12-23 遗留：CDP 375×812 / 1280×900 多视口无横向溢出、开战按钮可达与连续两轮资源清理均已通过；人工目视单位重叠可读性与主观画面验收仍留档）
- [x] 再跑 `npm test`，确认 view 依赖没有反向漏进 sim/run。

**阶段 3 出口**：纯观战可完整播放、可跳过并出战报；四项控件不改变模拟；六英雄与核心状态在画面上可区分。

## 六、阶段 4 · 整备交互 UI 与上线恢复

### P4.1 串起完整网页流程

- [x] 新增 `play/index.html`、`src/main.ts` 和全局样式；Vite `base:'./'` 保持不变。
- [x] 开局页展示 3 个英雄候选及天赋/派系简介，选择后创建正式 Run。
- [x] 战斗页嵌入 Pixi 观战；结束进入结算摘要，再进入下一轮整备。
- [x] 终局页区分生命归零失败与第 50 轮通关，展示轮次、胜负、构筑和战报，可用新种子重开。 （终局补最终出战 4 槽详情；终局不再写活动存档，历史行 title 不再含事件流 JSON）
- [ ] 所有页面只派发 Run 命令；按钮禁用与错误提示使用命令校验结果，不复制一套业务判断。（2026-12-23 遗留：技能购买按钮已共用 `inspectSkillPurchase` 纯校验；部分其他按钮仍以金币等简单条件直接算 disabled，待统一收口）

### P4.2 整备期交互

- [x] 顶部常驻轮次、生命、金币、利息、连胜败和下一 Boss 提示。
- [x] 敌方情报在购买/站位之前可见，展示阵容、格位、策略、装配和特殊机制。
- [x] 名册/上场面板支持 `1..4` 人换上换下，展示六英雄白板、天赋和派系机制。
- [x] 站位编辑器支持选择单位后点空格移动、点另一名己方棋子或用下拉按钮原子换位，实时提示非法半区/越界/冲突。
- [x] 4 槽面板固定槽 0，显示槽 `1..3` 当前卡、下一节点、前置来源和距 L4 剩余级数。
- [x] 技能商店显示 4 个 offer、稀有度或“未定档”、价格、目标英雄、可填/可覆盖槽与不可购买原因。
- [x] 新英雄商品与技能在同一 4 格共享商店页签混排展示（标明至多 1 名、出现率与递涨锁价）；购买进名册不增加人口、不自动上阵（G0-S2 修订，原独立英雄商店页签已合并）。
- [x] 刷新显示成本与保底状态；配额显示“已购/上限”，不把露出次数当配额。
- [x] “冻结战前配置并开战”按钮标题中文化，只在 `1..4` 人出战时可用；开战后冻结 Setup、整备输入全部关闭。
- [x] 对窄屏采用面板分组/滚动，保证商店、情报、站位和开战按钮可到达。

### P4.3 恢复 Pages 全量发布

- [x] `.github/workflows/pages.yml` 恢复 `actions/checkout → setup-node → npm ci → npm run build → upload-pages-artifact → deploy`。
- [x] 使用 `package-lock.json` 对应 Node 版本和 `cache: npm`（按现有 Actions 标准配置），工作目录与 dependency path 指向 `play`。
- [x] 依赖 Vite 自动把 `play/public/wiki` 复制到 `dist/wiki`，首页构建产物与 Wiki 同包上传。
- [x] 删除“临时只同步 Wiki”的步骤与注释；不上传 `.test-dist`、原型输出或其它临时文件。
- [x] 更新 `README.md`、`CLAUDE.md` 中“src 为空/build 会失败/临时只发 Wiki”的旧说明。
- [x] `play/dist` 仍为生成物，不入库、不手改；本轮不 push。

### P4.4 最终端到端验收

1. `npm ci && npm test && npm run build` 全过。
2. `npm run dev` 打开 `/`：新种子 → 3 选 1 → 第 1 轮观战 → 结算 → 整备 → 冻结下一轮，流程无控制台错误。
3. 整备实际完成一次买英雄、一次买 L1、一次 L2→L4 覆盖、一次刷新、一次换人、一次站位调整；金币/配额/槽位与 Run 状态一致。
4. 战斗中实际使用倍速、暂停、跳过和投降；同种子结果一致，投降不误写模拟终局。
5. 用自动策略跑到生命归零和第 50 轮 Boss 胜利两个出口，UI 与结算正确。
6. `npm run preview` 检查 `/` 与 `/wiki/`；在项目子路径下验证资源相对链接和 Wiki 静态资源可访问。
7. 检查 `git status`，删除本轮产生的非必要日志/测试输出；只保留源代码、测试、计划与应更新的配置文档。

## 七、统一完成定义（Definition of Done）

只有同时满足以下条件，整个 `play/src` 实施才算完成：

- [x] 单一 TS 内核承接两套原型全部机制，四门槛、五镜像、WARD、MIX、`SKIP_EQUIVALENT` 全绿。
- [x] `sim/run` 零 Pixi、零 DOM、战斗内零随机；同主种子与整备命令可完整重放。
- [ ] 六英雄新池 50 轮实测完成，成型节奏数据、种子和策略可复核；未把旧 304 卡结论冒充新池结果。（2026-12-23 遗留：40 种子实测已跑但成型目标未达成（0/40、均轮 10.1），属 P3 平衡标定而非本轮修复）
- [x] 开局、上场 `1..4` 人、英雄/技能商店、前置替换、配额/保底、情报、利息与双终局均可玩。
- [x] Pixi 观战具备要求的全部视觉反馈与四项控件，战报能回答关键条件与胜负手。（2026-12-23 生产构建 Edge CDP 实测通过，0 控制台/页面/HTTP≥400 错误）
- [x] 首页游戏与 `/wiki/` 由完整 Vite 构建共同发布，构建与测试均通过。
- [x] 所有任务勾选均有执行记录；已知问题单列，不以“完成”掩盖未验证项。

## 八、建议提交切片与追踪格式

每个切片完成后先验证再提交，提交只包含对应文件；不 push。

1. `test: 建立原型迁移基线与 TS 测试入口`
2. `feat(sim): 合流六边形战斗与六英雄状态机制`
3. `test(sim): 接通四门槛五镜像 WARD MIX 与跳过等价`
4. `feat(run): 实现确定性战役商店与前置装配`
5. `test(run): 实测六英雄新池五十轮成型节奏`
6. `feat(view): 实现简笔画六边形观战与战报`
7. `feat(ui): 串起开局整备与完整战役流程`
8. `ci: 恢复游戏与 Wiki 全量 Pages 发布`

执行记录模板：

```text
| 任务 ID | 完成日期 | 提交 | 验证命令 | 结果/差异 | 后续 |
|---|---|---|---|---|---|
| P1.0 | 待填 | 待填 | 待填 | 待填 | 待填 |
```

### 当前风险与对应控制

| 风险 | 控制方式 |
|---|---|
| 两套原型移动、状态和目标细节不同，合流产生隐性漂移 | 先固定事件基线；采用单一规范语义；所有差异随四门槛/五镜像记录 |
| 旧 304 卡稀有度分布被套用到新六英雄池 | 正式 manifest 允许未定档；占位获取规则明确标识，定档留待后续内容 |
| 开局选 1 人与上场人数规则冲突 | 上场合法域 `1..4`，初始仅所选英雄，不自动补人 |
| 绝对护壁 Boss 没有可获得的 breach 对策 | 本版 Boss 不启用护壁，WARD 仅作验收 fixture |
| 视图为了动画另算意图或跳过 | 唯一 `choose`、唯一 Battle、`runToEnd` 与签名测试 |
| 50 轮实测被旧查表结果替代 | benchmark 只能调用正式 Run 命令和正式 sim 战斗 |
| Pages 恢复后 Wiki 丢失或资源路径错误 | 构建后检查 `dist/index.html`、`dist/wiki/`，preview 验子路径 |

## 九、执行记录

| 日期 | 状态 | 内容 |
|---|---|---|
| 2026-12-22 | 计划完成 | 核对当前原型并跑通四门槛、五镜像、WARD、MIX 基线；等待计划确认后进入 P1.0 |
| 2026-12-22 | 阶段 1 完成 | `npm run test:sim`：16/16；四门槛、五镜像、WARD、MIX、SKIP_EQUIVALENT 全过 |
| 2026-12-22 | 阶段 2 框架完成 | `npm run test:run`：7/7；开局 1 人、1–4 人编队、商店、前置、配额保底与结算已接通；正式稀有度和护壁 Boss 保持占位 |
| 2026-12-22 | 六英雄 40 种子实测 | `RUN50|seeds=40|victories=0|averageRound=11.15|averageLife=0|averageGold=23.7|averageSkillPurchases=3.3|averageHeroPurchases=0.075|filledSlotsRound=5|firstL2Round=4.25|firstL4Round=16.5|allHeroesRound=null`；40/40 到达终局，作为未定档框架基线，不作平衡调参 |
| 2026-12-22 | 阶段 3/4 实现 | Pixi 观战、四项控件、战报、开局/整备/终局 UI 与 Pages 全量工作流已接通；`npm run build` 已通过 |
| 2026-12-22 | 最终验证 | `npm ci --prefer-offline --no-audit --no-fund` 成功；`npm test` 23/23；`npm run build` 成功；Edge 实测开局→观战控件→跳过→战报→整备→技能购买→刷新通过，控制台无错误；`/` 与 `/wiki/` 均 200 |
| 2026-12-23 | 审计 P0 核心修复 | 提交 `0f1da17`：修复吟唱次拍边界结算/起吟扣能量 CD/每拍边界作废、边界治疗防复活、状态/格域完整 N 拍可见；ring center=self、射线 lineCells、多格推拉与换位、MVP maxHits 折价；稀疏槽与 unit.policies 覆盖；英雄可买满 6 人、6 张不可达旧链卡隔离、敌方 L4 替换 L2 与去重、连胜败首层对称、刷新保底清零；终局存档清理、历史行去 JSON、存档校验、Wiki 离线回退与事件补全。复验四门槛/五镜像/MIX/SKIP 全绿；WARD 测试改用无敌方输出的隔离变量对照盘验证破壁机制，避免与 MVP AoE 平衡耦合。 |
| 2026-12-23 | 审计 P1 契约与体验闭环 | 注册式谓词表（chance 恒假、三档阈值、phase_is 参数化、enemy_charging 读 intent、target_selectable/targetLost 同源）、evalWhen 纯读（消费标记移到行为承诺时）、branches/sink/sinkScope/twin、动态 describeBranch；战报代表出手/零伤条件回放/keyEvents/终局原因；6 英雄造型配色、能量/冷却/状态剩余/吟唱倒计时、伤害治疗飘字、技能程序化 FX、退场动画、ring/line 意图预览、格域剩余标签、暂停冻结 FX、弃局确认与 ReportPanel 清理；整备距 L4 级数、策略覆盖含沿用缺省、商店稀有度/配额/保底/槽位原因、顶栏利息/连胜败/Boss/常驻情报、原子换位、结算拆奖与终局 4 槽。 |
| 2026-12-23 | 审计 P2 Wiki 与文档同步 | 新建可追踪静态源 `wiki/` 与 `npm run build:wiki`；`build-wiki-entities.cjs` 直接读 `play/src/sim/content/`、`labels.ts` 与 `run/catalog.ts`，52 张技能图鉴（46 商店在售、含 12 张 MVP 链卡；6 张旧天赋链隔离）、26 个状态（补 st_breach，5 条数值冲突消除）、11 条 bandTag 与折价/时机文案修复、3 处 aria-labelledby 修复；even-r SVG 590×490 与坐标说明替换，生成后整目录替换 `play/public/wiki/`，104 条静态搜索索引 0 断链。同步 00/01/03/04/05/07/10 与 CLAUDE.md，并回填本计划。 |
| 2026-12-23 | 本轮自动化验证与基准 | `npm run test:sim` 30/30；`npm run test:run` 16/16；`npm test` 88/88；`npm run build`（tsc --noEmit + vite build）通过；`benchmarkRun(BENCHMARK_SEEDS)`（40 种子真实 sim、单一 autoPrepare 策略）= `seeds=40, victories=0, averageRound=10.1, averageLife=0, averageGold=15.65, averageSkillPurchases=3.02, averageHeroPurchases=0, filledSlotsRound=6, firstL2Round=4, firstL4Round=7, allHeroesRound=null`（直接给足金币的 buyHero 单测已证明 6 人可买满且 allHeroesRound 可达；自动策略活不到攒够首档 30 金，50 轮曲线留 P3 标定）。浏览器端到端复验结果见下一条记录。 |
| 2026-12-23 | 30 种子复现/分布与 Edge 端到端复验 | 提交 `0f1da17`：① 30 种子同种子双跑 + 种子派生随机停止点 `runToEnd` 的 `log`/`getSnapshot` 全等；基准分布 `[22,8,0]` 均 `131.13` 拍，`MIX_A vs MIX_B` 为 `[0,30,0]` 均 `71` 拍（分布记录，不作改值依据）；30 条自动战役同种子整条 Run 双跑 `serializeRun` 逐字节一致（终轮均值 `10.87`、范围 `10–35`）。② 本机 Edge `--headless=new` 经 CDP 对生产构建在模拟项目子路径 `/sub-mpcg-check/` 下跑通 **17/17 场景**（含 4 个原生 confirm 弹窗事件）：3 选 1 画布、倍速/暂停、弃局取消与确认、跳过与直接 sim 逐字段一致、顶栏/情报、策略覆盖与沿用缺省、商店适配校验一致、购买/刷新/买英雄/原子换位、L2→L4 与距 L4 联动、375×812 与 1280×900 布局、Wiki 子路径返回链接与动态图鉴（MVP 12/隔离 6/商店 46/26 状态）、连续两轮无残留 DOM/canvas、生命归零终局清档且首页继续禁用、第 50 轮 Boss 合法构筑真实胜利终局与 16 槽详情；浏览器 `console.error`/未捕获异常/HTTP≥400 响应均为 0。 |
| 2026-12-23 | `0f1da17` 复检补修 | 基于 `0f1da17` 补修 8 项残余问题（友方批级吟唱敌方覆盖落空、`settleBoundary` 失效吟唱当拍作废、`StatusDef.radius` 触发、`status.used` 追踪、镜像对称 `lineCells`、`describe` 收窄作用域、`% COLS`、混合评级商店防护；Pixi 轮廓闭合、吟唱 0-based+技能名与退场清字、吟唱期范围预览、战报零伤功能文案与档位、图鉴计数 52、布阵换位模式开关；`wiki/` 文案矛盾与重复句修正并重建）。 |
| 2026-12-24 | G0-1 链覆盖规则修订（方案 A，工作区未提交；后被同日 G0-S 吸收替代） | 主人裁定：天赋链 L2（前置在槽 0）除填空装配槽外，可覆盖装配槽中 `prerequisite=null` 的 L1 基础卡（L1 移出不返金，不可覆盖其它 L2+，槽 0 不动）。同步 `loadout.ts`、`campaign.test.mjs`、`docs/ddd/04`、`docs/ddd/07`、本计划与 `wiki/` 前置链说明；当时验证 `npm test` 95/95 与 `npm run build` 通过。 |
| 2026-12-24 | G0-S2 共享 4 格混刷商店 + 英雄商品同店（主人批准 35% 并追加修正对级去重，工作区未提交；取代 G0-S 分货架与 G0-S v1 同批 `skillId` 去重默认） | 商店改为单一 4 格共享 `state.shop`（判别联合 `kind:'skill'|'hero'`）与全局 `shopRefresh`；技能按名册全部持有英雄各自可见集生成绑定 `(heroId, skillId)` 对，按对去重、跨英雄可同批同 `skillId`；每次刷新 `HERO_OFFER_CHANCE_PERCENT=35` 概率抽 1 名未拥有英雄随机占 1 坑（每批 ≤1 英雄），价格锁 `30/50/75`；技能买给 `offer.heroId`（含替补名册预装配、上阵才进 Setup）自由覆盖槽 1–3；英雄 `buyHero(state, offerId)` 入名册不自动上阵；UI 合并为「布阵/装配/商店」三页签并公开概率与价权；`heroPrice` 移至 `config.ts` 消除循环依赖。同步 `04/00/06/07/09/10`、`CLAUDE.md` 与 Wiki；`npm test` 98/98、`npm run build` 通过；Edge 无头实测同一货架两张同名 `斥候探针` 分属 `h04A` 出战与 `h05B` 替补同时在架、买替补装另一同名 offer 保留、买英雄名册 2→3 出战不变（不自动上阵）、刷新后自然出现两张同名 `时空行商` 分属不同英雄，0 控制台错误；40 种子基准 `victories=0, averageRound=12.1, averageGold=19.575, averageSkillPurchases=4.125, averageHeroPurchases=0.25, filledSlotsRound=5.075, firstL2Round=7.8, firstL4Round=null`，同种子双跑 `serializeRun` 一致。 |
| 2026-12-24 | G0-S 按英雄独立商店 + 链层可见公式 + 自由替换/重练（主人批准并定 L1–L4 可见结构，工作区未提交；商店粒度后被同日 G0-S2 取代） | 商店改为按出战英雄各自独立 4 坑与独立 `shopRefresh[heroId]`/`heroShopSalt` 刷新；只刷适配（槽 0 天赋链或通用链）且未装备技能，链层按「更低层 + 直接后继」并集（空则入口）可见；购买可自由覆盖槽 1–3 任意格（收全价不返旧金），槽 0 不动；`prerequisite` 转为链族谱元数据；未定档链层价 `2/3/5/8`、权重 `100/60/30/12`。同步 `types/config/seed/shop/loadout/campaign/benchmark/persistence/app.ts/styles.css`、相关测试、`CLAUDE.md`、`docs/ddd/00/04/06/07/09/10` 与 `wiki/` 源（含 `build-wiki-entities.cjs`、`build-wiki.cjs` 自检日期与价签）并 `npm run build:wiki` 整包替换；`npm test` 96/96、`npm run build` 通过；40 种子基准 `victories=0, averageRound=10.2, averageSkillPurchases=3.3, filledSlotsRound=5.1, firstL2Round=7.5, firstL4Round=9`，同种子双跑 `serializeRun` 逐字节一致。 |
| 2026-12-25 | `G0-T` 天赋摘到独立天赋槽 + 4 个装配槽（主人提出并拍板，工作区未提交） | 取代旧「4 槽 = 槽 0 天赋 + 槽 1–3 装配」：天赋移到槽外独立天赋槽（`Unit.talent / talentCd / talentPolicy`、`HeroRunState.talentPolicy`），不占装配槽、不可替换、不进商店，仍自动参与仲裁且保留同档天赋优先（内部 `TALENT_SLOT = -2`）；`hero.slots` 与 `Unit.skills/cd/policies` 均为长度 4 的纯装配槽（下标 `0..3` 对应界面槽 `1–4`），初始全空、自由覆盖收全价不返金，专属 `L2/L3/L4` 集齐后第 4 槽可放通用卡；专属链适配改认英雄自带天赋 id，`filledSlotsRound` 改为 4 装配槽全满，`SAVE_VERSION` 升 `2` 并拒收含天赋 id 的 `slots`（旧 v1 存档自动清理）。同步 `sim/run/view/persistence/app/styles` 与测试、`CLAUDE.md`、`docs/ddd/00/03/04/07/09/10` 与 Wiki 源；商店与价权及 `L01`（待实装 1/3）、`L02`（待实装 2/3）均不在本轮改动内。 |
| 2026-12-25 | `H02 v2` `h05B` 全链极简整合与围困定身规则（主人对整合案选项 A 回 `过`，当轮整批实装，工作区未提交） | 独立天赋 `t05B` 改名「圈定猎场」并改为 `when:not_in_zone` 铺 `hex_zone(radius:1, ticks:15)`（保留 12 伤，去 `st_prey` 挂载与 `prey` 标记体系）；`sk_l2_05B` 改 `band:2/cd:8` 单体 `damage:18 + mark(snare,10)`（条件 `in_zone` 且缺 `snare`，去 `pull` 与 `gauge_shift` 与自带格域）；新建 `sk_l3_05B`「猎场贯刺」`line length:3, limit:3, dmg:66`（折后 22）`band:3/cd:14/cost:3`、`when:in_zone`、`prerequisite:sk_l2_05B`；`sk_l4_05B` 改挂 `sk_l3_05B`、改 `single` 单体 `dmg:36`、`band:3/cd:18/cost:4`、`when:in_zone`（去环折价与 `prey` 加成）。新增 `not_in_zone` 谓词（`PredicateType`/`PREDICATE_REGISTRY`/`STRING_TEXT`/`STRING_WHEN_LABELS`）与 `moveAll` 的 `snare` 定身规则（锁自主走位 `moveDest=null`、量表照涨可原地出手、外力推拉换生效、到期恢复、上限 1 层无自治伤害、不占 `StatusDef`）；`snare` 中文映射「围困」。`enemy.ts` 不改（敌方 25+ 默认 L3+L4 由天赋格域兜底）；池计数图鉴 `54` / 商店池 `46` / MVP 链卡 `14` / 商店外 `8` / 状态 `26`。同步 `types/mvp/battle/policy/describe/labels.ts`、生成器与自检、`wiki/` 源、`00`/`11` DDD 与 `CLAUDE.md`；`npm run build:wiki`（104 索引 0 断链）、`npm test` **123/123**、`npm run build` 全绿；40 种子基准 `victories=0, averageRound=10.35, averageGold=17.625, averageSkillPurchases=4.275, averageHeroPurchases=0, filledSlotsRound=6, firstL2Round=8.25(12/40), firstL4Round=null(0/40)`，同种子双跑 `serializeRun` 一致；Edge CDP 生产实测 10 步全过、`FINAL ERRORS: []`。 |
| 2026-12-26 | `G0-MAXT` 单场战斗时限由 60 秒放宽至 180 秒（主人提出「有加速功能，60 秒没必要」，选项拍板 180 秒，当轮 `G0` 独立落盘，未 commit） | `sim/constants.ts` `MAX_TICKS` `300 → 900`（`TICK_MS=200` 不变），超时仍按双方存活总 HP 判定（相等为平局 `2`）；同步 `wiki/mechanics.html` 常量行并跑 `build:wiki` 更新 `play/public/wiki`、`docs/ddd/00` 常量表与 §五 rationale、`01` §五常量表。`npm test` **123/123**、`npm run build` 全绿；40 种子 `benchmarkRun` 与旧口径逐项一致、同种子双跑 `serializeRun` 一致；Edge CDP 生产实测开局/开战/倍速 `1×/2×/4×`/跳过/Wiki `900` 文案全过、`errors: []`。`H03` 批次的 `S07`/`S08` 定稿仍攒批未落 `mvp.ts`，待 `S09` 审完合批。 |
| 2026-12-26 | `H03 + S07 v2 + S08 + S09 v2` `h14A`「月圆药房·预服」全链整合（逐张审 `过`；L4 `dmg` 主人裁由 64 降为 42 后授权提交） | 独立天赋 `t14A`「预服药剂」不变；L2 `sk_l2_14A` 改名「护药温汤」`band:2/cd:12/cost:3`，`ally_hp_below(50)` 纯 `heal:22`（去 `band:0` 与 `gauge_shift:10`）；新建 L3 `sk_l3_14A`「月华药矢」`prerequisite:sk_l2_14A / band:3 / cd:8 / cost:3`，`has_ally_category(dawn)` → `damage:36 + gauge_shift(12, onSelf)`；L4 `sk_l4_14A`「满月反哺」`prerequisite` 改挂 `sk_l3_14A`、`band:0 / cd:10 / cost:4`，`hp_percent(50)` → `damage:42 + gauge_shift(24, onLowestAlly)`。落盘 `mvp.ts`（显式 `chainLevel/prerequisite`），`enemy.ts` 与状态定义 26 不变；同步测试链形组与计数（图鉴 `55` / 商店池 `47` / MVP 链卡 `15` / 商店外 `8` / 通用根 `32`），新增 `tests/sim/h14a-chain.test.mjs`（7 项）；同步 `build-wiki-entities.cjs` / `build-wiki.cjs` 自检与 `HERO_SUMMARY`、根 `wiki/` 源文案（`skills` 补第三条完整链样板、`heroes`/`index`/`gameplay` 计数与链名单），`00` §五 rationale 与 `CLAUDE.md` 同步。验收：`build:wiki`（104 索引 0 断链）、`npm test` **130/130**、`npm run build` 全绿；40 种子基准 `victories=0, averageRound=10.35, averageSkillPurchases=4.275, filledSlotsRound=6, firstL2Round=8.25(12/40), firstL4Round=null` 与上批一致，同种子复现一致；Edge CDP 生产实测逐级购买/第 4 槽通用/装配页/HUD 四技能名/跳过与下一轮/Wiki 筛选文案全过、`FINAL_ERRORS: []`。 |
| 2026-12-26 | 游戏端 UI 交互与技能/状态说明文案整体优化（主人提出：减少多余按钮与介绍文字、替换系统 select、减少滚动改弹窗 tips、技能内嵌状态介绍、文案去机械化；改完授权提交并推送） | `sim/describe.ts` 重写自然句式（`XX档 · 当…时：…（耗 X 能量，冷却 Y 拍）`，保留档位/条件/数值三要素与成员覆盖口径），`mount_status`/`mark` 内嵌真实状态/标记效果简述（自动读状态模板与全池消费者计算，纯数据 import 无循环依赖）；新增 `relatedInfoForSkill` 区分「本技能施加/条件读取」关联状态、`statusExplainFull` 自然状态说明，`labels.ts` 的 `skillSummary`/`statusFullText` 接入自然文案；Wiki 生成器 `playerDesc` 与状态说明同步内嵌自然文案、`codex.js` 状态列去重、`tick` 文案统一改「拍」。新增 `ui/tips.ts` 通用富内容弹窗浮层（悬停/点击钉住、自动防出屏、Esc/外点关闭、切页销毁）；游戏端 4 处原生 `<select>`（商店槽位、策略覆盖、布阵换位、图鉴层级）全部替换为自定义按钮组（策略 chips 点一下切换、槽位 1–4 小方钮带覆盖 tips 与局部高亮更新）；布阵去掉「换位模式」开关与重复敌情按钮改为直接点子换位/空格移动；删商店概率/权重/配额长段（收进规则 tips）与底部重复名册跳转 strip、删开局整链长文平铺（改链名 chips 弹详情）、删装配链族谱多行重复标签（收进 tips）；战斗 HUD 改左上角紧凑小框（按钮减为倍速/暂停/跳过/弃局/全图，意图只列我方短行动名不带公文 reason）；桌面整备三页与开局一屏无滚动。新增 `tests/ui/copy-and-tips.test.mjs`（3 项）锁无原生 select、内嵌状态文案与 tips 接线。 |
| 2026-12-26 | 三段固定相位：前 60 秒白天、后 60 秒黑夜、最后 60 秒炼狱（主人提出；炼狱规则经选项拍板为受伤加深 25% + 影辉照涨，独立相位） | 移除旧 60 拍昼夜交替与起始抖动偏移，改 `phaseForTick`：`1–300` 白天 / `301–600` 黑夜 / `601–900` 炼狱（`PHASE_SEGMENT_TICKS=300`），`MAX_TICKS=900`（180 秒）正好铺满三段；炼狱 `dealDamage` 伤害 `×1.25`（四舍五入保底 1），影辉在黑夜与炼狱每 12 拍 +1（上限 9），`phase_is` 支持 `hell` 且炼狱不触发夜限定条件；HUD 显示「白天/黑夜/炼狱 · 剩 X 秒」并切换标签色与画布三色天色。同步 `types/constants/battle/effects/policy/describe/labels/hud/report-panel/battle-view/styles`、DDD `00/01/02/06` 与 Wiki `mechanics`/`glossary`；新增 `tests/sim/phase-timeline.test.mjs`（4 项），`npm test` **137/137** 全过、`npm run build` 全绿，40 种子基准不变且同种子复现一致，Edge CDP 生产实测三段标签与天色依次正确出现、`FINAL_ERRORS: []`。 |
| 2026-12-26 | 相位节奏改为「30 秒昼夜两轮 + 炼狱白天/黑夜」（主人指示「30秒白天 30秒黑夜凑两个轮回 最后60秒炼狱白天 炼狱黑夜」，取代同日上方 60/60/60 初案） | 每小段 `PHASE_SEGMENT_TICKS=150`（30 秒），`PHASE_SEQUENCE` 为 `day/night/day/night/hell_day/hell_night`（拍段 `1–150/151–300/301–450/451–600/601–750/751–900`），合计 900 拍 = 180 秒铺满 `MAX_TICKS`；`PhaseChanged` 5 次（151/301/451/601/751）。普通白天不涨影辉，普通黑夜与两种炼狱段每 12 拍涨影辉（上限 9）；两种炼狱段伤害均 ×1.25（`isHellPhase`），均不触发普通夜限定 `phase_is('night')`/`night_shadow`；`phase_is` 支持 `day`/`night`/`hell`（炼狱通配）/`hell_day`/`hell_night`。HUD 显示「白天/黑夜/炼狱白天/炼狱黑夜 · 剩 X 秒」（每段重置 30 秒倒计时），四色天色（米白 / 深蓝 / 炼狱暖橙 `0x7d4328` / 炼狱暗红 `0x3d1c22`）。同步测试与 DDD `00/01/02/06`、Wiki `mechanics`/`glossary`、`CLAUDE.md`；`npm test` **137/137** 全过、`npm run build` 全绿，40 种子基准不变且同种子复现一致；Edge CDP 生产实测依次抓到六段「剩 30 秒」标签并核对炼狱白天/黑夜天色区分正常，`FINAL_ERRORS: []`。 |
| 2026-12-26 | 修复商店长描述导致无法购买 + 原生弹窗替换为自绘弹窗（主人反馈「商店界面技能描述太长 导致没办法购买了，还有alert界面目前好像还是用的系统默认的」） | ① 商店改为 2×2 宽卡网格（卡片高度随内容自适应），技能描述限 4 行省略（点击/悬停弹完整说明 tips），状态标签单行排列，购买控件 `flex-shrink:0` 不被压缩，`overflow:visible` 不裁按钮；窄屏（≤520px）或矮屏（≤640px 高）保留面板滚动兜底保证按钮可达。② tips 浮层改 `pointer-events:none`（不再拦截鼠标）并在 `pointerdown` 捕获阶段关闭非触发源浮层，鼠标移出即关（即使钉住也绝不挡购买按钮）。③ 新增 `src/ui/dialog.ts`（`confirmDialog`/`alertDialog` Promise 接口，手绘像素卡片样式，支持 Esc 取消、Enter 确认、Tab 焦点切换、点遮罩取消，危险操作默认聚焦「取消」，防叠弹窗与页面切换/战斗结束时自动清理），替换全部 3 处 `window.confirm`（新游戏覆盖存档、记录页清空记录、战斗 HUD 弃局）。新增防回归测试（禁止 `window.alert/confirm/prompt`、商店 line-clamp 与 dialog 样式），全量 `npm test` **138/138** 通过；Edge CDP 生产实测（监听 `Page.javascriptDialogOpening` 全程为 **0**）：三种视口（1366×860 / 1280×720 / 1024×768）共 75 批 225 个购买按钮坐标命中（`elementFromPoint`）测试全部 `clipped:0, covered:0, offViewport:0`，三个确认弹窗取消/确认分支全部符合预期。 |
| 2026-12-26 | 开局自带 10 金启动资金（主人提出「开局时给玩家一些启动资金」，选项拍板 10 金并保持选完直接开打第 1 轮流程） | `run/config.ts` 新增 `START_GOLD = 10`，`run/campaign.ts` 的 `createRun` 初始 `gold` 由 `0` 改为 `START_GOLD`；`chooseOpeningHero` 免费选英雄保留 10 金直接进第 1 轮，第 1 轮结算按原公式计息（胜后 14 / 非胜后 11）后于第 2 轮整备可用。同步 `campaign.test.mjs` 断言、`00` §五与开局表、`07` §一与价格注、`CLAUDE.md` 及 Wiki `gameplay.html` 开局行；40 种子自动基准对比明显改善（L2 种子 12→22/40、L2 均轮 8.25→5.14、买英雄 0→0.375/场），同种子复现一致。 |


### 2026-12-23 未勾子项汇总（自动从上方 `[ ]` 收集，供 P3/人工验收追踪）

**P1.0 冻结迁移基线与测试入口（2 项）**

- 未勾：记录当前原型四门槛、五镜像、WARD、MIX 的机器可读摘要。（2026-12-23 遗留：未另存独立机器摘要文件，测试每次现跑现算并断言阈值）
- 未勾：为基准对局、三派系、混编和 WARD 各选固定种子，保存旧事件流签名作迁移对照。（2026-12-23 遗留：未落盘旧 golden 文件；以同种子双跑 `canonicalSignature` 与 `SKIP_EQUIVALENT` 验证当前逐位一致）

**P2.2 新池目录与稀有度占位（1 项）**

- 未勾：新池 30 种子评分、12 张 MVP 后继评分元数据与正式稀有度快照留作后续内容任务，本阶段不勾选定档。（2026-12-23 遗留：需先在正式 sim 口径建评分探针并接 7 子维状态分）

**P2.7 六英雄新池 50 轮成型实测（5 项）**

- 未勾：建立可复现自动策略：不买/只买英雄/只填 L1/主辅对+弹性/有余金就花，所有策略只调用正式 Run 命令。（2026-12-23 遗留：当前 `benchmark.ts` 只有 `autoPrepare` 单一策略（先买英雄再尽量买技能），多策略命令矩阵待 P3）
- 未勾：输出逐轮轨迹与机器摘要：通关率、失败轮、余命、胜负、金币/利息/支出、英雄买齐轮、3 槽填充满轮、首张 L2/L4 轮、主链 L4 轮、N=12 达成轮。（2026-12-23 遗留：部分完成：已有通关率/均轮/余金/购买数/填槽与 L2/L4 轮次及精简轨迹；主链 L4、N=12 达成轮未单列）
- 未勾：分桶统计敌方类型、稀有度露出/购买、配额触顶、保底触发、链覆盖次数、无法购买原因。（2026-12-23 遗留：多策略与稀有度分桶统计待 P3（当前稀有度全 null））
- 未勾：将“旧池 30–50% 通关 / 约 25 轮买齐三列”和“新池实测”并列，旧数字只作对照，不预设新池必须复现旧点值。（2026-12-23 遗留：新池旧/新对照表与成型多策略基准未齐）
- 未勾：若成型偏离 `1–10 填槽 / 10–25 起步 / 25–40 L4 / 40–50 验证`，先给出数据与调参建议，另经确认后调内容或经济，不在实现里暗调。（2026-12-23 遗留：当前 40 种子自动策略 0/40、均轮 10.1 偏离目标；按纪律留待 P3 联标，未暗调 HeroDef 或曲线）

**P3.4 阶段 3 验证（2 项）**

- 未勾：手工逐 tick 对照一场 F2 vs F7 和一场 MIX：格位、目标、伤害、状态、吟唱、死亡与事件流一致。（2026-12-23 遗留：自动化逐 tick 与 runToEnd 的事件流及 getSnapshot 等价已在 30 种子验证；人工目视逐 tick 对照未做，保留未勾）
- 未勾：检查窗口缩放、常见桌面与窄屏布局、y 排序、单位重叠可读性和连续多轮资源清理。（2026-12-23 遗留：CDP 375×812 / 1280×900 多视口无横向溢出、开战按钮可达与连续两轮资源清理均已通过；人工目视单位重叠可读性与主观画面验收仍留档）

**P4.1 串起完整网页流程（1 项）**

- 未勾：所有页面只派发 Run 命令；按钮禁用与错误提示使用命令校验结果，不复制一套业务判断。（2026-12-23 遗留：技能购买按钮已共用 `inspectSkillPurchase` 纯校验；部分其他按钮仍以金币等简单条件直接算 disabled，待统一收口）

**七、统一完成定义（Definition of Done）（1 项）**

- 未勾：六英雄新池 50 轮实测完成，成型节奏数据、种子和策略可复核；未把旧 304 卡结论冒充新池结果。（2026-12-23 遗留：40 种子实测已跑但成型目标未达成（0/40、均轮 10.1），属 P3 平衡标定而非本轮修复）
