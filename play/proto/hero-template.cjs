'use strict';
// 英雄批量占位模板：22 家族 × A/B 双位 = 44 英雄（04 §五 字段集 / 07 §三 4 槽 / 08 §三 家族签名）
// 用途：铺量阶段生成结构齐备的占位资产 + 机械护栏；铺全后统一微调，微调只动 PLACEHOLDER 档，不改结构。
// 运行：node play/proto/hero-template.cjs          → 摘要 + 护栏结果
//       node play/proto/hero-template.cjs CHECK=1  → 只跑护栏
//       node play/proto/hero-template.cjs EMIT=1   → 输出可填空的 JSON（heroes + talents）
// 纪律：全部数值 [待量]，沿用 00 §五 四英雄同档区间中位作占位，非逐英雄标定；不得写进 SKILL_ASSETS / 内核 TALENTS。
// 边界：家族命题名是机制命题非 IP 专名；占位期英雄名按命题生成，IP 定名时整体替换 displayName 字段即可。
// 档位：按 11-档位扩展方案 §四「时机信号 + 动作职能」重判（反制/布设/生产/兑现；基础档留 L1）；不由 A/B 位置判。
// 阵线：line 是 HeroDef 空间字段，与 band 正交；占位期按家族号轮转保证打散与均衡，铺量期按空间语义逐条标定。

const PLACEHOLDER = Object.freeze({
  hp: 240, atk: 12, rate: 15, range: 3,   // [待量] 区间中位：hp 168..340、atk 8..13、rate 13..18
  dmg: 20, cd: 6, cost: 3, castTime: 0,   // [待量] 区间中位：dmg 18..30、cd 4..7、cost 3..4
});
const HERO_FIELDS = ['id', 'displayName', 'hp', 'atk', 'rate', 'range', 'line', 'talent', 'describe'];
const TALENT_FIELDS = ['id', 'displayName', 'dmg', 'cd', 'cost', 'castTime', 'target', 'shape', 'effects', 'prerequisite', 'defaultPolicy', 'describe'];
const ALLOWED_PREDICATES = new Set([
  'always', 'peril', 'night_shadow', 'in_zone', 'has_mark', 'has_status', 'has_category',
  'hp_percent', 'meter_compare', 'phase_is', 'enemy_charging', 'facing_is',
  'distance_band', 'surrounded', 'in_range', 'on_kill',
]); // 03 §六 + 08 §二 合法 when 谓词域；trigger 时点（on_tick/on_damaged/on_applied/on_expire）归 StatusDef
const EFFECT_SET = new Set(['damage', 'displace', 'hex_zone', 'mark', 'gauge_shift']); // 04 §六 闭集
const BANDS = new Set(['反制', '布设', '生产', '兑现']); // 00 §二 封闭五档中的四档（基础档留给 L1）
const LINES = new Set(['前排', '后排']);

