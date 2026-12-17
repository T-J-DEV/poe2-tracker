import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TrackerStoreService } from './tracker-store.service';

const STORAGE_KEY = 'poe2tracker.state.v1';
const characterInput = {
  name: 'Test Ranger',
  className: 'Ranger',
  ascendancy: 'Deadeye',
  league: 'Standard',
  mode: 'standard' as const,
  level: 21,
  notes: '',
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('TrackerStoreService persistence', () => {
  it('creates a local custom character from a bounded GGG import', () => {
    const store = new TrackerStoreService();
    const result = store.importGggCharacter({ characterId: 'ggg-abc', name: 'Imported Witch', className: 'Witch', league: 'Dawn', level: 42 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.disposition).toBe('created');
    const character = store.characters().find(item => item.id === result.id)!;
    expect(character).toMatchObject({ gggCharacterId: 'ggg-abc', name: 'Imported Witch', className: 'Witch', league: 'Dawn', level: 42, source: 'ggg', mode: 'custom', ascendancy: '' });
  });

  it('refreshes the same GGG character and preserves all user-owned data and selection', () => {
    const store = new TrackerStoreService();
    const first = store.importGggCharacter({ characterId: 'ggg-abc', name: 'Old Name', className: 'Witch', league: 'Dawn', level: 42 });
    if (!first.ok) throw new Error(first.error);
    store.updateCharacter(first.id, { ...characterInput, mode: 'hardcore', ascendancy: 'Infernalist', notes: 'keep me' });
    store.setCampaign(first.id, { currentActId: 'act-2', completedCheckpointIds: ['cp-1'], passiveRewardIds: ['reward-1'], resistancePenalty: 10, resistances: { fire: 5, cold: 6, lightning: 7, chaos: 8 } });
    store.createGoal({ characterId: first.id, title: 'Keep goal', details: '', priority: 'high' });
    store.selectCharacter(first.id);
    store.startSession(first.id);
    const countBefore = store.characters().length;
    const before = store.characters().find(item => item.id === first.id)!;
    const second = store.importGggCharacter({ characterId: 'ggg-abc', name: 'New Name', className: 'Witch', league: 'Ashes', level: 43 });
    expect(second).toEqual({ ok: true, disposition: 'updated', id: first.id });
    expect(store.activeCharacter()?.id).toBe(first.id);
    expect(store.characters()).toHaveLength(countBefore);
    expect(store.characters().find(item => item.id === first.id)).toMatchObject({ id: first.id, name: 'New Name', league: 'Ashes', level: 43, source: 'ggg', gggCharacterId: 'ggg-abc', mode: before.mode, ascendancy: before.ascendancy, notes: before.notes, campaign: before.campaign, endgame: before.endgame, currentBuild: before.currentBuild, plannedBuild: before.plannedBuild });
    expect(store.goals().some(goal => goal.characterId === first.id)).toBe(true);
    expect(store.activeSession()?.characterId).toBe(first.id);
  });

  it('rejects malformed GGG input without changing state', () => {
    const store = new TrackerStoreService();
    const before = store.state();
    expect(store.importGggCharacter({ characterId: '', name: 'Name', className: 'Witch', league: '', level: 101 })).toMatchObject({ ok: false });
    expect(store.importGggCharacter({ characterId: 'ggg-fractional', name: 'Name', className: 'Witch', league: '', level: 21.5 })).toMatchObject({ ok: false });
    expect(store.state()).toBe(before);
  });

  it('returns failure and does not publish GGG import on storage failure', () => {
    const store = new TrackerStoreService();
    const before = store.state();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); });
    expect(store.importGggCharacter({ characterId: 'ggg-abc', name: 'Name', className: 'Witch', league: 'Dawn', level: 5 })).toMatchObject({ ok: false });
    expect(store.state()).toBe(before);
  });

  it('seeds sample characters and persists a valid initial envelope', () => {
    const store = new TrackerStoreService();
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as {
      format: string;
      schemaVersion: number;
      state: { characters: unknown[] };
    };

    expect(store.characters().length).toBeGreaterThan(0);
    expect(store.storageError()).toBeNull();
    expect(saved.format).toBe('poe2-tracker-state');
    expect(saved.schemaVersion).toBe(1);
    expect(saved.state.characters.length).toBe(store.characters().length);
  });

  it('loads schema-v1 local profiles that do not have the optional GGG identity field', () => {
    const original = new TrackerStoreService();
    const serialized = localStorage.getItem(STORAGE_KEY);
    expect(serialized).not.toBeNull();
    const legacy = JSON.parse(serialized ?? 'null') as {
      schemaVersion: number;
      state: { characters: { id: string; gggCharacterId?: string }[] };
    };

    expect(legacy.schemaVersion).toBe(1);
    expect(legacy.state.characters.every(character => character.gggCharacterId === undefined)).toBe(true);
    const reloaded = new TrackerStoreService();
    expect(reloaded.storageError()).toBeNull();
    expect(reloaded.characters().map(character => character.id)).toEqual(original.characters().map(character => character.id));
  });

  it('persists character and session changes across service instances', () => {
    const store = new TrackerStoreService();
    const id = store.createCharacter(characterInput);
    store.startSession(id);
    store.stopSession('Test session');

    const reloaded = new TrackerStoreService();
    expect(reloaded.activeCharacter()?.id).toBe(id);
    expect(reloaded.sessions().some(session => session.characterId === id && session.notes === 'Test session')).toBe(true);
    expect(reloaded.activeSession()).toBeNull();
  });

  it('round-trips a backup and rejects invalid imports without replacing current data', () => {
    const source = new TrackerStoreService();
    const id = source.createCharacter(characterInput);
    const backup = source.exportJson();

    localStorage.clear();
    const restored = new TrackerStoreService();
    expect(restored.importJson(backup)).toEqual({ ok: true });
    expect(restored.characters().some(character => character.id === id)).toBe(true);

    const before = restored.characters().map(character => character.id);
    const invalid = JSON.parse(backup) as { state: { characters: { level: number }[] } };
    invalid.state.characters[0].level = 101;
    const result = restored.importJson(JSON.stringify(invalid));

    expect(result.ok).toBe(false);
    expect(restored.characters().map(character => character.id)).toEqual(before);
  });

  it('preserves corrupt saved data and reports that it could not be loaded', () => {
    localStorage.setItem(STORAGE_KEY, '{broken json');

    const store = new TrackerStoreService();

    expect(localStorage.getItem(STORAGE_KEY)).toBe('{broken json');
    expect(store.storageError()).toContain('preserved but could not be loaded');
    expect(store.characters().length).toBeGreaterThan(0);
  });

  it('does not publish mutations when browser storage rejects the write', () => {
    const store = new TrackerStoreService();
    const originalCharacters = store.characters();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    store.createCharacter(characterInput);

    expect(store.characters()).toBe(originalCharacters);
    expect(store.storageError()).toContain('Could not save tracker data');
  });
});
