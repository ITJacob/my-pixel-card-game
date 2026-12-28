# CLAUDE.md

本仓库是**网页游戏实现（`play/`）+ 玩法规格（`docs/`）**。规格与代码不一致时以代码为准，文档判为待修。

## 铁律

1. **CardGame 仓库（`D:/Projects/CardGame`）是只读参考源**：取数对照可以，绝不写入。
2. **IP 占位符期**：派系「派系·壹…玖」、英雄「英雄·壹…肆」、技能与状态用 code name；全库禁出现旧 IP 专名。
3. **逻辑层是六边形格盘**：事件流记 offset 格坐标 `(col,row)`（`col∈0..8`，奇数行左错半格，内部按 `q = col − floor((row+1)/2)`、`r = row` 换算 axial/cube 计距与邻接），距离按格步数、攻击距离按格数；像素位置由格中心派生，不写回 `Battle`、不进事件流。`sim` 不得 import 任何 Pixi 模块；概率只在整备期与 `createBattle`（Setup 期）抽样。**整数化不等于格子**。
4. 格盘规格：`9 列 × 12 行`、每方 `6×9` 格；射程封闭档 `{1,3,4}`；破平一律投影到阵营局部坐标；每 tick 轮换先手起点、击杀在 tick 边界失活；`line=1` 后排不越中线、够不到目标时压到本方半区边界（INV-14）。
5. 数值锚点必须写 rationale 并登记 `docs/ddd/00-上下文地图.md` §五；**没有 rationale 的数不填**。
6. 技能 `describe` 必须含触发条件 + 档位 + 效果数值，与 `policy` / `effects` / `triggers` 对齐；`effects[]` 成员覆盖批级 `target` / `shape` 时须逐成员写清命中口径，不一致按真实 bug 处理（INV-11 不变）。**文案与 UI 交互约定（2026-12-26 优化批）**：`describeSkill`/`describeBranch` 用自然句式（`XX档 · 当…时：…（耗 X 能量，冷却 Y 拍）`）合并同目标重复前缀，且 `mount_status`/`mark` 直接**内嵌真实状态/标记效果简述**（数据自动读 `StatusDef` 模板与全池消费者，不 import `content/index.ts` 防循环依赖）；`skillSummary`/`skillCardText` 为卡面精简正文（去掉重复冷却能耗尾）。UI 侧不再创建原生 `<select>`，也不使用原生 `window.alert`/`window.confirm`/`window.prompt`：确认/提示统一走 `src/ui/dialog.ts`（`confirmDialog`/`alertDialog` 返回 Promise，`game-dialog-backdrop` 手绘卡片弹窗，支持 Esc/Enter/Tab 焦点循环，危险操作默认聚焦取消按钮，切页/战斗结束时自动关闭）；槽位选择、图鉴层级全部用自定义按钮组（`.slot-pick-btn`/`.codex-level-btn`）；游戏端已移除手动「技能出手策略」覆盖按钮（不再向玩家暴露常击/影辉/危急/双相 4 条原型预设，底层 `sim/policy.ts` 仅留作原型回归，技能按自带条件与档位自动出手）；商店固定 **2×2 宽卡网格**且 `.skill-desc` 限 4 行省略（点击/悬停弹完整 tips），购买区 `flex-shrink:0` 不可压缩，tips 浮层 `pointer-events:none` 且 `pointerdown` 捕获阶段关闭，保证购买按钮永远可见可点；解释性长文、链族谱、商店规则、状态详情统一走 `src/ui/tips.ts` 弹窗浮层（`attachTip`/`tipChip`/`helpDot`，挂 `document.body`、支持悬停与点击钉住、Esc/外点关闭、切页 `closeTipsNow`），关联状态以 `.status-chip` 小标签附在技能卡旁（实色=本卡施加、虚线 `需·` 前缀=条件读取），不必跳状态页查；战役内（开局/选敌/整备/观战/终局）共用常驻 Pixi 战场背景（首页、记录/排名、图鉴菜单页不变；战斗画布只创建一次，切页不销毁）；底部导航固定为「布局 / 装配 / 商店」（`src/ui/shell-layout.ts` 的 `PREP_NAV_ITEMS`），三个功能窗口常驻 DOM 并由激活态控制滑入/滑出视窗。点「开战」后功能窗口与底部导航全部滑出视窗，战斗结束完成结算后自动滑回（终局则浮出战役结果窗）。选敌、敌情与「开战」按钮只放在「布局」窗口内（首战选敌先在本地预览对手与背景敌阵，点「开战」才确认 `chooseEnemy` 并开战；`choose_enemy` 阶段允许调站位/上下阵，商店首战结算后开启），不再保留跨窗口常驻选敌栏或头部开战按钮。整备直接在背景 Pixi 格盘点己子选中/换位、点绿色空格移动（不内嵌重复 SVG 格盘）；横屏由全屏竖屏阻断层禁用底层交互并暂停回放，`manifest.webmanifest` 固定 `orientation: "portrait"`，阻断层提供全屏锁定按钮。**后续界面只考虑竖屏手机端，横屏模式禁用；界面设计第一原则是内容显示全（不截断、不重叠、不越界），第二原则是不要有滚动条，实在展示不下时精简卡面或走手绘弹窗。**
7. `archive/` 只读冻结；`play/public/wiki/` 是冻结发布快照，禁止在目录内逐文件手改，后续改动用整目录替换：静态页源放仓库根 `wiki/`，在 `play/` 运行 `npm run build:wiki`（数据由 `play/proto/build-wiki-entities.cjs` 直读 `play/src/sim/content/` 与 `labels.ts` 生成，SVG 取自 `docs/assets/hex-field.svg`），脚本自检后整目录替换快照。

