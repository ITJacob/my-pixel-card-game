import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_KEY, SAVE_VERSION, RECORDS_KEY, MAX_RECORDS,
  loadSavedRun, saveRun, clearSavedRun, isValidRunState,
  loadRecords, saveRecord, clearRecords, buildRunRecord, rankRecords, summarizeRecords,
} from '../.test-dist/persistence.js';
import {
  createRun, chooseOpeningHero, chooseEnemy, setHeroPosition, settleBattle, advanceAfterSettlement,
} from '../.test-dist/run/index.js';

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

function startedRun(seed = 20261222) {
  const created = createRun(seed);
  const picked = chooseOpeningHero(created, created.opening[0]).state;
  return chooseEnemy(picked, picked.enemyChoices[0].id).state;
}

function endedDefeatRun(seed = 20261222) {
  let state = startedRun(seed);
  const winSummary = { winner: 0, tick: 80, reason: 'clear', signature: 'win-1' };
  state = settleBattle(state, winSummary);
  state = advanceAfterSettlement(state);
  const prepared = { ...state, mode: 'battle', life: 1 };
  return settleBattle(prepared, { winner: 1, tick: 120, reason: 'wipe', signature: 'loss-2' });
}

test('run save round-trips and clear removes it', () => {
  const storage = new MemoryStorage();
  let state = startedRun(777);
  state = { ...state, mode: 'preparation' };
  state = setHeroPosition(state, state.team[0], 1, 7).state;
  assert.equal(isValidRunState(state), true);
  assert.equal(saveRun(storage, state, 'run-1', 12345), true);
  const loaded = loadSavedRun(storage);
  assert.ok(loaded);
  assert.equal(loaded.runId, 'run-1');
  assert.equal(loaded.savedAt, 12345);
  assert.deepEqual(loaded.run, state);
  clearSavedRun(storage);
  assert.equal(loadSavedRun(storage), null);
});

test('corrupted or incompatible saves are rejected and cleaned up', () => {
  const storage = new MemoryStorage();
  storage.setItem(SAVE_KEY, '{broken json');
  assert.equal(loadSavedRun(storage), null);
  assert.equal(storage.getItem(SAVE_KEY), null);

  const valid = startedRun(99);
  const badHero = structuredClone(valid);
  badHero.roster.unknownHero = structuredClone(badHero.roster[badHero.team[0]]);
  assert.equal(isValidRunState(badHero), false);

  const badSkill = structuredClone(valid);
  badSkill.roster[badSkill.team[0]].slots[1] = 'missing_skill_id';
  assert.equal(isValidRunState(badSkill), false);

  const badTeam = structuredClone(valid);
  badTeam.team = ['not_in_roster'];
  assert.equal(isValidRunState(badTeam), false);

  const badShop = structuredClone(valid);
  badShop.shop = [{ id: 'x', kind: 'skill', heroId: badShop.team[0], skillId: 'missing_skill_id', rarity: null, price: 2 }];
  assert.equal(isValidRunState(badShop), false);
  const missingShop = structuredClone(valid);
  delete missingShop.shop;
  assert.equal(isValidRunState(missingShop), false);
  const badRefresh = structuredClone(valid);
  badRefresh.shopRefresh = -1;
  assert.equal(isValidRunState(badRefresh), false);
  const withHeroOffer = structuredClone(valid);
  withHeroOffer.shop = [{ id: 'h1', kind: 'hero', heroId: withHeroOffer.heroShop[0], price: 30 }];
  assert.equal(isValidRunState(withHeroOffer), true);

  for (const bad of [badHero, badSkill, badTeam, { ...valid, mode: 'unknown-mode' }]) {
    storage.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, runId: 'x', savedAt: 1, run: bad }));
    assert.equal(loadSavedRun(storage), null);
    assert.equal(storage.getItem(SAVE_KEY), null);
  }

  const oldTalentInSlot0 = structuredClone(valid);
  oldTalentInSlot0.roster[oldTalentInSlot0.team[0]].slots = [MVP_HEROES_TALENT(oldTalentInSlot0.team[0]), null, null, null];
  assert.equal(isValidRunState(oldTalentInSlot0), false, '旧版槽内含天赋 id 的结构不再合法');
  storage.setItem(SAVE_KEY, JSON.stringify({ version: 1, runId: 'old', savedAt: 1, run: oldTalentInSlot0 }));
  assert.equal(loadSavedRun(storage), null, 'v1 旧存档被判不兼容并清理');
  assert.equal(storage.getItem(SAVE_KEY), null);

  const wrongVersion = JSON.stringify({ version: 999, runId: 'x', savedAt: 1, run: valid });
  storage.setItem(SAVE_KEY, wrongVersion);
  assert.equal(loadSavedRun(storage), null);
});

test('storage failures never throw to callers', () => {
  const throwing = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('quota'); },
    removeItem() { throw new Error('denied'); },
  };
  assert.equal(saveRun(throwing, startedRun(1), 'id'), false);
  assert.equal(loadSavedRun(throwing), null);
  assert.deepEqual(loadRecords(throwing), []);
  assert.doesNotThrow(() => clearSavedRun(throwing));
  assert.doesNotThrow(() => clearRecords(throwing));
});

