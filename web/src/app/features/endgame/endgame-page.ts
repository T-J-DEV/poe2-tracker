import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatIconModule } from '@angular/material/icon';
import type { BossCategory, BossRecord, EndgameProgress, MapRecord, MapStatus } from '../../tracker-models';
import { TrackerStoreService } from '../../tracker-store.service';

interface MapFormValue { name: string; tier: number | null; status: MapStatus; notes: string }
interface BossFormValue { name: string; category: BossCategory; attempts: number | null; notes: string }

@Component({
  selector: 'app-endgame-page',
  standalone: true,
  imports: [ReactiveFormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatIconModule],
  template: `
    <main class="endgame-shell">
      <header class="page-heading"><div><p class="eyebrow">CHARACTER JOURNAL / ENDGAME</p><h1>Atlas &amp; encounters</h1><p class="lede">Track your map progression and boss attempts for the selected character.</p></div><div class="atlas-score" aria-label="Atlas points progress"><span>ATLAS POINTS</span><strong>{{ progress().atlasPoints }}</strong><small>out of 100 · manually tracked</small></div></header>
      @if (!store.activeCharacter()) {
        <section class="empty-state" role="status" aria-label="No character selected"><span class="empty-mark"><mat-icon>explore</mat-icon></span><h2>No character selected</h2><p>Select or create a character to keep an endgame record.</p></section>
      } @else {
        <section class="stat-grid" aria-label="Atlas summary"><mat-card class="stat-card"><span class="stat-label">ATLAS POINTS</span><strong>{{ progress().atlasPoints }}<small> / 100</small></strong><mat-form-field appearance="outline"><mat-label>Update points</mat-label><input matInput type="number" min="0" max="100" [value]="progress().atlasPoints" (change)="setPoints($event)" aria-label="Atlas points, from zero to one hundred"></mat-form-field></mat-card><mat-card class="stat-card"><span class="stat-label">MAPS COMPLETED</span><strong>{{ completedMaps() }}<small> / {{ maps().length }}</small></strong><span class="mini-track"><i [style.width.%]="mapPercent()"></i></span></mat-card><mat-card class="stat-card"><span class="stat-label">BOSSES DEFEATED</span><strong>{{ defeatedBosses() }}<small> / {{ bosses().length }}</small></strong><span class="stat-note">Across all categories</span></mat-card></section>
        <section class="content-grid">
          <mat-card class="panel maps-panel"><div class="panel-head"><div><p class="eyebrow">ATLAS LOG</p><h2>Maps <span class="count">{{ maps().length }}</span></h2></div><button mat-flat-button class="add-button" (click)="toggleMapForm()"><mat-icon>{{ showMapForm() ? 'close' : 'add' }}</mat-icon>{{ showMapForm() ? 'Cancel' : 'Add map' }}</button></div>
            @if (showMapForm()) { <form class="entry-form" [formGroup]="mapForm" (ngSubmit)="saveMap()"><mat-form-field appearance="outline"><mat-label>Map name</mat-label><input matInput formControlName="name" required></mat-form-field><mat-form-field appearance="outline"><mat-label>Tier</mat-label><input matInput type="number" min="1" max="16" formControlName="tier"></mat-form-field><mat-form-field appearance="outline"><mat-label>Status</mat-label><mat-select formControlName="status"><mat-option value="planned">Planned</mat-option><mat-option value="completed">Completed</mat-option><mat-option value="failed">Failed</mat-option></mat-select></mat-form-field><mat-form-field class="wide-field" appearance="outline"><mat-label>Notes</mat-label><input matInput formControlName="notes"></mat-form-field><button mat-flat-button class="submit-button" type="submit" [disabled]="mapForm.invalid">{{ editingMapId() ? 'Save changes' : 'Add to atlas' }}</button></form> }
            @if (maps().length) { <div class="map-list" aria-label="Tracked maps">@for (map of maps(); track map.id) { <article class="map-row" [class]="'map-row status-' + map.status"><span class="map-tier">T{{ map.tier }}</span><div class="map-info"><strong>{{ map.name }}</strong><span>{{ map.notes || statusLabel(map.status) }}</span></div><mat-form-field class="status-control" appearance="outline"><mat-label>Status</mat-label><mat-select [value]="map.status" (selectionChange)="changeMapStatus(map, $event.value)"><mat-option value="planned">Planned</mat-option><mat-option value="completed">Completed</mat-option><mat-option value="failed">Failed</mat-option></mat-select></mat-form-field><button mat-icon-button type="button" aria-label="Edit map" (click)="editMap(map)"><mat-icon>edit</mat-icon></button><button mat-icon-button type="button" class="remove-button" [attr.aria-label]="'Remove ' + map.name" (click)="removeMap(map.id)"><mat-icon>delete_outline</mat-icon></button></article> }</div> } @else { <div class="inline-empty" role="status"><mat-icon>map</mat-icon><div><strong>Your atlas log is empty</strong><span>Add a map to record its tier, status, and notes.</span></div></div> }
          </mat-card>
          <mat-card class="panel bosses-panel"><div class="panel-head"><div><p class="eyebrow">ENCOUNTER LOG</p><h2>Boss tracker <span class="count">{{ bosses().length }}</span></h2></div><button mat-flat-button class="add-button" (click)="toggleBossForm()"><mat-icon>{{ showBossForm() ? 'close' : 'add' }}</mat-icon>{{ showBossForm() ? 'Cancel' : 'Add boss' }}</button></div><p class="source-note">No default encounter list is included. Add campaign, map, or pinnacle bosses as you encounter them.</p>
            @if (showBossForm()) { <form class="entry-form boss-form" [formGroup]="bossForm" (ngSubmit)="saveBoss()"><mat-form-field appearance="outline"><mat-label>Boss name</mat-label><input matInput formControlName="name" required></mat-form-field><mat-form-field appearance="outline"><mat-label>Category</mat-label><mat-select formControlName="category"><mat-option value="campaign">Campaign</mat-option><mat-option value="map">Map</mat-option><mat-option value="pinnacle">Pinnacle</mat-option></mat-select></mat-form-field><mat-form-field appearance="outline"><mat-label>Attempts</mat-label><input matInput type="number" min="0" formControlName="attempts"></mat-form-field><mat-form-field class="wide-field" appearance="outline"><mat-label>Completion / attempt notes</mat-label><input matInput formControlName="notes"></mat-form-field><button mat-flat-button class="submit-button" type="submit" [disabled]="bossForm.invalid">{{ editingBossId() ? 'Save changes' : 'Add boss' }}</button></form> }
            @for (group of bossGroups(); track group.category) { <section class="boss-group" [attr.aria-label]="group.label + ' bosses'"><h3>{{ group.label }} <span>{{ group.records.length }}</span></h3>@for (boss of group.records; track boss.id) { <article class="boss-row" [class.defeated]="boss.defeated"><button type="button" class="defeat-toggle" [attr.aria-label]="(boss.defeated ? 'Mark ' + boss.name + ' undefeated' : 'Mark ' + boss.name + ' defeated')" [attr.aria-pressed]="boss.defeated" (click)="toggleDefeated(boss)"><mat-icon>{{ boss.defeated ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon></button><div class="boss-info"><strong>{{ boss.name }}</strong><span>{{ boss.defeated ? 'Defeated' : 'In progress' }} · {{ boss.attempts }} {{ boss.attempts === 1 ? 'attempt' : 'attempts' }}{{ boss.notes ? ' · ' + boss.notes : '' }}</span></div><button mat-icon-button type="button" aria-label="Edit boss" (click)="editBoss(boss)"><mat-icon>edit</mat-icon></button><button mat-icon-button type="button" class="remove-button" [attr.aria-label]="'Remove ' + boss.name" (click)="removeBoss(boss.id)"><mat-icon>delete_outline</mat-icon></button></article> } @empty { <p class="group-empty">No {{ group.label.toLowerCase() }} bosses tracked.</p> }</section> }
            @if (!bosses().length) { <div class="inline-empty" role="status"><mat-icon>sports_martial_arts</mat-icon><div><strong>No bosses tracked yet</strong><span>Create a custom boss entry. Defaults are intentionally omitted until verified.</span></div></div> }
          </mat-card>
        </section>
      }
    </main>`,
  styleUrl: './endgame-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EndgamePageComponent {
  readonly store = inject(TrackerStoreService);
  readonly progress = computed<EndgameProgress>(() => this.store.activeCharacter()?.endgame ?? { atlasPoints: 0, maps: [], bosses: [], notes: '' });
  readonly maps = computed(() => this.progress().maps);
  readonly bosses = computed(() => this.progress().bosses);
  readonly completedMaps = computed(() => this.maps().filter(map => map.status === 'completed').length);
  readonly defeatedBosses = computed(() => this.bosses().filter(boss => boss.defeated).length);
  readonly mapPercent = computed(() => this.maps().length ? this.completedMaps() * 100 / this.maps().length : 0);
  readonly showMapForm = signal(false); readonly showBossForm = signal(false);
  readonly editingMapId = signal<string | null>(null); readonly editingBossId = signal<string | null>(null);
  readonly bossGroups = computed(() => (['campaign', 'map', 'pinnacle'] as const).map(category => ({ category, label: category === 'pinnacle' ? 'Pinnacle' : category[0].toUpperCase() + category.slice(1), records: this.bosses().filter(boss => boss.category === category) })));
  readonly mapForm = new FormGroup({ name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(80)] }), tier: new FormControl<number | null>(1, [Validators.required, Validators.min(1), Validators.max(16)]), status: new FormControl<MapStatus>('planned', { nonNullable: true }), notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(300)] }) });
  readonly bossForm = new FormGroup({ name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(80)] }), category: new FormControl<BossCategory>('map', { nonNullable: true }), attempts: new FormControl<number | null>(0, [Validators.required, Validators.min(0)]), notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(300)] }) });
  private save(progress: EndgameProgress): void { const character = this.store.activeCharacter(); if (character) this.store.setEndgame(character.id, progress); }
  private id(): string { return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
  setPoints(event: Event): void { const value = Number((event.target as HTMLInputElement).value); if (Number.isFinite(value)) this.save({ ...this.progress(), atlasPoints: Math.max(0, Math.min(100, Math.floor(value))) }); }
  toggleMapForm(): void { if (this.showMapForm()) this.resetMapForm(); else this.showMapForm.set(true); }
  saveMap(): void { if (this.mapForm.invalid) return; const v = this.mapForm.getRawValue() as MapFormValue; const old = this.maps().find(map => map.id === this.editingMapId()); const record: MapRecord = { id: old?.id ?? this.id(), name: v.name.trim(), tier: Number(v.tier), status: v.status, notes: v.notes.trim(), ...(v.status === 'completed' ? { completedAt: old?.completedAt ?? Date.now() } : {}) }; const maps = old ? this.maps().map(map => map.id === old.id ? record : map) : [...this.maps(), record]; this.save({ ...this.progress(), maps }); this.resetMapForm(); }
  editMap(map: MapRecord): void { this.mapForm.setValue({ name: map.name, tier: map.tier, status: map.status, notes: map.notes }); this.editingMapId.set(map.id); this.showMapForm.set(true); }
  changeMapStatus(map: MapRecord, status: MapStatus): void { this.save({ ...this.progress(), maps: this.maps().map(item => item.id === map.id ? { ...item, status, completedAt: status === 'completed' ? item.completedAt ?? Date.now() : undefined } : item) }); }
  removeMap(id: string): void { this.save({ ...this.progress(), maps: this.maps().filter(map => map.id !== id) }); }
  private resetMapForm(): void { this.mapForm.reset({ name: '', tier: 1, status: 'planned', notes: '' }); this.editingMapId.set(null); this.showMapForm.set(false); }
  toggleBossForm(): void { if (this.showBossForm()) this.resetBossForm(); else this.showBossForm.set(true); }
  saveBoss(): void { if (this.bossForm.invalid) return; const v = this.bossForm.getRawValue() as BossFormValue; const old = this.bosses().find(boss => boss.id === this.editingBossId()); const defeated = old?.defeated ?? false; const record: BossRecord = { id: old?.id ?? this.id(), name: v.name.trim(), category: v.category, attempts: Number(v.attempts), notes: v.notes.trim(), defeated, ...(defeated ? { defeatedAt: old?.defeatedAt ?? Date.now() } : {}) }; const bosses = old ? this.bosses().map(boss => boss.id === old.id ? record : boss) : [...this.bosses(), record]; this.save({ ...this.progress(), bosses }); this.resetBossForm(); }
  editBoss(boss: BossRecord): void { this.bossForm.setValue({ name: boss.name, category: boss.category, attempts: boss.attempts, notes: boss.notes }); this.editingBossId.set(boss.id); this.showBossForm.set(true); }
  toggleDefeated(boss: BossRecord): void { const defeated = !boss.defeated; this.save({ ...this.progress(), bosses: this.bosses().map(item => item.id === boss.id ? { ...item, defeated, defeatedAt: defeated ? Date.now() : undefined } : item) }); }
  removeBoss(id: string): void { this.save({ ...this.progress(), bosses: this.bosses().filter(boss => boss.id !== id) }); }
  private resetBossForm(): void { this.bossForm.reset({ name: '', category: 'map', attempts: 0, notes: '' }); this.editingBossId.set(null); this.showBossForm.set(false); }
  statusLabel(status: MapStatus): string { return status === 'completed' ? 'Completed' : status === 'failed' ? 'Failed' : 'Planned'; }
}
