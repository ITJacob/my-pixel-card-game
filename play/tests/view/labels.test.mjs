import test from 'node:test';
import assert from 'node:assert/strict';
import { MVP_HEROES, STATUS_LIST } from '../../.test-dist/sim/content/index.js';
import { PLAYABLE_CATALOG } from '../../.test-dist/run/index.js';
import { createBattle, runToEnd } from '../../.test-dist/sim/battle.js';
import { mvpSetup, F2, F7, MIX_A, MIX_B } from '../../.test-dist/sim/content/fixtures.js';
import {
  CATEGORY_LABELS, STATUS_NAMES, categoryLabel, localizeDescribe, predicateSummary,
  reasonLabel, skillEffectSummary, skillSummary, stackPolicyLabel, statusEffectSummary,
  statusName, triggerLabel,
} from '../../.test-dist/view/labels.js';

const RAW_KEYS_RE = /\bst_[a-z0-9_]+|\bon_(applied|tick|expire|damaged|opportunity|kill)\b|\b(refresh|independent|stackPolicy|maxStacks|StatusDef)\b|\b[a-z]+_[a-z]+\b/;
const STATUS_TOKEN_RE = /\b(prey|dawn|root|sewage|affliction|breach|ledger|vigil|quarry|lease|debt|ban|hack|appraise|oath|shepherd|appetite)\b/;

test('26 个图鉴状态全部有纯中文名称与中文类别', () => {
  assert.equal(STATUS_LIST.length, 26);
  for (const status of STATUS_LIST) {
    const name = statusName(status.id);
    assert.match(name, /^[\u3400-\u9fff]+$/, `状态 ${status.id} 名称应为纯中文: ${name}`);
    assert.match(categoryLabel(status.category), /^[\u3400-\u9fff]+$/);
    assert.doesNotMatch(triggerLabel(status.trigger, status.interval), /on_|[a-z]_(tick|opportunity)/);
    assert.doesNotMatch(stackPolicyLabel(status.stackPolicy), /refresh|independent/);
    const effectText = status.effects.map(statusEffectSummary).join('、');
    assert.doesNotMatch(effectText, RAW_KEYS_RE);
    assert.doesNotMatch(effectText, /\b(gauge_shift|reflect_dmg|heal)\b/);
  }
  assert.equal(Object.keys(STATUS_NAMES).length, 26);
});

test('类别映射覆盖图鉴类别与全部传统 mark 类别', () => {
  const markCats = new Set(['mark']);
  for (const hero of Object.values(MVP_HEROES)) {
    for (const skill of [hero.talent, ...(hero.chain ?? [])]) {
      for (const effect of skill.effects) if (effect.category) markCats.add(effect.category);
    }
  }
  for (const entry of PLAYABLE_CATALOG) {
    for (const effect of entry.skill.effects) if (effect.category) markCats.add(effect.category);
  }
  for (const category of new Set([...STATUS_LIST.map((s) => s.category), ...markCats])) {
    assert.ok(CATEGORY_LABELS[category], `缺少类别中文映射: ${category}`);
    assert.match(categoryLabel(category), /^[\u3400-\u9fff]+$/);
  }
});

test('全部技能说明（含天赋兜底与 describe 内嵌词）不泄漏英文状态 key', () => {
  const skills = [...PLAYABLE_CATALOG.map((entry) => entry.skill)];
  for (const hero of Object.values(MVP_HEROES)) skills.push(hero.talent, ...(hero.chain ?? []));
  for (const skill of skills) {
    const text = skillSummary(skill);
    assert.doesNotMatch(text, RAW_KEYS_RE, `${skill.id} 说明含原始 key: ${text}`);
    assert.doesNotMatch(text, STATUS_TOKEN_RE, `${skill.id} 说明含英文状态名: ${text}`);
    assert.doesNotMatch(text, /\bwhen\b|\bcategory\b|\bstatusId\b/);
    for (const effect of skill.effects) {
      const eText = skillEffectSummary(effect, skill);
      assert.doesNotMatch(eText, RAW_KEYS_RE);
      assert.doesNotMatch(eText, STATUS_TOKEN_RE);
    }
    assert.equal(localizeDescribe(text), text, `${skill.id} 中文化应幂等`);
  }
});

test('谓词摘要覆盖内容中出现的所有 when 类型与字符串谓词', () => {
  const whens = [];
  for (const hero of Object.values(MVP_HEROES)) {
    for (const sk of [hero.talent, ...(hero.chain ?? [])]) {
      if (sk.when) whens.push(sk.when);
      for (const b of sk.branches ?? []) if (b.when) whens.push(b.when);
    }
  }
  for (const entry of PLAYABLE_CATALOG) {
    if (entry.skill.when) whens.push(entry.skill.when);
    for (const b of entry.skill.branches ?? []) if (b.when) whens.push(b.when);
  }
  assert.ok(whens.length > 10);
  for (const when of whens) {
    const text = predicateSummary(when);
    assert.ok(text.length > 0);
    assert.doesNotMatch(text, RAW_KEYS_RE);
    assert.doesNotMatch(text, STATUS_TOKEN_RE);
  }
  assert.match(skillSummary(MVP_HEROES.h14A.talent), /预服/);
  assert.doesNotMatch(skillSummary(MVP_HEROES.h14A.talent), /ally_missing_category|st_dawn/);
  const rootL2 = MVP_HEROES.h15A.chain.find((s) => s.id === 'sk_l2_15A');
  assert.match(skillSummary(rootL2), /嘲讽/);
  assert.match(skillSummary(rootL2), /护盾/);
});

test('HUD/战报 reason 标签对所有策略与实战日志原因均输出中文', () => {
  const reasons = new Set(['基础档兜底', '目标不在射程内', 'clear', 'timeout']);
  for (const entry of PLAYABLE_CATALOG) {
    const sk = entry.skill;
    if (sk.defaultPolicy) reasons.add(sk.defaultPolicy);
    if (sk.when) reasons.add(typeof sk.when === 'string' ? sk.when : sk.when.type);
  }
  const squads = [[F2, F7], [MIX_A, MIX_B]];
  for (let i = 0; i < 8; i++) {
    const [a, b] = squads[i % squads.length];
    const battle = runToEnd(createBattle(500 + i, mvpSetup(a, b, true, i % 2 === 0)));
    for (const ev of battle.log) if (ev.reason) reasons.add(ev.reason);
  }
  for (const reason of reasons) {
    if (reason === 'clear' || reason === 'timeout') continue;
    const label = reasonLabel(reason);
    assert.ok(label.length > 0, `reason 为空: ${reason}`);
    assert.doesNotMatch(label, /[A-Za-z]/, `reason 标签不应含英文: ${reason} -> ${label}`);
  }
});
