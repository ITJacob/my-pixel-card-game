'use strict';
// 玩家 Wiki 数据生成器：直接从唯一真值源构建 play/public/wiki/entities.js，杜绝文档与 Wiki 漂移。
// 数据源：
//   1) play/proto/skill-defs.cjs    → 40 张保留真卡 + 20 个状态定义
//   2) play/proto/mvp-slice.cjs     → 6 名真去壳 MVP 英雄（含差异化白板、L2→L4 派系基因链与 5 个非空触发状态）
//   3) docs/ddd/08-派系与家族风味.md → 9 大派系 + 22 家族风味签名表
// 运行：node play/proto/build-wiki-entities.cjs

const fs = require('fs');
const path = require('path');
const { SKILL_ASSETS, SKILL_META, STATUS_ASSETS, STATUS_META } = require('./skill-defs.cjs');
const { MVP_HEROES, STATUS_DEFS } = require('./mvp-slice.cjs');

const ROOT = path.resolve(__dirname, '../..');
const DOC_08 = path.join(ROOT, 'docs/ddd/08-派系与家族风味.md');
const OUT_FILE = path.join(ROOT, 'play/public/wiki/entities.js');

const EFFECT_CN = {
  damage: '伤害',
  displace: '位移',
  hex_zone: '格域',
  mark: '标记',
  gauge_shift: '量表',
};

const STACK_POLICY_CN = {
  refresh: '刷新',
  independent: '独立叠层',
};

const TRIGGER_LABEL = {
  on_applied: '挂载时',
  on_opportunity: '出手判定时',
  on_damaged: '受击时',
  on_tick: '每拍边界',
  on_expire: '到期时',
  on_kill: '击杀时',
};

const CATEGORY_CN = {
  mark: '标记',
  zone: '格域',
};

const MVP_BAND_TAG = {
  0: '反制·抢先手',
  1: '布设·铺状态',
  2: '生产·供源',
  3: '兑现·收尾',
  4: '基础·兜底',
};

// 5 个在 mvp-slice.cjs 中已实装非空自治触发 / 精确类别读取的对应状态映射
const MVP_STATUS_MAP = {
  st_quarry_mark: {
    mvpNote: 'MVP 原型（st_prey）：精确类别标猎，围猎收网触发额外 +16 猎伤。',
  },
  st_dawn_mark: {
    mvpNote: 'MVP 原型（st_dawn）：到期触发（on_expire），在拍末给持有者回条 +14 并治疗 +8 生命。',
  },
  st_root_mark: {
    mvpNote: 'MVP 原型（st_root）：最多 3 层独立叠层，每 4 tick 边界每层治疗 +2 生命。',
  },
  st_appetite_mark: {
    mvpNote: 'MVP 原型（st_sewage）：最多 3 层独立仓位，满 2 层后可被「仓爆清算」清空引爆。',
  },
  st_affliction_mark: {
    mvpNote: 'MVP 原型（st_affliction）：受击触发（on_damaged），登记拍末扣攻击者 −7 量表并反伤 5 点。',
  },
};

