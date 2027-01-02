export interface FactionMeta {
  id: string;
  index: number;
  thesis: string;
}

export interface FamilyMeta {
  code: string;
  id: string;
  name: string;
  faction: string;
  factionIndex: number;
  label: string;
}

export interface HeroTaxonomy {
  faction: string;
  factionIndex: number;
  factionThesis: string;
  familyCode: string;
  familyId: string;
  familyName: string;
  familyLabel: string;
}

export const HERO_FACTIONS: readonly FactionMeta[] = [
  { id: '派系·壹', index: 1, thesis: '终末清算' },
  { id: '派系·贰', index: 2, thesis: '冲突升温' },
  { id: '派系·叁', index: 3, thesis: '法条补丁' },
  { id: '派系·肆', index: 4, thesis: '借期' },
  { id: '派系·伍', index: 5, thesis: '知识税' },
  { id: '派系·陆', index: 6, thesis: '命运开门' },
  { id: '派系·柒', index: 7, thesis: '以血养命' },
  { id: '派系·捌', index: 8, thesis: '按序创世' },
  { id: '派系·玖', index: 9, thesis: '债务反照' },
];

const FACTION_BY_ID = new Map<string, FactionMeta>(HERO_FACTIONS.map((f) => [f.id, f]));

function family(code: string, id: string, name: string, faction: string): FamilyMeta {
  const factionMeta = FACTION_BY_ID.get(faction);
  return {
    code,
    id,
    name,
    faction,
    factionIndex: factionMeta?.index ?? 99,
    label: `${id} · ${name}`,
  };
}

export const HERO_FAMILIES: readonly FamilyMeta[] = [
  family('01', '家族·壹', '黄昏中转站', '派系·壹'),
  family('02', '家族·贰', '死亡账房', '派系·壹'),
  family('03', '家族·叁', '长夜值守', '派系·壹'),
  family('04', '家族·肆', '灾祸影刃', '派系·贰'),
  family('05', '家族·伍', '围猎指挥部', '派系·贰'),
  family('06', '家族·陆', '秩序法庭', '派系·叁'),
  family('07', '家族·柒', '秩序黑客', '派系·叁'),
  family('08', '家族·捌', '诡影戏班', '派系·肆'),
  family('09', '家族·玖', '时空行商', '派系·肆'),
  family('10', '家族·拾', '当铺大盗', '派系·肆'),
  family('11', '家族·拾壹', '知识掮客', '派系·伍'),
  family('12', '家族·拾贰', '完美工厂', '派系·伍'),
  family('13', '家族·拾叁', '星轨庄家', '派系·陆'),
  family('14', '家族·拾肆', '月圆药房', '派系·柒'),
  family('15', '家族·拾伍', '大地农会', '派系·柒'),
  family('16', '家族·拾陆', '雷暴枢纽', '派系·捌'),
  family('17', '家族·拾柒', '正午公证处', '派系·捌'),
  family('18', '家族·拾捌', '情报交易所', '派系·捌'),
  family('19', '家族·拾玖', '观众席', '派系·捌'),
  family('20', '家族·贰拾', '灵魂牧场', '派系·捌'),
  family('21', '家族·贰拾壹', '欲望污水厂', '派系·玖'),
  family('22', '家族·贰拾贰', '苦难银行', '派系·玖'),
];

const FAMILY_BY_CODE = new Map<string, FamilyMeta>(HERO_FAMILIES.map((fam) => [fam.code, fam]));

export function factionOrderIndex(faction?: string): number {
  if (!faction) return 99;
  return FACTION_BY_ID.get(faction)?.index ?? 99;
}

export function familiesForFaction(faction?: string): readonly FamilyMeta[] {
  if (!faction) return HERO_FAMILIES;
  return HERO_FAMILIES.filter((fam) => fam.faction === faction);
}

export function heroTaxonomy(heroId: string, fallbackFaction?: string): HeroTaxonomy {
  const match = heroId.match(/^h(\d{2})/);
  const fam = match ? FAMILY_BY_CODE.get(match[1]) : undefined;
  const faction = fallbackFaction ?? fam?.faction ?? '未归类';
  const factionMeta = FACTION_BY_ID.get(faction);
  return {
    faction,
    factionIndex: factionMeta?.index ?? fam?.factionIndex ?? 99,
    factionThesis: factionMeta?.thesis ?? '',
    familyCode: fam?.code ?? '99',
    familyId: fam?.id ?? '未归类家族',
    familyName: fam?.name ?? '未归类',
    familyLabel: fam?.label ?? '未归类家族',
  };
}

export function sortHeroesByTaxonomy<T extends { id: string; faction?: string }>(heroes: readonly T[]): T[] {
  return [...heroes].sort((a, b) => {
    const ta = heroTaxonomy(a.id, a.faction);
    const tb = heroTaxonomy(b.id, b.faction);
    if (ta.factionIndex !== tb.factionIndex) return ta.factionIndex - tb.factionIndex;
    if (ta.familyCode !== tb.familyCode) return ta.familyCode.localeCompare(tb.familyCode);
    return a.id.localeCompare(b.id);
  });
}
