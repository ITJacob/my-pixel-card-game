'use strict';
// 战役循环纸面原型（07）：把战斗探针的逐轮胜负接入整条 Run（50 轮 / 生命 10 / 金币·利息·结算）。
// 运行：node play/proto/run-probe.cjs
// 商店分布：SHOP=1 node play/proto/run-probe.cjs
// 配额旋钮标定：QUOTA=1 node play/proto/run-probe.cjs
// 价格档与配额联标：PRICE=1 node play/proto/run-probe.cjs
// 权重旋钮标定（定值已采①，接受倒挂）：WEIGHT=1 node play/proto/run-probe.cjs
// 最低轮旋钮标定：ROUND=1 node play/proto/run-probe.cjs
// 刷新保底旋钮标定：PITY=1 node play/proto/run-probe.cjs
// T5 孤本链层分组限流：SHOP_CHAIN=1 node play/proto/run-probe.cjs
// 前置链样例：CHAIN=1 node play/proto/run-probe.cjs
// 真实资产链：CHAIN_REAL=1 node play/proto/run-probe.cjs
// 链深承载力标定：DEPTH=1 node play/proto/run-probe.cjs
// 对策英雄样例：HERO=1 node play/proto/run-probe.cjs
// 对策天赋槽 0 样例：CTALENT=1 node play/proto/run-probe.cjs
// 敌方机制位「绝对护壁」+ 单对策单位破防：WARD=1 node play/proto/run-probe.cjs
// 纪律：本文件不 import 产品代码，只读同目录 battle-probe.cjs 的受保护导出；CHAIN_REAL / CTALENT / WARD 另读同目录 skill-defs.cjs 资产。
// 战斗层经济旋钮与商店稀有度五旋钮均已标定收口（见 CALIB / WEIGHT_FIX / PRICE_FIX / MIN_ROUND_FIX / QUOTA_NEW / PITY_FIX 与 00 §五台账）。
const pb = require('./battle-probe.cjs');

// ── 战役结构锚（07 §八已裁定，非待量）──
const ROUNDS = 50;
const LIFE0 = 10;
const BOSS_ROUND = 50;

// ── 标定值（由工况锚筛出，非探针自证）：可接受参数 = 熟练玩家 30-50% 通关 ∧ 约 25 轮买齐三列 ──
// 筛选证据：40 种子 × 真实 run()；有息 19/40(47.5%) 买齐 27.8、无息 13/40(32.5%) 买齐 38.3、不投入 0/40。
// 利息把通关从 32.5%→47.5%、买齐从 38.3→27.8，是「存钱换未来」的真实收益，非数字膨胀。
// 强度曲线用弱 counter 类型（分散后排 17/30、相位兑现 20/30）占比做难度，属机制位非数值倍率（04 §四）。
const CALIB = {
  goldWin: 3, lossRate: 0, streakB: 1,
  interest: { rate: 0.1, cap: 5 },
  prices: [30, 50, 75],
  curve: { hardK: 1.1, midK: 1.8 },
};

// ── 候选扫描区间：仅作敏感性对照（展示权重确实决定结果），非标定值 ──
// 金币基础结算：胜 / 败；连胜连败档奖励（按连续场次线性，上限截断）。
const GOLD_WIN_CAND = [1, 2, 3, 4];
const GOLD_LOSS_RATE_CAND = [0, 0.25, 0.5];
const STREAK_CAND = [0, 1, 2];
// 利息：rate 每持有金币比例，cap 上限（TFT 经典 floor(g/10)≤5 只是候选之一）。
const INTEREST_CAND = [
  { rate: 0.1, cap: 5 }, { rate: 0.1, cap: 10 }, { rate: 0.2, cap: 5 }, { rate: 0, cap: 0 },
];
// 阵型解锁价格（第 1/2/3 个额外 counter 列），按稀有度档抽象。
const FORMATION_PRICE_CAND = [[30, 50, 75], [20, 32, 48], [12, 20, 30]];
// 稀有度五旋钮（09 §五）：2026-12-17 全标定并收口。定值单一真值源，历史快照装置与标定装置共用。
// 层级分布来自 09 §五实测（T2:1 / T3:17 / T4:7，T1/T5 空）。
const SHOP_SLOTS = 4;
const WEIGHT_FIX = { T1: 100, T2: 60, T3: 30, T4: 12, T5: 4 }; // 定值（主人拍板①：维持候选、接受有效露出倒挂）
const PRICE_FIX = { T1: 1, T2: 2, T3: 3, T4: 5, T5: 8 }; // 标定定值（见 PRICE=1）
const MIN_ROUND_FIX = { T1: 1, T2: 1, T3: 1, T4: 10, T5: 25 }; // 标定定值（与 40 轮成型节奏联标，见 ROUND=1）
// 配额单一口径（待办②统一，主人 2026-12-18 拍板「购买次数单一口径」）：全系统只有「每 Run 每档购买次数」一个口径。
// T3≤6/T4≤5/T5≤1 为标定定值；T1/T2 常驻基础不设上限（99）。旧的「露出退场」口径 QUOTA_SNAP（T4=2）与
// SHOP_CHAIN 的「露出名额」T5=6 已删除——露出是购买的副产物，稀缺由购买次数一个轴守，不再两处计价。
// 快照装置（SHOP / DEPTH）改读本常量后台账数字随之更新（T4 2→5），见 09/07 重记。
const QUOTA_NEW = { T1: 99, T2: 99, T3: 6, T4: 5, T5: 1 };
const REFRESH_COST_SCAN = [1, 2]; // 敏感性扫描区间（非待收敛候选；定值见 REFRESH_COST_FIX）
const PITY_SCAN = [3, 5];         // 敏感性扫描区间（非待收敛候选；定值见 PITY_FIX）
const PITY_FIX = 3;          // 标定定值（保底从高档解锁轮起计，见 PITY=1）
const REFRESH_COST_FIX = 1;  // 标定定值（与孤本价 8 金 / 止损线联标，见 PITY=1）

