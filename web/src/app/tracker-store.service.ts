import { Injectable, computed, signal } from '@angular/core';
import type { ActivityEvent, CampaignProgress, CharacterBuild, CharacterInput, EndgameProgress, GggCharacterImport, GoalInput, PlaySession, TrackerSettings, TrackerStateV1, TrackedCharacter } from './tracker-models';
import { TRACKER_SCHEMA_VERSION } from './tracker-models';
import type { BuildPhase, GoalPatch, GggCharacterImportResult, ImportResult, TrackerStoreApi } from './tracker-store.contract';
import { createTrackerSeed } from './tracker-seed';

const STORAGE_KEY = 'poe2tracker.state.v1';
const MAX_SESSIONS = 500;
const MAX_ACTIVITY = 300;
const MAX_DURATION = 24 * 60 * 60 * 1000;
const MAX_LIST = 5000;

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isUnknownArray = (value: unknown): value is unknown[] => Array.isArray(value);
const str = (x: unknown): x is string => typeof x === 'string';
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const oneOf = <T extends string>(x: unknown, values: readonly T[]): x is T => typeof x === 'string' && values.some(value => value === x);
const modes = ['standard', 'hardcore', 'ssf', 'hardcore-ssf', 'custom'] as const;
const accents = ['ember', 'gold', 'crimson', 'verdant', 'arcane'] as const;
const kinds = ['character-created', 'checkpoint-completed', 'goal-completed', 'session-ended', 'build-updated', 'map-completed', 'boss-defeated', 'note'] as const;
const slots = ['weapon','offhand','helmet','body-armour','gloves','boots','belt','amulet','ring-1','ring-2'] as const;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const uid = (): string => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const boundedText = (x: unknown, max = 2000): x is string => str(x) && x.length <= max;