## 架构大图

- **单人 PVE 战役循环**：开局随机 3 选 1 选英雄 → **首战敌方二选一（`choose_enemy`，选完即开战）** → 对局纯观战 → 金币 + 利息（及高危/中段 Boss 胜利赏金）结算 → 整备期（看情报 / 双选对手 / 买英雄 / 买技能 / 调站位 / 花金币刷新）→ **胜利进下一轮，失败或平局留在当前轮重战**（保留对手选项与已选对手，`shopRefresh += 1` 自动重刷一次商店）；生命 `10` 归零或第 `50` 轮终局 Boss 通关为终局。**独立敌对系统（2026-12-26）**：敌方改用独立内容池 `play/src/sim/content/enemies.ts`（8 小怪 `em_*` / 6 精英 `ee_*` / 4 中段 Boss `eb_mid_*` / 3 终局 Boss `eb_final_*`，技能不进玩家图鉴 58 / 商店 27 / 状态 26）；我方上场 `1..4` 人，敌方群怪/混编/终局上限 `MAX_ENEMY_UNITS = 6`；普通轮恒出 `[常规, 高危]` 2 选项（高危胜利额外 `+2/+3/+4` 金），每 10 轮（10/20/30/40）单选不重样中段 Boss（胜奖 `+4` 金），第 50 轮单选 3 选 1 终局大 Boss；`SAVE_VERSION = 3`。**游戏端与 Wiki 同步精简（2026-12-26）**：游戏端新增 `src/ui/icons.ts` 内联 14×14 SVG 图标体系（`unitStatsBar`/`skillMetaBar`/`iconStat` 替换纯文字数值行），移除阻断式全屏敌方情报弹窗 `.intel-modal-backdrop`，改为布阵侧栏内联 `己方 | 敌方 N` 切换面板（`.sidebar-mode-btn`），图鉴扩展为 4 页签（新增 `敌方 21` 与自定义档位筛选按钮 `.codex-tier-btn`）；Wiki 新增第 9 页 `wiki/enemies.html`（`build-wiki-entities.cjs` 生成 21 个敌方单位），`wiki/codex.js` 去掉原生 `<select>` 改为自定义 `.wiki-pill` 按钮并移除冗余展开字段块，全站页脚日期统一为 `2026-12-26`。主种子跨轮派生。战斗内零决策输入。
- **独立天赋槽 + 4 装配槽与 4 格共享商店（2026-12-24 G0-S / G0-S2、2026-12-25 G0-T 裁定）**：天赋摘在独立天赋槽（`Unit.talent` / `Unit.talentCd` / `Unit.talentPolicy` 与 `HeroRunState.talentPolicy`），随英雄自带、永不可替换、不进商店、不占装配槽；天赋仍自动参与 `choose` 仲裁（内部 `slot = TALENT_SLOT = -2`，保留「同档天赋优先于装配技能」的破平序，普攻 `slot = -1` 时重置 `talentCd`）。`hero.slots` 与 `Unit.skills` / `Unit.cd` / `Unit.policies` 均为**长度 4 的纯装配槽**（内部数组下标 `0..3` 对应界面槽 `1..4`），初始全 `null`；买后可自由覆盖该英雄 4 个装配槽任意旧卡（`buySkill`/`inspectSkillPurchase` 的 `targetSlot` 传内部下标 `0..3`，收全价、旧卡不返金，允许重练；`setPolicy` 用装配下标 `0..3`，天赋策略覆盖用 `setTalentPolicy`）——专属 `L2/L3/L4` 集齐后第 4 装配槽仍可放通用卡。只有一个 4 格共享商店与刷新（`refreshShop(state)` 花 1 金重抽整店）：技能候选按名册每名持有英雄各自「适配且未装备 + 链层可见」汇总，按 `(heroId, skillId)` 对去重（不同英雄可同批刷出同 `skillId`，绝不按裸 `skillId` 去重）；每次刷新另有在**金币足够当前招募价**（`state.gold >= heroPrice(purchasedHeroes)`）时 `35%` 概率刷出 1 名未拥有英雄商品（每批至多 1 个英雄坑，价 `30/50/75` 锁在 offer 上，买进名册不自动上阵）。名册越宽越稀释单人技能密度，形成「凑人扩队 vs 精养单人」取舍。链层可见 = 4 个装配槽已装节点的「同链更低层 + 直接后继」并集（无该链装配层时取入口），排除该英雄已装备 id；专属链适配看英雄自带天赋 id（`MVP_HEROES[heroId].talent.id`），不再读 `slots[0]`。`prerequisite` 是链族谱元数据，不限制覆盖槽位；未定档期链层占位价 `2/3/5/8`、权重 `100/60/30/12`。旧存档 `SAVE_VERSION` 升 `2` 并由 `isValidRunState` 拒绝含天赋 id 的 `slots`（旧 v1 存档自动清理）。`SkillDef` 是独立资产类，`HeroDef` 字段集不变。**开局启动金 `START_GOLD = 10`**（`config.ts` 常量，`createRun` 初始 `gold = 10`）：开局 3 选 1 选英雄本身免费不扣金币，`chooseOpeningHero` 保留 10 金并直接进第 1 轮战斗（流程不变），第 1 轮结算按原公式 `基础金(3/0)+连胜连败+min(5,floor(金币×0.1))`（10 金本金生 1 金利息，胜后 14 金、非胜后 11 金）后进入第 2 轮整备即可在商店消费。
- **`h05B` 猎场格域+围困定身链与 `snare` 定身规则（2026-12-25 `H02 v2` 裁定并实装）**：`h05B` 已接通 `L0 → L2 → L3 → L4` 四阶完整链。`h05B` 链不再产出或读取 `prey`（`st_prey` 保留状态定义、当前无直接产出）：天赋 `t05B`「圈定猎场」在目标不在格域内（新谓词 `not_in_zone`）时铺 `radius:1` 格域，`L2` 套索给圈内且无 `snare` 目标施加 `snare`（中文「围困」），`L3` 直线穿刺、`L4` 单体 36 重锤均只读 `in_zone`（天赋铺圈兜底使跳级缺 L2 或敌方不带 L2 都不哑火）。`snare` 用 `mark` fallback 载体（上限 1 层、无 `StatusDef`、本身不掉血），`moveAll` 对持有 `snare` 单位跳过自主走位（`moveDest=null`、不发 `UnitMoved`），但量表能量照涨可原地出手、外力推/拉/换照常生效、到期恢复。旧 L2 移除 `pull` 后全池暂无正式卡产出 `dir:'pull'`（引擎能力保留，测试用显式夹具覆盖）。
- **`h14A` 预服养药单链（2026-12-26 `H03 + S07 v2 + S08 + S09` 裁定并整批实装）与单场上限放宽（`G0-MAXT`）**：`h04A`、`h05B`、`h14A`、`h15A`、`h21A`、`h22B` **全部 6 名 MVP 英雄**均已接通 `L0 → L2 → L3 → L4` 完整单链（Phase A 收官；当前图鉴 **88** / 商店池 **57** / MVP 链卡 **48** / 通用卡 **9**（`6 L1 + 2 L2`「乘预告发 / 蓄势贯穿」`+ 1 L3`「夜幕落印」，全员精修收官）/ 商店外 **31** / 活跃自治状态定义 **6**（含 `st_morph` 巨兽变身；已清理 20 个旧空壳与 `st_prey`）/ 英雄 **16**（含 `h13A` / `h08A` / `h18A` / `h07A` / `h11A` / `h03A` / `h10A` / `h16A` / `h12A` / `h06A`，前排 8 : 后排 8，全 9/9 派系覆盖）；**图鉴扩展（2026-12-28）**：单一数据源 `play/src/view/codex-meta.ts` 驱动游戏端与 Wiki 同步展示 **状态图鉴 29 项**（6 自治 `StatusDef` + 23 规则状态/标记：9 正面增益 / 8 控制 / 4 减益 / 2 特殊标记，含 `guard` 坚壁、`sleep` 沉睡与全池自动扫描的来源/联动技能）与 **格域图鉴 5 类**（已实装 `hunt` 猎场 / `beacon` 日耀 / `wall` 阻挡地形 + 引擎预留 `hazard` 灼蚀 / `sanctuary` 庇护，明确阵营隔离与异类叠格互不覆盖规则）；`play/src/ui/app.ts` 扩展第 5 页签 `格域 5` 与 `.codex-status-group` 筛选按钮组，`wiki/statuses.html` + `wiki/codex.js` 新增 `#rule-status-codex` 与 `#zone-codex`；格域 `ZoneInstance` 已区分 `team` 与 `kind: ZoneKind`，`in_zone`/`not_in_zone` 默认只匹配己方信号格域，`wall` 阻挡双方移动与位移并触发壁咚；`h11A` 已引入 `shape:'chain'`、`conduit` 导雷正面增益与 `adjacent_ally_count` 谓词）。`h14A` 天赋 `t14A`「预服药剂」不变（布设 `band:1 / cd:7 / cost:3`，给缺药友方挂 `st_dawn` + 量表 6；药 8 拍在吃药者本人身上到期回 8 血、量表 +14，上限 2 层）；L2 `sk_l2_14A`「护药温汤」`prerequisite:t14A / band:2 / cd:12 / cost:3` 在友方低于 50% 血时纯回血 22（不碰药层、不刷药、不喂量表，12 拍冷却防连奶饿 L3）；新建 L3 `sk_l3_14A`「月华药矢」`prerequisite:sk_l2_14A / band:3 / cd:8 / cost:3` 在任一友方带 `dawn` 时单体 36 伤并给自己量表 +12（`onSelf`）；L4 `sk_l4_14A`「满月反哺」`prerequisite:sk_l3_14A`（改挂 L3）`band:0 / cd:10 / cost:4` 在敌血 `<50%`（`hp_percent`）时反制插队打 42 伤（`dmg` 由提案 64 降回旧值 42，主人拍板「奶妈伤害别太高」）并给生命比例最低友方推量表 24（`onLowestAlly`，不回血不刷药），保留原名「满月反哺」。四卡档位 `1/2/3/0` 互不相同故专属槽序无关；`enemy.ts` 不改（敌方 25+ 取 `L3+L4` 靠天赋供药给 L3、敌方残血窗给 L4 双路独立触发，不哑火）。单场战斗硬上限 `MAX_TICKS` 由 `300` 放宽为 **`900`**（`TICK_MS=200` → **180 秒**，超时仍按双方存活总 HP 判定、HUD 倍速 `1×/2×/4×` 与跳过不变）。**昼夜三轮回 + 六时段时序 + 正交炼狱环境（2026-12-27 更新，移除影辉）**：已彻底移除旧「影辉」计数（`shadow` / `shadow_compare`），改为每 `SUBPHASE_TICKS=50`（10 秒）推进的 6 时段循环：`dawn` 黎明 → `morning` 晨午 → `noon` 正午（同属 `phase='day'`）→ `dusk` 傍晚 → `evening` 夜晚 → `midnight` 深夜（同属 `phase='night'`），共 3 轮 900 拍（180 秒，`PhaseChanged` 触发 5 次 `value` `1/0/1/0/1`）；`battle.hell: boolean` 于第 `HELL_START_TICK=601` 拍起置 `true`（发 `HellEntered`），叠加伤害 `×HELL_DAMAGE_MULT=1.25`（四舍五入保底 1）。`phase_is` 正交判定支持 `day / night / hell / hell_day / hell_night` 及 6 个精确时段 `dawn / morning / noon / dusk / evening / midnight`；`night_shadow` 与 `sk_l1_nightfall` 改为「夜晚或深夜」。注意 `choose` 在粘滞敌不在射程内时不选任何技能；同档技能竞争看槽号（第 4 槽若放同 `band:3` 快冷却通用卡且排在 L3 前会抢 L3 机会）。
- **风味分层**：派系 = 共同信号 + 共享代价，家族 = 机制位签名，技能 = 签名下的字面量；同派系家族读同一信号但命中动作必须不同（`08`）。
- **评价与稀有度**：8 维权重（正 `76` / 负 `24`）把 `SkillDef` 字面量与 30 种子实测量折成分数 `0..100`；技能产生的状态另有 **7 子维状态子评分**（同构正 `76` / 负 `24`），作为 `D3` 的一半归一接入，8 维与分数域不变。5 层稀有度决定价格 / 出现权重 / 轮次 / 刷新 / 配额；组合技潜力权重 `18` 且受跨槽依赖折扣。**稀有度只作用整备期获取侧**，不改 `HeroDef` 数值、不改 `slotOrder`、不设属性维度；四条门槛属内核验收层，不进分数（`09`）。
- **效果与状态分工**：`target`（阵营 / 范围 / 排序键 / 上限 / 破平）与 `shape`（`single` / `ring` / `line`）是**结算批级**字段，`SkillDef` / `StatusDef` 各持一份缺省，`effects[]` 成员可带可选覆盖且只收窄不扩张；命中集整批只解析一次，不改粘滞目标。**触发时点归 `StatusDef.trigger`**，状态是自治触发逻辑的唯一持有者，响应式触发走结算期登记 + tick 边界落账，不新增求值入口。**Tier 1 轻量机制与 4 项重审（2026-12-26）**：已实装 `shield`（临时护盾池）、`vulnerable`（易伤 +25% 轻量标记）、`stun`（眩晕打断吟唱、禁移禁攻轻量标记，不占 26 `StatusDef`）、`displace.wallSlam`（推人受阻壁咚：必写 `displacedTick`、追加撞伤/眩晕/标记并溅射敌方阻挡者）及 `PolicyBranch` 分支级 `target/shape/radius/length/effects` 双形态；`sk_l1_probe` 改 `band:1 / cd:10 / dmg:12 + vulnerable 8拍`、`h04A` 天赋加壁咚且 L3 改 `ring 1` 群贴面单、`h05B` L2 恢复 `pull 1` 且 L4 改 `ring 1` 围困增伤+易伤、`st_dawn` 改 `independent` 独立计时且 `h14A` L2 加护盾 24 / L4 改昼夜炼狱双形态 `branches`。**`h15A` 护盾嘲讽反冲坦全链与 `taunt` / `shield_slam`（2026-12-26 `H04 v3 + S10–S12`）**：已实装 `taunt`（嘲讽轻量标记，打断进行中吟唱、强制锁定嘲讽者且只用普攻，嘲讽者阵亡或到期即解除，不占 26 `StatusDef`）与 `self_has_shield(min?)` + `perSelfShieldPct`；`t15A` 改 `maxStacks:1` 并套 18 盾（10 拍），L2「根墙引火」2 格环 12 伤 + 嘲讽 8 拍 + 28 盾，新建 L3「棘根震地」1 格环 22 伤（带嘲讽 +10），L4「磐石盾撞」`band:0 / cd:20 / self_has_shield(20)` 轰 `20 + 护盾 100%` + 4 拍眩晕。**`h21A` 毒燃传染催化单链与 `wound` / `spread_status` / `amplify_stacks`（2026-12-27 `H05 + S13–S15`）**：已实装 `wound`（重伤轻量标记，所有 `heal` 治疗量向下取整减半、不减护盾，不占 26 `StatusDef`）、`st_sewage` 真 `on_tick` 每 4 拍 4 血/层腐蚀 DoT（`sourceId` 归属、`isDot=true` 绕开反甲）、`spread_status`（单跳邻格传染）与 `amplify_stacks`（层数催化翻倍并续期）；`t21A` 点火附 8 拍重伤，L2「腐水漫溢」叠层并传染污水与重伤至 1 格内至多 2 敌，新建 L3「催化发酵」翻倍污水（封顶 5），L4「仓爆清算」`band:0 / cd:14 / sewage≥3` 1 格环爆。**`h22B` 援护卖血锁血反照单链与 `cover` / `self_damage` / `undying`（2026-12-27 `H06 + S16–S18`）**：已实装 `cover`（援护轻量标记，`onLowestOtherAlly` 分摊 50% 直接伤害给存活守护者且照常触反甲、互保不递归，不占 26 `StatusDef`）、`self_damage`（主动卖血不消盾不触反甲、保底留 1 血）、`undying`（锁血不死轻量标记，最低锁 1 血不阵亡且仍触反甲，不占 26 `StatusDef`）与 `damage.perMissingHpPct`（读拍初 `hpSnapshot` 对称）；`t22B` 收窄至 `<1` 层，L2「代偿援护」叠层+12 拍援护，新建 L3「放血记账」卖 24 血叠层+34 伤+扣 15 条，L4「本息反照」`band:0 / cd:18 / self_hp_below(50)` 6 拍锁血+`16 + 已损生命 25%`。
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
docs/ddd/07-战役循环上下文.md      大循环、Run/Round/Battle 三层、独立天赋 + 4 装配槽、整备期决策面、结算与终局、敌方情报
docs/ddd/08-派系与家族风味.md      派系共同信号、家族机制位签名、撞车裁判、风味准入卡
docs/ddd/09-技能评价与稀有度.md    8 维评分权重、状态子评分、组合技潜力、分数→稀有度→获取难度、配额与失败信号
docs/ddd/10-L2L3铺量方案.md        铺量方案与 12 条护栏（注：专属链出边 2026-12-25 已改判 out=1 一英雄一链 L0→L2→L3→L4，旧 out=2/N=12 测算仅作历史参考，现行规则见 04 §五与 plan/单卡逐审工作流与进度台账.md）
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
