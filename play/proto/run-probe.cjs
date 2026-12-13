'use strict';
// 战役循环纸面原型（07）：把战斗探针的逐轮胜负接入整条 Run（50 轮 / 生命 10 / 金币·利息·结算）。
// 运行：node play/proto/run-probe.cjs
// 商店分布：SHOP=1 node play/proto/run-probe.cjs
// 纪律：本文件不 import 产品代码，只读同目录 battle-probe.cjs 的受保护导出。
// 所有经济旋钮是候选扫描输入 [待量]，不是标定值、不进 rationale、不写台账；先量分布再定数。
const pb = require('./battle-probe.cjs');

// ── 战役结构锚（07 §八已裁定，非待量）──
const ROUNDS = 50;
const LIFE0 = 10;
const BOSS_ROUND = 50;

// ── 候选扫描输入 [待量]：只作为量分布的旋钮，不写 rationale ──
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
// 商店候选：稀有度五旋钮（09 §五）。层级分布来自 09 §五实测（T2:1 / T3:17 / T4:7，T1/T5 空）。
const SHOP_SLOTS = 4;
const WEIGHT_CAND = { T1: 100, T2: 60, T3: 30, T4: 12, T5: 4 };
const PRICE_CAND = { T1: 1, T2: 2, T3: 3, T4: 5, T5: 8 };
const MIN_ROUND_CAND = { T1: 1, T2: 1, T3: 1, T4: 10, T5: 25 };
const QUOTA_CAND = { T1: 99, T2: 99, T3: 6, T4: 2, T5: 1 };
const REFRESH_COST_CAND = [1, 2];
const PITY_REFRESH_CAND = [3, 5];

