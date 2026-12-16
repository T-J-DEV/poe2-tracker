export const XP_TABLE = [0,0,525,1760,3781,7184,12186,19324,29377,43181,61693,85990,117506,157384,207736,269997,346462,439268,551295,685171,843709,1030734,1249629,1504995,1800847,2142652,2535122,2984677,3496798,4080655,4742836,5490247,6334393,7283446,8348398,9541110,10874351,12361842,14018289,15859432,17905634,20171471,22679999,25456123,28517857,31897771,35621447,39721017,44225461,49176560,54607467,60565335,67094245,74247659,82075627,90631041,99984974,110197515,121340161,133497202,146749362,161191120,176922628,194049893,212684946,232956711,255001620,278952403,304972236,333233648,363906163,397194041,433312945,472476370,514937180,560961898,610815862,664824416,723298169,786612664,855129128,929261318,1009443795,1096169525,1189918242,1291270350,1400795257,1519130326,1646943474,1784977296,1934009687,2094900291,2268549086,2455921256,2658074992,2876116901,3111280300,3364828162,3638186694,3932818530,4250334444];

export const SLOT: Record<string, string> = {
  Weapon: 'Main hand', Weapon2: 'Weapon set 2 · main hand', Offhand: 'Off hand',
  Offhand2: 'Weapon set 2 · off hand', BodyArmour: 'Body armour', Helm: 'Helmet',
  Gloves: 'Gloves', Boots: 'Boots', Amulet: 'Amulet', Ring: 'Ring', Ring2: 'Ring 2',
  Belt: 'Belt', Flask: 'Flask / charm',
};

export interface NamedValue { name?: string; values?: (string | number)[][] }
export interface Mod { description?: string }
export interface Item {
  inventoryId?: string; name?: string; baseType?: string; typeLine?: string;
  rarity?: string; ilvl?: number; identified?: boolean; corrupted?: boolean; icon?: string;
  properties?: NamedValue[]; requirements?: NamedValue[]; additionalProperties?: NamedValue[];
  explicitMods?: Mod[]; implicitMods?: Mod[]; descrText?: string;
}
export interface SocketedGem { baseType?: string; name?: string; support?: boolean }
export interface SkillPage { skillName?: string; stats?: (string | NamedValue)[]; properties?: NamedValue[] }
export interface Skill {
  name?: string; baseType?: string; typeLine?: string; icon?: string;
  socketedItems?: SocketedGem[]; gemTabs?: { pages?: SkillPage[] }[];
}
export interface Passives {
  hashes?: string[]; specialisations?: Record<string, unknown[]>;
  skill_overrides?: Record<string, { name?: string; id?: string }>;
  quest_stats?: unknown[]; jewel_data?: Record<string, unknown>;
}
export interface Character {
  id?: string; name?: string; class?: string; level?: number; experience?: number;
  league?: string; realm?: string; metadata?: { version?: string };
  equipment?: Item[]; skills?: Skill[]; passives?: Passives; jewels?: Item[];
}
export interface CharacterSummary { name: string; level?: number; class?: string; league?: string; realm?: string }
export interface Status {
  connected?: boolean; account?: string; profile?: Record<string, unknown>;
  characters?: CharacterSummary[]; error?: string; cached?: boolean; cached_at?: number;
  leagues?: unknown[]; leagues_error?: string; scope_required?: boolean; rate_limit_wait?: number;
}
export interface CharacterResponse {
  character?: Character; cached?: boolean; cached_at?: number; error?: string; rate_limit_wait?: number;
}
export interface Snapshot { ts: number; level: number; xp: number; gearCount: number; summary: Record<string, unknown> }
export type UpdateStatus =
  | { state: 'current'; behind_by: 0; checked_at: number; url: string }
  | { state: 'behind'; behind_by: number; checked_at: number; url: string }
  | { state: 'local-ahead' | 'diverged' | 'unknown'; behind_by: 0; checked_at: number; url: string };

export function fmt(n: number | null | undefined): string { return (n ?? 0).toLocaleString('en-US'); }

export function cleanGameText(value: unknown): string {
  return String(value ?? '')
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1');
}

export function xpData(level: number | undefined, xp: number): { pct: number; left: number; start: number; end: number } {
  const l = Math.max(1, Math.min(100, level || 1));
  const a = XP_TABLE[l], b = l < 100 ? XP_TABLE[l + 1] : a;
  return {
    pct: l === 100 ? 100 : Math.max(0, Math.min(100, 100 * (xp - a) / Math.max(1, b - a))),
    left: Math.max(0, b - xp), start: a, end: b,
  };
}

export function cacheAge(ts: number | null | undefined): string {
  if (!ts) return 'time unknown';
  const m = Math.max(0, Math.floor(Date.now() / 60000 - ts / 60));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} hr ago`;
}

export function tableRows(obj: Record<string, unknown>): [string, string][] {
  return Object.entries(obj || {}).map(([k, v]) =>
    [k, typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')]);
}