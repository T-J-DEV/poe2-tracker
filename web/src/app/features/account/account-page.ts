import { Component, computed, inject, signal, OnDestroy, OnInit } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatButtonModule } from '@angular/material/button';
import { TrackerService } from '../../tracker.service';
import { TrackerStoreService } from '../../tracker-store.service';
import { ItemCardComponent } from '../../item-card';
import { SparkComponent } from '../../spark';
import { Skill, cleanGameText, fmt, tableRows, xpData, cacheAge } from '../../models';
import type { GggCharacterImport } from '../../tracker-models';

@Component({
  selector: 'app-account-page',
  imports: [ItemCardComponent, SparkComponent, JsonPipe,
    MatCardModule, MatChipsModule, MatIconModule,
    MatProgressBarModule, MatTabsModule, MatButtonModule],
  template: `
    <div class="shell">
      <header class="mast" aria-label="Character tracker">
        <div class="mast-brand">
          <div class="brand">PoE2 <em>Character Tracker</em></div>
          <div class="eyebrow">Path of Exile II · Read-only character data</div>
        </div>
        <div class="mast-controls">
          <div class="mast-status" aria-label="Account and update status">
            @if (svc.status()?.account) { <mat-chip>{{ svc.status()?.account }}</mat-chip> }
            @if (updated()) { <mat-chip>{{ updated() }}</mat-chip> }
            @if (svc.updateStatus(); as release) {
              <a class="update-status" [class.update-available]="release.state === 'behind'" [href]="release.url" target="_blank" rel="noopener noreferrer" [attr.title]="'Checked ' + cacheAge(release.checked_at)">
                @switch (release.state) {
                  @case ('behind') { <mat-icon>system_update_alt</mat-icon>{{ release.behind_by }} {{ release.behind_by === 1 ? 'commit' : 'commits' }} behind }
                  @case ('current') { <mat-icon>check_circle</mat-icon>Up to date }
                  @case ('local-ahead') { <mat-icon>call_made</mat-icon>Local commits ahead }
                  @case ('diverged') { <mat-icon>sync_problem</mat-icon>History differs }
                  @default { <mat-icon>help_outline</mat-icon>Update check unavailable }
                }
              </a>
            } @else {
              <button mat-stroked-button type="button" (click)="svc.checkForUpdates(true)">Check updates</button>
            }
          </div>
          @if (svc.connected()) {
            <div class="mast-actions">
              <button mat-stroked-button type="button" (click)="updateNow()" [disabled]="svc.loading() || importing()">
                <mat-icon>refresh</mat-icon>Update
              </button>
              <button mat-stroked-button type="button" (click)="syncGggCharacter()" [disabled]="svc.loading() || importing() || !importInput()">
                <mat-icon>{{ alreadyImported() ? 'sync' : 'person_add' }}</mat-icon>
                {{ importing() ? 'Refreshing…' : alreadyImported() ? 'Sync to tracker' : 'Add to tracker' }}
              </button>
              <button mat-stroked-button type="button" (click)="svc.authorize()" [disabled]="importing()">
                <mat-icon>link</mat-icon>Re-link
              </button>
            </div>
          }
        </div>
      </header>

      @if (importNotice()) {
        <div class="notice" role="status" aria-live="polite">{{ importNotice() }}</div>
      }

      @if (svc.authUrl()) {
        <section class="notice auth-fallback" aria-live="polite">
          <div>
            <strong>GGG authorization link</strong>
            <div class="sub">{{ svc.authNote() }}</div>
          </div>
          <input type="text" readonly aria-label="GGG authorization URL" [value]="svc.authUrl()" />
          <a mat-stroked-button [href]="svc.authUrl()" target="_blank" rel="noopener noreferrer">Open GGG</a>
          <button mat-button type="button" (click)="copyAuth()">Copy link</button>
        </section>
      }

      @if (!svc.authUrl() && svc.authNote()) {
        <div class="notice" role="status">{{ svc.authNote() }}</div>
      }

      @if (!svc.status() && svc.error()) {
        <div class="notice" role="alert">Unable to load account status ({{ svc.error() }}). Reload the page to retry.</div>
      }

      @if (svc.status() && !svc.connected()) {
        <mat-card class="connect">
          <div class="brand">Connect your account</div>
          <p class="sub">Link your GGG account to read your character archive.</p>
          <div class="notice">This product isn't affiliated with or endorsed by Grinding Gear Games in any way.</div>
          <button mat-raised-button (click)="svc.authorize()" [disabled]="svc.loading()">
            <mat-icon>key</mat-icon>Connect account
          </button>
          <div class="sub">{{ svc.error() }}</div>
        </mat-card>
      }

      @if (svc.connected()) {
        <div class="dashboard">
          <section class="roster-section" aria-label="Character roster">
            <div class="roster">
            @for (c of svc.characters(); track c.name) {
              <button mat-stroked-button type="button" [attr.aria-pressed]="c.name === svc.selected()"
                      [disabled]="importing()" (click)="pick(c.name)">
                <strong>{{ c.name }}</strong>
                <small>Lv {{ c.level }} {{ c.class }} · {{ c.league }}</small>
              </button>
            } @empty {
              <div class="notice">{{ svc.status()?.error === 'http_429'
                ? 'GGG is rate-limiting requests right now. Wait a bit, then press Update.'
                : 'Character list is temporarily unavailable.' }}</div>
            }
            </div>
          </section>

          @if (svc.rateLimitWait()) {
            <div class="freshness" role="status">GGG rate limit reached. Requests are paused; retry in {{ fmt(svc.rateLimitWait()) }} seconds.</div>
          }
          @if (svc.error()) {
            <div class="notice" role="alert">Character data could not be refreshed ({{ svc.error() }}). Press Update to retry.</div>
          }

          @if (ch()) {
            <mat-card class="hero" aria-label="Selected character summary">
              <section class="levelbox" aria-label="Character identity">
                <div class="level">{{ ch()!.level ?? '—' }}</div>
                <div>
                  <div class="class">{{ ch()!.class ?? '—' }}</div>
                  <div class="league">{{ leagueLine() }}</div>
                </div>
              </section>
              <section class="xpbox" aria-label="Experience progress">
                <div class="eyebrow">Experience</div>
                <div class="xphead">
                  <span class="xptotal">{{ fmt(ch()!.experience ?? 0) }} XP</span>
                  <span class="sub">{{ (ch()!.level ?? 0) >= 100 ? 'Maximum level' : fmt(xp().left) + ' to next level' }}</span>
                </div>
                <mat-progress-bar [value]="xp().pct" aria-label="Experience progress"></mat-progress-bar>
                <div class="between">
                  <span>{{ fmt((ch()!.experience ?? 0) - xp().start) }} / {{ fmt(xp().end - xp().start) }} XP in this level</span>
                  <span>{{ xp().pct.toFixed(1) }}%</span>
                </div>
              </section>
              <section class="quickstats" aria-label="Character counts">
                <div class="qstat"><b>{{ (ch()!.equipment ?? []).length }}</b><span>Equipped</span></div>
                <div class="qstat"><b>{{ (ch()!.skills ?? []).length }}</b><span>Skills</span></div>
                <div class="qstat"><b>{{ (ch()!.passives?.hashes ?? []).length }}</b><span>Passives</span></div>
                <div class="qstat"><b>{{ (ch()!.jewels ?? []).length }}</b><span>Jewels</span></div>
              </section>
            </mat-card>

            <nav mat-tab-nav-bar [tabPanel]="tabPanel" aria-label="Character sections">
              @for (t of tabs; track t.id) {
                <button mat-tab-link [active]="svc.pane() === t.id" (click)="svc.pane.set(t.id)">{{ t.label }}</button>
              }
            </nav>

            <mat-tab-nav-panel #tabPanel>
            @switch (svc.pane()) {
              @case ('overview') {
                <section class="pane active">
                  <div #layout class="cols splitlayout" [style.--split-width.%]="splitWidth()">
                    <mat-card class="panel">
                      <h2 mat-card-title>Equipment at a glance</h2>
                      <div class="equip-grid">
                        @for (it of ch()!.equipment ?? []; track $index) {
                          <app-item-card [item]="it" />
                        }
                      </div>
                    </mat-card>
                    <div #handle class="splitter" role="separator" tabindex="0" aria-orientation="vertical"
                         aria-label="Resize equipment column" aria-valuemin="0" aria-valuemax="100"
                         [attr.aria-valuenow]="splitWidth()" title="Drag or use the arrow keys to resize"
                         (keydown.arrowleft)="resize(layout, -1)" (keydown.arrowright)="resize(layout, 1)"
                         (pointerdown)="handle.setPointerCapture($event.pointerId)"
                         (pointermove)="handle.hasPointerCapture($event.pointerId) && drag(layout, $event)"></div>
                    <aside>
                      <mat-card class="panel">
                        <h2 mat-card-title>Progress</h2>
                        <app-spark [history]="svc.history()" />
                      </mat-card>
                      <mat-card class="panel">
                        <h2 mat-card-title>Character record</h2>
                        <table class="data-table">
                          @for (r of recordRows(); track r[0]) { <tr><th>{{ r[0] }}</th><td>{{ r[1] }}</td></tr> }
                        </table>
                      </mat-card>
                    </aside>
                  </div>
                </section>
              }
              @case ('equipment') {
                <section class="pane active">
                  <mat-card class="panel">
                    <h2 mat-card-title>Worn equipment</h2>
                    <p class="sub">Expand an item to see its modifiers and requirements.</p>
                    <div class="equip-grid">
                      @for (it of ch()!.equipment ?? []; track $index) {
                        <app-item-card [item]="it" />
                      }
                    </div>
                  </mat-card>
                  <mat-card class="panel">
                    <h2 mat-card-title>Socketed jewels</h2>
                    <div class="equip-grid">
                      @for (it of ch()!.jewels ?? []; track $index) {
                        <app-item-card [item]="it" />
                      } @empty { <div class="empty">No jewels returned.</div> }
                    </div>
                  </mat-card>
                </section>
              }
              @case ('skills') {
                <section class="pane active">
                  <mat-card class="panel">
                    <h2 mat-card-title>Skills &amp; support gems</h2>
                    <div class="skillgrid">
                      @for (s of ch()!.skills ?? []; track $index) {
                        <mat-card class="skill">
                          <div class="skillhead">
                            @if (s.icon) { <img class="skillicon" [src]="s.icon" alt="" loading="lazy" /> }
                            <div>
                              <div class="skillname">{{ s.name || s.baseType || s.typeLine || 'Skill' }}</div>
                              <div class="skilltype">{{ variants(s).length ? 'Variants: ' + variants(s).join(' · ') : (s.typeLine || 'Active skill') }}</div>
                            </div>
                          </div>
                          <div class="supportlist">
                            @for (g of s.socketedItems ?? []; track $index) {
                              <mat-chip class="support" [class.is-support]="g.support">{{ g.baseType || g.name || 'Socketed gem' }}{{ g.support ? ' · support' : '' }}</mat-chip>
                            } @empty { <span class="sub">No socketed gems returned</span> }
                          </div>
                          @if (skillDesc(s).length) {
                            <details class="skilldetail">
                              <summary>Skill stats &amp; properties</summary>
                              @for (d of skillDesc(s); track $index) { <div>{{ d }}</div> }
                            </details>
                          }
                        </mat-card>
                      } @empty { <div class="empty">No skills returned.</div> }
                    </div>
                  </mat-card>
                </section>
              }
              @case ('passives') {
                <section class="pane active">
                  <mat-card class="panel">
                    <h2 mat-card-title>Passive allocation</h2>
                    <div class="passive-summary">
                      @for (t of passiveTags(); track t[0]) { <mat-chip><b>{{ t[1] }}</b> {{ t[0] }}</mat-chip> }
                    </div>
                    @for (g of passiveGroups(); track g[0]) {
                      <div class="hashgroup">
                        <h3>{{ g[0] }}</h3>
                        <div class="hashgrid">
                          @for (v of g[1]; track v) { <mat-chip class="hash">{{ v }}</mat-chip> }
                          @if (!g[1].length) { <span class="sub">None</span> }
                        </div>
                      </div>
                    }
                    <div class="hashgroup">
                      <h3>Node overrides</h3>
                      <div class="hashgrid">
                        @for (o of overrideList(); track o) { <mat-chip class="hash">{{ o }}</mat-chip> }
                        @if (!overrideList().length) { <span class="sub">None</span> }
                      </div>
                    </div>
                    <div class="notice">The character API returns allocated node hashes and specialisation data, but not derived stats or full passive-node descriptions. Hashes are shown exactly as returned.</div>
                  </mat-card>
                </section>
              }
              @case ('history') {
                <section class="pane active">
                  <mat-card class="panel">
                    <h2 mat-card-title>Character progression</h2>
                    <app-spark [history]="svc.history()" />
                    <div class="sub" style="margin-top:14px">Snapshots are recorded locally when the character's XP, level, or equipped items change.</div>
                  </mat-card>
                </section>
              }
              @case ('leagues') {
                <section class="pane active">
                  <mat-card class="panel">
                    <h2 mat-card-title>Available leagues</h2>
                    @if (svc.leaguesNotice()) { <div class="notice">{{ svc.leaguesNotice() }}</div> }
                    @for (l of leagues(); track l) {
                      <div class="league-row" [class.current]="l === ch()?.league">
                        <strong>{{ l }}</strong>
                        <span>{{ l === ch()?.league ? 'Current character league' : '' }}</span>
                      </div>
                    } @empty { <div class="empty">No league data returned.</div> }
                  </mat-card>
                </section>
              }
              @case ('raw') {
                <section class="pane active">
                  <mat-card class="panel">
                    <h2 mat-card-title>Available account API fields</h2>
                    <p class="sub">Configured account reads: <code>GET /profile</code>, <code>GET /character/poe2</code>, <code>GET /character/poe2/{{ '{' }}name{{ '}' }}</code>, and <code>GET /account/leagues/poe2</code>. The GGG client is not registered for <code>account:leagues</code>, so re-linking cannot make account leagues available. OAuth tokens stay on the local server.</p>
                    <div class="cols">
                      <div>
                        <h3 mat-card-title>Character fields</h3>
                        <table class="data-table">
                          @for (r of fieldRows(); track r[0]) { <tr><th>{{ r[0] }}</th><td>{{ r[1] }}</td></tr> }
                        </table>
                      </div>
                    </div>
                    <h3 mat-card-title style="margin-top:18px">Account profile</h3>
                    <pre class="raw-json">{{ svc.status()?.profile ? (svc.status()?.profile | json) : '—' }}</pre>
                    <details style="margin-top:14px">
                      <summary class="sub" style="cursor:pointer">Show complete character API response</summary>
                      <pre class="raw-json">{{ ch() | json }}</pre>
                    </details>
                    <div class="notice" style="margin-top:12px">The official character endpoint does not provide calculated life, mana, energy shield, resistances, attribute totals, DPS, or defenses. This tracker does not invent those numbers. Account profile currently provides only basic public profile fields.</div>
                  </mat-card>
                </section>
              }
            }
            </mat-tab-nav-panel>
          }
        </div>
      }

      <footer>Personal, read-only character data viewer · snapshots stored locally<br>This product isn't affiliated with or endorsed by Grinding Gear Games in any way.</footer>
    </div>`,
})
export class AccountPageComponent implements OnInit, OnDestroy {
  readonly svc = inject(TrackerService);
  readonly store = inject(TrackerStoreService);
  readonly fmt = fmt;
  readonly cacheAge = cacheAge;
  readonly importing = signal(false);
  readonly importNotice = signal<string | null>(null);
  private readonly refreshPeriodMs = 5 * 60 * 1000;
  private readonly updateCheckPeriodMs = 30 * 60 * 1000;
  private refreshTimer?: ReturnType<typeof setInterval>;
  private updateCheckTimer?: ReturnType<typeof setInterval>;
  private lastRefreshAt = Date.now();
  private readonly onVisibilityChange = (): void => this.refreshIfDue();
  readonly tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'equipment', label: 'Equipment' },
    { id: 'skills', label: 'Skills' },
    { id: 'passives', label: 'Passives' },
    { id: 'history', label: 'History' },
    { id: 'leagues', label: 'Leagues' },
    { id: 'raw', label: 'API archive' },
  ];
  protected readonly splitWidth = signal(52);

  readonly ch = computed(() => this.svc.character());
  readonly importInput = computed<GggCharacterImport | null>(() => {
    const c = this.ch();
    if (!c || typeof c.id !== 'string' || !c.id || c.id.length > 200 || c.id.trim() !== c.id
      || typeof c.name !== 'string' || !c.name.trim() || c.name.length > 120
      || typeof c.class !== 'string' || !c.class.trim() || c.class.length > 100
      || typeof c.level !== 'number' || !Number.isInteger(c.level) || c.level < 1 || c.level > 100
      || (c.league !== undefined && typeof c.league !== 'string')) return null;
    return {
      characterId: c.id,
      name: c.name.trim(),
      className: c.class.trim(),
      league: typeof c.league === 'string' ? c.league.trim() : '',
      level: c.level,
    };
  });
  readonly alreadyImported = computed(() => {
    const id = this.importInput()?.characterId;
    return !!id && this.store.characters().some(character => character.gggCharacterId === id);
  });
  readonly xp = computed(() => xpData(this.ch()?.level, this.ch()?.experience ?? 0));
  readonly leagueLine = computed(() => {
    const c = this.ch();
    return [c?.league, c?.realm, c?.metadata?.version && 'Game ' + c.metadata.version].filter(Boolean).join(' · ');
  });
  readonly updated = computed(() => {
    const s = this.svc.status();
    if (s?.cached_at) return 'Cached ' + cacheAge(s.cached_at);
    return this.svc.cachedAt() ? 'Cached ' + cacheAge(this.svc.cachedAt()!) : '';
  });
  readonly recordRows = computed(() => {
    const c = this.ch();
    if (!c) return [];
    return tableRows({
      Character: c.name, Class: c.class, Level: c.level, Experience: fmt(c.experience ?? 0),
      League: c.league, Realm: c.realm, 'Game version': c.metadata?.version ?? '—',
      'Character ID': c.id, 'Equipment entries': (c.equipment ?? []).length,
      'Skill entries': (c.skills ?? []).length, 'Passive hashes': (c.passives?.hashes ?? []).length,
      Jewels: (c.jewels ?? []).length,
    });
  });
  readonly fieldRows = computed(() => {
    const c = this.ch();
    if (!c) return [];
    const skip = new Set(['equipment', 'skills', 'passives', 'jewels']);
    return tableRows(Object.fromEntries(Object.entries(c).filter(([k]) => !skip.has(k))));
  });
  readonly leagues = computed<string[]>(() => (this.svc.status()?.leagues ?? []).map(x =>
    typeof x === 'string' ? x : ((x as { name?: string }).name
      ?? (x as { id?: string }).id ?? (x as { league?: string }).league ?? 'League')));
  readonly passiveTags = computed<[string, number][]>(() => {
    const p = this.ch()?.passives ?? {};
    return [
      ['allocated nodes', (p.hashes ?? []).length],
      ['weapon sets with specialisations', Object.keys(p.specialisations ?? {}).length],
      ['overridden nodes', Object.keys(p.skill_overrides ?? {}).length],
      ['quest passives', (p.quest_stats ?? []).length],
      ['jewel records', Object.keys(p.jewel_data ?? {}).length],
    ];
  });
  readonly passiveGroups = computed<[string, string[]][]>(() => {
    const p = this.ch()?.passives ?? {};
    const groups: [string, string[]][] = [['Allocated node hashes', (p.hashes ?? []).map(cleanGameText)]];
    for (const [k, v] of Object.entries(p.specialisations ?? {})) groups.push(['Specialisation · ' + k, (v as unknown[]).map(x => cleanGameText(String(x)))]);
    groups.push(['Quest stats', (p.quest_stats ?? []).map(x => cleanGameText(String(x)))]);
    return groups;
  });
  readonly overrideList = computed<string[]>(() => Object.entries(this.ch()?.passives?.skill_overrides ?? {})
    .map(([k, v]) => `${k} · ${v.name || v.id || 'override'}`));

  ngOnInit(): void {
    void this.svc.checkForUpdates();
    this.updateCheckTimer = setInterval(() => void this.svc.checkForUpdates(true), this.updateCheckPeriodMs);
    void this.svc.load().finally(() => {
      this.lastRefreshAt = Date.now();
      this.refreshTimer = setInterval(() => this.refreshIfDue(), this.refreshPeriodMs);
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    });
  }

  ngOnDestroy(): void {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    if (this.updateCheckTimer) clearInterval(this.updateCheckTimer);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  updateNow(): void {
    this.lastRefreshAt = Date.now();
    void this.svc.load(true);
  }

  async syncGggCharacter(): Promise<void> {
    if (this.importing() || this.svc.loading()) return;
    const selected = this.svc.selected();
    if (!selected) {
      this.importNotice.set('Select a GGG character first.');
      return;
    }
    this.importing.set(true);
    this.importNotice.set(null);
    this.lastRefreshAt = Date.now();
    try {
      await this.svc.load(true);
      if (this.svc.selected() !== selected) {
        this.importNotice.set('The selected character changed during refresh. Select it again and retry.');
        return;
      }
      if (this.svc.error()) {
        this.importNotice.set(`GGG refresh failed (${this.svc.error()}); no local character was changed.`);
        return;
      }
      const input = this.importInput();
      if (!this.svc.connected() || !input || input.name !== selected) {
        this.importNotice.set('GGG did not return a complete character ID, name, class, and level. Nothing was imported.');
        return;
      }
      const result = this.store.importGggCharacter(input);
      if (!result.ok) {
        this.importNotice.set(`Could not save ${input.name} to the local tracker: ${result.error}`);
        return;
      }
      const action = result.disposition === 'created' ? 'Added' : 'Updated';
      const snapshot = this.svc.cachedAt();
      const age = snapshot ? ` (API snapshot ${cacheAge(snapshot)})` : '';
      this.importNotice.set(`${action} ${input.name} in your local tracker${age}. Your PoE account was not modified.`);
    } catch (error) {
      this.importNotice.set(`Could not import the selected GGG character: ${error instanceof Error ? error.message : 'unexpected error'}`);
    } finally {
      this.importing.set(false);
    }
  }

  private refreshIfDue(): void {
    if (document.visibilityState !== 'visible'
      || !this.svc.connected()
      || this.svc.loading()
      || Date.now() - this.lastRefreshAt < this.refreshPeriodMs) return;
    this.updateNow();
  }

  pick(name: string): void { this.svc.select(name); void this.svc.load(); }

  variants(s: Skill): string[] {
    const pages = (s.gemTabs ?? []).flatMap(t => t.pages ?? []);
    return [...new Set(pages.map(p => p.skillName).filter((n): n is string => !!n && n !== s.baseType))];
  }

  skillDesc(s: Skill): string[] {
    return (s.gemTabs ?? []).flatMap(t => t.pages ?? []).flatMap(p => [
      ...(p.stats ?? []).map(x => cleanGameText(typeof x === 'string' ? x : (x as { name?: string }).name)),
      ...(p.properties ?? []).map(x => cleanGameText(x.name ?? '') + ': ' + (x.values ?? []).map(v => v[0]).join(', ')),
    ]);
  }

  copyAuth(): void {
    const url = this.svc.authUrl();
    if (url) void navigator.clipboard.writeText(url);
  }

  protected drag(layout: HTMLElement, event: PointerEvent): void {
    const { left, width } = layout.getBoundingClientRect();
    this.setColumnWidth(event.clientX - left, width);
  }

  protected resize(layout: HTMLElement, direction: number): void {
    this.setColumnWidth(layout.children[0].clientWidth + direction * 24, layout.clientWidth);
  }

  private setColumnWidth(pixels: number, width: number): void {
    this.splitWidth.set(Math.round(100 * Math.max(260, Math.min(width - 280, pixels)) / width));
  }
}
