import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, viewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatMenuModule } from '@angular/material/menu';
import { fromEvent, merge, timer } from 'rxjs';
import { map, startWith } from 'rxjs/operators';
import type { GoalInput, GoalPriority, PlaySession, TrackerGoal } from '../../tracker-models';
import { TrackerStoreService } from '../../tracker-store.service';

@Component({
  selector: 'app-goals-page',
  standalone: true,
  imports: [ReactiveFormsModule, DragDropModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatMenuModule],
  template: `
    <div class="goals-page">
      <header class="page-heading"><div><p class="eyebrow">PLAN · PLAY · PROGRESS</p><h1>Goals &amp; sessions</h1><p class="intro">Keep the next milestone in sight, then make time for the grind.</p></div></header>
      <section class="session-layout" aria-label="Play session timer">
        <mat-card class="session-card">
          <div class="section-kicker">CURRENT SESSION</div>
          @if (store.activeSession(); as active) {
            <div class="session-active"><div class="timer" aria-live="off">{{ formatDuration(elapsed()) }}</div><div class="session-meta"><strong>{{ characterName(active.characterId) }}</strong><span>Started {{ formatTime(active.startedAt) }}</span></div></div>
            <button mat-flat-button color="warn" type="button" (click)="stopSession()"><mat-icon>stop</mat-icon>Stop session</button>
          } @else {
            <p class="session-prompt">Ready when you are. Start tracking a run.</p>
            <mat-form-field appearance="outline"><mat-label>Character</mat-label><mat-select [value]="selectedCharacter()" (selectionChange)="selectedCharacter.set($event.value)"><mat-option [value]="''">Choose character</mat-option>@for (c of store.characters(); track c.id) { <mat-option [value]="c.id">{{ c.name }}</mat-option> }</mat-select></mat-form-field>
            <button mat-flat-button color="primary" type="button" [disabled]="!selectedCharacter()" (click)="startSession()"><mat-icon>play_arrow</mat-icon>Start session</button>
          }
        </mat-card>
        <mat-card class="recent-card"><div class="section-kicker">RECENT SESSIONS</div>
          @for (session of recentSessions(); track session.id) { <div class="recent-row"><div><strong>{{ characterName(session.characterId) }}</strong><span>{{ formatDate(session.startedAt) }}</span></div><b>{{ formatDuration(duration(session)) }}</b></div> } @empty { <p class="muted">Your completed sessions will appear here.</p> }
        </mat-card>
      </section>
      <section class="goals-section" aria-labelledby="goals-title">
        <div class="section-heading"><div><div class="section-kicker">YOUR NEXT MILESTONES</div><h2 id="goals-title">Goals <span class="count">{{ openGoals().length }}</span></h2></div><button mat-flat-button color="primary" type="button" (click)="beginCreate()"><mat-icon>add</mat-icon>New goal</button></div>
        <div class="filters" role="group" aria-label="Filter goals"><mat-form-field appearance="outline"><mat-label>Priority</mat-label><mat-select [value]="priorityFilter()" (selectionChange)="priorityFilter.set($event.value)"><mat-option value="all">All priorities</mat-option><mat-option value="high">High</mat-option><mat-option value="normal">Normal</mat-option><mat-option value="low">Low</mat-option></mat-select></mat-form-field><mat-form-field appearance="outline"><mat-label>Character</mat-label><mat-select [value]="characterFilter()" (selectionChange)="characterFilter.set($event.value)"><mat-option value="all">All characters</mat-option><mat-option value="none">Unassigned</mat-option>@for (c of store.characters(); track c.id) { <mat-option [value]="c.id">{{ c.name }}</mat-option> }</mat-select></mat-form-field></div>
        @if (editing()) { <mat-card class="editor"><h3>{{ editing()?.id ? 'Edit goal' : 'Create goal' }}</h3><form [formGroup]="form" (ngSubmit)="saveGoal()"><mat-form-field appearance="outline"><mat-label>Goal</mat-label><input #goalTitle matInput formControlName="title" maxlength="120" required></mat-form-field><mat-form-field appearance="outline"><mat-label>Details</mat-label><textarea matInput formControlName="details" rows="2" maxlength="500"></textarea></mat-form-field><div class="form-row"><mat-form-field appearance="outline"><mat-label>Priority</mat-label><mat-select formControlName="priority"><mat-option value="high">High</mat-option><mat-option value="normal">Normal</mat-option><mat-option value="low">Low</mat-option></mat-select></mat-form-field><mat-form-field appearance="outline"><mat-label>Character</mat-label><mat-select formControlName="characterId" [canSelectNullableOptions]="true"><mat-option [value]="null">Unassigned</mat-option>@for (c of store.characters(); track c.id) { <mat-option [value]="c.id">{{ c.name }}</mat-option> }</mat-select></mat-form-field></div><div class="editor-actions"><button mat-button type="button" (click)="cancelEdit()">Cancel</button><button mat-flat-button color="primary" type="submit" [disabled]="form.invalid">Save goal</button></div></form></mat-card> }
        <div class="goal-list" cdkDropList (cdkDropListDropped)="moveGoal($event.previousIndex, $event.currentIndex)" role="group" aria-label="Open goals, drag to reorder">
          @for (goal of visibleGoals(); track goal.id; let i = $index) { <mat-card class="goal-card" cdkDrag [cdkDragData]="goal"><button class="drag-handle" mat-icon-button type="button" cdkDragHandle [matMenuTriggerFor]="reorder" [attr.aria-label]="'Reorder ' + goal.title"><mat-icon>drag_indicator</mat-icon></button>
            <mat-menu #reorder="matMenu">
              <button mat-menu-item [disabled]="$first" (click)="moveGoal(i, i - 1)">Move up</button>
              <button mat-menu-item [disabled]="$last" (click)="moveGoal(i, i + 1)">Move down</button>
            </mat-menu>
            <button class="complete-button" mat-icon-button type="button" [attr.aria-label]="'Complete ' + goal.title" (click)="store.toggleGoal(goal.id)"><mat-icon>radio_button_unchecked</mat-icon></button><div class="goal-copy"><h3>{{ goal.title }}</h3>@if (goal.details) { <p>{{ goal.details }}</p> }<div class="goal-tags"><span class="priority" [class]="'priority-' + goal.priority">{{ goal.priority }} priority</span><span>{{ goal.characterId ? characterName(goal.characterId) : 'Unassigned' }}</span></div></div><div class="goal-actions"><button mat-icon-button type="button" [attr.aria-label]="'Edit ' + goal.title" (click)="beginEdit(goal)"><mat-icon>edit</mat-icon></button><button mat-icon-button type="button" [attr.aria-label]="'Delete ' + goal.title" (click)="deleteGoal(goal.id)"><mat-icon>delete_outline</mat-icon></button></div></mat-card> } @empty { <div class="empty-state"><mat-icon>flag</mat-icon><h3>{{ openGoals().length ? 'No goals match those filters' : 'Nothing on the list yet' }}</h3><p>{{ openGoals().length ? 'Try another character or priority.' : 'Add a goal to give your next session a direction.' }}</p></div> }
        </div>
        @if (completedGoals().length) { <details class="completed"><summary>Completed goals · {{ completedGoals().length }}</summary>@for (goal of completedGoals(); track goal.id) { <div class="completed-row"><button mat-button type="button" [attr.aria-label]="'Reopen ' + goal.title" (click)="store.toggleGoal(goal.id)"><mat-icon>check_circle</mat-icon>{{ goal.title }}</button><button mat-icon-button type="button" [attr.aria-label]="'Delete ' + goal.title" (click)="deleteGoal(goal.id)"><mat-icon>delete_outline</mat-icon></button></div> }</details> }
      </section>
    </div>`,
  styleUrl: './goals-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalsPageComponent {
  readonly store = inject(TrackerStoreService);
  private readonly destroyRef = inject(DestroyRef);
  readonly selectedCharacter = signal('');
  readonly priorityFilter = signal<'all' | GoalPriority>('all');
  readonly characterFilter = signal('all');
  readonly editing = signal<TrackerGoal | { id: '' } | null>(null);
  readonly now = signal(Date.now());
  readonly form = new FormGroup({ title: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(120)] }), details: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }), priority: new FormControl<GoalPriority>('normal', { nonNullable: true }), characterId: new FormControl<string | null>(null) });
  readonly openGoals = computed(() => [...this.store.goals()].filter(g => g.status === 'open').sort((a, b) => a.order - b.order));
  readonly completedGoals = computed(() => [...this.store.goals()].filter(g => g.status === 'done').sort((a, b) => b.createdAt - a.createdAt));
  readonly visibleGoals = computed(() => this.openGoals().filter(g => (this.priorityFilter() === 'all' || g.priority === this.priorityFilter()) && (this.characterFilter() === 'all' || (this.characterFilter() === 'none' ? g.characterId === null : g.characterId === this.characterFilter()))));
  readonly recentSessions = computed(() => [...this.store.sessions()].filter(s => !!s.endedAt).sort((a, b) => b.startedAt - a.startedAt).slice(0, 5));
  readonly elapsed = computed(() => { const session = this.store.activeSession(); return session ? Math.max(0, this.now() - session.startedAt) : 0; });

  constructor() {
    const visible = () => document.visibilityState === 'visible';
    merge(fromEvent(document, 'visibilitychange').pipe(startWith(null)), timer(0, 1000).pipe(map(() => null)))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => { if (visible()) this.now.set(Date.now()); });
  }
  private readonly injector = inject(Injector);
  private readonly goalTitle = viewChild<ElementRef<HTMLInputElement>>('goalTitle');
  private focusTitle(): void {
    afterNextRender(() => this.goalTitle()?.nativeElement.focus(), { injector: this.injector });
  }
  beginCreate(): void { this.focusTitle(); this.editing.set({ id: '' }); this.form.reset({ title: '', details: '', priority: 'normal', characterId: null }); }
  beginEdit(goal: TrackerGoal): void { this.focusTitle(); this.editing.set(goal); this.form.reset({ title: goal.title, details: goal.details, priority: goal.priority, characterId: goal.characterId }); }
  cancelEdit(): void { this.editing.set(null); this.form.reset(); }
  saveGoal(): void { if (this.form.invalid) return; const input: GoalInput = this.form.getRawValue(); const current = this.editing(); if (current?.id) this.store.updateGoal(current.id, input); else this.store.createGoal(input); this.cancelEdit(); }
  deleteGoal(id: string): void { this.store.deleteGoal(id); }
  moveGoal(from: number, to: number): void {
    if (from === to) return;
    const visible = this.visibleGoals().map(goal => goal.id);
    const slots = new Set(visible);
    moveItemInArray(visible, from, to);
    // The store requires every ID. Leave filtered and completed goals in their slots.
    const all = [...this.store.goals()].sort((a, b) => a.order - b.order);
    let next = 0;
    this.store.reorderGoals(all.map(goal => slots.has(goal.id) ? visible[next++] : goal.id));
  }
  startSession(): void { const id = this.selectedCharacter(); if (id) this.store.startSession(id); }
  stopSession(): void { this.store.stopSession(); }
  characterName(id: string): string { return this.store.characters().find(c => c.id === id)?.name ?? 'Unknown character'; }
  duration(session: PlaySession): number { return Math.max(0, (session.endedAt ?? this.now()) - session.startedAt); }
  formatDuration(ms: number): string { const sec = Math.floor(ms / 1000); return `${String(Math.floor(sec / 3600)).padStart(2, '0')}:${String(Math.floor(sec % 3600 / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; }
  formatTime(ms: number): string { return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(ms); }
  formatDate(ms: number): string { return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(ms); }
}
