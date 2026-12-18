import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { TrackerStoreService } from '../../tracker-store.service';
import { CharacterInput, CharacterMode, TrackedCharacter } from '../../tracker-models';

type CharacterForm = FormGroup<{
  name: FormControl<string>; className: FormControl<string>; ascendancy: FormControl<string>;
  league: FormControl<string>; mode: FormControl<CharacterMode>; level: FormControl<number>;
  notes: FormControl<string>;
}>;

@Component({
  selector: 'app-characters-page', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, ReactiveFormsModule, MatButtonModule, MatCardModule, MatDialogModule,
    MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatSnackBarModule],
  template: `
    <div class="characters-page">
      <header class="page-heading">
        <div><p class="eyebrow">ROSTER</p><h1>Characters</h1><p class="intro">Manage your Path of Exile II profiles and choose which one to track.</p></div>
        <button mat-flat-button color="primary" type="button" (click)="openEditor()"><mat-icon>person_add</mat-icon>Add character</button>
      </header>
      <section class="toolbar" aria-label="Search and filter characters">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search-field"><mat-label>Search characters</mat-label><mat-icon matPrefix>search</mat-icon><input matInput [formControl]="search" placeholder="Name, class, league, notes"></mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>Class</mat-label><mat-select [formControl]="classFilter"><mat-option value="">All classes</mat-option>@for (name of classes(); track name) { <mat-option [value]="name">{{ name }}</mat-option> }</mat-select></mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="filter-field"><mat-label>League</mat-label><mat-select [formControl]="leagueFilter"><mat-option value="">All leagues</mat-option>@for (name of leagues(); track name) { <mat-option [value]="name">{{ name }}</mat-option> }</mat-select></mat-form-field>
        @if (hasFilters()) { <button mat-button type="button" (click)="clearFilters()">Clear filters</button> }
      </section>
      @if (store.characters().length) {
        <section class="character-grid" aria-label="Character profiles">
          @for (character of filteredCharacters(); track character.id) {
            <mat-card class="character-card" [class.selected]="character.id === store.activeCharacter()?.id">
              <mat-card-header><div mat-card-avatar class="avatar" aria-hidden="true">{{ initials(character.name) }}</div><mat-card-title>{{ character.name }}</mat-card-title><mat-card-subtitle>{{ character.className }}@if (character.ascendancy) { · {{ character.ascendancy }} }</mat-card-subtitle></mat-card-header>
              <mat-card-content>
                <div class="chips"><span>Lv {{ character.level }}</span><span>{{ character.league || 'No league' }}</span><span>{{ modeLabel(character.mode) }}</span>@if (character.source === 'ggg') { <span>GGG linked</span> }</div>
                @if (character.notes) { <p class="notes">{{ character.notes }}</p> }
                <p class="updated">Updated {{ character.updatedAt | date:'mediumDate' }}</p>
              </mat-card-content>
              <mat-card-actions>
                <button mat-button type="button" [attr.aria-label]="(character.id === store.activeCharacter()?.id ? 'Active: ' : 'Select ') + character.name" [disabled]="character.id === store.activeCharacter()?.id" (click)="select(character)"><mat-icon>check_circle</mat-icon>{{ character.id === store.activeCharacter()?.id ? 'Active' : 'Select' }}</button>
                <span class="spacer"></span><button mat-icon-button type="button" [attr.aria-label]="'Edit ' + character.name" (click)="openEditor(character)"><mat-icon>edit</mat-icon></button>
                <button mat-icon-button type="button" [disabled]="store.characters().length < 2" [attr.aria-label]="'Delete ' + character.name" (click)="confirmDelete(character)"><mat-icon>delete_outline</mat-icon></button>
              </mat-card-actions>
            </mat-card>
          } @empty { <div class="empty-state"><mat-icon>search_off</mat-icon><h2>No matching characters</h2><p role="status">Try another search or clear your filters.</p><button mat-button type="button" (click)="clearFilters()">Clear filters</button></div> }
        </section>
      } @else {
        <mat-card class="empty-state roster-empty"><mat-icon>person_outline</mat-icon><h2>Your roster is empty</h2><p>Add a character profile to start tracking your progress.</p><button mat-flat-button color="primary" type="button" (click)="openEditor()"><mat-icon>person_add</mat-icon>Add your first character</button></mat-card>
      }
    </div>`,
  styleUrl: './characters-page.scss',
})
export class CharactersPageComponent {
  readonly store = inject(TrackerStoreService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  readonly search = new FormControl('', { nonNullable: true });
  readonly classFilter = new FormControl('', { nonNullable: true });
  readonly leagueFilter = new FormControl('', { nonNullable: true });
  private readonly query = toSignal(this.search.valueChanges, { initialValue: '' });
  private readonly selectedClass = toSignal(this.classFilter.valueChanges, { initialValue: '' });
  private readonly selectedLeague = toSignal(this.leagueFilter.valueChanges, { initialValue: '' });
  readonly modes: { value: CharacterMode; label: string }[] = [
    { value: 'standard', label: 'Standard' }, { value: 'hardcore', label: 'Hardcore' },
    { value: 'ssf', label: 'Solo Self-Found' }, { value: 'hardcore-ssf', label: 'Hardcore SSF' }, { value: 'custom', label: 'Custom' },
  ];
  readonly form: CharacterForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(64)] }),
    className: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(48)] }),
    ascendancy: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(64)] }),
    league: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(64)] }),
    mode: new FormControl<CharacterMode>('standard', { nonNullable: true }),
    level: new FormControl(1, { nonNullable: true, validators: [Validators.required, Validators.min(1), Validators.max(100)] }),
    notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(1000)] }),
  });
  readonly classes = computed(() => [...new Set(this.store.characters().map(character => character.className).filter(Boolean))].sort());
  readonly leagues = computed(() => [...new Set(this.store.characters().map(character => character.league).filter(Boolean))].sort());
  readonly filteredCharacters = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    const className = this.selectedClass(), league = this.selectedLeague();
    return this.store.characters().filter(character => {
      const searchable = [character.name, character.className, character.ascendancy, character.league, character.mode, character.notes].join(' ').toLocaleLowerCase();
      return (!query || searchable.includes(query)) && (!className || character.className === className) && (!league || character.league === league);
    });
  });
  readonly hasFilters = computed(() => !!(this.query() || this.selectedClass() || this.selectedLeague()));
  readonly initials = (name: string): string => name.trim().split(/\s+/).slice(0, 2).map(part => part[0] ?? '').join('').toLocaleUpperCase();
  readonly modeLabel = (mode: CharacterMode): string => this.modes.find(option => option.value === mode)?.label ?? mode;

  clearFilters(): void { this.search.setValue(''); this.classFilter.setValue(''); this.leagueFilter.setValue(''); }
  select(character: TrackedCharacter): void { this.store.selectCharacter(character.id); }

  openEditor(character?: TrackedCharacter): void {
    this.form.reset(character ? {
      name: character.name, className: character.className, ascendancy: character.ascendancy,
      league: character.league, mode: character.mode, level: character.level, notes: character.notes,
    } : { name: '', className: '', ascendancy: '', league: '', mode: 'standard', level: 1, notes: '' });
    const ref = this.dialog.open(CharacterEditorDialog, { width: 'min(560px, calc(100vw - 32px))', maxWidth: '100vw', data: { form: this.form, character, modes: this.modes } });
    ref.afterClosed().subscribe((input: CharacterInput | undefined) => {
      if (!input) return;
      if (character) this.store.updateCharacter(character.id, input); else this.store.createCharacter(input);
      this.snackBar.open(character ? 'Character updated' : 'Character added', 'Dismiss', { duration: 2500 });
    });
  }

  confirmDelete(character: TrackedCharacter): void {
    if (this.store.characters().length <= 1) return;
    this.dialog.open(DeleteCharacterDialog, { width: 'min(420px, calc(100vw - 32px))', data: { character } })
      .afterClosed().subscribe(confirmed => {
        if (!confirmed || this.store.characters().length <= 1) return;
        this.store.deleteCharacter(character.id);
        this.snackBar.open('Character deleted', 'Dismiss', { duration: 2500 });
      });
  }
}