// 全部 40 张保留卡的玩家可读转译（严格遵循：触发 → 动作 → 目标 → 数值；≤3 句 ≤120 字；零机器词）
const PLAYER_COPY = {
  sk_f01_guard: {
    bandTag: '反制·抢先手',
    playerDesc: '当自身生命低于一半、或敌人正在蓄力时，蓄力 1 tick 后出手——把身边最虚弱的队友推开 1 格，同时对当前锁定的敌人造成 9 点伤害。',
    effectSteps: ['位移 队友1格', '伤害 9'],
  },
  sk_f01_ledger: {
    bandTag: '兑现·收尾',
    playerDesc: '当他自己刚完成一次击杀后，对锁定敌人身边最多 2 名残血敌人各造成 10 点折价伤害，挂上 8 tick 的账页印记，并在原地铺开一片持续 10 tick 的格域。',
    effectSteps: ['折价伤害 10', '账页印记 8tick', '格域 10tick'],
  },
  sk_f01_vigil: {
    bandTag: '兑现·收尾',
    playerDesc: '只在夜相位且影辉攒到 3 点以上时可用，蓄力 2 tick 到点生效——给附近最虚弱的队友挂上 8 tick 的封缄印记，同时让锁定敌人的量表倒退 6 点。',
    effectSteps: ['封缄印记 8tick', '敌量表 −6'],
  },
  sk_f01_reclaim: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人正站在格域内时，对其造成 8 点折价伤害，同时为自己身边最虚弱的 1 名队友推进 4 点量表。',
    effectSteps: ['折价伤害 8', '队友量表 +4'],
  },
  sk_f02_courier: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人与自己相距 2–4 格时出手——把目标附近最近的敌人向外推开 1 格，并对锁定敌人造成 7 点伤害。',
    effectSteps: ['位移 推1格', '伤害 7'],
  },
  sk_f02_hunt: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人被至少 2 名己方单位合围时，蓄力 1 tick 到点生效——对周围最多 3 名残血敌人各造成 4 点折价伤害，并挂上 8 tick 的猎物印记。',
    effectSteps: ['折价伤害 4×3', '猎物印记 8tick'],
  },
  sk_f02_pincer: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人刚在近 3 tick 内被位移过时，对其造成 9 点伤害、令其量表倒退 6 点，并在原地铺开一片持续 8 tick 的格域。',
    effectSteps: ['伤害 9', '敌量表 −6', '格域 8tick'],
  },
  sk_f04_courier: {
    bandTag: '兑现·收尾',
    playerDesc: '当发现敌人正在蓄力时，蓄力 2 tick 到点生效——对当前锁定的敌人造成 10 点伤害，并挂上 10 tick 的借约印记。',
    effectSteps: ['伤害 10', '借约印记 10tick'],
  },
  sk_f04_broker: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人身上带着存活状态时，为附近血量最高的 1 名队友推进 5 点量表，同时对锁定敌人造成 11 点伤害。',
    effectSteps: ['队友量表 +5', '伤害 11'],
  },
  sk_f04_pawn: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人身上带着存活状态时，对其造成 9 点伤害并挂上 8 tick 的典当借约，借约到期时令其量表倒退 6 点。',
    effectSteps: ['伤害 9', '典当借约 8tick', '到期量表 −6'],
  },
  sk_f05_broker: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人正站在格域内时，为附近血量最高的 1 名队友推进 6 点量表，同时对锁定敌人造成 8 点伤害。',
    effectSteps: ['队友量表 +6', '伤害 8'],
  },
  sk_f05_factory: {
    bandTag: '兑现·收尾',
    playerDesc: '当自己与锁定敌人处于同一直线时，蓄力 1 tick 到点生效——对 4 格直线上最多 3 名敌人各造成 5 点折价伤害，并铺开持续 8 tick 的格域。',
    effectSteps: ['直线折价 5×3', '格域 8tick'],
  },
  sk_f03_court: {
    bandTag: '兑现·收尾',
    playerDesc: '当发现敌人正在蓄力时立即立案——对当前锁定的敌人造成 11 点伤害，并挂上持续 10 tick 的禁令印记。',
    effectSteps: ['伤害 11', '禁令印记 10tick'],
  },
  sk_f03_hack: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人带着禁令等类别印记时，对周围最多 2 名敌人各造成 5 点折价伤害并挂上 6 tick 的入侵印记，同时令锁定敌人的量表倒退 6 点。',
    effectSteps: ['折价伤害 5×2', '敌量表 −6', '入侵印记 6tick'],
  },
  sk_f05_appraise: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人的量表达到 40 以上时，对周围最多 2 名残血敌人各造成 5 点折价伤害、挂上 6 tick 的估价印记，并令锁定敌人的量表倒退 8 点。',
    effectSteps: ['折价伤害 5×2', '敌量表 −8', '估价印记 6tick'],
  },
  sk_f06_starbet: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人生命低于一半时出手——对其造成 14 点伤害，并把目标向外推开 1 格撕开阵型。',
    effectSteps: ['伤害 14', '位移 推1格'],
  },
  sk_f07_pharmacy: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人生命低于一半时，蓄力 1 tick 成熟——为附近最虚弱的 1 名队友推进 6 点量表，并挂上 10 tick 的预服印记，到期后触发全额效用。',
    effectSteps: ['队友量表 +6', '预服印记 10tick'],
  },
  sk_f07_growth: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人生命低于一半时，为附近最虚弱的 1 名队友挂上 8 tick 的成长根印（可叠 3 层，逐拍累积），并在原地铺开持续 8 tick 的格域。',
    effectSteps: ['成长根印 3层', '格域 8tick'],
  },
  sk_f08_pipeline: {
    bandTag: '兑现·收尾',
    playerDesc: '当自己与锁定敌人处于同一直线时，蓄力 1 tick 出手——依次对周围最多 3 名敌人造成 13 点折价总伤、铺开 6 tick 格域，再向外推开 1 格。',
    effectSteps: ['折价总伤 13', '格域 6tick', '位移 推1格'],
  },
  sk_f08_notary: {
    bandTag: '兑现·收尾',
    playerDesc: '只在白昼相位可用，蓄力 2 tick 到点生效——对锁定敌人周围最多 2 名敌人造成 10 点折价总伤，并挂上持续 8 tick 的誓约印记。',
    effectSteps: ['折价总伤 10', '誓约印记 8tick'],
  },
  sk_f08_bourse: {
    bandTag: '兑现·收尾',
    playerDesc: '当发现敌人正在蓄力时出手——为附近血量最高的 1 名队友推进 6 点量表，同时对当前锁定的敌人造成 9 点伤害。',
    effectSteps: ['队友量表 +6', '伤害 9'],
  },
  sk_f08_audience: {
    bandTag: '兑现·收尾',
    playerDesc: '当自己与锁定敌人处于同一直线时，蓄力 1 tick 出手——在锁定敌人周围铺开一片持续 4 tick 的短寿格域。',
    effectSteps: ['短寿格域 4tick'],
  },
  sk_f08_pasture: {
    bandTag: '兑现·收尾',
    playerDesc: '当自身生命低于一半或敌人正在蓄力时，为附近最虚弱的 1 名队友推进 6 点量表，并挂上持续 8 tick 的受击追偿印记。',
    effectSteps: ['队友量表 +6', '追偿印记 8tick'],
  },
  sk_f09_refinery: {
    bandTag: '兑现·收尾',
    playerDesc: '当发现敌人正在蓄力时出手——对当前锁定的敌人造成 12 点伤害，并挂上持续 10 tick 的欲望仓位印记，供后续技能计价引爆。',
    effectSteps: ['伤害 12', '仓位印记 10tick'],
  },
  sk_f09_bank: {
    bandTag: '兑现·收尾',
    playerDesc: '当锁定敌人带着类别印记时，蓄力 1 tick 出手——造成 10 点折价伤害、挂上可叠 3 层的 8 tick 苦难印记（受击反照），并令其量表倒退 6 点。',
    effectSteps: ['折价伤害 10', '苦难印记 3层', '敌量表 −6'],
  },
  sk_l1_probe: {
    bandTag: '基础·通用',
    playerDesc: '当锁定敌人与自己相距 2–4 格时，对附近最近的 1 名敌人造成 9 点伤害，并把它向外推开 1 格。',
    effectSteps: ['伤害 9', '位移 推1格'],
  },
  sk_l2_t1_vanguard: {
    bandTag: '兑现·专属',
    playerDesc: '当自身生命低于一半、或敌人正在蓄力时，对锁定敌人造成 12 点伤害，并令其量表倒退 6 点。',
    effectSteps: ['伤害 12', '敌量表 −6'],
  },
  sk_l1_line: {
    bandTag: '基础·通用',
    playerDesc: '当自己与锁定敌人处于同一直线时，对 3 格直线上最近的最多 2 名敌人造成 9 点折价总伤，并向外推开 1 格。',
    effectSteps: ['直线折价 9', '位移 推1格'],
  },
  sk_l1_reap: {
    bandTag: '基础·通用',
    playerDesc: '当他自己刚完成一次击杀后，对周围最多 2 名敌人造成 8 点折价总伤，并为附近最虚弱的 1 名队友推进 4 点量表。',
    effectSteps: ['折价总伤 8', '队友量表 +4'],
  },
  sk_l1_execute: {
    bandTag: '基础·通用',
    playerDesc: '当锁定敌人生命低于一半时，对其造成 15 点单体伤害。',
    effectSteps: ['伤害 15'],
  },
  sk_l1_charge: {
    bandTag: '基础·通用',
    playerDesc: '当发现敌人正在蓄力时，对当前锁定的敌人造成 9 点伤害，同时为自己推进 4 点量表。',
    effectSteps: ['伤害 9', '自身量表 +4'],
  },
  sk_l1_phase: {
    bandTag: '基础·通用',
    playerDesc: '只在白昼相位可用——对锁定敌人周围最近的最多 2 名敌人造成 8 点折价总伤，并在原地铺开持续 8 tick 的格域。',
    effectSteps: ['折价总伤 8', '格域 8tick'],
  },
  sk_l1_siege: {
    bandTag: '基础·通用',
    playerDesc: '当锁定敌人被至少 2 名己方单位合围时，对周围最多 2 名敌人造成 9 点伤害，并令锁定敌人的量表倒退 6 点。',
    effectSteps: ['伤害 9', '敌量表 −6'],
  },
  sk_l1_surge: {
    bandTag: '基础·通用',
    playerDesc: '当锁定敌人的量表达到 40 以上时，对 3 格直线上最近的最多 2 名敌人造成 9 点伤害，同时为自己推进 4 点量表。',
    effectSteps: ['直线伤害 9', '自身量表 +4'],
  },
  sk_l1_nightfall: {
    bandTag: '基础·通用',
    playerDesc: '只在夜相位且影辉攒到 3 点以上时可用——对当前锁定的敌人造成 8 点伤害，并在原地铺开持续 8 tick 的格域。',
    effectSteps: ['伤害 8', '格域 8tick'],
  },
  sk_l2_t1_breaker: {
    bandTag: '兑现·专属',
    playerDesc: '当锁定敌人被至少 2 名己方单位合围时，对周围最近的最多 3 名敌人造成 11 点折价总伤，并向外推开 1 格。',
    effectSteps: ['折价总伤 11', '位移 推1格'],
  },
  sk_l2_t2_bolt: {
    bandTag: '兑现·专属',
    playerDesc: '当锁定敌人的量表达到 40 以上时，对其造成 10 点伤害，并令其量表倒退 6 点。',
    effectSteps: ['伤害 10', '敌量表 −6'],
  },
  sk_l2_t3_arc: {
    bandTag: '兑现·专属',
    playerDesc: '当发现敌人正在蓄力时，对周围最多 3 名敌人各造成 4 点折价伤害（总伤 12）。',
    effectSteps: ['折价伤害 4×3'],
  },
  sk_l2_t4_ward: {
    bandTag: '兑现·专属',
    playerDesc: '只在白昼相位可用——对周围最近的最多 2 名敌人造成 9 点折价总伤，并为附近最虚弱的 1 名队友推进 5 点量表。',
    effectSteps: ['折价总伤 9', '队友量表 +5'],
  },
  sk_l3_t1_finale: {
    bandTag: '兑现·后继',
    playerDesc: '只在夜相位且影辉攒到 3 点以上时可用——对周围最近的最多 3 名敌人造成 18 点折价总伤、向外推开 1 格，并令锁定敌人的量表倒退 8 点。',
    effectSteps: ['折价总伤 18', '位移 推1格', '敌量表 −8'],
  },
};