function validateState(value: unknown): TrackerStateV1 {
  if (!isObject(value)) throw new Error('Invalid tracker state envelope.');
  const characters = value['characters'];
  const goals = value['goals'];
  const sessions = value['sessions'];
  const activity = value['activity'];
  const settings = value['settings'];
  if (value['schemaVersion'] !== TRACKER_SCHEMA_VERSION || !finite(value['updatedAt']) || !isUnknownArray(characters) || characters.length > MAX_LIST || !isUnknownArray(goals) || goals.length > MAX_LIST || !isUnknownArray(sessions) || sessions.length > MAX_LIST || !isUnknownArray(activity) || activity.length > MAX_LIST || !isObject(settings)) throw new Error('Invalid tracker state envelope.');
  const s = value as unknown as TrackerStateV1;
  const ids = new Set<string>();
  const gggCharacterIds = new Set<string>();
  const requireId = (x: unknown): string => { if (!isObject(x)) throw new Error('Invalid or duplicate record id.'); const id = x['id']; if (!str(id) || !id || ids.has(id)) throw new Error('Invalid or duplicate record id.'); ids.add(id); return id; };
  for (const c of s.characters) {
    requireId(c);
    if (!boundedText(c.name, 120) || !boundedText(c.className, 100) || !boundedText(c.ascendancy, 120) || !boundedText(c.league, 120) || !oneOf(c.mode, modes) || !finite(c.level) || c.level < 1 || c.level > 100 || !boundedText(c.notes) || !oneOf(c.source, ['manual','ggg','sample'] as const) || !finite(c.createdAt) || !finite(c.updatedAt) || !isObject(c.campaign) || !Array.isArray(c.campaign.completedCheckpointIds) || !Array.isArray(c.campaign.passiveRewardIds) || !finite(c.campaign.resistancePenalty) || !isObject(c.campaign.resistances) || !isObject(c.endgame) || !finite(c.endgame.atlasPoints) || !Array.isArray(c.endgame.maps) || !Array.isArray(c.endgame.bosses) || !boundedText(c.endgame.notes) || !validBuild(c.currentBuild) || !validBuild(c.plannedBuild)) throw new Error('Invalid character data.');
    if (c.gggCharacterId !== undefined) {
      if (c.source !== 'ggg' || !boundedText(c.gggCharacterId, 200) || !c.gggCharacterId || c.gggCharacterId.trim() !== c.gggCharacterId || gggCharacterIds.has(c.gggCharacterId)) throw new Error('Invalid or duplicate GGG character ID.');
      gggCharacterIds.add(c.gggCharacterId);
    }
    for (const n of Object.values(c.campaign.resistances)) if (!finite(n)) throw new Error('Invalid resistance data.');
    for (const m of c.endgame.maps) { requireId(m); if (!boundedText(m.name,120) || !finite(m.tier) || m.tier < 0 || m.tier > 20 || !oneOf(m.status,['planned','completed','failed'] as const) || !boundedText(m.notes) || (m.completedAt !== undefined && !finite(m.completedAt))) throw new Error('Invalid map data.'); }
    for (const b of c.endgame.bosses) { requireId(b); if (!boundedText(b.name,120) || !oneOf(b.category,['campaign','map','pinnacle'] as const) || typeof b.defeated !== 'boolean' || !finite(b.attempts) || b.attempts < 0 || b.attempts > 10000 || (b.defeatedAt !== undefined && !finite(b.defeatedAt)) || !boundedText(b.notes)) throw new Error('Invalid boss data.'); }
  }
  const characterIds = new Set(s.characters.map(c => c.id));
  if (s.activeCharacterId !== null && !characterIds.has(s.activeCharacterId)) throw new Error('Invalid active character.');
  for (const g of s.goals) { requireId(g); if (g.characterId !== null && !characterIds.has(g.characterId) || !boundedText(g.title,200) || !boundedText(g.details) || !oneOf(g.priority,['low','normal','high'] as const) || !oneOf(g.status,['open','done'] as const) || !finite(g.order) || !finite(g.createdAt) || g.order < -MAX_LIST || g.order > MAX_LIST || (g.dueAt !== undefined && !finite(g.dueAt))) throw new Error('Invalid goal data.'); }
  for (const session of s.sessions) { requireId(session); if (!characterIds.has(session.characterId) || !finite(session.startedAt) || !boundedText(session.notes) || (session.endedAt !== undefined && (!finite(session.endedAt) || session.endedAt < session.startedAt || session.endedAt - session.startedAt > MAX_DURATION))) throw new Error('Invalid session data.'); }
  if (s.sessions.length > MAX_SESSIONS) s.sessions = s.sessions.slice(-MAX_SESSIONS);
  if (s.activeSessionId !== null && !s.sessions.some(x => x.id === s.activeSessionId && x.endedAt === undefined)) throw new Error('Invalid active session.');
  for (const e of s.activity) { requireId(e); if ((e.characterId !== null && !characterIds.has(e.characterId)) || !oneOf(e.kind,kinds) || !boundedText(e.label,300) || !finite(e.occurredAt)) throw new Error('Invalid activity data.'); }
  if (s.activity.length > MAX_ACTIVITY) s.activity = s.activity.slice(-MAX_ACTIVITY);
  if (!oneOf(s.settings.theme,['dark','light'] as const) || !oneOf(s.settings.accent,accents) || typeof s.settings.compactMode !== 'boolean') throw new Error('Invalid settings.');
  return s;
}
function validBuild(value: unknown): value is CharacterBuild {
  if (!isObject(value)) return false;
  const name = value['name'];
  const notes = value['notes'];
  const gear = value['gear'];
  const skillGroups = value['skillGroups'];
  const milestones = value['passiveMilestones'];
  if (!boundedText(name, 120) || !boundedText(notes) || !isUnknownArray(gear) || !isUnknownArray(skillGroups) || !isUnknownArray(milestones)) return false;
  for (const item of gear) {
    if (!isObject(item)) return false;
    const id = item['id'];
    const mods = item['mods'];
    if (!str(id) || !id || !oneOf(item['slot'], slots) || !boundedText(item['itemName'], 160) || !boundedText(item['baseType'], 160) || !isUnknownArray(mods) || !mods.every(mod => boundedText(mod, 300)) || !boundedText(item['notes'])) return false;
  }
  for (const group of skillGroups) {
    if (!isObject(group)) return false;
    const id = group['id'];
    const supports = group['supports'];
    if (!str(id) || !id || !boundedText(group['activeSkill'], 160) || !isUnknownArray(supports) || !supports.every(support => boundedText(support, 160)) || !boundedText(group['notes'])) return false;
  }
  for (const milestone of milestones) {
    if (!isObject(milestone)) return false;
    const level = milestone['level'];
    if (!str(milestone['id']) || !milestone['id'] || !finite(level) || level < 1 || level > 100 || !boundedText(milestone['title'], 160) || typeof milestone['completed'] !== 'boolean' || !boundedText(milestone['notes'])) return false;
  }
  return true;
}

@Injectable({ providedIn: 'root' })
export class TrackerStoreService implements TrackerStoreApi {
  private readonly stateSignal = signal<TrackerStateV1>(createTrackerSeed());
  readonly state = this.stateSignal.asReadonly();
  readonly characters = computed(() => this.state().characters);
  readonly activeCharacter = computed(() => this.characters().find(c => c.id === this.state().activeCharacterId) ?? null);
  readonly goals = computed(() => [...this.state().goals].sort((a,b) => a.order - b.order));
  readonly sessions = computed(() => this.state().sessions);
  readonly activeSession = computed(() => this.sessions().find(s => s.id === this.state().activeSessionId) ?? null);
  readonly activity = computed(() => this.state().activity);
  readonly settings = computed(() => this.state().settings);
  readonly storageError = signal<string | null>(null);