@Component({
  selector: 'app-character-editor-dialog', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  styles: `
    mat-dialog-content.editor-form { display: grid; gap: 6px; }
    mat-form-field { width: 100%; min-width: 0; }
    .form-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .level-field { max-width: 180px; }
    @media (max-width: 600px) { .form-row { grid-template-columns: minmax(0, 1fr); gap: 0; } }
  `,
  template: `
    <h2 mat-dialog-title>{{ data.character ? 'Edit character' : 'Add character' }}</h2>
    <form [formGroup]="data.form" (ngSubmit)="save()">
      <mat-dialog-content class="editor-form">
        <mat-form-field appearance="outline"><mat-label>Character name</mat-label><input matInput formControlName="name" maxlength="64" required><mat-error>Name is required.</mat-error></mat-form-field>
        <div class="form-row"><mat-form-field appearance="outline"><mat-label>Class</mat-label><input matInput formControlName="className" maxlength="48" required><mat-error>Class is required.</mat-error></mat-form-field><mat-form-field appearance="outline"><mat-label>Ascendancy</mat-label><input matInput formControlName="ascendancy" maxlength="64"></mat-form-field></div>
        <div class="form-row"><mat-form-field appearance="outline"><mat-label>League</mat-label><input matInput formControlName="league" maxlength="64"></mat-form-field><mat-form-field appearance="outline"><mat-label>Mode</mat-label><mat-select formControlName="mode">@for (mode of data.modes; track mode.value) { <mat-option [value]="mode.value">{{ mode.label }}</mat-option> }</mat-select></mat-form-field></div>
        <mat-form-field appearance="outline" class="level-field"><mat-label>Level</mat-label><input matInput type="number" min="1" max="100" formControlName="level" required><mat-error>Level must be between 1 and 100.</mat-error></mat-form-field>
        <mat-form-field appearance="outline"><mat-label>Notes</mat-label><textarea matInput rows="3" maxlength="1000" formControlName="notes" placeholder="Build plans, goals, or anything worth remembering"></textarea></mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end"><button mat-button mat-dialog-close type="button">Cancel</button><button mat-flat-button color="primary" type="submit" [disabled]="data.form.invalid">{{ data.character ? 'Save changes' : 'Add character' }}</button></mat-dialog-actions>
    </form>`,
})
export class CharacterEditorDialog {
  readonly data = inject<{ form: CharacterForm; character?: TrackedCharacter; modes: { value: CharacterMode; label: string }[] }>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<CharacterEditorDialog, CharacterInput>>(MatDialogRef);
  save(): void {
    if (this.data.form.invalid) { this.data.form.markAllAsTouched(); return; }
    const value = this.data.form.getRawValue();
    this.ref.close({ ...value, name: value.name.trim(), className: value.className.trim(), ascendancy: value.ascendancy.trim(), league: value.league.trim(), notes: value.notes.trim() });
  }
}

@Component({
  selector: 'app-delete-character-dialog', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule],
  styles: `h2 { overflow-wrap: anywhere; }`,
  template: `<h2 mat-dialog-title>Delete {{ data.character.name }}?</h2><mat-dialog-content><p>This permanently removes this character profile and its associated tracked data. This cannot be undone.</p></mat-dialog-content><mat-dialog-actions align="end"><button mat-button type="button" mat-dialog-close>Cancel</button><button mat-flat-button color="warn" type="button" [mat-dialog-close]="true">Delete character</button></mat-dialog-actions>`,
})
export class DeleteCharacterDialog {
  readonly data = inject<{ character: TrackedCharacter }>(MAT_DIALOG_DATA);
}