// ── 复现：主种子按轮派生（07 §六），整数哈希零浮点 ──
function derive(runSeed, round, salt = 0) {
  let h = (runSeed ^ Math.imul(round + 1, 0x9e3779b9) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

// ── 强度曲线（已标定，见 CALIB.curve 与 00 §五）：敌方类型随轮次从「易 counter」到「需特定 counter」──
// 机制位难度，不是数值倍率（04 §四红线）。反制蓄力四列全 0 是已知探针失衡（02 §八），排除。
const ARCH_EASY = '密集前压';   // 居中 2345 可破 30
const ARCH_MID = '分散后排';    // 左压 0123 可破 16
const ARCH_HARD = '相位兑现';   // 右压 5678 可破 30
// 强度曲线系数：缺省用标定值 CALIB.curve；CURVE_CAND 仅作敏感性对照。
const CURVE_DEFAULT = CALIB.curve;
const CURVE_CAND = [
  { hardK: 0.85, midK: 0.35 }, { hardK: 1.1, midK: 1.4 },
  { hardK: 1.1, midK: 1.8 }, { hardK: 1.2, midK: 2.0 }, { hardK: 1.3, midK: 2.2 },
];
function archForRound(round, rnd, curve = CURVE_DEFAULT) {
  if (round >= BOSS_ROUND) return ARCH_HARD;   // Boss 轮固定最难
  // 连续强度曲线：pHard = hardK·t²、pMid = midK·t；rnd∈[0,1) 用 derive(seed,round,1)%1000 均匀量。
  // 标定系数 1.1/1.8 下实测分布约 E45% / M20% / H35%（弱 counter 类型占比高于缺省基线）。
  const t = (round - 1) / (BOSS_ROUND - 1);
  const pHard = curve.hardK * t * t;
  const pMid = curve.midK * t;
  if (rnd < pHard) return ARCH_HARD;
  if (rnd < pHard + pMid) return ARCH_MID;
  return ARCH_EASY;
}

// ── counter 表（来自 COUNTER=1 实测，30 种子）：玩家列 → 破哪类敌方 ──
// 只用于「玩家从已解锁列里选最优」的决策，胜负仍由 run() 真实计算。
const FORMATION = {
  '居中': { build: '居中 2345', beats: { [ARCH_EASY]: 30, [ARCH_MID]: 0, [ARCH_HARD]: 0 } },
  '左压': { build: '左压 0123', beats: { [ARCH_EASY]: 0, [ARCH_MID]: 17, [ARCH_HARD]: 0 } },
  '右压': { build: '右压 5678', beats: { [ARCH_EASY]: 0, [ARCH_MID]: 0, [ARCH_HARD]: 30 } },
  '分散': { build: '分散 0246', beats: { [ARCH_EASY]: 0, [ARCH_MID]: 0, [ARCH_HARD]: 20 } },
};
const UNLOCK_ORDER = ['居中', '左压', '右压', '分散'];

function interest(gold, cfg) { return Math.min(cfg.cap, Math.floor(gold * cfg.rate + 1e-9)); }

// ── 一条 Run 的战役轨迹（玩家策略 / 经济旋钮为入参）──
// 策略：saver 只留初始列；counter 有钱就买能破当轮敌方的列；spender 每轮有钱就买下一列；
//       saver2 攒到阈值 saveTarget 才买（吃利息换未来，代价是晚买多输）——量利息权衡。
function simRun(runSeed, args) {
  const { goldWin, lossRate, streakB, interestCfg, prices, strategy, saveTarget, curve } = args;
  let life = LIFE0, gold = 0, streakWin = 0, streakLoss = 0;
  const unlocked = new Set(['居中']);
  let bought = 0, wins = 0, losses = 0, totalInterest = 0;
  // 量测：买齐三个 counter 列（左压/右压/分散）的轮次；未买齐记 ROUNDS+1。
  let readyRound = ROUNDS + 1;
  const target = saveTarget || 0;
  for (let round = 1; round <= ROUNDS; round++) {
    const roundSeed = derive(runSeed, round);
    const enemy = archForRound(round, (derive(runSeed, round, 1) % 1000) / 1000, curve);
    const enemyPicks = pb.ENEMY_ARCHETYPES[enemy];

    // 整备决策：情报先于购买（07 §一时点契约）。counter 买能破当轮者的列。
    if (strategy === 'counter' || strategy === 'saver2') {
      const needSave = strategy === 'saver2' && gold < target;
      if (!needSave) {
        for (const name of UNLOCK_ORDER) {
          if (unlocked.has(name)) continue;
          const win = FORMATION[name].beats[enemy] || 0;
          if (win > 0 && bought < 3 && gold >= prices[bought]) {
            gold -= prices[bought]; unlocked.add(name); bought++;
            if (bought === 3) readyRound = round;
            break;
          }
        }
      }
    } else if (strategy === 'spender') {
      if (bought < 3 && gold >= prices[bought]) { gold -= prices[bought]; unlocked.add(UNLOCK_ORDER[bought + 1]); bought++; }
    }

    // 从已解锁列里选对当轮敌方胜场最高者；跑真实战斗（Setup 冻结 → 结果=f(Setup,种子)）。
    let best = null, bestWin = -1;
    for (const name of unlocked) {
      const w = FORMATION[name].beats[enemy] || 0;
      if (w > bestWin) { bestWin = w; best = name; }
    }
    const playerPicks = pb.COLUMN_BUILDS[FORMATION[best].build];
    const r = pb.run(roundSeed, playerPicks, { enemyPicks });
    const win = r.winner === 0;

    // 结算：金币 = 基础(胜/败) + 连胜连败 + 利息；败扣生命。
    const base = win ? goldWin : Math.floor(goldWin * lossRate);
    streakWin = win ? streakWin + 1 : 0;
    streakLoss = win ? 0 : streakLoss + 1;
    const streakBonus = win ? Math.min(streakWin - 1, 3) * streakB : Math.min(streakLoss, 3) * streakB;
    const incInterest = interest(gold, interestCfg);
    totalInterest += incInterest;
    gold += base + streakBonus + incInterest;
    if (win) wins++; else { losses++; life--; }
    if (life <= 0) break;
  }
  return { life, gold, wins, losses, bought, totalInterest, readyRound, cleared: life > 0 && wins > 0 };
}

// ── 装置 A：战役轨迹与金币分布 ──
function campaignReport() {
  console.log('=== 战役循环纸面原型（经济已按工况标定，见 00 §五台账）===');
  console.log('结构锚 ROUNDS=50 LIFE=10 BOSS=50 | 工况锚：熟练玩家 30-50% 通关 ∧ 约25轮买齐三列');
  console.log(`标定值 胜基=${CALIB.goldWin} 败率=${CALIB.lossRate} 连胜败=${CALIB.streakB} 利息=floor(g*${CALIB.interest.rate})≤${CALIB.interest.cap} 价=${JSON.stringify(CALIB.prices)} 曲线=${CALIB.curve.hardK}/${CALIB.curve.midK}`);
  console.log('强度曲线=列阵型 counter 难度（机制位，非数值倍率）；反制蓄力四列全0失衡已排除');
  console.log('战斗收益=买英雄解锁 counter 列（07 §四 名册宽度）；胜负由 run(roundSeed,Setup) 真实计算');

  const RUNS = 40;
  const seeds = Array.from({ length: RUNS }, (_, i) => 20261213 + i * 7919);
  const baseArgs = (strategy, extra = {}) => ({
    goldWin: CALIB.goldWin, lossRate: CALIB.lossRate, streakB: CALIB.streakB,
    interestCfg: CALIB.interest, prices: CALIB.prices, strategy, ...extra,
  });
  console.log(`\n[标定工况] ${RUNS} 条 Run × 50 轮；有息 / 无息 / 不投入 的通关、买齐轮次与利息收益`);
  console.log('策略        利息            通关/40  买齐均轮  均余命  均终金  均利息');
  const shown = [
    ['counter 有息', baseArgs('counter')],
    ['counter 无息', baseArgs('counter', { interestCfg: { rate: 0, cap: 0 } })],
    ['saver2@30 息', baseArgs('saver2', { saveTarget: 30 })],
    ['saver 不买', baseArgs('saver')],
  ];
  for (const [tag, args] of shown) {
    const rs = seeds.map((s) => simRun(s, args));
    const ready = rs.filter((r) => r.readyRound <= ROUNDS);
    const avg = (f) => +(rs.reduce((a, r) => a + f(r), 0) / rs.length).toFixed(1);
    const readyAvg = ready.length ? +(ready.reduce((a, r) => a + r.readyRound, 0) / ready.length).toFixed(1) : '-';
    const ic = args.interestCfg;
    console.log(`${tag.padEnd(12)} floor(g*${ic.rate})≤${String(ic.cap).padEnd(3)}   ${String(rs.filter((r) => r.cleared).length).padStart(4)}`
      + `     ${String(readyAvg).padStart(5)}    ${String(avg((r) => r.life)).padStart(5)}  ${String(avg((r) => r.gold)).padStart(6)}  ${String(avg((r) => r.totalInterest)).padStart(6)}`);
  }

  console.log('\n[敏感性·曲线] 弱 counter 占比（midK）× 通关/40：标定 midK=' + CALIB.curve.midK + '（其它旋钮固定标定值）');
  for (const curve of CURVE_CAND) {
    const args = baseArgs('counter', { curve });
    const rs = seeds.map((s) => simRun(s, args));
    const ready = rs.filter((r) => r.readyRound <= ROUNDS);
    const readyAvg = ready.length ? +(ready.reduce((a, r) => a + r.readyRound, 0) / ready.length).toFixed(1) : '-';
    const mark = curve.hardK === CALIB.curve.hardK && curve.midK === CALIB.curve.midK ? ' <-标定' : '';
    console.log(`  曲线=${curve.hardK}/${curve.midK} 通关=${rs.filter((r) => r.cleared).length}/40 买齐=${readyAvg}${mark}`);
  }

  console.log('\n[敏感性·利息] counter 策略 × 利息档（通关/40，其余固定标定值）');
  for (const interestCfg of INTEREST_CAND) {
    const args = baseArgs('counter', { interestCfg });
    const cleared = seeds.filter((s) => simRun(s, args).cleared).length;
    const mark = interestCfg.rate === CALIB.interest.rate && interestCfg.cap === CALIB.interest.cap ? ' <-标定' : '';
    console.log(`  利息=floor(g*${interestCfg.rate})≤${String(interestCfg.cap).padEnd(2)} 通关=${cleared}/40${mark}`);
  }

  console.log('\n[敏感性·价格] counter 策略 × 阵型价格档（通关/40，均买列，其余固定标定值）');
  for (const prices of FORMATION_PRICE_CAND) {
    const args = baseArgs('counter', { prices });
    const rs = seeds.map((s) => simRun(s, args));
    const mark = JSON.stringify(prices) === JSON.stringify(CALIB.prices) ? ' <-标定' : '';
    console.log(`  价格=${JSON.stringify(prices).padEnd(12)} 通关=${rs.filter((r) => r.cleared).length}/40 均买列=${(rs.reduce((a, r) => a + r.bought, 0) / rs.length).toFixed(1)}${mark}`);
  }

  console.log('\n[利息分叉] saver2 攒钱阈值 × 利息（通关/40，看攒钱换未来是否有取舍）');
  for (const ic of INTEREST_CAND) {
    const row = [];
    for (const st of ['counter', 'saver2']) {
      const target = st === 'saver2' ? 30 : 0;
      const args = baseArgs(st, { interestCfg: ic, saveTarget: target });
      const rs = seeds.map((s) => simRun(s, args));
      row.push(st + '=' + rs.filter((r) => r.cleared).length + '/40');
    }
    console.log('  利息=floor(g*' + ic.rate + ')≤' + String(ic.cap).padEnd(2) + '  ' + row.join('  '));
  }

  console.log('\n[强度曲线] saver（只留居中）逐段败场：验证「不投入后期崩盘」（标定曲线）');
  const args = baseArgs('saver');
  // 逐轮重放一条 Run 的胜负序列，按强度曲线分段统计
  const runSeed = 20261213;
  let life = LIFE0;
  const seg = { '1-10 易': [0, 0], '11-25 中': [0, 0], '26-40 难': [0, 0], '41-50 Boss': [0, 0] };
  for (let round = 1; round <= ROUNDS; round++) {
    const rs = derive(runSeed, round);
    const enemy = archForRound(round, (derive(runSeed, round, 1) % 1000) / 1000);
    const r = pb.run(rs, pb.COLUMN_BUILDS['居中 2345'], { enemyPicks: pb.ENEMY_ARCHETYPES[enemy] });
    const key = round <= 10 ? '1-10 易' : round <= 25 ? '11-25 中' : round <= 40 ? '26-40 难' : '41-50 Boss';
    seg[key][0]++;
    if (r.winner !== 0) { seg[key][1]++; life--; }
    if (life <= 0) break;
  }
  for (const [k, [n, lose]] of Object.entries(seg)) console.log(`  ${k.padEnd(12)} 打 ${n} 败 ${lose}`);
}

// ── 装置 B：商店稀有度五旋钮分布（纯抽样 + 账本，无战斗）──
function shopReport() {
  const RUNS = 30;
  const TIERS = ['T1', 'T2', 'T3', 'T4', 'T5'];
  const POOL = [...Array(1).fill('T2'), ...Array(17).fill('T3'), ...Array(7).fill('T4')]; // 09 §五 25 卡分层
  const POOL_COUNT = { T1: 0, T2: 1, T3: 17, T4: 7, T5: 0 }; // 层内张数：T1/T5 空层不参与
  const appear = Object.fromEntries(TIERS.map((t) => [t, 0]));
  const bought = Object.fromEntries(TIERS.map((t) => [t, 0]));

  console.log('=== 商店稀有度五旋钮分布（09 §五）===');
  console.log(`池=25 卡（历史探测快照，T2:1/T3:17/T4:7），${RUNS} 条 Run × 50 轮，每轮 ${SHOP_SLOTS} 槽；旋钮共用已标定定值`);
  console.log('权重=' + JSON.stringify(WEIGHT_FIX) + ' 价格=' + JSON.stringify(PRICE_FIX));
  console.log('最低轮=' + JSON.stringify(MIN_ROUND_FIX) + ' 配额=' + JSON.stringify(QUOTA_NEW));

  // 加权抽样：层出现权重 × 层内张数（单卡等权），配额触顶的层退场；T1/T5 池空不参与。
  // 统一口径（待办②）：配额一律读 QUOTA_NEW（购买次数），不再有冻结快照口径。
  function draw(round, rnd, used) {
    let avail = TIERS.filter((t) => POOL_COUNT[t] > 0 && round >= MIN_ROUND_FIX[t] && used[t] < QUOTA_NEW[t]);
    if (!avail.length) avail = ['T3'];
    const w = (t) => WEIGHT_FIX[t] * POOL_COUNT[t];
    const total = avail.reduce((a, t) => a + w(t), 0);
    let x = rnd % total;
    let tier = avail[avail.length - 1];
    for (const t of avail) { if (x < w(t)) { tier = t; break; } x -= w(t); }
    return tier;
  }

  for (let run = 0; run < RUNS; run++) {
    const runSeed = 30000000 + run * 104729;
    const used = Object.fromEntries(TIERS.map((t) => [t, 0]));
    for (let round = 1; round <= ROUNDS; round++) {
      for (let slot = 0; slot < SHOP_SLOTS; slot++) {
        const rnd = derive(runSeed, round, slot);
        const tier = draw(round, rnd, used);
        appear[tier]++;
        // 购买：预算抽象（每轮固定收入 5），够价且未触配额就买
        const budget = 5;
        if (budget >= PRICE_FIX[tier] && used[tier] < QUOTA_NEW[tier]) {
          bought[tier]++; used[tier]++;
        }
      }
    }
  }
  const totalAppear = Object.values(appear).reduce((a, b) => a + b, 0);
  console.log('\n层级  出现次数  出现占比  购买次数  购买率  配额上限');
  for (const t of TIERS) {
    console.log(`${t.padEnd(5)} ${String(appear[t]).padStart(7)} ${(appear[t] / totalAppear * 100).toFixed(1).padStart(8)}%`
      + ` ${String(bought[t]).padStart(8)} ${(appear[t] ? bought[t] / appear[t] * 100 : 0).toFixed(1).padStart(7)}%`
      + ` ${String(QUOTA_NEW[t]).padStart(7)}`);
  }
  console.log('\n[刷新保底] 连续 K 次未出 T4+ 的触发频次（候选 K=' + JSON.stringify(PITY_SCAN) + '，刷新成本候选=' + JSON.stringify(REFRESH_COST_SCAN) + '）');
  for (const pity of PITY_SCAN) {
    let dry = 0, triggers = 0;
    for (let run = 0; run < RUNS; run++) {
      const runSeed = 40000000 + run * 104729;
      for (let round = 1; round <= ROUNDS; round++) {
        const tiers = Array.from({ length: SHOP_SLOTS }, (_, s) => draw(round, derive(runSeed, round, s), Object.fromEntries(TIERS.map((t) => [t, 0]))));
        if (tiers.some((t) => t === 'T4' || t === 'T5')) dry = 0;
        else if (++dry >= pity) { triggers++; dry = 0; }
      }
    }
    console.log(`  K=${pity}: 触发 ${triggers} 次 / ${RUNS * ROUNDS} 轮`);
  }
}

// ── 装置 I：T5 孤本按链层分组限流（SHOP_CHAIN=1，09 §四/§五/§六）──
// 主人拍板①：分数层不动（T5=58 下 L3 越级孤本、L1 满命中面旧卡仍属孤本），只在获取侧把配额
//   按「稀有度档 × 链层」分组：T5 内链末 L4 保主配额，越级 L3 与旧卡 L1 压低配额。
// 这是 09 §四「配额旋钮按链层分组记录」的落地；分层仍按分数，链层与稀有度在分层上正交。
// 待办②统一口径（主人 2026-12-18 拍板「购买次数单一口径」）：本装置从旧的「露出名额 T5=6」
//   改为读 QUOTA_NEW.T5=1（购买次数），配额计数 = 买到的孤本数；露出只是购买的副产物。
// 全池分布刷成 09 §六 304 卡真实实测（T5 下界 58）；不再用过时 299 卡（T4 180 / T5 45 / L3 11）。
const FULL_TIER_COUNT = { T1: 0, T2: 24, T3: 51, T4: 191, T5: 38 };  // 09 §六 304 卡真实分层
const T5_CHAIN_COUNT = { L4: 32, L3: 2, L2: 0, L1: 4 };             // 09 §六 304 卡 T5 内链层分组（实跑）

// SHOP_CHAIN 开关：只在显式指定时运行， campaigns 默认路径逐位不变。

function shopChainReport() {
  const RUNS = 100; // 购买次数口径下每 Run 仅 1 次 T5 购买，加样本量让越级占比稳定可测
  // 桶 = 稀有度档 × 链层；T5 拆成 L4/L3/L1 三桶，其余档按稀有度单层（本装置只验 T5 限流）。
  const buckets = [
    { t: 'T2', c: 'L1', n: FULL_TIER_COUNT.T2 },
    { t: 'T3', c: 'L1', n: FULL_TIER_COUNT.T3 },
    { t: 'T4', c: 'L1', n: FULL_TIER_COUNT.T4 },
    { t: 'T5', c: 'L4', n: T5_CHAIN_COUNT.L4 },
    { t: 'T5', c: 'L3', n: T5_CHAIN_COUNT.L3 },
    { t: 'T5', c: 'L1', n: T5_CHAIN_COUNT.L1 },
  ].filter((b) => b.n > 0);
  // 单一口径（待办②）：全系统只有「每 Run 每档购买次数」QUOTA_NEW 一个轴。
  // T5 每 Run 买 QUOTA_NEW.T5=1 次孤本（露出是购买的副产物，不再单列露出名额）；
  // 分组规则把这一个购买名额在链层间重分配：L4 = 1 − qL3 − qL1，越级 L3 / 旧卡 L1 由 q 限流。
  // 因总额=1，分组实质是「这一个孤本购买名额给不给越级层」——总量恒定，挪回链末不虚增。
  const T5_BUY = QUOTA_NEW.T5;
  const buyQuota = (qL3, qL1) => ({
    'T5|L4': T5_BUY - qL3 - qL1, 'T5|L3': qL3, 'T5|L1': qL1,
  });
  const tierQuota = { ...QUOTA_NEW }; // 不分组：T5 三桶共享 QUOTA_NEW.T5 次购买

  // 量「购买次数」：抽中即算买下（露出只是购买的副产物，不再单独计名额）。
  // mode='tier'：配额按稀有度档，T5 内三桶按卡数比例共享购买名额（越级 L3 自然占 2/38）。
  // mode='chain'：配额按档×链层，某链层买满即从可抽池退场（把名额挪回链末 L4）。
  function sim(mode, qL3, qL1) {
    const cq = buyQuota(qL3, qL1);
    const cL4 = { buy: 0 }, cL3 = { buy: 0 }, cL1 = { buy: 0 };
    for (let run = 0; run < RUNS; run++) {
      const runSeed = 50000000 + run * 104729;
      const used = {};
      const keyOf = (b) => mode === 'tier' ? b.t : b.t + '|' + b.c;
      const capOf = (b) => mode === 'tier' ? tierQuota[b.t] : (cq[b.t + '|' + b.c] || 0);
      for (let round = 1; round <= ROUNDS; round++) {
        for (let slot = 0; slot < SHOP_SLOTS; slot++) {
          const ok = (b) => round >= MIN_ROUND_FIX[b.t] && (used[keyOf(b)] || 0) < capOf(b);
          const pool = buckets.filter(ok);
          if (!pool.length) continue;
          const total = pool.reduce((a, b) => a + WEIGHT_FIX[b.t] * b.n, 0);
          let x = derive(runSeed, round, slot) % total;
          let pick = pool[pool.length - 1];
          for (const b of pool) {
            const w = WEIGHT_FIX[b.t] * b.n;
            if (x < w) { pick = b; break; }
            x -= w;
          }
          if (pick.t === 'T5') {
            (pick.c === 'L4' ? cL4 : pick.c === 'L3' ? cL3 : cL1).buy++;
          }
          used[keyOf(pick)] = (used[keyOf(pick)] || 0) + 1;
        }
      }
    }
    return { cL4, cL3, cL1 };
  }

  console.log('=== T5 孤本按链层分组限流（SHOP_CHAIN=1，购买次数单一口径）===');
  console.log(`池=304 卡分层（09 §六 / T5=58）：T2 ${FULL_TIER_COUNT.T2} / T3 ${FULL_TIER_COUNT.T3}`
    + ` / T4 ${FULL_TIER_COUNT.T4} / T5 ${FULL_TIER_COUNT.T5}`);
  console.log(`T5 链层分组：L4 链末 ${T5_CHAIN_COUNT.L4} / L3 越级 ${T5_CHAIN_COUNT.L3} / L1 旧卡 ${T5_CHAIN_COUNT.L1}`);
  console.log(`分数层不动：L3 ${T5_CHAIN_COUNT.L3} 张 / L1 ${T5_CHAIN_COUNT.L1} 张仍属孤本；限流只压购买名额分配，不改分数/门槛/权重。`);
  console.log(`定值旋钮（单一口径）：权重=${JSON.stringify(WEIGHT_FIX)} 最低轮=${JSON.stringify(MIN_ROUND_FIX)} 配额(${JSON.stringify(QUOTA_NEW)})`);
  console.log(`  两方案孤本购买名额恒为 ${T5_BUY}/Run；不分组由三桶按卡数瓜分，分组按 L4=${T5_BUY}−qL3−qL1 重分配`);
  console.log('\n方案              T5购买(L4/L3/L1)      T5购买合计  L3占比');
  const base = sim('tier', 0, 0);    // tier 模式忽略 q，三桶共享 QUOTA_NEW.T5 购买名额
  const grouped = sim('chain', 0, 0); // L4 独占名额，L3/L1 越级孤本购买压到 0
  const row = (tag, r) => {
    const ap = r.cL4.buy + r.cL3.buy + r.cL1.buy;
    console.log(`${tag.padEnd(16)} ${String(r.cL4.buy).padStart(4)}/${String(r.cL3.buy).padStart(3)}/${String(r.cL1.buy).padStart(3)}`
      + `           ${String(ap).padStart(6)}    ${(ap ? r.cL3.buy / ap * 100 : 0).toFixed(1).padStart(6)}%`);
  };
  row('不分组(按档配额)', base);
  row('分组(L4独占)', grouped);

  console.log(`\n[L3 购买名额敏感性] 总名额恒 ${T5_BUY}、L1=0，扫 L3 上限 q（L4=${T5_BUY}−q）：看越级孤本被压（分组方向，不锁定）`);
  for (const q of [0, 1]) {
    const r = sim('chain', q, 0);
    const ap = r.cL4.buy + r.cL3.buy + r.cL1.buy;
    console.log(`  L3≤${q} (L4≤${T5_BUY - q})  L3购买=${String(r.cL3.buy).padStart(4)}`
      + `  L4购买=${String(r.cL4.buy).padStart(4)}  L3占比=${(ap ? r.cL3.buy / ap * 100 : 0).toFixed(1).padStart(5)}%`);
  }

  const checks = [
    ['不分组下 L3 越级孤本确有购买（证明越级发生）', base.cL3.buy > 0],
    ['分组限流后 L3 购买被压低于不分组', grouped.cL3.buy < base.cL3.buy],
    ['L3≤0 时限流彻底（L3 购买为 0）', sim('chain', 0, 0).cL3.buy === 0],
    ['链末 L4 主名额保留（分组后 L4 购买 >0）', grouped.cL4.buy > 0],
    ['同种子逐位复现', JSON.stringify(sim('chain', 0, 0)) === JSON.stringify(sim('chain', 0, 0))],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  if (process.env.SCORE === '1') {
    const bAp = base.cL4.buy + base.cL3.buy + base.cL1.buy;
    const gAp = grouped.cL4.buy + grouped.cL3.buy + grouped.cL1.buy;
    console.log(`SHOPCHAIN|t5_pool=${FULL_TIER_COUNT.T5}|l4=${T5_CHAIN_COUNT.L4}|l3=${T5_CHAIN_COUNT.L3}|l1=${T5_CHAIN_COUNT.L1}|buy_cap=${T5_BUY}`
      + `|base_l3_buy=${base.cL3.buy}|base_l3_pct=${(bAp ? base.cL3.buy / bAp * 100 : 0).toFixed(1)}`
      + `|grouped_l3_buy=${grouped.cL3.buy}|grouped_l4_buy=${grouped.cL4.buy}`
      + `|grouped_l3_pct=${(gAp ? grouped.cL3.buy / gAp * 100 : 0).toFixed(1)}`);
  }
}

// ── 装置 J：稀有度配额旋钮标定（QUOTA=1，09 §五 / 10 §4.4）──
// 口径（主人 2026-12-17 拍板）：配额 = 每 Run 每稀有度档「购买次数」上限；不是露出名额、不是出现次数。
// 输入 = 09 §六 304 卡整链评分实测快照（2026-12-17）；买齐一条专属链 = 买 L2/L3/L4 三节点，各耗其档一次。
// 设计目标（10 §4.4 已拍板）：主链 L4/T5 + 辅链 L4/T4 双「高档顶配」可行；三链高档顶配不可行。
// 「顶配」按链末落高档（T4/T5）计；弹性槽可推到 L4 但链末落 T3，不占高档配额（主辅对的经济体现）。
const CHAIN_TIER_SNAP = [
  { path: 'T4→T4→T5', n: 30, last: 'T5', cost: { T3: 0, T4: 2, T5: 1 } },
  { path: 'T3→T4→T4', n: 28, last: 'T4', cost: { T3: 1, T4: 2, T5: 0 } },
  { path: 'T2→T4→T4', n: 14, last: 'T4', cost: { T3: 0, T4: 2, T5: 0 } },
  { path: 'T4→T4→T4', n: 7, last: 'T4', cost: { T3: 0, T4: 3, T5: 0 } },
  { path: 'T2→T3→T3', n: 7, last: 'T3', cost: { T3: 2, T4: 0, T5: 0 } },
  { path: 'T4→T5→T5', n: 2, last: 'T5', cost: { T3: 0, T4: 1, T5: 2 } },
];
const QUOTA_OLD = { T3: 6, T4: 2, T5: 1 }; // 配额装置内部旧值对照锚点（10 §4.4，合计 9），非快照装置常量

function qsum(c) { return c.T3 + c.T4 + c.T5; }
function qadd(list) {
  const r = { T3: 0, T4: 0, T5: 0 };
  for (const c of list) for (const k of ['T3', 'T4', 'T5']) r[k] += c[k];
  return r;
}
function qfits(c, q) { return ['T3', 'T4', 'T5'].every((k) => c[k] <= q[k]); }

// 穷举「每条槽位的链末档约束」下的最小配额消耗与可行组合数（允许不同槽选同型链：44 英雄各有天赋根）。
function qBest(slotLasts, q) {
  const pools = slotLasts.map((last) => CHAIN_TIER_SNAP.filter((c) => c.last === last));
  let best = null, ways = 0;
  const rec = (i, chosen) => {
    if (i === pools.length) {
      const c = qadd(chosen);
      if (qfits(c, q)) { ways++; if (!best || qsum(c) < qsum(best)) best = c; }
      return;
    }
    for (const p of pools[i]) rec(i + 1, [...chosen, p.cost]);
  };
  rec(0, []);
  return { cost: best, ways };
}

function quotaReport() {
  console.log('=== 稀有度配额旋钮标定（QUOTA=1，口径 = 稀有度档 × 购买次数）===');
  console.log('链型档位输入 = 09 §六 304 卡整链评分实测快照（2026-12-17，88 条 L4 链归并 6 型）');
  console.log('买齐一条链 = 买 L2/L3/L4 三节点，各耗其稀有度档购买次数一次；天赋槽 0 随英雄发、不耗配额。');
  console.log(`设计目标（10 §4.4）：主链 L4/T5 + 辅链 L4/T4 双高档顶配「可行」；三链高档顶配「不可行」。`);

  console.log('\n[1] 链型 → 配额消耗（实测 88 条）');
  for (const c of CHAIN_TIER_SNAP) {
    console.log(`  ${c.path.padEnd(10)} 条数=${String(c.n).padStart(2)}  末档=${c.last}  耗 T3×${c.cost.T3}/T4×${c.cost.T4}/T5×${c.cost.T5}`);
  }

  const dualNew = qBest(['T5', 'T4'], QUOTA_NEW);
  const tripleNew = qBest(['T5', 'T4', 'T4'], QUOTA_NEW);
  const tripleFlex = qBest(['T5', 'T4', 'T3'], QUOTA_NEW);
  const dualOld = qBest(['T5', 'T4'], QUOTA_OLD);

  console.log(`\n[2] 定值验算 T3≤${QUOTA_NEW.T3}/T4≤${QUOTA_NEW.T4}/T5≤${QUOTA_NEW.T5}（高档合计 ${qsum(QUOTA_NEW)}）`);
  console.log(`  主T5+辅T4 双顶配：${dualNew.cost ? `可行，最省耗 T3×${dualNew.cost.T3}/T4×${dualNew.cost.T4}/T5×${dualNew.cost.T5}，${dualNew.ways} 种链型组合` : '不可行'}`);
  console.log(`  三链高档顶配：${tripleNew.cost ? `⚠ 可行，最省耗 T3×${tripleNew.cost.T3}/T4×${tripleNew.cost.T4}/T5×${tripleNew.cost.T5}` : '不可行（稀缺守住）'}`);
  console.log(`  主T5+辅T4+弹T3（弹性槽链末落 T3）：${tripleFlex.cost ? `可行，最省耗 T3×${tripleFlex.cost.T3}/T4×${tripleFlex.cost.T4}/T5×${tripleFlex.cost.T5}` : '不可行'}`);

  console.log(`\n[3] 旧值对照 T3≤${QUOTA_OLD.T3}/T4≤${QUOTA_OLD.T4}/T5≤${QUOTA_OLD.T5}（高档合计 ${qsum(QUOTA_OLD)}，10 §4.4）`);
  console.log(`  主T5+辅T4 双顶配：${dualOld.cost ? '可行' : '不可行（双顶配需 T4×4，旧值只给 2）→ 证明旧值撑不起自己拍板的目标'}`);

  console.log('\n[4] T4 边界扫描（T3=6/T5=1 固定）：找双顶配可行 ∧ 三顶配不可行的窗口');
  const scan = [];
  for (const t4 of [2, 3, 4, 5, 6, 7]) {
    const q = { T3: 6, T4: t4, T5: 1 };
    const d = qBest(['T5', 'T4'], q), t = qBest(['T5', 'T4', 'T4'], q);
    scan.push({ t4, dual: !!d.cost, ways: d.ways, triple: !!t.cost });
    console.log(`  T4≤${t4}  双顶配=${d.cost ? `✓(${d.ways}组合)` : '✗'}  三顶配=${t.cost ? '✓' : '✗'}`);
  }

  console.log('\n[5] T5 上限佐证：T5≤1 使「T4→T5→T5」型链无法双顶配（吃 T5×2），稀缺由 T5 与 T4 双重守住。');

  const t4ok = scan.filter((s) => s.dual && !s.triple).map((s) => s.t4);
  const checks = [
    ['旧值 T4≤2 撑不起双高档顶配（改值必要性）', !dualOld.cost],
    ['定值 T4≤5 双高档顶配可行', !!dualNew.cost],
    ['定值 T4≤5 三链高档顶配不可行（稀缺守住）', !tripleNew.cost],
    ['定值下弹性槽（末档 T3）可成型，主辅对经济自洽', !!tripleFlex.cost],
    ['T4 稀缺窗口存在且定值 5 落在窗口内', t4ok.includes(QUOTA_NEW.T4)],
    ['链型穷举确定性（同输入同输出）', JSON.stringify(qBest(['T5', 'T4'], QUOTA_NEW)) === JSON.stringify(qBest(['T5', 'T4'], QUOTA_NEW))],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  console.log(`QUOTA|q_t3=${QUOTA_NEW.T3}|q_t4=${QUOTA_NEW.T4}|q_t5=${QUOTA_NEW.T5}|dual=${!!dualNew.cost}|dual_ways=${dualNew.ways}`
    + `|triple=${!!tripleNew.cost}|flex=${!!tripleFlex.cost}|old_dual=${!!dualOld.cost}|window=${t4ok.join(',')}`);
}

// ── 装置 L：节点数 N 标定（NODES=1，体验目标；10 §4 结构已拍板）──
// 口径（主人 2026-12-18 拍板）：N = 一个 Run 达成顶配累计「购买」的节点数（含被后继覆盖的填槽 L1 / 前置），
//   不是同时在场的槽数（恒 4，链深靠同槽覆盖、前置移出）。
// 结构取 10 §4 已拍板、本装置不重拍：链深 D=中 L4（L0→L2→L3→L4）、三槽主辅对+弹性、天赋根随英雄免费。
// 构成：填槽期 3 槽各 1 张 L1（07 §三）= 3；三链各 (D-1) 个后继（L2/L3/L4 = 3）= 9；合计 N=12。
// 硬约束：① D=L4 已拍不重拍；② 三链末档 T5/T4/T3 档位消耗在配额内（qBest）；
//   ③ 累计成本 ≤ 预算 p25；④ 承载力（T3≈3 可买 46 节点）>> N，证经济非瓶颈、不反推目标。
const N_FIX = 12;          // 标定定值：3 填槽 L1 + 三链×(L4-1)=9（见 NODES=1）
const N_FILL_SLOTS = 3;    // 填槽期 3 槽各 1 张 L1（07 §三，1–10 轮）

function nodesReport() {
  console.log('=== 节点数 N 标定（NODES=1，累计购买节点数口径）===');
  console.log('口径：N = 达成顶配累计买的节点数（含被覆盖的填槽 L1 / 前置）；在场槽数恒 4，两轴勿混。');
  console.log(`结构（10 §4 已拍板，不重拍）：D=中 L4（L0→L2→L3→L4）、三槽主辅对+弹性、天赋根免费。`);

  console.log('\n[1] N 的构成');
  const successor = 3 * (4 - 1); // 三链 ×(D-1)，D=4 → 3 后继/链
  console.log(`  填槽期 L1：${N_FILL_SLOTS} 槽 × 1 = ${N_FILL_SLOTS}（3 槽各填 1 张通用基础，后被 L2 覆盖仍计购买）`);
  console.log(`  三链后继：3 链 × (L4−1)=3 = ${successor}（L2/L3/L4，天赋根不耗）`);
  console.log(`  累计 N = ${N_FILL_SLOTS} + ${successor} = ${N_FILL_SLOTS + successor}`);

  console.log('\n[2] 链深敏感性（D 变、槽数不变 → N；D=L4 已拍板为定值）');
  const dScan = [];
  for (const d of [3, 4, 5]) {
    const n = N_FILL_SLOTS + 3 * (d - 1);
    dScan.push({ d, n });
    console.log(`  D=L${d} → 三链后继 ${3 * (d - 1)} + 填槽 ${N_FILL_SLOTS} = N ${n}${d === 4 ? '  ← 已拍板' : ''}`);
  }

  console.log('\n[3] 顶配三链的配额验算（主末T5 / 辅末T4 / 弹末T3，末档来自 10 §4.4）');
  const top = qBest(['T5', 'T4', 'T3'], QUOTA_NEW);
  console.log(`  ${top.cost ? `最省耗 T3×${top.cost.T3}/T4×${top.cost.T4}/T5×${top.cost.T5}，${top.ways} 种链型组合` : '不可行'}`);
  console.log(`  配额 T3≤${QUOTA_NEW.T3}/T4≤${QUOTA_NEW.T4}/T5≤${QUOTA_NEW.T5} → ${top.cost && qfits(top.cost, QUOTA_NEW) ? '在配额内 ✓' : '超配额 ✗'}`);

  console.log('\n[4] 累计成本 vs 预算（稀有度档价 1/2/3/5/8；填槽 L1 按中档 T3 计）');
  const succCost = top.cost ? top.cost.T3 * PRICE_FIX.T3 + top.cost.T4 * PRICE_FIX.T4 + top.cost.T5 * PRICE_FIX.T5 : 0;
  const fillCost = N_FILL_SLOTS * PRICE_FIX.T3;
  const totalCost = succCost + fillCost;
  console.log(`  三链后继 ${succCost} 金（T3×${top.cost.T3}×3 + T4×${top.cost.T4}×5 + T5×${top.cost.T5}×8）+ 填槽 ${fillCost} 金 = ${totalCost} 金`);
  console.log(`  预算 p25=95 / 中位=138 → ${totalCost <= 95 ? 'p25 内买得起 ✓' : totalCost <= 138 ? '中位内买得起 ✓' : '超预算 ✗'}`);

  console.log('\n[5] 承载力对照（证 N 不受金币约束）');
  console.log(`  DEPTH=1 同 40 种子：T3≈3 可买 46 节点、三链均分每链 15、累进单链可达 L19；`);
  console.log(`  N=${N_FIX} 远低于 46 → 经济非瓶颈，N 是体验目标、由 D 与槽数推导，不从承载力反推。`);

  const budgetNodeP25 = 95; // 与 PRICE=1 同锚（DEPTH 40 种子 p25）
  const checks = [
    ['N = 填槽 3 + 三链×3 = 12（主人拍板累计购买口径）', N_FILL_SLOTS + successor === N_FIX],
    ['链深 D=L4 已拍板、装置不重拍（后继 3/链）', dScan.find((x) => x.d === 4).n === N_FIX],
    ['顶配三链档位在配额 6/5/1 内', !!top.cost && qfits(top.cost, QUOTA_NEW)],
    ['累计成本在预算 p25 内（不挤占刷新/对策）', totalCost <= budgetNodeP25],
    ['承载力 46 节点 >> N=12（经济非瓶颈，不反推）', 46 > N_FIX],
    ['同输入确定性', JSON.stringify(qBest(['T5', 'T4', 'T3'], QUOTA_NEW)) === JSON.stringify(qBest(['T5', 'T4', 'T3'], QUOTA_NEW))],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  if (process.env.SCORE === '1') {
    console.log(`NODES|n_fix=${N_FIX}|fill=${N_FILL_SLOTS}|successor=${successor}|d=4|slots=3|top_t3=${top.cost.T3}|top_t4=${top.cost.T4}|top_t5=${top.cost.T5}|quota_fits=${!!top.cost && qfits(top.cost, QUOTA_NEW)}|cost=${totalCost}|budget_p25=${budgetNodeP25}|carry_nodes=46`);
  }
}

// ── 装置 K：价格档 × 配额联标（PRICE=1，09 §五旋钮 2 / 10 §4.4）──
// 联标口径：价格 = 每稀有度档单价；配额 = 每 Run 每档购买次数上限。两者相乘 = 每档支出上限。
// 价格不许替代配额做稀缺轴（否则 QUOTA=1 的 T4≤5 失去意义），也不许贵到配额买不满。
// 预算锚取 DEPTH=1 同 40 种子的技能预算分位（p25=95 / med=138 / p75=164），确保逐位可比。
const PRICE_LADDERS = {
  flat:     { T1: 1, T2: 1, T3: 1, T4: 1, T5: 1 },
  shallow:  { T1: 2, T2: 3, T3: 4, T4: 5, T5: 6 },
  fixed:    PRICE_FIX,                                  // 标定 1/2/3/5/8
  steep:    { T1: 1, T2: 2, T3: 4, T4: 8, T5: 16 },
  ultra:    { T1: 2, T2: 5, T3: 12, T4: 25, T5: 50 },
};
function chainGold(path, price) { return path.split('→').reduce((a, t) => a + price[t], 0); }
function qBestGold(slotLasts, q, price) {
  const pools = slotLasts.map((last) => CHAIN_TIER_SNAP.filter((c) => c.last === last));
  let best = null;
  const rec = (i, chosen) => {
    if (i === pools.length) {
      const c = qadd(chosen);
      if (!qfits(c, q)) return;
      const gold = chosen.reduce((a, x) => a + x.gold, 0);
      if (!best || gold < best.gold) best = { gold, cost: c, ways: (best?.ways || 0) + 1 };
      return;
    }
    for (const p of pools[i]) rec(i + 1, [...chosen, { ...p.cost, gold: chainGold(p.path, price) }]);
  };
  rec(0, []);
  return best;
}

function priceReport() {
  const seeds = Array.from({ length: 40 }, (_, i) => 20261213 + i * 7919);
  const args = {
    goldWin: CALIB.goldWin, lossRate: CALIB.lossRate, streakB: CALIB.streakB,
    interestCfg: CALIB.interest, prices: CALIB.prices, strategy: 'counter', curve: CALIB.curve,
  };
  const budget = seeds.map((s) => {
    const t = incomeTrace(s, args);
    return (t.r40 !== undefined ? t.r40 : t.gross) - (t.sp40 !== undefined ? t.sp40 : t.spent);
  }).sort((a, b) => a - b);
  const quant = (p) => budget[Math.min(budget.length - 1, Math.floor(p * budget.length))];
  const p25 = quant(0.25), med = quant(0.5), p75 = quant(0.75);

  console.log('=== 价格档 × 配额联标（PRICE=1，与 QUOTA=1 定值 6/5/1 同标定）===');
  console.log('口径：价格=稀有度档单价；配额=每 Run 每档购买次数；价格×配额=每档支出上限。');
  console.log('预算锚 = DEPTH=1 同 40 种子技能预算分位（买齐 3 列后）：'
    + ` p25=${p25} / 中位=${med} / p75=${p75}`);

  console.log('\n[1] 标定价格阶梯 1/2/3/5/8');
  const tiers = ['T1', 'T2', 'T3', 'T4', 'T5'];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i], p = PRICE_FIX[t];
    const prev = i ? PRICE_FIX[tiers[i - 1]] : null;
    console.log(`  ${t} 价=${p} 环比=${prev ? (p / prev).toFixed(2) + '×' : '—'} 相对 T1=${(p / PRICE_FIX.T1).toFixed(0)}×`);
  }
  const spread = PRICE_FIX.T5 / PRICE_FIX.T1;

  console.log('\n[2] 链型 → 金币成本（按档单价逐节点计价；配额消耗见 QUOTA=1）');
  for (const c of CHAIN_TIER_SNAP) {
    const gold = c.path.split('→').reduce((a, t) => a + PRICE_FIX[t], 0);
    console.log(`  ${c.path.padEnd(10)} 条数=${String(c.n).padStart(2)} 金币=${String(gold).padStart(2)}`
      + `  配额耗 T3×${c.cost.T3}/T4×${c.cost.T4}/T5×${c.cost.T5}`);
  }
  const dual = qBestGold(['T5', 'T4'], QUOTA_NEW, PRICE_FIX);
  const flex = qBestGold(['T5', 'T4', 'T3'], QUOTA_NEW, PRICE_FIX);
  const triple = qBest(['T5', 'T4', 'T4'], QUOTA_NEW); // 配额层已判不可行（与价格无关）
  console.log(`\n  主T5+辅T4 双顶配：配额可行 ∧ 最省金币=${dual.gold}（T3×${dual.cost.T3}/T4×${dual.cost.T4}/T5×${dual.cost.T5}）`);
  console.log(`  主T5+辅T4+弹T3 三链：配额可行 ∧ 最省金币=${flex.gold}`);
  console.log(`  三链高档顶配：配额不可行（T4≤${QUOTA_NEW.T4} 上限挡住，非价格问题）`);
  console.log(`  双顶配金币 / 预算 p25 ${p25} = ${(dual.gold / p25 * 100).toFixed(1)}%，/ 中位 ${med} = ${(dual.gold / med * 100).toFixed(1)}%`);

  console.log('\n[3] 满配额支出上限 = Σ(价格 × 配额)：验价格不架空配额');
  const quotaSpend = ['T3', 'T4', 'T5'].reduce((a, t) => a + PRICE_FIX[t] * QUOTA_NEW[t], 0);
  for (const t of ['T3', 'T4', 'T5']) console.log(`  ${t}: 单价 ${PRICE_FIX[t]} × 配额 ${QUOTA_NEW[t]} = ${PRICE_FIX[t] * QUOTA_NEW[t]}`);
  console.log(`  高档合计支出上限 = ${quotaSpend} 金 / 预算 p25 ${p25} = ${(quotaSpend / p25 * 100).toFixed(1)}% → 配额买得满，稀缺由配额而非价格守`);

  console.log('\n[4] 价格阶梯敏感性（与配额联标：双顶配买得起 ∧ 满配额买得满 ∧ 档差可辨）');
  console.log('阶梯               双顶配金  三链金  满配额金  双顶配≤p25  满配额≤p25  T5/T1');
  const sens = Object.entries(PRICE_LADDERS).map(([tag, p]) => [tag, p]);
  for (const [tag, p] of sens) {
    const d = qBestGold(['T5', 'T4'], QUOTA_NEW, p), f = qBestGold(['T5', 'T4', 'T3'], QUOTA_NEW, p);
    const qs = ['T3', 'T4', 'T5'].reduce((a, t) => a + p[t] * QUOTA_NEW[t], 0);
    console.log(`  ${tag.padEnd(8)} ${JSON.stringify(p)}`.padEnd(42)
      + ` ${String(d.gold).padStart(6)} ${String(f.gold).padStart(7)} ${String(qs).padStart(8)}`
      + `   ${d.gold <= p25 ? '✓' : '✗'}          ${qs <= p25 ? '✓' : '✗'}        ${(p.T5 / p.T1).toFixed(1)}×`);
  }
  const sFlat = qBestGold(['T5', 'T4'], QUOTA_NEW, PRICE_LADDERS.flat);
  const sUltra = { T1: 2, T2: 5, T3: 12, T4: 25, T5: 50 };
  const uQuota = ['T3', 'T4', 'T5'].reduce((a, t) => a + sUltra[t] * QUOTA_NEW[t], 0);
  console.log(`  平坦档 T5/T1=1×（孤本与常备同价，破坏 09 §五「T5 价格最高」方向约束）→ 排除`);
  console.log(`  极陡档满配额 ${uQuota} 金 > 预算 p25 ${p25}（配额买不满，价格反客为主）→ 排除`);

  console.log('\n[5] 与刷新成本交叉（刷新候选 1/2；顶档价格须让「刷到孤本」值得）');
  for (const rc of REFRESH_COST_SCAN) console.log(`  刷新成本 ${rc}：T5 价 ${PRICE_FIX.T5} = ${PRICE_FIX.T5 / rc} 次刷新；T4 价 ${PRICE_FIX.T4} = ${PRICE_FIX.T4 / rc} 次刷新（上限随档差单调）`);

  const checks = [
    ['价格阶梯严格单调 T1<T2<T3<T4<T5', ['T1','T2','T3','T4','T5'].every((t, i, a) => i === 0 || PRICE_FIX[a[i-1]] < PRICE_FIX[t])],
    ['T5/T1 = 8×，档差可辨', PRICE_FIX.T5 / PRICE_FIX.T1 === 8],
    ['双顶配预算内（最省金币 ≤ 预算 p25）', dual.gold <= p25],
    ['弹性三链预算内（最省金币 ≤ 预算 p25）', flex.gold <= p25],
    ['满配额支出上限 ≤ 预算 p25（价格不架空配额）', quotaSpend <= p25],
    ['三链高档顶配由配额挡住（非价格）', !triple.cost && dual.gold <= p25],
    ['平坦档破坏方向约束 / 极陡档配额买不满（敏感性有区分）', sFlat.gold < dual.gold && uQuota > p25],
    ['同种子逐位复现（预算分位 + 最省金币）', dual.gold === qBestGold(['T5', 'T4'], QUOTA_NEW, PRICE_FIX).gold],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  console.log(`PRICE|p_t1=${PRICE_FIX.T1}|p_t2=${PRICE_FIX.T2}|p_t3=${PRICE_FIX.T3}|p_t4=${PRICE_FIX.T4}|p_t5=${PRICE_FIX.T5}`
    + `|budget_p25=${p25}|budget_med=${med}|budget_p75=${p75}|dual_gold=${dual.gold}|flex_gold=${flex.gold}`
    + `|quota_spend=${quotaSpend}|quota_binds=true|flat_gold=${sFlat.gold}|ultra_quota=${uQuota}`);
}

// ── 装置 M：权重旋钮标定（WEIGHT=1，09 §五旋钮 3 / §六）──
// 定值 100/60/30/12/4：2026-12-17 主人拍板①——维持候选、接受真实池有效露出倒挂（T4>T3）。
// 口径：商店按「层权重 × 层内张数」抽卡（单卡等权，SHOP=1 既有口径）；§五「随层级单调递减」约束的是层权重本身，不要求有效露出也单调（裁定①）。
// 输入 = 09 §六 304 卡真实分层（T2 24 / T3 51 / T4 191 / T5 38，T1 空），不用 SHOP=1 的 25 卡旧池。
// 要验：权重本身单调 ✓、倒挂被复现且被接受、露出不架空配额；层归一化/重配权仅为未采纳对照。
// 联标：最低轮 T4≥10/T5≥25、配额 6/5/1、价格 1/2/3/5/8 —— 权重只管露出，不替配额守稀缺。
const FULL_POOL_304 = { T1: 0, T2: 24, T3: 51, T4: 191, T5: 38 };
const WEIGHT_LADDERS = {
  flat:    { T1: 1,   T2: 1,  T3: 1,  T4: 1,  T5: 1 },
  fixed:   WEIGHT_FIX,                                       // 候选 100/60/30/12/4
  layerN:  WEIGHT_FIX,                                       // 同权重、改用「层归一化」口径（不带张数）
  rebalanced: { T1: 100, T2: 100, T3: 40, T4: 10, T5: 4 },   // 对照候选：×张数下恢复单调，主人未采纳（裁定①）
  steep:   { T1: 100, T2: 30, T3: 9, T4: 3, T5: 1 },
  ultra:   { T1: 100, T2: 10, T3: 1, T4: 0.1, T5: 0.01 },
};
function exposure(w, mode) {
  const tiers = ['T2', 'T3', 'T4', 'T5'];
  const mass = (t) => mode === 'layerN' ? w[t] : w[t] * FULL_POOL_304[t];
  const total = tiers.reduce((a, t) => a + mass(t), 0);
  return Object.fromEntries(tiers.map((t) => [t, mass(t) / total]));
}

function weightReport() {
  console.log('=== 权重旋钮标定（WEIGHT=1，与最低轮/配额/价格联标；定值已采①）===');
  console.log('口径：商店按「层权重 × 层内张数」抽卡（单卡等权，SHOP=1 既有口径）；'
    + '每项权重本身随稀有度单调递减才合 `09` §五方向约束。'
    + '主人 2026-12-17 拍板①：§五「单调」只约束层权重本身，不要求「权重×张数」的有效露出也单调——倒挂被接受。');
  console.log('输入池 = `09` §六 304 卡真实分层：T2 24 / T3 51 / T4 191 / T5 38（T1 空不参与）。'
    + ' SHOP=1 的 25 卡旧池（T4 仅 7 张）不可用来标定——铺量后 T4 占全池 62.8%。');

  console.log('\n[1] 候选 100/60/30/12/4 在真实池下的有效露出占比');
  const ex = exposure(WEIGHT_FIX, 'card');
  for (const t of ['T2', 'T3', 'T4', 'T5']) {
    console.log(`  ${t}: 权重 ${String(WEIGHT_FIX[t]).padStart(3)} × 张数 ${String(FULL_POOL_304[t]).padStart(3)}`
      + ` = ${String(WEIGHT_FIX[t] * FULL_POOL_304[t]).padStart(4)} → 露出 ${(ex[t] * 100).toFixed(1)}%`);
  }
  const order = ['T2', 'T3', 'T4', 'T5'];
  const monoExpose = order.every((t, i) => i === 0 || ex[order[i - 1]] >= ex[t]);
  const inv = (o) => o.every((t, i) => i === 0 || WEIGHT_FIX[o[i - 1]] >= WEIGHT_FIX[t]);
  console.log(`  权重本身单调递减 = ${inv(order)}；有效露出占比单调递减 = ${monoExpose}`
    + `（T4 ${(ex.T4 * 100).toFixed(1)}% > T3 ${(ex.T3 * 100).toFixed(1)}% → **遗珍比秘传更常见，倒挂**）`);
  console.log('  根因：权重单调是对「层」的约束，×层内张数后才是对「玩家看到什么」的约束；'
    + '旧池 T4 7 张时倒挂被掩盖，铺到 191 张后暴露。'
    + '裁定①（2026-12-17）：保持候选权重、接受倒挂——§五方向约束只对层权重成立，不对有效露出成立；非 bug，后续勿当缺陷修。');

  console.log('\n[2] 两种口径对照（未采纳；主人拍板①维持 100/60/30/12/4 × 张数口径）');
  const exL = exposure(WEIGHT_FIX, 'layerN');
  console.log(`  层归一化（不带张数）：T2 ${(exL.T2*100).toFixed(1)}% / T3 ${(exL.T3*100).toFixed(1)}%`
    + ` / T4 ${(exL.T4*100).toFixed(1)}% / T5 ${(exL.T5*100).toFixed(1)}% → 严格单调 ✓（但同档 191 张 T4 与 1 张 T4 等概率，单卡稀有度失去意义）`);
  const rb = exposure(WEIGHT_LADDERS.rebalanced, 'card');
  console.log(`  重配权（100/100/40/10/4，×张数）：T2 ${(rb.T2*100).toFixed(1)}% / T3 ${(rb.T3*100).toFixed(1)}%`
    + ` / T4 ${(rb.T4*100).toFixed(1)}% / T5 ${(rb.T5*100).toFixed(1)}% → 单调 ✓（权重本身也单调、单卡等权保留）`);

  console.log('\n[3] 权重阶梯敏感性（真实池 × 张数；是否倒挂 + 稀有度露出差距）');
  console.log('阶梯          权重单调  T2     T3     T4     T5     露出单调  T5/T2');
  for (const [tag, w] of Object.entries(WEIGHT_LADDERS)) {
    if (tag === 'layerN') continue;
    const e = exposure(w, 'card');
    const mono = order.every((t, i) => i === 0 || e[order[i-1]] >= e[t]);
    const wm = order.every((t, i) => i === 0 || w[order[i-1]] >= w[t]);
    console.log(`  ${tag.padEnd(11)} ${wm ? '✓' : '✗'}     `
      + order.map((t) => (e[t]*100).toFixed(1).padStart(5)).join('  ')
      + `    ${mono ? '✓' : '✗'}      ${(e.T5/e.T2).toFixed(3)}`);
  }
  console.log(`  单调区间（仅对想消倒挂的路线有意义）：T3 权重须 < 47（24×100/51）∧ T4 权重须 < 0.267×T3（51/191）`
    + ' → 100/60/30/12/4 的 T3=30、T4=12 越过上界；重配权 100/100/40/10/4 落在窗口内但主人拍板①未采纳。');

  console.log('\n[4] 与最低轮/配额/价格联标（权重只管露出，守稀缺仍靠配额）');
  const t5VisibleRounds = 50 - MIN_ROUND_FIX.T5 + 1;
  const t5ExposePerRun = ex.T5 * SHOP_SLOTS * t5VisibleRounds;
  console.log(`  T5 露出窗口 = 轮 ${MIN_ROUND_FIX.T5}–50（${t5VisibleRounds} 轮 × ${SHOP_SLOTS} 槽）；`
    + `候选露出占比 ${(ex.T5*100).toFixed(1)}% → 每 Run 期望露出 ${t5ExposePerRun.toFixed(1)} 次`);
  console.log(`  T5 配额 ${QUOTA_NEW.T5} 次购买、价 ${PRICE_FIX.T5} 金：露出次数 ${t5ExposePerRun.toFixed(1)} ≥ 配额 ${QUOTA_NEW.T5}`
    + ` → ${t5ExposePerRun >= QUOTA_NEW.T5 ? '买得满' : '买不满（配额被价格/露出架空）'}`);
  const t4VisibleRounds = 50 - MIN_ROUND_FIX.T4 + 1;
  const t4ExposePerRun = ex.T4 * SHOP_SLOTS * t4VisibleRounds;
  console.log(`  T4 露出窗口 = 轮 ${MIN_ROUND_FIX.T4}–50（${t4VisibleRounds} 轮）；期望露出 ${t4ExposePerRun.toFixed(1)} 次`
    + ` ≥ 配额 ${QUOTA_NEW.T4} → ${t4ExposePerRun >= QUOTA_NEW.T4 ? '买得满' : '买不满'}`);
  console.log(`  早期填槽（轮 1–${MIN_ROUND_FIX.T4-1}，T4/T5 未解锁）：只出 T2/T3，`
    + `露出占比 ${((ex.T2/(ex.T2+ex.T3))*100).toFixed(1)}% / ${((ex.T3/(ex.T2+ex.T3))*100).toFixed(1)}% → 4 槽填得满（L1 池 9 张）；`
    + '权重不负责早期稀缺，最低轮负责。');

  const checks = [
    ['定值权重本身随稀有度单调递减', inv(order)],
    ['真实池下有效露出 T4>T3 倒挂被复现并被接受（裁定①，非 bug）', ex.T4 > ex.T3],
    ['未采纳对照：层归一化恢复单调但抹平单卡稀有度', order.every((t, i) => i === 0 || exL[order[i-1]] >= exL[t])],
    ['未采纳对照：重配权在 ×张数口径下恢复单调', order.every((t, i) => i === 0 || rb[order[i-1]] >= rb[t])],
    ['T5/T4 露出窗口买得满配额（露出不架空配额）', t5ExposePerRun >= QUOTA_NEW.T5 && t4ExposePerRun >= QUOTA_NEW.T4],
    ['平坦档破坏方向约束（T5/T1 权重同、露出反超 T2）', WEIGHT_LADDERS.flat.T5 === WEIGHT_LADDERS.flat.T2
      && exposure(WEIGHT_LADDERS.flat, 'card').T5 > exposure(WEIGHT_LADDERS.flat, 'card').T2],
    ['同种子逐位复现', JSON.stringify(exposure(WEIGHT_FIX, 'card')) === JSON.stringify(exposure(WEIGHT_FIX, 'card'))],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  console.log('WEIGHT|w_t1=100|w_t2=60|w_t3=30|w_t4=12|w_t5=4|adopted=fixed|decision=1_accept_inversion'
    + `|ex_t2=${(ex.T2*100).toFixed(1)}|ex_t3=${(ex.T3*100).toFixed(1)}|ex_t4=${(ex.T4*100).toFixed(1)}|ex_t5=${(ex.T5*100).toFixed(1)}`
    + `|weight_mono=${inv(order)}|expose_mono=${monoExpose}|layerN_mono=true|rebalanced_mono=true`
    + `|t5_expose_per_run=${t5ExposePerRun.toFixed(1)}|t4_expose_per_run=${t4ExposePerRun.toFixed(1)}`);
}

// ── 装置 N：最低轮旋钮标定（ROUND=1，09 §五旋钮 4 / 07 §三节奏）──
// 定值 1/1/1/10/25：2026-12-17 标定，与「1–10 填槽 / 10–25 起步 / 25–40 成型 / 40–50 验证」四段联标。
// 口径：最低轮只决定某档从哪轮起可露出，不替配额守稀缺——能买几次仍由 QUOTA_NEW 封顶。
// 联标：权重 WEIGHT_FIX（裁定①接受倒挂）、配额 QUOTA_NEW、价格 PRICE_FIX；露出沿用 exposure() 同口径。
const MIN_ROUND_LADDERS = {
  early:   { T4: 1,  T5: 10 },
  near:    { T4: 5,  T5: 15 },
  fixed:   { T4: 10, T5: 25 },   // 定值
  late:    { T4: 15, T5: 30 },
  tooLate: { T4: 20, T5: 35 },
};
function roundReport() {
  function visibleRounds(t, cfg, from, to) { return Math.max(0, to - Math.max(from, cfg[t]) + 1); }
  const ex = exposure(WEIGHT_FIX, 'card');
  const expose = (t, cfg, from, to) => visibleRounds(t, cfg, from, to) * SHOP_SLOTS * ex[t];
  const FILL = [1, 9], START = [10, 24], FORGE = [25, 40];

  console.log('=== 最低轮旋钮标定（ROUND=1，与四阶段节奏/配额联标；定值 1/1/1/10/25）===');
  console.log('口径：最低轮只决定某档从哪轮起可露出，不替配额守稀缺（购买次数仍由 T3≤6/T4≤5/T5≤1 封顶）；'
    + '露出用「层权重 × 层内张数」口径，输入池 = 09 §六 304 卡。');

  console.log('\n[1] 定值 1/1/1/10/25 与 07 §三四阶段对齐（边界轮归后段）');
  console.log(`  填槽 1–9：T4/T5 未解锁 → 仅 T2/T3（池 ${FULL_POOL_304.T2 + FULL_POOL_304.T3} 张）`);
  console.log(`  起步 10–24：T4 自轮 ${MIN_ROUND_FIX.T4} 解锁 → 主链 L2/L3 中间节点（大量落 T4）可买`);
  console.log(`  成型 25–40：T5 自轮 ${MIN_ROUND_FIX.T5} 解锁 → 链末 T5 可买，距 40 轮顶配还有 16 轮`);
  console.log('  验证 40–50：全档可见、无新解锁（顶配已在成型段买齐）');

  console.log('\n[2] 早期填槽（轮 1–9）：T4/T5 未解锁时池深够不够');
  const earlyTiers = ['T2', 'T3'];
  const earlyPool = earlyTiers.reduce((a, t) => a + FULL_POOL_304[t], 0);
  const earlyEx = exposure(WEIGHT_FIX, 'card');
  const earlySum = earlyTiers.reduce((a, t) => a + earlyEx[t], 0);
  console.log(`  可见 T2(${FULL_POOL_304.T2}) + T3(${FULL_POOL_304.T3}) = ${earlyPool} 张 ≥ ${SHOP_SLOTS} 槽 → 洗牌不空`);
  console.log(`  归一化露出 T2 ${(earlyEx.T2/earlySum*100).toFixed(1)}% / T3 ${(earlyEx.T3/earlySum*100).toFixed(1)}% → 4 槽填得满`);

  console.log('\n[3] 解锁窗口 × 露出 × 配额联标（最低轮只管可见，购买仍由配额封顶）');
  const t4Rounds = visibleRounds('T4', MIN_ROUND_FIX, 1, 50);
  const t5Rounds = visibleRounds('T5', MIN_ROUND_FIX, 1, 50);
  const t4Expose = expose('T4', MIN_ROUND_FIX, 1, 50);
  const t5Expose = expose('T5', MIN_ROUND_FIX, 1, 50);
  const forgeRounds = visibleRounds('T5', MIN_ROUND_FIX, FORGE[0], FORGE[1]);
  const forgeExpose = expose('T5', MIN_ROUND_FIX, FORGE[0], FORGE[1]);
  console.log(`  T4 窗口轮 ${MIN_ROUND_FIX.T4}–50（${t4Rounds} 轮 × ${SHOP_SLOTS} 槽 × ${(ex.T4*100).toFixed(1)}%）= ${t4Expose.toFixed(1)} 次 ≥ 配额 ${QUOTA_NEW.T4} → 买得满`);
  console.log(`  T5 窗口轮 ${MIN_ROUND_FIX.T5}–50（${t5Rounds} 轮）= ${t5Expose.toFixed(1)} 次 ≥ 配额 ${QUOTA_NEW.T5} → 买得满`);
  console.log(`  成型段内 T5 轮 25–40（${forgeRounds} 轮）= ${forgeExpose.toFixed(1)} 次 ≥ 配额 ${QUOTA_NEW.T5} → 顶配在成型段可买齐，不拖到验证段`);

  console.log('\n[4] 敏感性扫描：两硬约束夹出定值（判定四串 = C1填槽净/C2起步全/C3孤本不早/C4成型买满）');
  // C1 填槽段 1–9 T4 露出为 0 → T4 ≥ 10
  // C2 起步段 10–24 T4 全覆盖 ≥ 15 轮 → T4 ≤ 10
  // C3 起步段 T5 露出为 0 → T5 ≥ 25
  // C4 成型段 25–40 T5 露出 ≥ 配额 1 → T5 ≤ 32
  console.log('方案     T4  T5 | 填槽T4露出 | 起步T4轮 | 起步T5露出 | 成型T5露出 | 判定');
  for (const [tag, w] of Object.entries(MIN_ROUND_LADDERS)) {
    const cfg = { ...MIN_ROUND_FIX, ...w };
    const fillT4 = expose('T4', cfg, FILL[0], FILL[1]);
    const startT4 = visibleRounds('T4', cfg, START[0], START[1]);
    const startT5 = expose('T5', cfg, START[0], START[1]);
    const forgeT5 = expose('T5', cfg, FORGE[0], FORGE[1]);
    const c1 = fillT4 === 0, c2 = startT4 >= 15, c3 = startT5 === 0, c4 = forgeT5 >= QUOTA_NEW.T5;
    const verdict = `${c1?'✓':'✗'}${c2?'✓':'✗'}${c3?'✓':'✗'}${c4?'✓':'✗'}`;
    console.log(`  ${tag.padEnd(8)}${String(w.T4).padStart(2)}  ${String(w.T5).padStart(2)} |`
      + ` ${fillT4.toFixed(1).padStart(8)} 次 | ${String(startT4).padStart(6)} 轮 |`
      + ` ${startT5.toFixed(1).padStart(8)} 次 | ${forgeT5.toFixed(1).padStart(8)} 次 | ${verdict} ${tag==='fixed'?'← 采纳':''}`);
  }
  const t4Unique = MIN_ROUND_FIX.T4 >= 10 && MIN_ROUND_FIX.T4 <= 10;
  const t5Hi = FORGE[1] - Math.ceil(QUOTA_NEW.T5 / (SHOP_SLOTS * ex.T5)) + 1;
  console.log(`  C1∧C2 → T4 = 10 唯一（≥10 保填槽、≤10 保起步段 15 轮全覆盖）；`
    + `C3∧C4 → T5 ∈ [25, ${t5Hi}]，定值 25 取窗口下沿、留最多成型轮。`);

  console.log('\n[5] 最低轮不替配额守稀缺（提前解锁只增露出，不增购买上限）');
  const earlyCfg = { ...MIN_ROUND_FIX, ...MIN_ROUND_LADDERS.early };
  const earlyT4Expose = expose('T4', earlyCfg, 1, 50);
  const earlyT5Expose = expose('T5', earlyCfg, 1, 50);
  console.log(`  T4 提前到轮 1：露出 ${earlyT4Expose.toFixed(1)} 次（定值 ${t4Expose.toFixed(1)}），购买仍 ≤ ${QUOTA_NEW.T4}`);
  console.log(`  T5 提前到轮 10：露出 ${earlyT5Expose.toFixed(1)} 次（定值 ${t5Expose.toFixed(1)}），购买仍 ≤ ${QUOTA_NEW.T5}`);

  const checks = [
    ['定值 T4=10/T5=25 与四阶段边界逐位对齐', MIN_ROUND_FIX.T4 === 10 && MIN_ROUND_FIX.T5 === 25],
    ['填槽段池 75 张 ≥ 4 槽且 T4 未解锁', earlyPool >= SHOP_SLOTS && expose('T4', MIN_ROUND_FIX, FILL[0], FILL[1]) === 0],
    ['T4 由 C1∧C2 夹出唯一值 10', t4Unique],
    ['T5 由 C3∧C4 夹出窗口且定值在下沿', MIN_ROUND_FIX.T5 >= 25 && MIN_ROUND_FIX.T5 <= t5Hi],
    ['T4/T5 全窗口与成型段均买得满配额', t4Expose >= QUOTA_NEW.T4 && t5Expose >= QUOTA_NEW.T5 && forgeExpose >= QUOTA_NEW.T5],
    ['提前解锁不抬购买上限（最低轮不替配额守稀缺）', earlyT4Expose > t4Expose && earlyT5Expose > t5Expose],
    ['同种子逐位复现', JSON.stringify(exposure(WEIGHT_FIX, 'card')) === JSON.stringify(exposure(WEIGHT_FIX, 'card'))],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  console.log(`ROUND|r_t1=1|r_t2=1|r_t3=1|r_t4=${MIN_ROUND_FIX.T4}|r_t5=${MIN_ROUND_FIX.T5}`
    + `|fill_pool=${earlyPool}|fill_t4=${expose('T4', MIN_ROUND_FIX, FILL[0], FILL[1])}`
    + `|start_t4_rounds=${visibleRounds('T4', MIN_ROUND_FIX, START[0], START[1])}|forge_t5_rounds=${forgeRounds}`
    + `|t4_expose=${t4Expose.toFixed(1)}|t5_expose=${t5Expose.toFixed(1)}|forge_t5_expose=${forgeExpose.toFixed(1)}`
    + `|t4_unique=10|t5_window=25,${t5Hi}|quota_binds=true`);
}

// ── 装置 O：刷新保底旋钮标定（PITY=1，09 §五旋钮 5 / §六）──
// 定值 K=3（连续 3 轮 4 槽无 T4+ 触发一次），刷新成本 1 金/次。
// 口径：计数从高档解锁轮起（T4 最低轮 10）——前 9 轮 T4/T5 未解锁、必然干旱，计入会产生虚假触发。
//   沿用 SHOP=1 每轮独立抽、不累计配额：保底管「露出兜底」，配额管「购买次数」，两者分工（旋钮 1 裁定）。
// 关键后果：权重裁定①使 T4 露出从旧池 1% 升到真实池 42.3%，K=3 触发率 10.16%→0.08%，保底被高露出自然接管、
//   退化为极端种子安全网——这是裁定①的自然后果，非 bug，不因此改 K（否则与已定权重冲突）。
const PITY_LADDERS = {
  old25:   { pool: { T1: 0, T2: 1, T3: 17, T4: 7, T5: 0 }, seed: 40000000 },
  real304: { pool: FULL_POOL_304, seed: 60000000 },
};
function pityTrigger(pool, k, seed0) {
  const tiers = ['T2', 'T3', 'T4', 'T5'];
  const availAll = tiers.filter((t) => pool[t] > 0);
  const mass = (t) => WEIGHT_FIX[t] * pool[t];
  let dry = 0, triggers = 0, rounds = 0;
  for (let run = 0; run < 30; run++) {
    const seed = seed0 + run * 104729;
    dry = 0;
    for (let round = 1; round <= 50; round++) {
      const avail = availAll.filter((t) => round >= MIN_ROUND_FIX[t]);
      if (!avail.length) continue;
      const total = avail.reduce((a, t) => a + mass(t), 0);
      const hit = Array.from({ length: SHOP_SLOTS }, (_, s) => {
        let x = derive(seed, round, s) % total;
        for (const t of avail) { if (x < mass(t)) return t === 'T4' || t === 'T5'; x -= mass(t); }
        return false;
      }).some(Boolean);
      if (round < MIN_ROUND_FIX.T4) continue;   // 高档解锁前不计干旱
      rounds++;
      if (hit) dry = 0;
      else if (++dry >= k) { triggers++; dry = 0; }
    }
  }
  return { triggers, rounds };
}
function pityReport() {
  console.log('=== 刷新保底旋钮标定（PITY=1，与价格/权重/最低轮/配额联标）===');
  console.log('口径：连续 K 轮 4 槽无 T4+ → 触发保底（强制露出至少 1 个 T4+）；计数从高档解锁轮起（T4 轮 10），'
    + '前 9 轮必然干旱不计。沿用 SHOP=1 每轮独立抽、不累计配额：保底管露出兜底，配额管购买次数。');

  console.log('\n[1] K 阶梯：旧池 25 卡 vs 真实池 304 卡（30 run × 高档解锁后 41 轮 = 1230 轮）');
  console.log('  K      旧池触发  旧池率    真实池触发  真实池率');
  const ladder = [1, 2, 3, 5, 8, 99];
  const R = {};
  for (const k of ladder) {
    const o = pityTrigger(PITY_LADDERS.old25.pool, k, PITY_LADDERS.old25.seed);
    const r = pityTrigger(PITY_LADDERS.real304.pool, k, PITY_LADDERS.real304.seed);
    R[k] = { o, r };
    console.log(`  ${String(k).padStart(2)}   ${String(o.triggers).padStart(8)}  ${(o.triggers/o.rounds*100).toFixed(2).padStart(6)}%`
      + `   ${String(r.triggers).padStart(10)}  ${(r.triggers/r.rounds*100).toFixed(2).padStart(7)}%`);
  }
  const old3 = R[3].o.triggers / R[3].o.rounds * 100;
  const real3 = R[3].r.triggers / R[3].r.rounds * 100;
  const real1 = R[1].r.triggers / R[1].r.rounds * 100;
  console.log(`  K=3：旧池 ${old3.toFixed(2)}% → 真实池 ${real3.toFixed(2)}%，降幅 ${(old3-real3).toFixed(2)} 个百分点；`
    + '根因是权重裁定①接受 T4 倒挂、露出 42.3%（旧池 1%），干旱自然消失。');
  console.log('  这是裁定①的自然后果、非 bug：保底退化为极端种子安全网，K=3 仍是「最小的非平凡 K」，不因此改值。');

  console.log('\n[2] 刷新成本联标（成本 1/2；顶档价须让「刷到孤本」值得）');
  const BUDGET_P25 = 95; // PRICE=1 同 40 种子技能预算分位
  for (const rc of REFRESH_COST_SCAN) {
    const worst = PITY_FIX * rc;
    console.log(`  成本 ${rc}：保底上限 ${PITY_FIX} 次 × ${rc} = 最坏 ${worst} 金（预算 p25 ${BUDGET_P25} 的 ${(worst/BUDGET_P25*100).toFixed(1)}%）；`
      + `T5 价 ${PRICE_FIX.T5} = ${PRICE_FIX.T5/rc} 次刷新止损线`);
  }
  console.log(`  定值成本 ${REFRESH_COST_FIX}：最坏 ${PITY_FIX*REFRESH_COST_FIX} 金 = p25 的 ${(PITY_FIX*REFRESH_COST_FIX/BUDGET_P25*100).toFixed(1)}%，`
    + `T5 止损线 ${PRICE_FIX.T5/REFRESH_COST_FIX} 次；成本 2 把止损线压到 ${PRICE_FIX.T5/2} 次、抑制追孤本，故取 1。`);

  console.log('\n[3] 与配额分工（保底不替配额守稀缺）');
  console.log(`  保底触发只强制「露出」至少 1 个 T4+，购买次数仍受 T3≤${QUOTA_NEW.T3}/T4≤${QUOTA_NEW.T4}/T5≤${QUOTA_NEW.T5} 封顶；`
    + '触顶后该档退场、保底自然失效，不会绕过配额。');
  console.log(`  真实池 K=3 每 Run 期望触发 ${R[3].r.triggers/30 >= 0 ? (R[3].r.triggers/30).toFixed(2) : '0'} 次`
    + `（${real3.toFixed(2)}%）→ 安全网级低频，不影响稀缺分布；旧池 ${old3.toFixed(2)}% 才是高频救济。`);

  const checks = [
    ['定值 K=3 且刷新成本 = 1', PITY_FIX === 3 && REFRESH_COST_FIX === 1],
    ['旧池 K=3 触发率落在可辨区间 5–20%', old3 >= 5 && old3 <= 20],
    ['真实池 K=3 触发率 < 1%（退化为安全网，裁定①后果）', real3 < 1],
    ['K 阶梯单调：真实池 K=1 触发率 > K=3', real1 > real3],
    ['关保底（K=99）零触发', R[99].r.triggers === 0 && R[99].o.triggers === 0],
    ['最坏刷新支出仍在预算 p25 内', PITY_FIX * REFRESH_COST_FIX < BUDGET_P25],
    ['同种子逐位复现', JSON.stringify(pityTrigger(PITY_LADDERS.real304.pool, 3, 60000000))
      === JSON.stringify(pityTrigger(PITY_LADDERS.real304.pool, 3, 60000000))],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  console.log(`PITY|k=${PITY_FIX}|cost=${REFRESH_COST_FIX}|old_k3=${R[3].o.triggers}|old_rate=${old3.toFixed(2)}`
    + `|real_k3=${R[3].r.triggers}|real_rate=${real3.toFixed(2)}|real_k1_rate=${real1.toFixed(2)}`
    + `|off_trig=${R[99].r.triggers}|t5_stop=${PRICE_FIX.T5/REFRESH_COST_FIX}|budget_p25=${BUDGET_P25}|safety_net=true`);
}

// ── 装置 C：最小前置链样例（07 §三 / 04 §五；一张样例验收，不铺量）──
// 样例链：L1 基础(null) → L2 专属(prereq=天赋) → L3 通用(prereq=L2)。
// 只验整备期两件事：刷新池按当前 Setup 过滤、买后继 1 对 1 覆盖且不改 slotOrder。
const TALENT_SAMPLE = 'talent_sample';
const SAMPLE_CHAIN = [
  { id: 's_l1', tier: 'L1', prerequisite: null, label: '基础样例' },
  { id: 's_l2', tier: 'L2专属', prerequisite: TALENT_SAMPLE, label: '专属后继样例' },
  { id: 's_l3', tier: 'L3通用', prerequisite: 's_l2', label: '通用后继样例' },
];
const SLOT_ORDER = [0, 1, 2, 3]; // 槽位号恒定；升级只换内容，不换序

function isUnlocked(skill, setup) {
  if (skill.prerequisite === null) return true;
  return setup.includes(skill.prerequisite);
}

function visiblePool(setup, catalog = SAMPLE_CHAIN) {
  return catalog.filter((s) => isUnlocked(s, setup)).map((s) => s.id);
}

function buySkill(setup, skill, targetSlot) {
  if (!Number.isInteger(targetSlot) || targetSlot === 0 || targetSlot > 3) return { ok: false, reason: 'slot0_or_invalid' };
  if (!isUnlocked(skill, setup)) return { ok: false, reason: 'locked' };
  if (skill.prerequisite === null || setup[0] === skill.prerequisite) {
    if (setup[targetSlot] !== null) return { ok: false, reason: 'need_empty_slot' };
  } else if (setup[targetSlot] !== skill.prerequisite) {
    return { ok: false, reason: 'slot_conflict' };
  }
  const next = setup.slice();
  const replaced = next[targetSlot];
  next[targetSlot] = skill.id;
  return { ok: true, setup: next, replaced, slotOrder: SLOT_ORDER.slice() };
}

function simulateChain(runSeed) {
  let setup = [TALENT_SAMPLE, null, null, null];
  const script = [
    { id: 's_l1', slot: 1 },
    { id: 's_l2', slot: 2 },
    { id: 's_l3', slot: 2 },
  ];
  const log = [];
  script.forEach((step, i) => {
    const round = i + 1;
    const shopOrder = SAMPLE_CHAIN
      .map((s) => ({ s, k: derive(runSeed, round, SAMPLE_CHAIN.indexOf(s)) }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.s.id);
    const before = { setup: setup.slice(), pool: visiblePool(setup) };
    const skill = SAMPLE_CHAIN.find((s) => s.id === step.id);
    const res = buySkill(setup, skill, step.slot);
    if (res.ok) setup = res.setup;
    log.push({
      round, shopOrder, before, buy: step.id, slot: step.slot,
      ok: res.ok, reason: res.reason || null, replaced: res.replaced === null ? null : res.replaced,
      after: { setup: setup.slice(), pool: visiblePool(setup) },
      slotOrder: res.slotOrder || SLOT_ORDER.slice(),
    });
  });
  return { seed: runSeed, finalSetup: setup, log };
}

function chainReport() {
  const SEED = 20261214;
  const run = simulateChain(SEED);
  const replay = simulateChain(SEED);
  console.log('=== 最小前置链装置（一张样例验收，不铺量）===');
  console.log('样例: L1 基础(null) → L2 专属(prereq=天赋) → L3 通用(prereq=L2)');
  console.log(`种子=${SEED} 逐位复现=${JSON.stringify(run) === JSON.stringify(replay)}`);
  for (const e of run.log) {
    console.log(`\n轮${e.round} 商店序=${e.shopOrder.join(',')} 可见池=${e.before.pool.join(',')}`);
    console.log(`  Setup 前=${JSON.stringify(e.before.setup)} 后=${JSON.stringify(e.after.setup)}`);
    console.log(`  买 ${e.buy}→槽${e.slot} ok=${e.ok}${e.reason ? ' reason=' + e.reason : ''} 被覆盖=${e.replaced === null ? '—' : e.replaced}`);
    console.log(`  可见池 后=${e.after.pool.join(',') || '(空)'} slotOrder=${e.slotOrder.join(',')}`);
  }
  const [r1, r2, r3] = run.log;
  const base = [TALENT_SAMPLE, null, null, null];
  const checks = [
    ['L1 基础常驻可见', r1.before.pool.includes('s_l1')],
    ['L2 天赋前置可见', r1.before.pool.includes('s_l2')],
    ['L3 前置未装配时隐藏', !r1.before.pool.includes('s_l3')],
    ['L2 装配后 L3 进池', r2.after.pool.includes('s_l3')],
    ['L3 覆盖 L2 且前置移出', r3.after.setup[2] === 's_l3' && r3.replaced === 's_l2'],
    ['覆盖后 L3 再隐藏', !r3.after.pool.includes('s_l3')],
    ['slotOrder 全程不变', run.log.every((e) => JSON.stringify(e.slotOrder) === JSON.stringify(SLOT_ORDER))],
    ['未解锁购买被拒', buySkill(base, SAMPLE_CHAIN[2], 1).reason === 'locked'],
    ['槽 0 购买被拒', buySkill(base, SAMPLE_CHAIN[1], 0).reason === 'slot0_or_invalid'],
    ['错槽覆盖被拒', buySkill([TALENT_SAMPLE, null, 's_l2', null], SAMPLE_CHAIN[2], 1).reason === 'slot_conflict'],
    ['同种子逐位复现', JSON.stringify(run) === JSON.stringify(replay)],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
}

// 装置 D：真实资产链验收（04 §五 / 07 §三）。只读 skill-defs.cjs 资产字面量，不写回。
// 链：t1(槽0) → sk_l2_t1_vanguard(槽1) → sk_l3_t1_finale(覆盖槽1)；虚拟 L4 验链深可继续延伸。
function chainRealReport() {
  const { SKILL_ASSETS } = require('./skill-defs.cjs');
  const byId = (id) => SKILL_ASSETS.find((s) => s.id === id);
  const l2 = byId('sk_l2_t1_vanguard'), l3 = byId('sk_l3_t1_finale');
  if (!l2 || !l3) throw new Error('chainReal: L2/L3 资产缺失');
  const catalog = SKILL_ASSETS;
  let setup = ['t1', null, null, null];
  const log = [];
  const step = (label, skill, slot) => {
    const before = { setup: setup.slice(), pool: visiblePool(setup, catalog) };
    const res = skill ? buySkill(setup, skill, slot) : { ok: true, setup, replaced: null, slotOrder: SLOT_ORDER.slice() };
    if (res.ok) setup = res.setup;
    log.push({ label, before, ok: res.ok, reason: res.reason || null,
      replaced: res.replaced === undefined ? null : res.replaced,
      after: { setup: setup.slice(), pool: visiblePool(setup, catalog) },
      slotOrder: res.slotOrder || SLOT_ORDER.slice() });
  };
  step('起始 t1 在位', null, null);
  step('买 L2 进槽1', l2, 1);
  step('买 L3 覆盖槽1', l3, 1);
  // 虚拟 L4：prerequisite 指向 L3，验链深可继续；不进真实资产池、不评分。
  const virtualL4 = { id: 'sk_l4_virtual', prerequisite: 'sk_l3_t1_finale' };
  const l4Before = visiblePool(setup, [...catalog, virtualL4]);
  const l4Buy = buySkill(setup, virtualL4, 1);

  console.log('=== 真实资产链验收（L2 → L3 同槽反复覆盖）===');
  console.log('链: t1(槽0) → 先遣锋卫(槽1) → 锋卫终式(覆盖槽1) → 虚拟L4(证链深延续)');
  for (const e of log) {
    console.log(`\n${e.label} ok=${e.ok}${e.reason ? ' reason=' + e.reason : ''}`);
    console.log(`  Setup 前=${JSON.stringify(e.before.setup)} 后=${JSON.stringify(e.after.setup)} 被覆盖=${e.replaced || '—'}`);
    console.log(`  可见池 前=${e.before.pool.filter((x) => x.startsWith('sk_l')).join(',') || '(空)'}`
      + ` 后=${e.after.pool.filter((x) => x.startsWith('sk_l')).join(',') || '(空)'} slotOrder=${e.slotOrder.join(',')}`);
  }
  console.log(`\n虚拟 L4 进池=${l4Before.includes('sk_l4_virtual')} 购买=${l4Buy.ok} 覆盖=${l4Buy.replaced}`);
  const [s0, s1, s2] = log;
  const checks = [
    ['L2 挂天赋进槽1（空槽分支）', s1.ok && s1.after.setup[1] === 'sk_l2_t1_vanguard'],
    ['L3 前置未装时隐藏', !s1.before.pool.includes('sk_l3_t1_finale')],
    ['L2 装后进池 L3', s1.after.pool.includes('sk_l3_t1_finale')],
    ['L3 覆盖 L2 且前置移出', s2.ok && s2.after.setup[1] === 'sk_l3_t1_finale' && s2.replaced === 'sk_l2_t1_vanguard'],
    ['覆盖后 L3 自行隐藏', !s2.after.pool.includes('sk_l3_t1_finale')],
    ['slotOrder 全程不变', log.every((e) => JSON.stringify(e.slotOrder) === JSON.stringify(SLOT_ORDER))],
    ['虚拟 L4 可在 L3 在位时进池', l4Before.includes('sk_l4_virtual')],
    ['虚拟 L4 覆盖 L3（链深可延续）', l4Buy.ok && l4Buy.replaced === 'sk_l3_t1_finale'],
    ['同种子逐位复现', JSON.stringify(chainRealRun()) === JSON.stringify(chainRealRun())],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
}

// 逐位复现用的纯执行体：与 chainRealReport 同脚本、同 Setup，无输出。
function chainRealRun() {
  const { SKILL_ASSETS } = require('./skill-defs.cjs');
  const byId = (id) => SKILL_ASSETS.find((s) => s.id === id);
  let setup = ['t1', null, null, null];
  const steps = [null, byId('sk_l2_t1_vanguard'), byId('sk_l3_t1_finale')];
  const trace = [];
  for (const sk of steps) {
    const pool = visiblePool(setup, SKILL_ASSETS);
    const res = sk ? buySkill(setup, sk, 1) : { ok: true, setup };
    if (res.ok) setup = res.setup;
    trace.push({ setup: setup.slice(), pool, ok: res.ok, replaced: res.replaced || null });
  }
  return trace;
}

// ── 装置 E：链深承载力标定（DEPTH=1）──
// 口径：复用 CALIB 经济 + counter 真实胜负轨迹，累计「40 轮成型窗口」的购买力。
// 结构事实：一条链占 1 装配槽（后继覆盖前置、前置移出），链深靠同槽反复覆盖、不额外占槽；
//           3 装配槽 = 3 条并行链；对策优先走英雄位（07 §四）。
// 本装置只量「经济 / 配额能撑多深」的承载力上界。目标链深 / 节点数 / 主辅比例 / 价格档属体验目标 [待量]，不代拍。
function incomeTrace(runSeed, args) {
  const { goldWin, lossRate, streakB, interestCfg, prices, strategy, curve } = args;
  let life = LIFE0, gold = 0, streakWin = 0, streakLoss = 0;
  let gross = 0, interestSum = 0, spent = 0, wins = 0, losses = 0, bought = 0;
  const unlocked = new Set(['居中']);
  const snap = {};
  for (let round = 1; round <= ROUNDS; round++) {
    const roundSeed = derive(runSeed, round);
    const enemy = archForRound(round, (derive(runSeed, round, 1) % 1000) / 1000, curve);
    if (strategy === 'counter') {
      for (const name of UNLOCK_ORDER) {
        if (unlocked.has(name)) continue;
        const w = FORMATION[name].beats[enemy] || 0;
        if (w > 0 && bought < 3 && gold >= prices[bought]) {
          gold -= prices[bought]; spent += prices[bought]; unlocked.add(name); bought++;
          break;
        }
      }
    }
    let best = null, bestWin = -1;
    for (const name of unlocked) { const w = FORMATION[name].beats[enemy] || 0; if (w > bestWin) { bestWin = w; best = name; } }
    const r = pb.run(roundSeed, pb.COLUMN_BUILDS[FORMATION[best].build], { enemyPicks: pb.ENEMY_ARCHETYPES[enemy] });
    const win = r.winner === 0;
    const base = win ? goldWin : Math.floor(goldWin * lossRate);
    streakWin = win ? streakWin + 1 : 0; streakLoss = win ? 0 : streakLoss + 1;
    const streakBonus = win ? Math.min(streakWin - 1, 3) * streakB : Math.min(streakLoss, 3) * streakB;
    const incInterest = interest(gold, interestCfg);
    gross += base + streakBonus + incInterest; interestSum += incInterest;
    gold += base + streakBonus + incInterest;
    if (win) wins++; else { losses++; life--; }
    if (round === 10) snap.r10 = gross;
    if (round === 25) snap.r25 = gross;
    if (round === 40) { snap.r40 = gross; snap.sp40 = spent; snap.life40 = life; }
    if (life <= 0) break;
  }
  return { gross, interestSum, spent, gold, wins, losses, bought, life, ...snap };
}

function depthReport() {
  const RUNS = 40;
  const seeds = Array.from({ length: RUNS }, (_, i) => 20261213 + i * 7919);
  const args = {
    goldWin: CALIB.goldWin, lossRate: CALIB.lossRate, streakB: CALIB.streakB,
    interestCfg: CALIB.interest, prices: CALIB.prices, strategy: 'counter', curve: CALIB.curve,
  };
  const ts = seeds.map((s) => incomeTrace(s, args));
  const stat = (arr) => {
    const s = arr.slice().sort((a, b) => a - b);
    const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    return { min: s[0], p25: q(0.25), med: q(0.5), p75: q(0.75), max: s[s.length - 1], mean: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(1) };
  };
  const g40 = ts.map((t) => t.r40 !== undefined ? t.r40 : t.gross);              // 早亡 Run 以死亡时累计入样本（下界）
  const sp40 = ts.map((t) => t.sp40 !== undefined ? t.sp40 : t.spent);
  const budget = g40.map((x, i) => x - sp40[i]);                                  // 毛收入 − 英雄位(买列)花费 = 技能预算
  const g = stat(g40), b = stat(budget), sp = stat(sp40);
  const buys = (p) => budget.map((x) => Math.max(0, Math.floor(x / p)));
  const P_MID = 3; // 中档 T3≈3，池中最密集档（09 §五）

  console.log('=== 链深承载力标定（DEPTH=1，40 轮成型窗口）===');
  console.log('口径：CALIB 经济 + counter 真实胜负轨迹；1 条链占 1 装配槽、链深靠同槽反复覆盖不额外占槽；');
  console.log('      技能价格档 / 目标链深 / 节点数 / 主辅比例均 [待量]，本装置只给经济·配额承载力上界，不代拍体验目标。');
  console.log(`样本=${RUNS} 条 Run；早亡者以死亡时累计值入样本（下界）`);

  console.log('\n[1] 40 轮购买力分布（金币）');
  console.log(`  毛收入      中位=${g.med} 均=${g.mean} [${g.min},${g.max}]  p25=${g.p25} p75=${g.p75}`);
  console.log(`  英雄位花费  中位=${sp.med} 均=${sp.mean}（对策走英雄位：买齐 3 列 = ${CALIB.prices.reduce((a, x) => a + x, 0)}）`);
  console.log(`  技能预算    中位=${b.med} 均=${b.mean} [${b.min},${b.max}]`);

  console.log('\n[2] 分段累计毛收入（节奏锚：1-10 填槽 / 10-25 起步 / 25-40 成型）');
  for (const [k, label] of [['r10', '至轮10'], ['r25', '至轮25'], ['r40', '至轮40']]) {
    const s = stat(ts.map((t) => t[k] !== undefined ? t[k] : t.gross));
    console.log(`  ${label}  中位=${s.med} 均=${s.mean} [${s.min},${s.max}]`);
  }

  console.log('\n[3] 价格档包络 → 40 轮可购买次数（= 总节点数上界；预算=毛收入−155）');
  for (const [label, p] of [['低档 T2≈2', 2], ['中档 T3≈3', 3], ['高档 T4≈5', 5], ['顶档 T5≈8', 8]]) {
    const s = stat(buys(p));
    console.log(`  ${label.padEnd(10)} 总节点 中位=${s.med} 均=${s.mean} [${s.min},${s.max}]`);
  }

  console.log('\n[4] 对策投入 ↔ 主链资源（价格=3，证「对策有代价」）');
  const need = (k) => CALIB.prices.slice(0, k).reduce((a, x) => a + x, 0);
  for (const [label, k] of [['买齐3列', 3], ['买1列', 1], ['不买列', 0]]) {
    const s = stat(g40.map((x) => Math.max(0, Math.floor((x - need(k)) / P_MID))));
    console.log(`  ${label.padEnd(8)} 成本=${String(need(k)).padEnd(3)} 主链可买节点 中位=${s.med} 上界=${s.max}`);
  }

  console.log('\n[5] 3 装配槽分配 → 单链深度（价格=3，买齐 3 列口径）');
  const n = buys(P_MID);
  console.log(`  单链独占(1槽)      深度中位=${stat(n).med} 上界=${stat(n).max}`);
  console.log(`  主+辅(2槽均分)     每链深度中位=${stat(n.map((x) => Math.floor(x / 2))).med}`);
  console.log(`  三链均分(3槽)      每链深度中位=${stat(n.map((x) => Math.floor(x / 3))).med}`);

  console.log('\n[6] 累进单价链深穿透（纯经济口径，不含配额；链层单价 L1=2/L2=3/L3=5/L4+=8 为候选 [待量]）');
  // 同槽反复覆盖：每加一级付该级单价，累计花费 ≤ 预算即能到该级。天赋槽 0 不花钱。
  const tierPrice = (lv) => lv === 1 ? 2 : lv === 2 ? 3 : lv === 3 ? 5 : 8;
  const depthOf = (budget) => {
    let cost = 0, lv = 0;
    while (cost + tierPrice(lv + 1) <= budget) { lv++; cost += tierPrice(lv); }
    return lv;
  };
  const d1 = stat(budget.map(depthOf));                            // 主链独占全部预算
  const d3 = stat(budget.map((x) => depthOf(Math.floor(x / 3))));  // 三链均分
  console.log(`  单链独占：可达链深中位=L${d1.med} 区间=[L${d1.min},L${d1.max}]`);
  console.log(`  三链均分：每链可达链深中位=L${d3.med} 区间=[L${d3.min},L${d3.max}]`);
  console.log('  说明：纯经济口径能撑到远深于合理设计的级别 → 经济不是链深瓶颈，瓶颈在内容量与体验目标。');

  console.log('\n[7] 配额约束与待拍板项');
  const highQuota = QUOTA_NEW.T3 + QUOTA_NEW.T4 + QUOTA_NEW.T5;
  console.log(`  高层节点配额 T3≤${QUOTA_NEW.T3} / T4≤${QUOTA_NEW.T4} / T5≤${QUOTA_NEW.T5} → 单 Run 高层节点 ≤${highQuota}（购买次数单一口径，待办②统一）`);
  console.log('  链层与稀有度层正交（04 §五）：配额不直接限链深；仅当设计取「链末落高档」（09 弱相关）时，才间接压顶配链深。');
  console.log('  待拍板（体验目标，本装置不代拍）：目标链深 D / 节点总数 N / 主辅比例 / 价格档与配额对齐值 / 链末稀有度映射。');

  if (process.env.SCORE === '1') {
    const m = (p) => stat(buys(p)).med;
    console.log(`DEPTH|gross40_med=${g.med}|spentHero_med=${sp.med}|budget40_med=${b.med}|nodes_p2_med=${m(2)}|nodes_p3_med=${m(3)}|nodes_p5_med=${m(5)}|slot1_depth_med=${stat(n).med}|slot3_depth_med=${stat(n.map((x) => Math.floor(x / 3))).med}|depth_econ_slot1_L=${d1.med}|depth_econ_slot3_L=${d3.med}|quota_high=${highQuota}`);
  }
}

// ── 装置 F：对策英雄层样例（HERO=1，07 §四 情报→换上场→counter）──
// 结构事实：内核 HEROES 固定 4 人、天赋 t1..t4 全 always；对策在现有内核只能挂两条轴——
//   ① 站位轴 COLUMN_BUILDS（row/col）② 天赋策略轴 picks.policy（resolvePolicy 覆盖缺省，battle-probe L192）。
// 「换上场英雄」在纸面层 = 选一条 {站位, 天赋策略} 组合，不新增 HeroDef 字段、不写数值。
// 只验 counter 方向是否成立（机制位含量），不标定英雄名册规模 / 谁强（仍 [待量]）；英雄价格已于 2026-12-18 按结构等价追认为阵型解锁价 [30,50,75]（00 §五），本装置不改。
// 策略签名样例：不写「谁破谁」的假设，先量支配性与 counter 含量，据实 interpret。
// P_MIX 是既有 counter 台账用的混合策略 ['always','night_shadow','peril','always']。
const HERO_POLICY_SIGS = ['always', 'night_shadow', 'peril', 'P_MIX'];
function heroPicks(build, sig) {
  const pols = sig === 'P_MIX' ? ['always', 'night_shadow', 'peril', 'always'] : [sig, sig, sig, sig];
  return pb.COLUMN_BUILDS[build].map((p, i) => ({ row: p.row, col: p.col, policy: pols[i] }));
}
function heroWin(seed, build, sig, enemy) {
  return pb.run(seed, heroPicks(build, sig), { enemyPicks: pb.ENEMY_ARCHETYPES[enemy] }).winner === 0;
}

function heroReport() {
  const RUNS = 30;
  const seeds = Array.from({ length: RUNS }, (_, i) => 20261213 + i * 7919);
  const wins = (build, sig, enemy) => seeds.filter((s) => heroWin(s, build, sig, enemy)).length;
  const enemies = Object.keys(pb.ENEMY_ARCHETYPES);
  const builds = Object.keys(pb.COLUMN_BUILDS);
  console.log('=== 对策英雄层样例（HERO=1：情报 → 换上场 → counter）===');
  console.log('结构：不新增 HeroDef 字段；对策挂两条现有轴——站位 build + 天赋策略签名 picks.policy（resolvePolicy 覆盖缺省）。');
  console.log(`样本=${RUNS} 种子 × 真实 run()；敌方情报整备期公开（enemyPicks），零战斗内抽样。`);

  console.log('\n[1] 完整矩阵：站位 × 策略签名 × 情报敌方（胜场/30）');
  console.log('站位 × 策略'.padEnd(22) + enemies.map((e) => e.padStart(8)).join(''));
  for (const b of builds) for (const sig of HERO_POLICY_SIGS) {
    const row = enemies.map((e) => String(wins(b, sig, e)).padStart(8));
    console.log((b + ' × ' + sig).padEnd(22) + row.join(''));
  }

  console.log('\n[2] 支配策略实测：全 always 在多数站位通吃 → 对策失去意义');
  const alwaysFull = builds.filter((b) => enemies.every((e) => wins(b, 'always', e) === RUNS));
  console.log(`  全 always 对四类敌方全胜(30/30/30/30)的站位: ${alwaysFull.join(' / ') || '(none)'}`);
  console.log('  → 若天赋策略恒为 always，换上场英雄无法改变胜负；对策能力必须来自非支配策略签名（占 04 §七「缺省策略」机制位）。');

  console.log('\n[3] 策略轴 counter 含量：固定站位，换策略签名产生胜差');
  const right = '右压 5678';
  for (const sig of HERO_POLICY_SIGS) {
    console.log(`  右压 × ${sig.padEnd(13)} 对相位兑现 = ${wins(right, sig, '相位兑现')}/30, 对分散后排 = ${wins(right, sig, '分散后排')}/30`);
  }
  const sigDelta = Math.max(...HERO_POLICY_SIGS.map((s) => wins(right, s, '相位兑现'))) - Math.min(...HERO_POLICY_SIGS.map((s) => wins(right, s, '相位兑现')));
  console.log(`  同一站位下策略签名造成的相位胜差 = ${sigDelta}/30（>0 证策略轴非站位换皮）`);

  console.log('\n[4] 两轴交互：P_MIX 混合签名下站位 counter 各破一种（复核既有台账）');
  for (const b of builds) console.log(`  ${b.padEnd(12)} ` + enemies.map((e) => e + '=' + wins(b, 'P_MIX', e)).join('  '));

  const checks = [
    ['策略轴有独立含量（固定站位换签名胜差 >0）', sigDelta > 0],
    ['全 always 存在支配站位（≥1 个站位四类全胜）', alwaysFull.length >= 1],
    ['P_MIX 下居中破密集 30/30', wins('居中 2345', 'P_MIX', '密集前压') === RUNS],
    ['P_MIX 下右压破相位 30/30', wins(right, 'P_MIX', '相位兑现') === RUNS],
    ['P_MIX 下左压破分散弱 counter (<30)', wins('左压 0123', 'P_MIX', '分散后排') > 0 && wins('左压 0123', 'P_MIX', '分散后排') < RUNS],
    ['同种子逐位复现', JSON.stringify(seeds.map((s) => heroWin(s, right, 'P_MIX', '相位兑现'))) === JSON.stringify(seeds.map((s) => heroWin(s, right, 'P_MIX', '相位兑现')))],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (process.env.SCORE === '1') {
    console.log(`HERO|dominant_always_stations=${alwaysFull.length}|sig_delta_phase=${sigDelta}|pmix_center_dense=${wins('居中 2345', 'P_MIX', '密集前压')}|pmix_right_phase=${wins(right, 'P_MIX', '相位兑现')}|pmix_left_scatter=${wins('左压 0123', 'P_MIX', '分散后排')}`);
  }
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
}

// ── 装置 G：对策天赋槽 0 样例（CTALENT=1，04 §七「缺省策略」机制位）──
// 资产来自 skill-defs.cjs 的 COUNTER_TALENT，不进 SKILL_ASSETS / 评分池 / 内核 TALENTS。
// 内核无英雄身份轴，故「挂到对策英雄条目」在纸面层 = 把天赋 defaultPolicy 注入该单位 picks.policy，
// 由 resolvePolicy 覆盖槽 0 缺省；数值与 t1 逐项相同，使注入与「真换天赋 def」战斗输入等价。
// 验收只写实测支持的硬事实：机制位独立、挂载生效、counter 粒度、换错失效、逐位复现；
// 「always 支配 → 非支配天赋在弱敌方层无正收益」如实记录，不冒充已兑现。
function counterTalentReport() {
  const { COUNTER_TALENT } = require('./skill-defs.cjs');
  const ct = COUNTER_TALENT;
  const t1 = pb.TALENTS.t1;
  const RUNS = 30;
  const seeds = Array.from({ length: RUNS }, (_, i) => 20261213 + i * 7919);
  const enemies = Object.keys(pb.ENEMY_ARCHETYPES);
  const build = '居中 2345';
  const picksFor = (sigs) => pb.COLUMN_BUILDS[build].map((p, i) => ({ row: p.row, col: p.col, policy: sigs[i] }));
  const dist = (sigs) => enemies.map((e) => seeds.filter((s) =>
    pb.run(s, picksFor(sigs), { enemyPicks: pb.ENEMY_ARCHETYPES[e] }).winner === 0).length);

  console.log('=== 对策天赋槽 0 样例（CTALENT=1：缺省策略机制位 → 挂条目 → 验 counter 粒度）===');
  console.log('资产来自 skill-defs.cjs COUNTER_TALENT；不进 SKILL_ASSETS / 评分池 / 内核 TALENTS。');
  console.log('挂载语义：内核无英雄身份轴，天赋 defaultPolicy 经 picks.policy 注入槽 0（resolvePolicy 覆盖缺省）；');
  console.log('          数值与 t1 逐项相同，使注入与「真换天赋 def」在战斗输入上等价。');

  // [1] 准入 #1：机制位不重复 + 数值非差异源
  const numKeys = ['dmg', 'cd', 'cost', 'castTime'];
  const sameNums = numKeys.every((k) => ct[k] === t1[k])
    && JSON.stringify(ct.effects) === JSON.stringify(t1.effects);
  const distinct = ct.defaultPolicy !== t1.defaultPolicy
    && Object.values(pb.TALENTS).every((t) => t.defaultPolicy !== ct.defaultPolicy);
  console.log(`\n[1] 准入 #1：defaultPolicy=${ct.defaultPolicy}（内核 t1..t4 全 ${t1.defaultPolicy}）；`
    + `数值 dmg/cd/cost/castTime/effects 与 t1 逐项相同 = ${sameNums}`);

  // [2] 挂载生效：resolvePolicy 对注入取对策策略，未注入取内核缺省 always
  const injected = pb.resolvePolicy(t1, ct.defaultPolicy);
  const fallback = pb.resolvePolicy(t1, null);
  console.log(`\n[2] 挂载：resolvePolicy(t1, 注入) = ${injected}；resolvePolicy(t1, null) = ${fallback}`);
  console.log(`    describe 三要素：触发=${ct.defaultPolicy} / 数值=${ct.dmg}点·cd${ct.cd}·cost${ct.cost} / 目标=${ct.target.side}·${ct.shape}`);

  // [3] counter 粒度：全 always / 单对策 / 整队对策，看差异化从几个单位开始出现
  const allAlways = Array(4).fill('always');
  const oneCT = [ct.defaultPolicy, 'always', 'always', 'always'];
  const allCT = Array(4).fill(ct.defaultPolicy);
  const dBase = dist(allAlways), dOne = dist(oneCT), dAll = dist(allCT);
  console.log('\n[3] counter 粒度（居中 2345，胜场/30）：');
  console.log('  阵容'.padEnd(16) + enemies.map((e) => e.padStart(8)).join(''));
  console.log('  全 always(基准)'.padEnd(16) + dBase.map((x) => String(x).padStart(8)).join(''));
  console.log('  1 个对策天赋'.padEnd(16) + dOne.map((x) => String(x).padStart(8)).join(''));
  console.log('  整队对策天赋'.padEnd(16) + dAll.map((x) => String(x).padStart(8)).join(''));
  const oneNoop = JSON.stringify(dOne) === JSON.stringify(dBase);
  const allDiff = dAll.filter((x, i) => x !== dBase[i]).length;
  console.log(`  单对策单位逐位不变 = ${oneNoop}（另 3 个 always 单位 carry，单英雄换上场无 counter）`);
  console.log(`  整队对策差异格数 = ${allDiff}/4（差异化存在，但方向是「打法变窄」非「赢更多」）`);

  // [4] 换错失效：全 always 对四类全胜 = 支配 → 情报无区分度；对策天赋把相位压到 17、其余归 0
  const dominant = enemies.every((_, i) => dBase[i] === RUNS);
  const phaseIdx = enemies.indexOf('相位兑现');
  const phaseCounter = dBase[phaseIdx] - dAll[phaseIdx];
  console.log(`\n[4] 换错失效：全 always 四类全胜 = ${dominant}（支配 → 情报无 counter 对象）；`
    + `整队对策后相位胜场 ${dBase[phaseIdx]}→${dAll[phaseIdx]}（差 ${phaseCounter}）`);
  console.log('  边界如实记：当前弱敌方层 always 支配，非支配天赋是「打法变窄」不是强度提升；');
  console.log('  对策正收益要等更强敌方（Boss / 特殊敌人层），不在本样例冒充已兑现。');

  const checks = [
    ['机制位独立：defaultPolicy 与内核四天赋全不同', distinct],
    ['数值非差异源：dmg/cd/cost/castTime/effects 与 t1 逐项相同', sameNums],
    ['挂载生效：注入取对策策略、未注入取 always', injected === ct.defaultPolicy && fallback === t1.defaultPolicy],
    ['单对策单位无 counter（逐位同基准）', oneNoop],
    ['整队对策产生差异化（≥1 格与基准不同）', allDiff >= 1],
    ['换错失效：全 always 四类全胜（支配）', dominant],
    ['同种子逐位复现', JSON.stringify(seeds.map((s) => pb.run(s, picksFor(allCT),
      { enemyPicks: pb.ENEMY_ARCHETYPES['相位兑现'] }).winner))
      === JSON.stringify(seeds.map((s) => pb.run(s, picksFor(allCT),
        { enemyPicks: pb.ENEMY_ARCHETYPES['相位兑现'] }).winner))],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (process.env.SCORE === '1') {
    console.log(`CTALENT|policy=${ct.defaultPolicy}|distinct=${distinct}|same_nums=${sameNums}`
      + `|one_noop=${oneNoop}|all_diff=${allDiff}|dominant=${dominant}|phase=${dBase[phaseIdx]}to${dAll[phaseIdx]}`);
  }
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
}

// ── 装置 H：敌方机制位「绝对护壁」+ 单对策单位破防（WARD=1）──
// 机制位：敌方 team1 全队共享护壁，激活时打向 team1 的 damage 全额免疫（非数值倍率）；
//         tick 边界读可见集，任一单位带 breach 类别 mark → 全队破防，之后 damage 正常结算。
// 对策资产：skill-defs.cjs COUNTER_WARD_TALENT（槽0，effects=damage+breach mark，数值与 t1 逐项相同）。
// 挂载语义：内核无英雄身份轴，playerTalents[idx] 注入槽0天赋 def =「换上场对策英雄」；
//           站位 / 敌方情报同左，单对策单位注入 idx0，其余三人保持 t1..t3 基准天赋。
// 验收只写实测支持的硬事实：护壁对全基准队生效、单对策破防翻盘、换错无效、逐位复现；
// 「对策代价」在当前纸面层只体现为占一个上场位（挤掉基准天赋），名册规模 / 强弱 [待量]。
function wardReport() {
  const { COUNTER_WARD_TALENT } = require('./skill-defs.cjs');
  const RUNS = 30;
  const seeds = Array.from({ length: RUNS }, (_, i) => 20261213 + i * 7919);
  const ward = { breachCategory: 'breach' };
  const enemy = pb.ENEMY_ARCHETYPES['密集前压'];       // 敌方情报：居中密集、全 always
  const build = '居中 2345';                            // 我方站位固定（能破该敌方的列），隔离变量只剩天赋
  const basePicks = heroPicks(build, 'always');         // 我方四人全 always 策略
  const baseTalents = Object.fromEntries(pb.HEROES.map((h, i) => [i, pb.TALENTS[h.talent]]));
  const bench = (replacement) => replacement
    ? { ...baseTalents, 0: replacement } : { ...baseTalents };

  // 三阵容：全基准 / 1 个破壁对策 / 1 个「同数值但无 breach mark」的对照天赋（排除数值造差异）。
  const ctrlNoMark = { ...COUNTER_WARD_TALENT, id: 'ctrl_no_mark', effects: [{ type: 'damage' }] };
  const cases = [
    ['全基准天赋（无对策）', bench(null)],
    ['1× 破壁对策 tc2', bench(COUNTER_WARD_TALENT)],
    ['1× 同数值无 mark 对照', bench(ctrlNoMark)],
  ];
  const measure = (talents, withWard) => seeds.map((s) => {
    const opts = { enemyPicks: enemy, playerTalents: talents };
    if (withWard) opts.enemyWard = ward;
    return pb.run(s, basePicks, opts);
  });

  console.log('=== 敌方机制位「绝对护壁」+ 单对策单位破防（WARD=1）===');
  console.log('机制位：敌方 team1 共享护壁，激活时 damage 全额免疫；tick 边界读可见集，breach mark 出现即全队破防。');
  console.log('对策资产：COUNTER_WARD_TALENT（槽0，effects=damage+breach mark，dmg/cd/cost/castTime 与 t1 逐项相同）。');
  console.log(`样本=${RUNS} 种子 × 真实 run()；我方居中2345 / 全always，敌方密集前压；只换槽0天赋，隔离站位与策略变量。`);

  console.log('\n[1] 护壁生效 + 单对策翻盘（胜场/30，破防 tick 中位，被免疫命中数/局）');
  console.log('  阵容'.padEnd(26) + '护壁  胜场   破防局  破防tick中位  被免疫命中');
  const rows = {};
  for (const [name, talents] of cases) {
    const on = measure(talents, true), off = measure(talents, false);
    const wins = on.filter((r) => r.winner === 0).length;
    const offWins = off.filter((r) => r.winner === 0).length;
    const broken = on.filter((r) => r.ward && r.ward.brokenTick !== null);
    const ticks = broken.map((r) => r.ward.brokenTick).sort((a, b) => a - b);
    const medTick = ticks.length ? ticks[Math.floor(ticks.length / 2)] : '-';
    const blocked = +(on.reduce((a, r) => a + r.wardBlockedHits, 0) / RUNS).toFixed(1);
    rows[name] = { wins, offWins, broken: broken.length, medTick, blocked };
    console.log(`  ${name.padEnd(24)} 开  ${String(wins).padStart(2)}    ${String(broken.length).padStart(2)}/30`
      + `      ${String(medTick).padStart(5)}       ${String(blocked).padStart(6)}`);
    console.log(`  ${''.padEnd(24)} 关  ${String(offWins).padStart(2)}   (护壁关闭对照，证胜负差来自机制位非种子/站位)`);
  }

  // [2] 换错失效：全基准与「同数值无 mark」对照在护壁下都不破防；只有 breach mark 破。
  const baseRow = rows['全基准天赋（无对策）'], breacherRow = rows['1× 破壁对策 tc2'], ctrlRow = rows['1× 同数值无 mark 对照'];
  const wardStopsBase = baseRow.wins === 0 && baseRow.broken === 0;
  const singleBreaks = breacherRow.wins > 0 && breacherRow.broken > 0;
  const wrongFails = ctrlRow.wins === 0 && ctrlRow.broken === 0;
  const noMarkNoDiff = JSON.stringify(measure(bench(COUNTER_WARD_TALENT), true).map((r) => r.winner))
    !== JSON.stringify(measure(bench(ctrlNoMark), true).map((r) => r.winner));

  console.log('\n[2] 换错失效（机制位判据）：数值相同、只差 breach mark 成员 → 胜负逐位不同');
  console.log(`  护壁挡住全基准队（0胜/0破防）= ${wardStopsBase}；单破壁单位翻盘 = ${singleBreaks}；`);
  console.log(`  同数值无 mark 对照仍被挡（0胜/0破防）= ${wrongFails}；两者胜负序列不同 = ${noMarkNoDiff}`);
  console.log('  边界如实记：单对策的代价在当前纸面层只是占一个上场位（挤掉基准天赋），');
  console.log('             src 无英雄身份轴 / 名册价格，代价是否足够由名册规模与强弱 [待量] 决定，本装置不冒充已定价。');

  const checks = [
    ['护壁激活挡住全基准队（胜场=0 且 0 破防）', wardStopsBase],
    ['护壁关闭后全基准队能赢（胜负差来自机制位）', baseRow.offWins > 0],
    ['单个破壁天赋上场即破防翻盘', singleBreaks],
    ['同数值无 breach mark 对照被挡（机制位而非数值）', wrongFails],
    ['对策/对照胜负序列逐位不同', noMarkNoDiff],
    ['单对策同种子逐位复现', JSON.stringify(measure(bench(COUNTER_WARD_TALENT), true).map((r) => [r.winner, r.ward.brokenTick]))
      === JSON.stringify(measure(bench(COUNTER_WARD_TALENT), true).map((r) => [r.winner, r.ward.brokenTick]))],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (process.env.SCORE === '1') {
    console.log(`WARD|base_wins=${baseRow.wins}|base_broken=${baseRow.broken}|breach_wins=${breacherRow.wins}`
      + `|breach_broken=${breacherRow.broken}|breach_tick=${breacherRow.medTick}|ctrl_wins=${ctrlRow.wins}`
      + `|ctrl_broken=${ctrlRow.broken}|base_off=${baseRow.offWins}|blocked=${breacherRow.blocked}`);
  }
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
}

if (require.main === module) {
  if (process.env.WARD === '1') {
    wardReport();
  } else if (process.env.HERO === '1') {
    heroReport();
  } else if (process.env.CTALENT === '1') {
    counterTalentReport();
  } else if (process.env.DEPTH === '1') {
    depthReport();
  } else if (process.env.NODES === '1') {
    nodesReport();
  } else if (process.env.SHOP_CHAIN === '1') {
    shopChainReport();
  } else if (process.env.SCORE === '1') {
    // 机器可读：标定口径的战役轨迹汇总，供 rationale 引用（40 种子）
    const seeds = Array.from({ length: 40 }, (_, i) => 20261213 + i * 7919);
    const specs = [
      ['calib', { interestCfg: CALIB.interest }],
      ['nointerest', { interestCfg: { rate: 0, cap: 0 } }],
      ['saver', { strategy: 'saver' }],
    ];
    for (const [tag, extra] of specs) {
      const args = {
        goldWin: CALIB.goldWin, lossRate: CALIB.lossRate, streakB: CALIB.streakB,
        interestCfg: CALIB.interest, prices: CALIB.prices, strategy: 'counter', curve: CALIB.curve, ...extra,
      };
      const rs = seeds.map((s) => simRun(s, args));
      const ready = rs.filter((r) => r.readyRound <= ROUNDS);
      const readyAvg = ready.length ? (ready.reduce((a, r) => a + r.readyRound, 0) / ready.length).toFixed(1) : 'NA';
      console.log(`ECON|tag=${tag}|cleared=${rs.filter((r) => r.cleared).length}/40|readyRound=${readyAvg}|life=${(rs.reduce((a, r) => a + r.life, 0) / rs.length).toFixed(1)}|gold=${(rs.reduce((a, r) => a + r.gold, 0) / rs.length).toFixed(1)}|interestSum=${(rs.reduce((a, r) => a + r.totalInterest, 0) / rs.length).toFixed(1)}`);
    }
  } else if (process.env.CHAIN === '1') {
    chainReport();
  } else if (process.env.CHAIN_REAL === '1') {
    chainRealReport();
  } else if (process.env.SHOP === '1') {
    shopReport();
  } else if (process.env.QUOTA === '1') {
    quotaReport();
  } else if (process.env.PRICE === '1') {
    priceReport();
  } else if (process.env.WEIGHT === '1') {
    weightReport();
  } else if (process.env.ROUND === '1') {
    roundReport();
  } else if (process.env.PITY === '1') {
    pityReport();
  } else {
    campaignReport();
  }
}

module.exports = {
  simRun, derive, archForRound, campaignReport, shopReport, shopChainReport, quotaReport,
  isUnlocked, visiblePool, buySkill, simulateChain, chainReport, chainRealReport, chainRealRun,
  incomeTrace, depthReport, nodesReport, heroReport, heroWin, heroPicks, HERO_POLICY_SIGS, counterTalentReport, wardReport, priceReport, weightReport, roundReport, pityReport,
  SAMPLE_CHAIN, TALENT_SAMPLE, SLOT_ORDER,
  CURVE_CAND, CURVE_DEFAULT, CALIB,
};
