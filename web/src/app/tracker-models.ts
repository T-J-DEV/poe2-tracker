export const TRACKER_SCHEMA_VERSION = 1 as const;

export type CharacterMode = 'standard' | 'hardcore' | 'ssf' | 'hardcore-ssf' | 'custom';
export type ThemeMode = 'dark' | 'light';
export type AccentName = 'ember' | 'gold' | 'crimson' | 'verdant' | 'arcane';
export type CampaignCheckpointKind = 'zone' | 'quest' | 'boss' | 'passive-reward' | 'milestone';
export type GoalPriority = 'low' | 'normal' | 'high';
export type GoalStatus = 'open' | 'done';
export type MapStatus = 'planned' | 'completed' | 'failed';
export type BossCategory = 'campaign' | 'map' | 'pinnacle';
export type GearSlot =
  | 'weapon' | 'offhand' | 'helmet' | 'body-armour' | 'gloves' | 'boots'
  | 'belt' | 'amulet' | 'ring-1' | 'ring-2';

export interface CampaignCheckpoint {
  id: string;
  label: string;
  kind: CampaignCheckpointKind;
  zone?: string;
  reward?: string;
  optional?: boolean;
}

export interface CampaignAct {
  id: string;
  label: string;
  summary: string;
  checkpoints: CampaignCheckpoint[];
}

export interface ResistanceValues {
  fire: number;
  cold: number;
  lightning: number;
  chaos: number;
}

export interface CampaignProgress {
  currentActId: string;
  completedCheckpointIds: string[];
  passiveRewardIds: string[];
  resistancePenalty: number;
  resistances: ResistanceValues;
}

export interface MapRecord {
  id: string;
  name: string;
  tier: number;
  status: MapStatus;
  completedAt?: number;
  notes: string;
}

export interface BossRecord {
  id: string;
  name: string;
  category: BossCategory;
  defeated: boolean;
  attempts: number;
  defeatedAt?: number;
  notes: string;
}

export interface EndgameProgress {
  atlasPoints: number;
  maps: MapRecord[];
  bosses: BossRecord[];
  notes: string;
}

export interface GearEntry {
  id: string;
  slot: GearSlot;
  itemName: string;
  baseType: string;
  mods: string[];
  notes: string;
}

export interface SkillGroup {
  id: string;
  activeSkill: string;
  supports: string[];
  notes: string;
}

export interface PassiveMilestone {
  id: string;
  level: number;
  title: string;
  completed: boolean;
  notes: string;
}

export interface CharacterBuild {
  name: string;
  notes: string;
  gear: GearEntry[];
  skillGroups: SkillGroup[];
  passiveMilestones: PassiveMilestone[];
}

export interface TrackedCharacter {
  id: string;
  name: string;
  className: string;
  ascendancy: string;
  league: string;
  mode: CharacterMode;
  level: number;
  notes: string;
  source: 'manual' | 'ggg' | 'sample';
  gggCharacterId?: string;
  createdAt: number;
  updatedAt: number;
  campaign: CampaignProgress;
  endgame: EndgameProgress;
  currentBuild: CharacterBuild;
  plannedBuild: CharacterBuild;
}

export interface TrackerGoal {
  id: string;
  characterId: string | null;
  title: string;
  details: string;
  priority: GoalPriority;
  status: GoalStatus;
  order: number;
  createdAt: number;
  dueAt?: number;
}

export interface PlaySession {
  id: string;
  characterId: string;
  startedAt: number;
  endedAt?: number;
  notes: string;
}

export type ActivityKind =
  | 'character-created' | 'checkpoint-completed' | 'goal-completed'
  | 'session-ended' | 'build-updated' | 'map-completed' | 'boss-defeated' | 'note';

export interface ActivityEvent {
  id: string;
  characterId: string | null;
  kind: ActivityKind;
  label: string;
  occurredAt: number;
}

export interface TrackerSettings {
  theme: ThemeMode;
  accent: AccentName;
  compactMode: boolean;
}

export interface TrackerStateV1 {
  schemaVersion: typeof TRACKER_SCHEMA_VERSION;
  updatedAt: number;
  activeCharacterId: string | null;
  activeSessionId: string | null;
  characters: TrackedCharacter[];
  goals: TrackerGoal[];
  sessions: PlaySession[];
  activity: ActivityEvent[];
  settings: TrackerSettings;
}

export interface TrackerBackupV1 {
  format: 'poe2-tracker-backup';
  schemaVersion: typeof TRACKER_SCHEMA_VERSION;
  exportedAt: number;
  state: TrackerStateV1;
}

export interface CharacterInput {
  name: string;
  className: string;
  ascendancy: string;
  league: string;
  mode: CharacterMode;
  level: number;
  notes: string;
}

export interface GoalInput {
  characterId: string | null;
  title: string;
  details: string;
  priority: GoalPriority;
  dueAt?: number;
}

export interface GggCharacterImport {
  characterId: string;
  name: string;
  className: string;
  league: string;
  level: number;
}