// MVP 6 名真机制英雄的玩家可读简介（从 mvp-slice.cjs 同步真实数值与基因链）
const MVP_HERO_COPY = {
  h04A: {
    summary: '近战撕裂者：靠推开与换位打乱敌方阵型，制造空间差后以震荡环收割。',
    talentDesc: '敌方未刚被位移时，造成 18 点伤害并把目标向外推开 1 格。',
    chainDesc: {
      sk_l2_04A: '目标刚被位移后，造成 16 点伤害并与目标互换格位。',
      sk_l4_04A: '目标位于 1–2 格内时，造成 30 点环伤并再次推开 1 格。',
    },
  },
  h05B: {
    summary: '中距围猎手：先精准标定猎物，再把猎物拉近己方火力圈并集体收网。',
    talentDesc: '目标无猎物印记时，造成 12 点伤害并挂上 9 tick 的猎物印记。',
    chainDesc: {
      sk_l2_05B: '目标带猎物印记时，对周围最多 2 名敌人造成 18 点环伤、拉近 1 格并扣 10 量表。',
      sk_l4_05B: '目标带猎物印记时，对周围最多 3 名敌人造成 34 点环伤；对带印记目标额外 +16 伤害。',
    },
  },
  h14A: {
    summary: '远程养核辅：给队友预服药剂并等待到期回条治疗，满月时以高额伤害反哺收尾。',
    talentDesc: '有队友缺少预服药剂时，给最虚弱的队友挂上 8 tick 的预服药剂（到期回条 +14、治疗 +8）并立刻 +6 量表。',
    chainDesc: {
      sk_l2_14A: '有队友生命低于 45% 时，为其治疗 10 生命并推进 10 点量表。',
      sk_l4_14A: '有队友带预服药剂时，将药剂成熟反哺给当前锁定敌人，造成 42 点单体伤害。',
    },
  },
  h15A: {
    summary: '前排生长坦：不断为自己叠加独立根层，每 4 tick 自动回血并随层数提升反击伤害。',
    talentDesc: '自身根须低于 2 层时，叠加 1 层 12 tick 的根须印记（最多 3 层，每 4 tick 每层回血 2 点）。',
    chainDesc: {
      sk_l2_15A: '自身恰有 1 层根须时，造成 18 点伤害（每层额外 +6），并为自身再叠 1 层根须。',
      sk_l4_15A: '自身至少 2 层根须时，造成 30 点伤害（每层额外 +12 伤害）。',
    },
  },
  h21A: {
    summary: '中距叠债手：在敌人身上堆叠独立污水仓位，攒够层数后一口气清空引爆。',
    talentDesc: '目标仓位低于 1 层时，造成 10 点伤害并挂上 14 tick 的污水仓位。',
    chainDesc: {
      sk_l2_21A: '目标恰有 1 层仓位时，再叠 1 层仓位并令其量表倒退 8 点。',
      sk_l4_21A: '目标至少 2 层仓位时，清空全部仓位并引爆：基础 18 伤 + 每层 16 伤。',
    },
  },
  h22B: {
    summary: '前排反伤坦：主动挂牌承苦，每次受击都会登记拍末扣攻击者量表并反伤。',
    talentDesc: '自身苦难低于 2 层时，挂上 12 tick 的苦难印记（最多 3 层，每次受击扣攻击者 7 量表并反伤 5 点）。',
    chainDesc: {
      sk_l2_22B: '自身生命低于 80% 时，再叠 1 层苦难印记并回复 14 生命。',
      sk_l4_22B: '自身有苦难印记时，造成 20 点伤害（每层额外 +9）并令敌人量表倒退 12 点。',
    },
  },
};

