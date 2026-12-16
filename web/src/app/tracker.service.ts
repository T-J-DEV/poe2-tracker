import { Injectable, signal, computed } from '@angular/core';
import { Character, CharacterResponse, Snapshot, Status, UpdateStatus } from './models';

const SELECT_KEY = 'poe2tr.sel';

@Injectable({ providedIn: 'root' })
export class TrackerService {
  readonly status = signal<Status | null>(null);
  readonly character = signal<Character | null>(null);
  readonly history = signal<Snapshot[]>([]);
  readonly cachedAt = signal<number | null>(null);
  readonly selected = signal<string | null>(localStorage.getItem(SELECT_KEY));
  readonly loading = signal(false);
  readonly pane = signal('overview');
  readonly authUrl = signal<string | null>(null);
  readonly authNote = signal('');
  readonly updateStatus = signal<UpdateStatus | null>(null);
  readonly error = signal<string | null>(null);

  readonly characters = computed(() => this.status()?.characters ?? []);
  readonly connected = computed(() => !!this.status()?.connected);
  readonly rateLimitWait = computed(() => this.status()?.rate_limit_wait ?? 0);
  private loadId = 0;
  private authTimer: ReturnType<typeof setInterval> | null = null;

  private clearCharacter(): void {
    this.character.set(null);
    this.history.set([]);
    this.cachedAt.set(null);
  }

  async checkForUpdates(force = false): Promise<void> {
    try {
      const status = await this.get<UpdateStatus>('/api/updates' + (force ? '?force=1' : ''));
      this.updateStatus.set(status);
    } catch {
      this.updateStatus.set({ state: 'unknown', behind_by: 0, checked_at: Math.floor(Date.now() / 1000), url: 'https://github.com/T-J-DEV/poe2-tracker/commits/main' });
    }
  }
  readonly leaguesNotice = computed<string | null>(() => {
    const s = this.status();
    if (!s) return null;
    if (s.scope_required) return 'This app\'s GGG client is not registered for the account:leagues scope, so account leagues cannot be loaded. Character data is unaffected.';
    if (s.leagues_error) return s.leagues_error === 'http_404'
      ? 'GGG did not return the PoE2 account-leagues endpoint. Character data is still available.'
      : 'Account leagues are temporarily unavailable. Character data is still available.';
    return null;
  });

  async load(force = false): Promise<void> {
    const id = ++this.loadId;
    this.loading.set(true);
    this.error.set(null);
    try {
      const s = await this.get<Status>('/api/status' + (force ? '?force=1' : ''));
      if (id !== this.loadId) return;
      this.status.set(s);
      const list = s.characters ?? [];
      if (!s.connected || !list.length) {
        this.clearCharacter();
        return;
      }
      let sel = this.selected();
      if (!list.some(c => c.name === sel)) { sel = list[0].name; this.select(sel); }
      const name = sel!;
      const [d, h] = await Promise.all([
        this.get<CharacterResponse>('/api/character?name=' + encodeURIComponent(name) + (force ? '&force=1' : '')),
        this.get<{ history: Snapshot[] }>('/api/history?name=' + encodeURIComponent(name)),
      ]);
      if (id !== this.loadId) return;
      this.character.set(d.character ?? null);
      this.history.set(h.history ?? []);
      this.cachedAt.set(d.cached_at ?? null);
      if (d.error) this.error.set(d.error);
    } catch (e) {
      if (id === this.loadId) this.error.set(e instanceof Error ? e.message : 'Request failed');
    } finally {
      if (id === this.loadId) this.loading.set(false);
    }
  }

  select(name: string): void {
    if (this.selected() !== name) this.clearCharacter();
    this.selected.set(name);
    localStorage.setItem(SELECT_KEY, name);
  }

  async authorize(): Promise<void> {
    if (!confirm('Authorization notice\n\nGGG cannot verify the authenticity of this public local app. Continue only if you trust it.\n\nThis app requests account:profile and account:characters read scopes. It does not change game data.')) return;
    if (this.authTimer) clearInterval(this.authTimer);
    this.authTimer = null;
    try {
      const previous = await this.get<{ linked_at: number }>('/auth/state');
      const r = await this.get<{ url: string }>('/auth/start');
      this.authUrl.set(r.url);
      const w = window.open(r.url, '_blank');
      this.authNote.set(w
        ? 'Authorization opened in a new tab. Approve it there, then return here.'
        : 'Popup was blocked. Use Open GGG or Copy link below.');
      const started = Date.now();
      const timer = setInterval(async () => {
        try {
          const s = await this.get<{ connected: boolean; pending: boolean; linked_at: number }>('/auth/state');
          if (this.authTimer !== timer) return;
          if (!s.pending && s.connected && s.linked_at > previous.linked_at) {
            clearInterval(timer);
            this.authTimer = null;
            this.authUrl.set(null);
            this.authNote.set('Account linked.');
            await this.load();
          } else if (!s.pending || Date.now() - started > 180000) {
            clearInterval(timer);
            this.authTimer = null;
            this.authNote.set(s.pending
              ? 'Authorization is still pending. Use the link above or try again.'
              : 'Authorization ended without linking. Try again if needed.');
          }
        } catch {
          if (this.authTimer === timer && Date.now() - started > 180000) {
            clearInterval(timer);
            this.authTimer = null;
            this.authNote.set('Could not confirm authorization. Check the server and try again.');
          }
        }
      }, 3000);
      this.authTimer = timer;
    } catch {
      this.authNote.set('Could not start authorization. Check the server and try again.');
    }
  }

  private async get<T>(path: string): Promise<T> {
    const r = await fetch(path, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status} from ${path}`);
    return r.json() as Promise<T>;
  }
}