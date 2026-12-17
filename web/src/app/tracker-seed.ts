import type { TrackerStateV1, TrackedCharacter } from './tracker-models';

const emptyCampaign = () => ({
  currentActId: 'act-1', completedCheckpointIds: [], passiveRewardIds: [], resistancePenalty: 0,
  resistances: { fire: 0, cold: 0, lightning: 0, chaos: 0 },
});
const emptyBuild = (name: string) => ({ name, notes: '', gear: [], skillGroups: [], passiveMilestones: [] });

function demoCharacter(id: string, name: string, className: string, ascendancy: string, level: number, notes: string): TrackedCharacter {
  const now = Date.now();
  return {
    id, name, className, ascendancy, league: 'Demo league', mode: 'standard', level, notes,
    source: 'sample', createdAt: now, updatedAt: now, campaign: emptyCampaign(),
    endgame: { atlasPoints: 0, maps: [], bosses: [], notes: '' },
    currentBuild: emptyBuild('Current build'), plannedBuild: emptyBuild('Planned build'),
  };
}

export function createTrackerSeed(): TrackerStateV1 {
  const characters = [
    demoCharacter('demo-stormweaver', 'Demo Stormweaver', 'Sorceress', 'Stormweaver', 42, 'Clearly labeled sample character. Edit or delete freely.'),
    demoCharacter('demo-warbringer', 'Demo Warbringer', 'Warrior', 'Warbringer', 28, 'Clearly labeled sample character. Edit or delete freely.'),
  ];
  return {
    schemaVersion: 1, updatedAt: Date.now(), activeCharacterId: characters[0].id, activeSessionId: null,
    characters, goals: [], sessions: [], activity: [],
    settings: { theme: 'dark', accent: 'ember', compactMode: false },
  };
}