function stripMd(s) {
  return s.replace(/`/g, '').trim();
}

function parseDoc08() {
  const lines = fs.readFileSync(DOC_08, 'utf8').split(/\r?\n/);
  const factions = [];
  const families = [];
  let mode = 0;
  for (const line of lines) {
    if (line.startsWith('## 二、')) { mode = 2; continue; }
    if (line.startsWith('## 三、')) { mode = 3; continue; }
    if (line.startsWith('## 四、')) { mode = 0; continue; }
    if (!line.startsWith('|')) continue;
    const cols = line.split('|').slice(1, -1).map(stripMd);
    if (mode === 2 && cols[0].startsWith('派系·') && cols.length >= 6) {
      factions.push({
        name: cols[0].replace(/（.*）/, '').trim(),
        thesis: cols[1],
        signal: cols[2],
        cost: cols[3],
        branch: cols[4],
        lose: cols[5],
      });
    } else if (mode === 3 && cols[0].startsWith('家族·') && cols.length >= 6) {
      families.push({
        name: cols[0].replace(/（.*）/, '').trim(),
        thesis: cols[1],
        slot: cols[2],
        action: cols[3],
        choice: cols[4],
        lose: cols[5],
      });
    }
  }
  return { factions, families };
}

function build() {
  const { factions, families } = parseDoc08();
  const skillById = new Map(SKILL_ASSETS.map((s) => [s.id, s]));

  const skills = SKILL_ASSETS.map((s) => {
    const meta = SKILL_META[s.id] || {};
    const copy = PLAYER_COPY[s.id];
    if (!copy) throw new Error(`Missing PLAYER_COPY for skill ${s.id}`);
    return {
      id: s.id,
      name: s.displayName,
      faction: meta.faction || '通用基础',
      family: meta.family || '家族·基础',
      signal: Array.isArray(meta.signal) ? meta.signal.join(' · ') : (meta.signal || ''),
      effects: s.effects.map((e) => EFFECT_CN[e.type] || e.type),
      effectSteps: copy.effectSteps,
      bandTag: copy.bandTag,
      playerDesc: copy.playerDesc,
      policy: s.defaultPolicy,
      prereq: s.prerequisite || null,
      describe: s.describe,
      pending: true,
      dmg: s.dmg,
      cd: s.cd,
      cost: s.cost,
      castTime: s.castTime,
    };
  });

  const statuses = STATUS_ASSETS.map((st) => {
    const sm = STATUS_META[st.id] || {};
    const prod = skillById.get(sm.producedBy);
    const catCn = CATEGORY_CN[st.category] || st.category;
    const mvp = MVP_STATUS_MAP[st.id] || null;
    return {
      id: st.id,
      name: `${prod ? prod.displayName : sm.producedBy}·${catCn}`,
      category: catCn,
      duration: st.duration,
      maxStacks: st.maxStacks,
      stackPolicy: STACK_POLICY_CN[st.stackPolicy] || st.stackPolicy,
      trigger: st.trigger,
      triggerLabel: TRIGGER_LABEL[st.trigger] || st.trigger,
      producedBy: prod ? prod.displayName : (sm.producedBy || '—'),
      mvpImplemented: !!mvp,
      mvpNote: mvp ? mvp.mvpNote : '',
      pending: true,
    };
  });

  const mvpHeroes = Object.values(MVP_HEROES).map((h) => {
    const c = MVP_HERO_COPY[h.id];
    if (!c) throw new Error(`Missing MVP_HERO_COPY for hero ${h.id}`);
    return {
      id: h.id,
      name: h.name,
      faction: h.faction,
      line: h.line === 0 ? '前排' : '后排',
      hp: h.hp,
      atk: h.atk,
      rate: h.rate,
      range: h.range,
      summary: c.summary,
      talent: {
        name: h.talent.name,
        bandTag: MVP_BAND_TAG[h.talent.band] || '基础',
        desc: c.talentDesc,
        cd: h.talent.cd,
        cost: h.talent.cost,
      },
      chain: h.chain.map((sk) => ({
        level: sk.id.includes('_l2_') ? 'L2' : 'L4',
        name: sk.name,
        bandTag: MVP_BAND_TAG[sk.band] || '兑现',
        desc: c.chainDesc[sk.id] || '',
        cd: sk.cd,
        cost: sk.cost,
      })),
    };
  });

  const payload = {
    meta: {
      updatedAt: '2026-12-22',
      skillCount: skills.length,
      mvpHeroCount: mvpHeroes.length,
      statusCount: statuses.length,
      mvpStatusCount: Object.keys(STATUS_DEFS).length,
      factionCount: factions.length,
      familyCount: families.length,
    },
    mvpHeroes,
    skills,
    statuses,
    factions,
    families,
  };

  // ── 内置自检断言 ──
  const FORBIDDEN = [
    '批级', '成员覆盖', '定义序', '六邻域', '1 环', '读到',
    'phase_is', 'meter_compare', 'on_kill', 'dead_count',
    'peril', 'night_shadow', 'in_zone', 'distance_band',
    'ddd/', 'ledger ', 'vigil ', '间隔',
  ];
  const assert = (cond, msg) => { if (!cond) throw new Error('SELF-CHECK FAIL: ' + msg); };
  assert(skills.length === 40, `skills=${skills.length} (expected 40)`);
  assert(mvpHeroes.length === 6, `mvpHeroes=${mvpHeroes.length} (expected 6)`);
  assert(statuses.length === 20, `statuses=${statuses.length} (expected 20)`);
  assert(factions.length === 9, `factions=${factions.length} (expected 9)`);
  assert(families.length === 22, `families=${families.length} (expected 22)`);
  assert(statuses.filter((s) => s.mvpImplemented).length === 5, 'expected 5 mvpImplemented statuses');

  for (const s of skills) {
    assert(s.playerDesc && s.playerDesc.length <= 120, `playerDesc too long (${s.playerDesc.length}): ${s.id}`);
    assert(s.bandTag && s.effectSteps && s.effectSteps.length >= 1, `missing bandTag/effectSteps: ${s.id}`);
    for (const bad of FORBIDDEN) {
      assert(!s.playerDesc.includes(bad), `forbidden term "${bad}" in ${s.id}: ${s.playerDesc}`);
    }
  }

  const js = `// 自动生成，勿手改。源：node play/proto/build-wiki-entities.cjs\n`
    + `window.WIKI_ENTITIES = ${JSON.stringify(payload)};\n`;

  // 验证生成脚本可无错解析
  const ctx = { window: {} };
  new Function('window', js)(ctx.window);
  assert(ctx.window.WIKI_ENTITIES.skills.length === 40, 'generated JS parse check failed');

  fs.writeFileSync(OUT_FILE, js, 'utf8');
  console.log('WIKI ENTITIES GENERATED OK:', payload.meta);
  console.log(`SELF-CHECK PASS: 40 skills (0 forbidden terms, max len ${Math.max(...skills.map((s) => s.playerDesc.length))}), 6 mvpHeroes, 20 statuses (5 MVP), 9 factions, 22 families`);
}

build();
