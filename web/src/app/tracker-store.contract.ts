import type { Signal } from '@angular/core';
import type {
  ActivityEvent,
  CampaignProgress,
  CharacterBuild,
  CharacterInput,
  EndgameProgress,
  GoalInput,
  GggCharacterImport,
  PlaySession,
  TrackerGoal,
  TrackerSettings,
  TrackerStateV1,
  TrackedCharacter,
} from './tracker-models';

export type BuildPhase = 'current' | 'planned';
export type GoalPatch = Partial<Pick<TrackerGoal, 'title' | 'details' | 'priority' | 'status' | 'dueAt'>>;

export type ImportResult =
  | { ok: true }
  | { ok: false; error: string };

export type GggCharacterImportResult =
  | { ok: true; disposition: 'created' | 'updated'; id: string }
  | { ok: false; error: string };

export interface TrackerStoreApi {
  readonly state: Signal<TrackerStateV1>;
  readonly characters: Signal<TrackedCharacter[]>;
  readonly activeCharacter: Signal<TrackedCharacter | null>;
  readonly goals: Signal<TrackerGoal[]>;
  readonly sessions: Signal<PlaySession[]>;
  readonly activeSession: Signal<PlaySession | null>;
  readonly activity: Signal<ActivityEvent[]>;
  readonly settings: Signal<TrackerSettings>;
  readonly storageError: Signal<string | null>;

  createCharacter(input: CharacterInput): string;
  importGggCharacter(input: GggCharacterImport): GggCharacterImportResult;
  updateCharacter(id: string, input: CharacterInput): void;
  deleteCharacter(id: string): void;
  selectCharacter(id: string): void;
  setCampaign(characterId: string, campaign: CampaignProgress): void;
  setEndgame(characterId: string, endgame: EndgameProgress): void;
  setBuild(characterId: string, phase: BuildPhase, build: CharacterBuild): void;
  createGoal(input: GoalInput): string;
  updateGoal(id: string, patch: GoalPatch): void;
  toggleGoal(id: string): void;
  deleteGoal(id: string): void;
  reorderGoals(ids: string[]): void;
  startSession(characterId: string): void;
  stopSession(notes?: string): void;
  updateSettings(patch: Partial<TrackerSettings>): void;
  addActivity(event: Omit<ActivityEvent, 'id' | 'occurredAt'>): void;
  exportJson(): string;
  importJson(json: string): ImportResult;
  reset(): void;
}