test('run save validation checks team size, board cells, round range and history shape', () => {
  const base = { ...startedRun(31), mode: 'preparation' };
  const withSecond = structuredClone(base);
  const secondId = Object.keys(withSecond.roster).concat('h04A').find((id) => !withSecond.roster[id]) || 'h04A';
  withSecond.roster[secondId] = {
    heroId: secondId, col: 2, row: 7, line: 0,
    slots: [null, null, null, null],
  };
  withSecond.team = [base.team[0], secondId];
  assert.equal(isValidRunState(withSecond), true);

  const cases = [];
  const tooBig = structuredClone(withSecond);
  tooBig.team = [base.team[0], secondId, 'x', 'y', 'z'];
  cases.push(tooBig);
  const dupTeam = structuredClone(withSecond);
  dupTeam.team = [base.team[0], base.team[0]];
  cases.push(dupTeam);
  const overlap = structuredClone(withSecond);
  overlap.roster[secondId].col = base.roster[base.team[0]].col;
  overlap.roster[secondId].row = base.roster[base.team[0]].row;
  cases.push(overlap);
  for (const [col, row] of [[-1, 7], [9, 7], [2, 5], [2, 12], [1.5, 7]]) {
    const bad = structuredClone(base);
    bad.roster[bad.team[0]].col = col;
    bad.roster[bad.team[0]].row = row;
    cases.push(bad);
  }
  for (const round of [0, 51, 1.5]) cases.push({ ...base, round });
  cases.push({ ...withSecond, history: [{ round: 'bad' }] });
  cases.push({ ...withSecond, history: [{ round: 1, enemyType: 'x', team: ['bad_hero'], winner: 0, tick: 3, goldAfter: 1, lifeAfter: 9, signature: 's' }] });
  for (const bad of cases) assert.equal(isValidRunState(bad), false);

  const badEnvelopeStorage = new MemoryStorage();
  badEnvelopeStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, runId: 'r', savedAt: 1, run: cases[0] }));
  assert.equal(loadSavedRun(badEnvelopeStorage), null);
  assert.equal(badEnvelopeStorage.getItem(SAVE_KEY), null);
});

function MVP_HEROES_TALENT(heroId) {
  return {
    h04A: 't04A', h05B: 't05B', h14A: 't14A', h15A: 't15A', h21A: 't21A', h22B: 't22B',
  }[heroId] || 't04A';
}

test('ended runs never stay in active save storage or enable continue', () => {
  const storage = new MemoryStorage();
  const active = { ...startedRun(77), mode: 'preparation' };
  assert.equal(saveRun(storage, active, 'active-run', 1), true);
  assert.ok(loadSavedRun(storage));

  const ended = endedDefeatRun(77);
  assert.equal(ended.mode, 'ended');
  assert.equal(isValidRunState(ended), true);
  assert.equal(saveRun(storage, ended, 'active-run', 2), false);
  assert.equal(storage.getItem(SAVE_KEY), null, '终局保存应清除旧活动存档');
  assert.equal(loadSavedRun(storage), null);

  storage.setItem(SAVE_KEY, JSON.stringify({ version: 1, runId: 'stale', savedAt: 3, run: ended }));
  assert.equal(loadSavedRun(storage), null);
  assert.equal(storage.getItem(SAVE_KEY), null);
});

test('records are only built for ended runs and count wins/losses', () => {
  const ongoing = startedRun(5);
  assert.equal(buildRunRecord(ongoing, 'r0'), null);

  const ended = endedDefeatRun(5);
  assert.equal(ended.mode, 'ended');
  assert.equal(ended.ended.outcome, 'defeat');
  const record = buildRunRecord(ended, 'r1', 1000);
  assert.ok(record);
  assert.equal(record.round, 2);
  assert.equal(record.wins, 1);
  assert.equal(record.losses, 1);
  assert.equal(record.life, 0);
  assert.deepEqual(record.team, ended.team);
  assert.equal(record.recordedAt, 1000);
});

test('records upsert by id, cap size and rank deterministically', () => {
  const storage = new MemoryStorage();
  const base = endedDefeatRun(11);
  const defeatRecord = buildRunRecord(base, 'defeat-high-round', 200);
  defeatRecord.round = 40;
  defeatRecord.life = 0;
  const lowDefeat = { ...defeatRecord, id: 'defeat-low-round', round: 12, recordedAt: 100 };
  const victory = { ...defeatRecord, id: 'victory-low-round', outcome: 'victory', round: 3, life: 2, recordedAt: 300 };
  const otherVictory = { ...victory, id: 'victory-earlier', round: 3, life: 2, recordedAt: 50 };

  saveRecord(storage, lowDefeat);
  saveRecord(storage, defeatRecord);
  saveRecord(storage, victory);
  saveRecord(storage, otherVictory);
  saveRecord(storage, { ...otherVictory, life: 5 });
  assert.equal(loadRecords(storage).length, 4);

  const ranked = rankRecords(loadRecords(storage));
  assert.deepEqual(ranked.map((r) => r.id), [
    'victory-earlier',
    'victory-low-round',
    'defeat-high-round',
    'defeat-low-round',
  ]);
  assert.equal(ranked[0].life, 5);

  const summary = summarizeRecords(ranked);
  assert.deepEqual(summary, { total: 4, victories: 2, bestRound: 40, clearRate: 0.5 });

  const cappedStorage = new MemoryStorage();
  for (let i = 0; i < MAX_RECORDS + 15; i++) {
    saveRecord(cappedStorage, { ...lowDefeat, id: `cap-${i}`, recordedAt: i });
  }
  const stored = loadRecords(cappedStorage);
  assert.equal(stored.length, MAX_RECORDS);
  assert.equal(stored.some((r) => r.id === 'cap-0'), false);
  assert.equal(stored.some((r) => r.id === `cap-${MAX_RECORDS + 14}`), true);
});
