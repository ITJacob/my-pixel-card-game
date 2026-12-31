import { skillChainInfo } from '../run/index.js';
import type { SkillDef } from '../sim/types.js';
import { HERO_COLORS } from '../view/palette.js';

export type SkillVisualTier = 'l0' | 'l1' | 'l2' | 'l3' | 'l4';
export type SkillVisualScope = 'exclusive' | 'generic';

export interface SkillVisualMeta {
  tier: SkillVisualTier;
  tierLabel: string;
  scope: SkillVisualScope;
  scopeLabel: string;
  ownerHeroId: string | null;
  ownerColorHex: string | null;
  cardClass: string;
}

function tierFromSkill(skill: SkillDef): SkillVisualTier {
  const lvl = skill.chainLevel;
  if (lvl === 'L0') return 'l0';
  if (lvl === 'L1') return 'l1';
  if (lvl === 'L2') return 'l2';
  if (lvl === 'L3') return 'l3';
  if (lvl === 'L4') return 'l4';
  const match = skill.id.match(/_l([1-4])_/);
  if (match) return `l${match[1]}` as SkillVisualTier;
  return skill.prerequisite ? 'l2' : 'l1';
}

const TIER_LABELS: Record<SkillVisualTier, string> = {
  l0: '天赋',
  l1: 'L1',
  l2: 'L2',
  l3: 'L3',
  l4: 'L4',
};

function toHexColor(color: number | undefined): string | null {
  if (color === undefined) return null;
  return `#${color.toString(16).padStart(6, '0')}`;
}

export function skillVisualMeta(skill: SkillDef): SkillVisualMeta {
  const tier = tierFromSkill(skill);
  const info = skillChainInfo(skill);
  const isExclusive = tier === 'l0' || info.kind === 'exclusive';
  const scope: SkillVisualScope = isExclusive ? 'exclusive' : 'generic';
  const ownerHeroId = isExclusive ? info.ownerHeroId : null;
  const ownerColorHex = ownerHeroId ? toHexColor(HERO_COLORS[ownerHeroId]) : null;
  return {
    tier,
    tierLabel: TIER_LABELS[tier],
    scope,
    scopeLabel: isExclusive ? '专属' : '通用',
    ownerHeroId,
    ownerColorHex,
    cardClass: `skill-visual skill-tier-${tier} skill-scope-${scope}`,
  };
}

export function applySkillVisual(el: HTMLElement, skill: SkillDef): SkillVisualMeta {
  const meta = skillVisualMeta(skill);
  el.classList.add('skill-visual', `skill-tier-${meta.tier}`, `skill-scope-${meta.scope}`);
  el.dataset.skillTier = meta.tier;
  el.dataset.skillScope = meta.scope;
  if (meta.ownerColorHex) {
    el.style.setProperty('--skill-owner-color', meta.ownerColorHex);
  }
  return meta;
}

export function skillIdentityPills(skill: SkillDef, compact = false): HTMLElement {
  const meta = skillVisualMeta(skill);
  const wrap = document.createElement('span');
  wrap.className = `skill-id-pills${compact ? ' is-compact' : ''}`;
  if (meta.ownerColorHex) {
    wrap.style.setProperty('--skill-owner-color', meta.ownerColorHex);
  }

  const tierPill = document.createElement('span');
  tierPill.className = `skill-tier-pill tier-${meta.tier}`;
  tierPill.textContent = meta.tierLabel;

  const scopePill = document.createElement('span');
  scopePill.className = `skill-scope-pill scope-${meta.scope}`;
  scopePill.textContent = meta.scope === 'exclusive' ? '◆ 专属' : '◇ 通用';

  wrap.append(tierPill, scopePill);
  return wrap;
}
