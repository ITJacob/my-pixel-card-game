import { skillChainInfo } from '../run/index.js';
import { MVP_HEROES } from '../sim/content/index.js';
import type { SkillDef } from '../sim/types.js';

export type SkillVisualTier = 'l0' | 'l1' | 'l2' | 'l3' | 'l4';
export type SkillVisualScope = 'exclusive' | 'faction' | 'generic';

export interface SkillVisualMeta {
  tier: SkillVisualTier;
  tierLabel: string;
  scope: SkillVisualScope;
  scopeLabel: string;
  isPassive: boolean;
  ownerHeroId: string | null;
  ownerHeroName: string | null;
  ownerFaction: string | null;
  cardClass: string;
}

const FACTION_EMBLEMS: Record<string, string> = {
  '派系·壹': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v3M9 5h6l2 5-5 10-5-10 2-5Z"/><circle cx="12" cy="11" r="2.2" fill="currentColor" stroke="none"/><path d="M8 22h8"/></svg>',
  '派系·贰': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 19 5M19 5h-5M19 5v5"/><path d="M19 19 5 5M5 5h5M5 5v5"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/></svg>',
  '派系·叁': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z"/><path d="M8 10h8M12 7v9M9 16h6"/></svg>',
  '派系·肆': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 21h12M7 3l5 9-5 9M17 3l-5 9 5 9"/><path d="M9.5 18h5l-2.5-3.5L9.5 18Z" fill="currentColor" stroke="none"/></svg>',
  '派系·伍': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/></svg>',
  '派系·陆': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16.5 4.2A8 8 0 1 0 19.8 16a6.2 6.2 0 1 1-3.3-11.8Z"/><path d="M17.5 7.5 18.2 9l1.5.7-1.5.7-.7 1.5-.7-1.5-1.5-.7 1.5-.7.7-1.5Z" fill="currentColor" stroke="none"/></svg>',
  '派系·柒': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c2 2.4 2 4.8 0 7-2-2.2-2-4.6 0-7ZM12 14c2 2.4 2 4.8 0 7-2-2.2-2-4.6 0-7ZM3 12c2.4-2 4.8-2 7 0-2.2 2-4.6 2-7 0ZM14 12c2.4-2 4.8-2 7 0-2.2 2-4.6 2-7 0Z"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/></svg>',
  '派系·捌': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="10" r="4"/><path d="M12 2.5v2M5.5 6l1.4 1.4M18.5 6l-1.4 1.4M3.5 12h2M18.5 12h2"/><path d="M8.5 14.5h7M9.5 14.5V21M14.5 14.5V21M7 21h10"/></svg>',
  '派系·玖': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="12" r="6.5"/><circle cx="14.5" cy="12" r="5" fill="currentColor" fill-opacity=".28"/><path d="M4 12h16M12 4v16" stroke-dasharray="2 2.5"/></svg>',
};

export const FACTION_EMBLEM_KEYS = Object.keys(FACTION_EMBLEMS);

export function factionEmblemSvg(faction?: string | null): string | null {
  if (!faction) return null;
  return FACTION_EMBLEMS[faction] ?? null;
}

export function applyFactionWatermark(el: HTMLElement, faction?: string | null): void {
  el.querySelector('.card-faction-watermark')?.remove();
  const svg = factionEmblemSvg(faction);
  if (!svg || !faction) return;
  const mark = document.createElement('span');
  mark.className = 'card-faction-watermark';
  mark.setAttribute('aria-hidden', 'true');
  mark.dataset.faction = faction;
  mark.innerHTML = svg;
  el.append(mark);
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

export function skillVisualMeta(skill: SkillDef): SkillVisualMeta {
  const tier = tierFromSkill(skill);
  const info = skillChainInfo(skill);
  const isExclusive = tier === 'l0' || info.kind === 'exclusive';
  const isFaction = !isExclusive && Boolean(skill.faction);
  const isPassive = Boolean(skill.passive);
  const scope: SkillVisualScope = isExclusive ? 'exclusive' : (isFaction ? 'faction' : 'generic');
  const ownerHeroId = isExclusive ? info.ownerHeroId : null;
  const ownerHero = ownerHeroId ? MVP_HEROES[ownerHeroId] : undefined;
  const ownerFaction = isExclusive ? (ownerHero?.faction ?? null) : (isFaction ? (skill.faction ?? null) : null);
  const scopeLabel = isExclusive ? '专属' : (isFaction ? (skill.faction ?? '派系') : '通用');
  return {
    tier,
    tierLabel: TIER_LABELS[tier],
    scope,
    scopeLabel,
    isPassive,
    ownerHeroId,
    ownerHeroName: ownerHero?.name ?? ownerHero?.displayName ?? null,
    ownerFaction,
    cardClass: `skill-visual skill-tier-${tier} skill-scope-${scope}${isPassive ? ' skill-is-passive' : ''}`,
  };
}

export function applySkillVisual(el: HTMLElement, skill: SkillDef, options: { watermark?: boolean } = {}): SkillVisualMeta {
  const meta = skillVisualMeta(skill);
  el.classList.add('skill-visual', `skill-tier-${meta.tier}`, `skill-scope-${meta.scope}`);
  if (meta.isPassive) el.classList.add('skill-is-passive');
  el.dataset.skillTier = meta.tier;
  el.dataset.skillScope = meta.scope;
  if (meta.isPassive) el.dataset.skillPassive = '1';
  if (meta.ownerFaction) el.dataset.ownerFaction = meta.ownerFaction;
  const shouldWatermark = options.watermark !== false && (meta.scope === 'exclusive' || meta.scope === 'faction') && Boolean(meta.ownerFaction);
  if (shouldWatermark) {
    applyFactionWatermark(el, meta.ownerFaction);
  }
  return meta;
}

export function skillTierPill(skill: SkillDef, compact = false): HTMLElement {
  const meta = skillVisualMeta(skill);
  const pill = document.createElement('span');
  pill.className = `skill-tier-pill tier-${meta.tier}${compact ? ' is-compact' : ''}`;
  pill.textContent = meta.tierLabel;
  return pill;
}

export function skillIdentityPills(skill: SkillDef, compact = false): HTMLElement {
  const meta = skillVisualMeta(skill);
  const wrap = document.createElement('span');
  wrap.className = `skill-id-pills${compact ? ' is-compact' : ''}`;

  const tierPill = skillTierPill(skill, compact);

  const scopePill = document.createElement('span');
  scopePill.className = `skill-scope-pill scope-${meta.scope}`;
  scopePill.textContent = meta.scopeLabel;
  if (meta.scope === 'exclusive' && meta.ownerFaction) {
    scopePill.title = meta.ownerHeroName ? `${meta.ownerFaction} · ${meta.ownerHeroName}` : meta.ownerFaction;
  }

  wrap.append(tierPill, scopePill);
  if (meta.isPassive) {
    const passivePill = document.createElement('span');
    passivePill.className = `skill-passive-pill${compact ? ' is-compact' : ''}`;
    passivePill.textContent = '被动';
    wrap.append(passivePill);
  }
  return wrap;
}