// no=家族号、cn=中文序号、p=家族命题（08 §三）、when=家族共同信号（合法 when 谓词）
// A=表中 A 位、B=表中 B 位；元组 = [role=占位名后缀, band=按时机+职能判的档, action=闭集动作签名（带对象/方向以去重）, line=阵线空间字段]
// band 来源：11-档位扩展方案 §四 44 签名重归类映射；line 来源：占位轮转（与 band 正交，铺量期改空间语义）
const FAMILIES = [
  { no: 1, cn: '壹', p: '黄昏中转站', when: 'hp_percent', A: ['代偿', '反制', 'displace:swap-ally', '后排'], B: ['清算', '兑现', 'damage:single', '前排'] },
  { no: 2, cn: '贰', p: '死亡账房', when: 'on_kill', A: ['记账', '布设', 'mark:ledger', '前排'], B: ['催账', '兑现', 'gauge_shift:enemy6', '前排'] },
  { no: 3, cn: '叁', p: '长夜值守', when: 'night_shadow', A: ['值夜', '反制', 'mark:vigil', '后排'], B: ['封缄', '兑现', 'gauge_shift:enemy', '后排'] },
  { no: 4, cn: '肆', p: '灾祸快递', when: 'facing_is', A: ['投递', '反制', 'displace:push', '前排'], B: ['收件', '生产', 'displace:pull', '后排'] },
  { no: 5, cn: '伍', p: '围猎指挥部', when: 'surrounded', A: ['标猎', '布设', 'mark:prey', '后排'], B: ['收网', '兑现', 'damage:ring', '前排'] },
  { no: 6, cn: '陆', p: '秩序法庭', when: 'enemy_charging', A: ['立案', '反制', 'mark:ban', '前排'], B: ['判决', '兑现', 'damage:single2', '前排'] },
  { no: 7, cn: '柒', p: '秩序黑客', when: 'has_category', A: ['植入', '布设', 'mark:trace', '后排'], B: ['改写', '兑现', 'gauge_shift:enemy2', '后排'] },
  { no: 8, cn: '捌', p: '命运掮客', when: 'has_status', A: ['牵线', '布设', 'displace:host', '前排'], B: ['嫁接', '兑现', 'gauge_shift:enemy5', '后排'] },
  { no: 9, cn: '玖', p: '时空行商', when: 'enemy_charging', A: ['报价', '生产', 'gauge_shift:self', '后排'], B: ['交割', '兑现', 'damage:single3', '前排'] },
  { no: 10, cn: '拾', p: '当铺大盗', when: 'has_status', A: ['典当', '布设', 'mark:pledge', '前排'], B: ['回收', '生产', 'gauge_shift:ally', '前排'] },
  { no: 11, cn: '拾壹', p: '知识掮客', when: 'has_status', A: ['参照', '生产', 'gauge_shift:self2', '后排'], B: ['补全', '兑现', 'damage:pick-highest', '后排'] },
  { no: 12, cn: '拾贰', p: '完美工厂', when: 'facing_is', A: ['上件', '布设', 'mark:part', '前排'], B: ['下线', '兑现', 'damage:line', '后排'] },
  { no: 13, cn: '拾叁', p: '星轨庄家', when: 'hp_percent', A: ['开盘', '反制', 'displace:open', '后排'], B: ['结算', '兑现', 'displace:execute', '前排'] },
  { no: 14, cn: '拾肆', p: '月圆药房', when: 'phase_is', A: ['预服', '布设', 'mark:fullmoon', '前排'], B: ['到期', '兑现', 'gauge_shift:ally2', '前排'] },
  { no: 15, cn: '拾伍', p: '大地农会', when: 'has_status', A: ['留根', '布设', 'mark:root', '后排'], B: ['收割', '兑现', 'gauge_shift:enemy7', '后排'] },
  { no: 16, cn: '拾陆', p: '天灾流水线', when: 'facing_is', A: ['上键', '反制', 'damage:single4', '前排'], B: ['整车', '布设', 'hex_zone:ring3', '后排'] },
  { no: 17, cn: '拾柒', p: '正午公证处', when: 'phase_is', A: ['立约', '布设', 'mark:oath', '后排'], B: ['追偿', '兑现', 'gauge_shift:enemy3', '前排'] },
  { no: 18, cn: '拾捌', p: '情报交易所', when: 'enemy_charging', A: ['定价', '反制', 'mark:intel', '前排'], B: ['成交', '生产', 'gauge_shift:ally3', '前排'] },
  { no: 19, cn: '拾玖', p: '观众席', when: 'has_status', A: ['定义', '布设', 'mark:define', '后排'], B: ['散场', '兑现', 'gauge_shift:enemy8', '后排'] },
  { no: 20, cn: '贰拾', p: '灵魂牧场', when: 'peril', A: ['放养', '反制', 'displace:ally', '前排'], B: ['追偿', '生产', 'gauge_shift:ally4', '后排'] },
  { no: 21, cn: '贰拾壹', p: '欲望污水厂', when: 'has_category', A: ['养仓', '布设', 'mark:sewage', '后排'], B: ['引爆', '兑现', 'gauge_shift:enemy9', '前排'] },
  { no: 22, cn: '贰拾贰', p: '苦难银行', when: 'peril', A: ['推栈', '布设', 'mark:stack', '前排'], B: ['反照', '兑现', 'gauge_shift:enemy4', '前排'] },
];