  constructor() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw !== null) {
        try {
          const envelope: unknown = JSON.parse(raw);
          if (!isObject(envelope) || envelope['format'] !== 'poe2-tracker-state' || envelope['schemaVersion'] !== TRACKER_SCHEMA_VERSION) throw new Error('Unsupported stored tracker data.');
          this.stateSignal.set(validateState(envelope['state']));
        } catch (e) { this.storageError.set(`Stored tracker data was preserved but could not be loaded: ${this.message(e)}`); }
      } else this.persist(this.stateSignal());
    } catch (e) { this.storageError.set(`Browser storage is unavailable: ${this.message(e)}`); }
  }
  private message(e: unknown): string { return e instanceof Error ? e.message : 'Storage operation failed.'; }
  private persist(next: TrackerStateV1): boolean {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ format: 'poe2-tracker-state', schemaVersion: TRACKER_SCHEMA_VERSION, state: next })); this.storageError.set(null); return true; }
    catch (e) { this.storageError.set(`Could not save tracker data: ${this.message(e)}`); return false; }
  }
  private commit(change: (draft: TrackerStateV1) => void): boolean {
    const draft = clone(this.stateSignal()); change(draft); draft.updatedAt = Date.now();
    const valid = validateState(draft);
    if (!this.persist(valid)) return false;
    this.stateSignal.set(valid);
    return true;
  }
  private character(id: string): TrackedCharacter | undefined { return this.state().characters.find(c => c.id === id); }
  private activityEvent(characterId: string | null, kind: ActivityEvent['kind'], label: string): ActivityEvent { return { id: uid(), characterId, kind, label: label.slice(0,300), occurredAt: Date.now() }; }
  importGggCharacter(input: GggCharacterImport): GggCharacterImportResult {
    try {
      if (!isObject(input) || !boundedText(input.characterId, 200) || !input.characterId.trim() || input.characterId.trim() !== input.characterId || !boundedText(input.name, 120) || !input.name.trim() || !boundedText(input.className, 100) || !input.className.trim() || !boundedText(input.league, 120) || !finite(input.level) || !Number.isInteger(input.level) || input.level < 1 || input.level > 100) throw new Error('Invalid GGG character data.');
      const name = input.name.trim();
      const className = input.className.trim();
      const league = input.league.trim();
      const existing = this.state().characters.find(c => c.gggCharacterId === input.characterId);
      const id = existing?.id ?? uid();
      const now = Date.now();
      const result = this.commit(s => {
        const current = s.characters.find(c => c.gggCharacterId === input.characterId);
        if (current) Object.assign(current, { name, className, league, level: input.level, source: 'ggg' as const, gggCharacterId: input.characterId, updatedAt: now });
        else s.characters.push({ id, name, className, ascendancy: '', league, mode: 'custom', level: input.level, notes: '', source: 'ggg', gggCharacterId: input.characterId, createdAt: now, updatedAt: now, campaign: { currentActId:'act-1',completedCheckpointIds:[],passiveRewardIds:[],resistancePenalty:0,resistances:{fire:0,cold:0,lightning:0,chaos:0} }, endgame:{atlasPoints:0,maps:[],bosses:[],notes:''}, currentBuild:{name:'Current build',notes:'',gear:[],skillGroups:[],passiveMilestones:[]}, plannedBuild:{name:'Planned build',notes:'',gear:[],skillGroups:[],passiveMilestones:[]} });
      });
      if (!result) return { ok: false, error: this.storageError() ?? 'Could not save imported character.' };
      return { ok: true, disposition: existing ? 'updated' : 'created', id };
    } catch (e) { return { ok: false, error: this.message(e) }; }
  }
  createCharacter(input: CharacterInput): string {
    const id = uid(), now = Date.now();
    const c: TrackedCharacter = { ...input, id, source: 'manual', createdAt: now, updatedAt: now, campaign: { currentActId:'act-1',completedCheckpointIds:[],passiveRewardIds:[],resistancePenalty:0,resistances:{fire:0,cold:0,lightning:0,chaos:0} }, endgame:{atlasPoints:0,maps:[],bosses:[],notes:''}, currentBuild:{name:'Current build',notes:'',gear:[],skillGroups:[],passiveMilestones:[]}, plannedBuild:{name:'Planned build',notes:'',gear:[],skillGroups:[],passiveMilestones:[]} };
    this.commit(s => { s.characters.push(c); s.activeCharacterId = id; s.activity.push(this.activityEvent(id,'character-created',`Created ${c.name}`)); }); return id;
  }
  updateCharacter(id: string, input: CharacterInput): void { this.commit(s => { const c=s.characters.find(x=>x.id===id); if(c){Object.assign(c,input,{updatedAt:Date.now()});} }); }
  deleteCharacter(id: string): void { this.commit(s => { s.characters=s.characters.filter(c=>c.id!==id); s.goals=s.goals.filter(g=>g.characterId!==id); s.sessions=s.sessions.filter(x=>x.characterId!==id); s.activity=s.activity.filter(x=>x.characterId!==id); if(s.activeCharacterId===id)s.activeCharacterId=s.characters[0]?.id??null; if(s.activeSessionId && !s.sessions.some(x=>x.id===s.activeSessionId))s.activeSessionId=null; }); }
  selectCharacter(id: string): void { if(this.character(id))this.commit(s=>{s.activeCharacterId=id;}); }
  setCampaign(characterId: string, campaign: CampaignProgress): void { this.commit(s=>{const c=s.characters.find(x=>x.id===characterId);if(c){c.campaign=clone(campaign);c.updatedAt=Date.now();}}); }
  setEndgame(characterId: string, endgame: EndgameProgress): void { this.commit(s=>{const c=s.characters.find(x=>x.id===characterId);if(c){c.endgame=clone(endgame);c.updatedAt=Date.now();}}); }
  setBuild(characterId: string, phase: BuildPhase, build: CharacterBuild): void { this.commit(s=>{const c=s.characters.find(x=>x.id===characterId);if(c){c[phase==='current'?'currentBuild':'plannedBuild']=clone(build);c.updatedAt=Date.now();s.activity.push(this.activityEvent(characterId,'build-updated',`${c.name} build updated`));}}); }
  createGoal(input: GoalInput): string { const id=uid();this.commit(s=>{s.goals.push({...input,id,status:'open',order:s.goals.length,createdAt:Date.now()});});return id; }
  updateGoal(id: string, patch: GoalPatch): void { this.commit(s=>{const g=s.goals.find(x=>x.id===id);if(g)Object.assign(g,patch);}); }
  toggleGoal(id: string): void { this.commit(s=>{const g=s.goals.find(x=>x.id===id);if(g){g.status=g.status==='open'?'done':'open';if(g.status==='done')s.activity.push(this.activityEvent(g.characterId,'goal-completed',`Completed ${g.title}`));}}); }
  deleteGoal(id: string): void { this.commit(s=>{s.goals=s.goals.filter(g=>g.id!==id);}); }
  reorderGoals(ids: string[]): void { this.commit(s=>{const current=new Set(s.goals.map(g=>g.id));if(ids.length!==current.size||new Set(ids).size!==ids.length||ids.some(id=>!current.has(id)))return;ids.forEach((id,i)=>{const g=s.goals.find(x=>x.id===id)!;g.order=i;});}); }
  startSession(characterId: string): void { if(!this.character(characterId))return;this.commit(s=>{if(s.activeSessionId){const old=s.sessions.find(x=>x.id===s.activeSessionId);if(old){old.endedAt=Date.now();old.notes='';}}const session:PlaySession={id:uid(),characterId,startedAt:Date.now(),notes:''};s.sessions.push(session);s.sessions=s.sessions.slice(-MAX_SESSIONS);s.activeSessionId=session.id;}); }
  stopSession(notes=''): void { this.commit(s=>{const session=s.sessions.find(x=>x.id===s.activeSessionId);if(!session)return;session.endedAt=Math.min(Date.now(),session.startedAt+MAX_DURATION);session.notes=notes.slice(0,2000);s.activeSessionId=null;s.activity.push(this.activityEvent(session.characterId,'session-ended','Play session ended'));}); }
  updateSettings(patch: Partial<TrackerSettings>): void { this.commit(s=>{s.settings={...s.settings,...patch};}); }
  addActivity(event: Omit<ActivityEvent,'id'|'occurredAt'>): void { this.commit(s=>{s.activity.push({...event,id:uid(),occurredAt:Date.now()});s.activity=s.activity.slice(-MAX_ACTIVITY);}); }
  exportJson(): string { const state=clone(this.state()); return JSON.stringify({format:'poe2-tracker-backup',schemaVersion:TRACKER_SCHEMA_VERSION,exportedAt:Date.now(),state},null,2); }
  importJson(json: string): ImportResult {
    try { const raw: unknown=JSON.parse(json);if(!isObject(raw)||raw['format']!=='poe2-tracker-backup'||raw['schemaVersion']!==TRACKER_SCHEMA_VERSION)throw new Error('Unsupported backup format or schema version.');const state=validateState(raw['state']);if(!this.persist(state))return {ok:false,error:this.storageError()??'Could not save imported data.'};this.stateSignal.set(state);return {ok:true}; }
    catch(e){return {ok:false,error:this.message(e)};}
  }
  reset(): void { const fresh=createTrackerSeed();if(this.persist(fresh))this.stateSignal.set(fresh); }
}