// ── 复现：主种子按轮派生（07 §六），整数哈希零浮点 ──
function derive(runSeed, round, salt = 0) {
  let h = (runSeed ^ Math.imul(round + 1, 0x9e3779b9) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

// ── 强度曲线 [待量]：敌方类型随轮次从「易 counter」到「需特定 counter」──
// 机制位难度，不是数值倍率（04 §四红线）。反制蓄力四列全 0 是已知探针失衡（02 §八），排除。
const ARCH_EASY = '密集前压';   // 居中 2345 可破 30
const ARCH_MID = '分散后排';    // 左压 0123 可破 16
const ARCH_HARD = '相位兑现';   // 右压 5678 可破 30
function archForRound(round, rnd) {
  if (round >= BOSS_ROUND) return ARCH_HARD;   // Boss 轮固定最难
  // 连续强度曲线 [待量]：pHard / pMid 随轮次升；rnd∈[0,1) 用 derive(seed,round,1)%1000 均匀量。
  // 30×50=1500 轮实测分布 ≈ E831 / M228 / H441（约 55% / 15% / 29%）。
  const t = (round - 1) / (BOSS_ROUND - 1);
  const pHard = 0.85 * t * t;
  const pMid = 0.35 * t;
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
  const { goldWin, lossRate, streakB, interestCfg, prices, strategy, saveTarget } = args;
  let life = LIFE0, gold = 0, streakWin = 0, streakLoss = 0;
  const unlocked = new Set(['居中']);
  let bought = 0, wins = 0, losses = 0, totalInterest = 0;
  const target = saveTarget || 0;
  for (let round = 1; round <= ROUNDS; round++) {
    const roundSeed = derive(runSeed, round);
    const enemy = archForRound(round, (derive(runSeed, round, 1) % 1000) / 1000);
    const enemyPicks = pb.ENEMY_ARCHETYPES[enemy];

    // 整备决策：情报先于购买（07 §一时点契约）。counter 买能破当轮者的列。
    if (strategy === 'counter' || strategy === 'saver2') {
      const needSave = strategy === 'saver2' && gold < target;
      if (!needSave) {
        for (const name of UNLOCK_ORDER) {
          if (unlocked.has(name)) continue;
          const win = FORMATION[name].beats[enemy] || 0;
          if (win > 0 && bought < 3 && gold >= prices[bought]) {
            gold -= prices[bought]; unlocked.add(name); bought++; break;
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
  return { life, gold, wins, losses, bought, totalInterest, cleared: life > 0 && wins > 0 };
}

// ── 装置 A：战役轨迹与金币分布 ──
function campaignReport() {
  console.log('=== 战役循环纸面原型 ===');
  console.log('结构锚 ROUNDS=50 LIFE=10 BOSS=50 | 全部经济旋钮 [待量] 候选扫描，不写 rationale');
  console.log('强度曲线=列阵型 counter 难度（机制位，非数值倍率）；反制蓄力四列全0失衡已排除');
  console.log('战斗收益=买英雄解锁 counter 列（07 §四 名册宽度）；胜负由 run(roundSeed,Setup) 真实计算');

  const RUNS = 20;
  const seeds = Array.from({ length: RUNS }, (_, i) => 20261213 + i * 7919);
  console.log(`\n[战役轨迹] ${RUNS} 条 Run × 50 轮；策略 × 利息公式；金币胜基=3 / 败率=0 / 连胜败=1（候选）`);
  console.log('策略      利息                通关/20  均剩余生命  均终局金币  均利息  均买列  均败场');
  for (const strategy of ['saver', 'counter', 'spender']) {
    for (const interestCfg of INTEREST_CAND) {
      const args = { goldWin: 3, lossRate: 0, streakB: 1, interestCfg, prices: FORMATION_PRICE_CAND[0], strategy };
      const rs = seeds.map((s) => simRun(s, args));
      const avg = (f) => +(rs.reduce((a, r) => a + f(r), 0) / rs.length).toFixed(1);
      const cleared = rs.filter((r) => r.cleared).length;
      const tag = `floor(g*${interestCfg.rate})≤${interestCfg.cap}`;
      console.log(`${strategy.padEnd(9)} ${tag.padEnd(18)} ${String(cleared).padStart(4)}`
        + `      ${String(avg((r) => r.life)).padStart(5)}      ${String(avg((r) => r.gold)).padStart(6)}`
        + `    ${String(avg((r) => r.totalInterest)).padStart(5)}    ${String(avg((r) => r.bought)).padStart(4)}`
        + `    ${String(avg((r) => r.losses)).padStart(4)}`);
    }
  }

  console.log('\n[利息权衡] counter 策略 × 金币胜基 × 利息（通关/20，看「现在买 vs 存钱」是否有分叉）');
  for (const goldWin of GOLD_WIN_CAND) {
    for (const interestCfg of INTEREST_CAND) {
      const args = { goldWin, lossRate: 0, streakB: 1, interestCfg, prices: FORMATION_PRICE_CAND[0], strategy: 'counter' };
      const cleared = seeds.filter((s) => simRun(s, args).cleared).length;
      console.log(`  胜基=${goldWin} 利息=${('floor(g*' + interestCfg.rate + ')≤' + interestCfg.cap).padEnd(14)} 通关=${cleared}/20`);
    }
  }

  console.log('\n[价格档] counter 策略 × 阵型价格档（通关/20，均买列）');
  for (const prices of FORMATION_PRICE_CAND) {
    const args = { goldWin: 3, lossRate: 0, streakB: 1, interestCfg: INTEREST_CAND[0], prices, strategy: 'counter' };
    const rs = seeds.map((s) => simRun(s, args));
    console.log(`  价格=${JSON.stringify(prices).padEnd(12)} 通关=${rs.filter((r) => r.cleared).length}/20 均买列=${(rs.reduce((a, r) => a + r.bought, 0) / rs.length).toFixed(1)}`);
  }

  console.log('\n[利息分叉] saver2 攒钱阈值 × 利息 × 高价档（通关/20，看攒钱换未来是否有取舍）');
  for (const prices of [[12, 20, 30], [20, 32, 48], [30, 50, 75]]) {
    for (const ic of INTEREST_CAND) {
      const line = [];
      for (const st of ['counter', 'saver2']) {
        const target = st === 'saver2' ? prices[2] : 0;
        const args = { goldWin: 3, lossRate: 0, streakB: 1, interestCfg: ic, prices, strategy: st, saveTarget: target };
        const rs = seeds.map((s) => simRun(s, args));
        line.push(st + '=' + rs.filter((r) => r.cleared).length + '/20(均败' + String((rs.reduce((a, r) => a + r.losses, 0) / rs.length).toFixed(1)) + ')');
      }
      console.log('  价=' + JSON.stringify(prices).padEnd(12) + ' 息=floor(g*' + ic.rate + ')≤' + String(ic.cap).padEnd(2) + '  ' + line.join('  '));
    }
  }

  console.log('\n[强度曲线] saver（只留居中）逐段败场：验证「不投入后期崩盘」');
  const args = { goldWin: 3, lossRate: 0, streakB: 1, interestCfg: INTEREST_CAND[0], prices: FORMATION_PRICE_CAND[0], strategy: 'saver' };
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
  console.log(`池=25 卡（T2:1/T3:17/T4:7），${RUNS} 条 Run × 50 轮，每轮 ${SHOP_SLOTS} 槽；旋钮候选 [待量]`);
  console.log('权重=' + JSON.stringify(WEIGHT_CAND) + ' 价格=' + JSON.stringify(PRICE_CAND));
  console.log('最低轮=' + JSON.stringify(MIN_ROUND_CAND) + ' 配额=' + JSON.stringify(QUOTA_CAND));

  // 加权抽样：层出现权重 × 层内张数（单卡等权），配额触顶的层退场；T1/T5 池空不参与。
  function draw(round, rnd, used) {
    let avail = TIERS.filter((t) => POOL_COUNT[t] > 0 && round >= MIN_ROUND_CAND[t] && used[t] < QUOTA_CAND[t]);
    if (!avail.length) avail = ['T3'];
    const w = (t) => WEIGHT_CAND[t] * POOL_COUNT[t];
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
        if (budget >= PRICE_CAND[tier] && used[tier] < QUOTA_CAND[tier]) {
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
      + ` ${String(QUOTA_CAND[t]).padStart(7)}`);
  }
  console.log('\n[刷新保底] 连续 K 次未出 T4+ 的触发频次（候选 K=' + JSON.stringify(PITY_REFRESH_CAND) + '，刷新成本候选=' + JSON.stringify(REFRESH_COST_CAND) + '）');
  for (const pity of PITY_REFRESH_CAND) {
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

if (process.env.SCORE === '1') {
  // 机器可读：战役轨迹汇总，供后续 rationale 引用
  for (const interestCfg of INTEREST_CAND) {
    const args = { goldWin: 3, lossRate: 0, streakB: 1, interestCfg, prices: FORMATION_PRICE_CAND[0], strategy: 'counter' };
    const seeds = Array.from({ length: 20 }, (_, i) => 20261213 + i * 7919);
    const rs = seeds.map((s) => simRun(s, args));
    console.log(`ECON|interest=${interestCfg.rate}/${interestCfg.cap}|cleared=${rs.filter((r) => r.cleared).length}|life=${(rs.reduce((a, r) => a + r.life, 0) / rs.length).toFixed(1)}|gold=${(rs.reduce((a, r) => a + r.gold, 0) / rs.length).toFixed(1)}|interestSum=${(rs.reduce((a, r) => a + r.totalInterest, 0) / rs.length).toFixed(1)}`);
  }
} else if (process.env.SHOP === '1') {
  shopReport();
} else {
  campaignReport();
}