const pad2 = (n) => String(n).padStart(2, '0');
const effType = (action) => action.split(':')[0].replace(/\d+$/, '');

function effectFor(action) {
  const type = effType(action);
  if (type === 'mark') return [{ type: 'mark', category: action.split(':')[1].replace(/\d+$/, ''), ticks: 8 }];
  if (type === 'hex_zone') return [{ type: 'hex_zone', radius: 1, ticks: 10 }];
  if (type === 'displace') return [{ type: 'displace', n: 1 }];
  if (type === 'gauge_shift') return [{ type: 'gauge_shift', gauge: -6 }];
  return [{ type: 'damage' }];
}
function targetFor(action) {
  const side = action.includes('ally') ? 'ally' : 'enemy';
  const shape = action.includes(':line') ? 'line' : (action.includes(':ring') ? 'ring' : 'single');
  return shape === 'line'
    ? { target: { side, area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'line', axis: 'q', length: 3 }
    : { target: { side, area: { center: side === 'ally' ? 'self' : 'target', n: 1 }, pick: 'stable', limit: 1 }, shape };
}

function buildCatalog() {
  const heroes = [], talents = [];
  for (const f of FAMILIES) {
    for (const slot of ['A', 'B']) {
      const [role, band, action, line] = f[slot];
      const hid = `h${pad2(f.no)}${slot}`, tid = `t${pad2(f.no)}${slot}`;
      const name = `家族·${f.cn} ${f.p}·${role}`;
      const tg = targetFor(action);
      heroes.push({
        id: hid, displayName: name, hp: PLACEHOLDER.hp, atk: PLACEHOLDER.atk,
        rate: PLACEHOLDER.rate, range: PLACEHOLDER.range,
        line, talent: tid,
        describe: `${f.p}的${role}位：家族共同信号 ${f.when}，本位于${band}档落 ${action}。数值 [待量]。`,
      });
      talents.push({
        id: tid, displayName: name, dmg: PLACEHOLDER.dmg, cd: PLACEHOLDER.cd,
        cost: PLACEHOLDER.cost, castTime: PLACEHOLDER.castTime,
        target: tg.target, shape: tg.shape, effects: effectFor(action),
        prerequisite: null, defaultPolicy: f.when,
        describe: `${band}档（${f.when}）；命中 ${action}；dmg ${PLACEHOLDER.dmg}、cd ${PLACEHOLDER.cd}、cost ${PLACEHOLDER.cost}。天赋槽 0 随英雄发放、不可替换。[占位签名，非标定值]`,
      });
    }
  }
  return { heroes, talents };
}

function check() {
  const { heroes, talents } = buildCatalog();
  const out = [], warns = [];
  const add = (name, ok, detail) => out.push({ name, ok, detail });
  add('数量 44 = 22×2', heroes.length === 44 && talents.length === 44, `${heroes.length} hero / ${talents.length} talent`);
  const keys = (o) => Object.keys(o).sort().join(',');
  add('字段集封闭', heroes.every((h) => keys(h) === [...HERO_FIELDS].sort().join(','))
    && talents.every((t) => keys(t) === [...TALENT_FIELDS].sort().join(',')), 'HeroDef 9 / SkillDef 12');
  add('数值只占位', heroes.every((h) => h.hp === PLACEHOLDER.hp && h.atk === PLACEHOLDER.atk && h.rate === PLACEHOLDER.rate && h.range === PLACEHOLDER.range)
    && talents.every((t) => t.dmg === PLACEHOLDER.dmg && t.cd === PLACEHOLDER.cd && t.cost === PLACEHOLDER.cost), '无逐条填数');
  const sigs = FAMILIES.flatMap((f) => ['A', 'B'].map((s) => {
    const [role, band, action] = f[s];
    return { key: `${f.when}|${band}|${action}`, name: `家族·${f.cn}${s} ${f.p}·${role}` };
  }));
  const dup = sigs.filter((s, i) => sigs.findIndex((x) => x.key === s.key) !== i);
  add('44 条签名三元组唯一', dup.length === 0, dup.length ? dup.map((d) => d.name).join(' / ') : '无撞车');
  add('家族内 A/B 分叉（band 或 action 异）', FAMILIES.every((f) => f.A[1] !== f.B[1] || f.A[2] !== f.B[2]), 'band 或 action 必异');
  add('band 落五档封闭域', [...new Set(FAMILIES.flatMap((f) => [f.A[1], f.B[1]]))].every((b) => BANDS.has(b)), '反制/布设/生产/兑现（基础留 L1）');
  add('line 落封闭域', heroes.every((h) => LINES.has(h.line)), '前排/后排');
  add('line 非 A/B 硬绑', new Set(FAMILIES.map((f) => f.A[3])).size === 2 && new Set(FAMILIES.map((f) => f.B[3])).size === 2, 'A/B 位各含前后排，阵线与 band 正交');
  add('谓词落注册域', talents.every((t) => ALLOWED_PREDICATES.has(t.defaultPolicy)), 'trigger 时点不进 defaultPolicy');
  add('效果落闭集五类', talents.every((t) => t.effects.every((e) => EFFECT_SET.has(e.type))), 'damage/displace/hex_zone/mark/gauge_shift');
  add('非支配策略', talents.every((t) => t.defaultPolicy !== 'always'), 'always 支配 → counter 失效（HERO=1）');
  add('describe 三要素', talents.every((t) => t.describe.includes('档') && t.describe.includes(t.defaultPolicy) && /\d/.test(t.describe)), '条件 + 档位 + 数值');
  const tids = new Set(talents.map((t) => t.id));
  add('talent 引用闭合', heroes.every((h) => tids.has(h.talent)) && new Set(heroes.map((h) => h.talent)).size === 44, '每条 hero.talent 指向唯一 talent');
  add('「改写」档位已订正', FAMILIES.find((f) => f.no === 7).B[1] === '兑现', '柒·改写 原误标生产，按时机（持有类别=兑现信号）订正');

  // 职能同档 = 同家族 A/B 落到同一 band，违反 08 §四 分叉实质（不同 category 的 mark 不算真分叉）。
  // 11 方案 §六问题2 / §八 #4「铺量期逐条修」已修完 5 组（贰/捌/拾伍/拾玖/贰拾壹 B 位改兑现档），
  // 由 WARN 升级硬护栏，防后续 DLC 铺量回归。
  const sameBand = FAMILIES.filter((f) => f.A[1] === f.B[1]).map((f) => `家族·${f.cn} ${f.p}（${f.A[1]}档）`);
  add('家族内 A/B 异档（真分叉）', sameBand.length === 0,
    sameBand.length ? `${sameBand.length} 组同档：${sameBand.join(' / ')}` : '22 组全部异档');
  return { catalog: buildCatalog(), results: out, warns, pass: out.every((r) => r.ok) };
}

if (require.main === module) {
  const { catalog, results, warns, pass } = check();
  if (process.env.EMIT === '1') {
    process.stdout.write(JSON.stringify(catalog, null, 2) + '\n');
  } else {
    process.stdout.write('英雄批量占位模板：22 家族 × A/B 双位 = 44\n');
    if (process.env.CHECK !== '1') {
      process.stdout.write('占位名样例：' + catalog.heroes.slice(0, 4).map((h) => h.displayName).join(' / ') + '\n');
    }
    for (const r of results) process.stdout.write(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  ${r.detail}\n`);
    for (const w of warns) process.stdout.write(`WARN  ${w.name}  ${w.detail}\n`);
    process.stdout.write(pass ? 'ALL PASS\n' : 'HAS FAILURE\n');
  }
}
module.exports = { buildCatalog, check, FAMILIES, PLACEHOLDER };