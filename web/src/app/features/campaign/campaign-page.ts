import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { CAMPAIGN_ACTS, CAMPAIGN_DATA_PARTIAL, CAMPAIGN_DATA_VERSION } from './campaign-data';
import type { CampaignAct, CampaignCheckpoint } from '../../tracker-models';
import { TrackerStoreService } from '../../tracker-store.service';
import type { TrackerStoreApi } from '../../tracker-store.contract';

@Component({
  selector: 'app-campaign-page',
  standalone: true,
  imports: [MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule],
  template: `
    <main class="campaign-page">
      <header class="page-heading">
        <div><p class="eyebrow">Character progression</p><h1>Campaign checklist</h1>
          <p class="muted">Track route milestones and permanent rewards for your active character.</p></div>
        @if (character(); as c) { <span class="character-tag">{{ c.name }} · Lv {{ c.level }}</span> }
      </header>
      @if (!character()) {
        <mat-card class="empty-state"><mat-icon aria-hidden="true">person_search</mat-icon><h2>No active character</h2>
          <p>Create or select a character to record campaign progress.</p></mat-card>
      } @else {
        <section class="summary-grid" aria-label="Campaign overview">
          <mat-card class="summary-card"><span class="eyebrow">Overall progress</span><strong>{{ overall().done }} / {{ overall().total }}</strong>
            <mat-progress-bar mode="determinate" [value]="overall().percent" aria-label="Overall campaign progress"></mat-progress-bar></mat-card>
          <mat-card class="summary-card current-summary"><span class="eyebrow">Current act</span><strong>{{ selectedAct()?.label }}</strong>
            <span class="muted">{{ selectedProgress().done }} / {{ selectedProgress().total }} checkpoints</span></mat-card>
        </section>
        <section class="layout">
          <nav class="act-list" aria-label="Campaign acts">
            @for (act of acts; track act.id) {
              <button mat-button type="button" class="act-button" [class.selected]="character()?.campaign.currentActId === act.id"
                [attr.aria-current]="character()?.campaign.currentActId === act.id ? 'step' : null" (click)="selectAct(act.id)">
                <span>{{ act.label }}</span><small>{{ progressFor(act).done }}/{{ progressFor(act).total }}</small>
              </button>
            }
          </nav>
          <section class="act-content" aria-label="Selected act checkpoints">
            @if (selectedAct(); as act) {
              <mat-card class="checklist-card">
                <div class="act-title"><div><p class="eyebrow">{{ selectedProgress().done }} of {{ selectedProgress().total }} complete</p><h2>{{ act.label }}</h2><p class="muted">{{ act.summary }}</p></div>
                  <mat-progress-bar mode="determinate" [value]="selectedProgress().percent" [attr.aria-label]="act.label + ' progress'"></mat-progress-bar></div>
                <div class="checkpoint-list">
                  @for (point of act.checkpoints; track point.id) {
                    <label class="checkpoint" [class.completed]="isCompleted(point.id)">
                      <input type="checkbox" [checked]="isCompleted(point.id)" [attr.aria-label]="'Mark ' + point.label + ' complete'"
                        (change)="toggleCheckpoint(point.id, $any($event.target).checked)" />
                      <span class="checkmark" aria-hidden="true"><mat-icon>check</mat-icon></span>
                      <span class="checkpoint-copy"><span class="checkpoint-name">{{ point.label }}</span>
                        <span class="checkpoint-meta">{{ kindLabel(point.kind) }}@if (point.zone) { · {{ point.zone }} }@if (point.reward) { · <b>{{ point.reward }}</b> }@if (point.optional) { · Optional }</span></span>
                    </label>
                  }
                </div>
              </mat-card>
            }
          </section>
        </section>
        <mat-card class="resistance-card">
          <div class="resistance-heading"><div><p class="eyebrow">Character defenses</p><h2>Campaign resistances</h2>
            <p class="muted">Track your displayed values. Penalty is shown separately; enter values as seen in-game.</p></div>
            <label class="penalty-field">Campaign penalty
              <select [value]="character()!.campaign.resistancePenalty" (change)="setPenalty($any($event.target).value)">
                <option [value]="0">0%</option><option [value]="10">−10%</option><option [value]="20">−20%</option><option [value]="30">−30%</option><option [value]="40">−40%</option>
              </select></label></div>
          <div class="resistance-grid">
            @for (res of resistanceRows(); track res.key) {
              <label class="resistance-value"><span>{{ res.label }}</span><span class="resistance-input"><input type="number" min="-200" max="90" step="1" [value]="res.value"
                [attr.aria-label]="res.label + ' resistance percent'" (change)="setResistance(res.key, $any($event.target).value)" /><span>%</span></span></label>
            }
          </div>
        </mat-card>
        <p class="source-note">{{ dataVersion }} · {{ partial ? 'Partial checklist. Unverified routes are explicit placeholders.' : 'Campaign checklist' }} Source/version notes in campaign-data.ts.</p>
      }
    </main>
  `,
  styleUrl: './campaign-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignPageComponent {
  private readonly store: TrackerStoreApi = inject(TrackerStoreService);
  readonly acts: CampaignAct[] = CAMPAIGN_ACTS;
  readonly partial = CAMPAIGN_DATA_PARTIAL;
  readonly dataVersion = CAMPAIGN_DATA_VERSION;
  readonly character = computed(() => this.store.activeCharacter());
  readonly selectedAct = computed(() => this.acts.find(act => act.id === this.character()?.campaign.currentActId) ?? this.acts[0]);
  readonly overall = computed(() => this.measure(this.acts.flatMap(act => act.checkpoints)));
  readonly selectedProgress = computed(() => this.measure(this.selectedAct()?.checkpoints ?? []));
  readonly resistanceRows = computed(() => {
    const values = this.character()?.campaign.resistances;
    return [
      { key: 'fire' as const, label: 'Fire', value: values?.fire ?? 0 },
      { key: 'cold' as const, label: 'Cold', value: values?.cold ?? 0 },
      { key: 'lightning' as const, label: 'Lightning', value: values?.lightning ?? 0 },
      { key: 'chaos' as const, label: 'Chaos', value: values?.chaos ?? 0 },
    ];
  });

  selectAct(id: string): void {
    const c = this.character();
    if (c && this.acts.some(act => act.id === id)) this.store.setCampaign(c.id, { ...c.campaign, currentActId: id });
  }

  isCompleted(id: string): boolean {
    return this.character()?.campaign.completedCheckpointIds.includes(id) ?? false;
  }

  toggleCheckpoint(id: string, completed: boolean): void {
    const c = this.character();
    if (!c) return;
    const ids = new Set(c.campaign.completedCheckpointIds);
    if (completed) ids.add(id);
    else ids.delete(id);
    const point = this.acts.flatMap(act => act.checkpoints).find(item => item.id === id);
    const passiveIds = new Set(c.campaign.passiveRewardIds);
    if (point?.kind === 'passive-reward') {
      if (completed) passiveIds.add(id);
      else passiveIds.delete(id);
    }
    this.store.setCampaign(c.id, { ...c.campaign, completedCheckpointIds: [...ids], passiveRewardIds: [...passiveIds] });
  }

  setPenalty(raw: string): void {
    const c = this.character();
    if (!c) return;
    this.store.setCampaign(c.id, { ...c.campaign, resistancePenalty: Number(raw) || 0 });
  }

  setResistance(key: 'fire' | 'cold' | 'lightning' | 'chaos', raw: string): void {
    const c = this.character();
    if (!c) return;
    this.store.setCampaign(c.id, { ...c.campaign, resistances: { ...c.campaign.resistances, [key]: Number(raw) || 0 } });
  }

  progressFor(act: CampaignAct): { done: number; total: number; percent: number } {
    return this.measure(act.checkpoints);
  }

  kindLabel(kind: CampaignCheckpoint['kind']): string {
    return ({ zone: 'Zone', quest: 'Quest', boss: 'Boss', 'passive-reward': 'Passive reward', milestone: 'Milestone' })[kind];
  }

  private measure(points: CampaignCheckpoint[]): { done: number; total: number; percent: number } {
    const done = points.filter(point => this.isCompleted(point.id)).length;
    return { done, total: points.length, percent: points.length ? Math.round(done * 100 / points.length) : 0 };
  }
}
