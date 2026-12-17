import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatRadioModule } from '@angular/material/radio';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { TrackerStoreService } from '../../tracker-store.service';
import type { AccentName, ThemeMode } from '../../tracker-models';

@Component({
  selector: 'app-settings-page',
  standalone: true,
  imports: [ReactiveFormsModule, MatButtonModule, MatCardModule, MatDialogModule, MatIconModule, MatRadioModule, MatSlideToggleModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="settings-page">
      <header class="page-heading"><div><p class="eyebrow">PREFERENCES &amp; DATA</p><h1>Settings</h1><p class="intro">Make the tracker yours and keep your data portable.</p></div></header>
      @if (store.storageError(); as error) { <div class="error-banner" role="alert"><mat-icon aria-hidden="true">warning</mat-icon><span>Settings could not be saved to browser storage. Your current in-memory data is still available. {{ error }}</span></div> }
      <section class="settings-grid" aria-label="Tracker settings">
        <mat-card class="setting-card appearance-card">
          <div class="card-heading"><span class="icon-badge"><mat-icon aria-hidden="true">palette</mat-icon></span><div><h2>Appearance</h2><p>Choose a comfortable look for your next session.</p></div></div>
          <div class="setting-block"><h3>Theme</h3><mat-radio-group class="theme-options" aria-label="Color theme" [value]="store.settings().theme" (change)="setTheme($event.value)">
            <label class="theme-choice" [class.selected]="store.settings().theme === 'dark'"><input type="radio" name="theme" value="dark" [checked]="store.settings().theme === 'dark'" (change)="setTheme('dark')"><span class="swatch dark-swatch" aria-hidden="true"></span><span><b>Dark</b><small>Low-glare, focused</small></span></label>
            <label class="theme-choice" [class.selected]="store.settings().theme === 'light'"><input type="radio" name="theme" value="light" [checked]="store.settings().theme === 'light'" (change)="setTheme('light')"><span class="swatch light-swatch" aria-hidden="true"></span><span><b>Light</b><small>Bright and clear</small></span></label>
          </mat-radio-group></div>
          <div class="setting-block"><h3>Accent color</h3><div class="accent-list" role="radiogroup" aria-label="Accent color">
            @for (accent of accents; track accent.value) { <button class="accent-choice" type="button" role="radio" [attr.aria-checked]="store.settings().accent === accent.value" [attr.aria-label]="accent.label + ' accent'" [class.active]="store.settings().accent === accent.value" [style.--accent-color]="accent.color" (click)="setAccent(accent.value)"><span class="accent-dot" aria-hidden="true"></span><span>{{ accent.label }}</span></button> }
          </div></div>
          <div class="compact-row"><div><h3>Compact mode</h3><p>Reduce spacing to fit more on screen.</p></div><mat-slide-toggle [checked]="store.settings().compactMode" (change)="setCompact($event.checked)" aria-label="Compact mode"></mat-slide-toggle></div>
        </mat-card>

        <mat-card class="setting-card data-card">
          <div class="card-heading"><span class="icon-badge"><mat-icon aria-hidden="true">inventory_2</mat-icon></span><div><h2>Backup &amp; restore</h2><p>Export a copy or restore from a JSON backup.</p></div></div>
          <div class="data-action"><div class="action-copy"><h3>Export backup</h3><p>Download your characters, goals, activity, and preferences as JSON.</p></div><button mat-stroked-button type="button" (click)="exportBackup()"><mat-icon>download</mat-icon>Export JSON</button></div>
          <div class="data-action"><div class="action-copy"><h3>Import backup</h3><p>Restore a previous JSON backup. The current tracker data will be replaced.</p></div><label class="file-button" for="backup-file"><mat-icon aria-hidden="true">upload</mat-icon>Choose file</label><input #fileInput id="backup-file" class="visually-hidden" type="file" accept=".json,application/json" (change)="importBackup($event)"></div>
          @if (importMessage()) { <div class="feedback" [class.feedback-error]="importFailed()" [attr.role]="importFailed() ? 'alert' : 'status'">{{ importMessage() }}</div> }
          <div class="danger-zone"><div><h3>Reset tracker</h3><p>Permanently clear saved tracker data from this browser.</p></div><button mat-button class="reset-button" type="button" (click)="confirmReset()"><mat-icon>delete_outline</mat-icon>Reset data</button></div>
        </mat-card>
      </section>
    </main>
  `,
  styleUrl: './settings-page.scss',
})
export class SettingsPageComponent {
  readonly store = inject(TrackerStoreService);
  private readonly dialog = inject(MatDialog);
  readonly accents: readonly { value: AccentName; label: string; color: string }[] = [
    { value: 'ember', label: 'Ember', color: '#ed8b43' }, { value: 'gold', label: 'Gold', color: '#dfbd63' },
    { value: 'crimson', label: 'Crimson', color: '#e76870' }, { value: 'verdant', label: 'Verdant', color: '#71b987' },
    { value: 'arcane', label: 'Arcane', color: '#a98be8' },
  ];
  readonly importMessage = signal('');
  readonly importFailed = signal(false);
  readonly themeControl = new FormControl<ThemeMode>('dark', { nonNullable: true });

  setTheme(theme: ThemeMode): void { this.themeControl.setValue(theme); this.store.updateSettings({ theme }); }
  setAccent(accent: AccentName): void { this.store.updateSettings({ accent }); }
  setCompact(compactMode: boolean): void { this.store.updateSettings({ compactMode }); }

  exportBackup(): void {
    try {
      this.importMessage.set('');
      this.importFailed.set(false);
      const blob = new Blob([this.store.exportJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `poe2-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      this.importMessage.set('Backup exported.');
    } catch (error) {
      this.importFailed.set(true);
      this.importMessage.set(`Export failed: ${this.errorText(error)}`);
    }
  }

  importBackup(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.importMessage.set('');
    this.importFailed.set(false);
    void file.text().then(json => {
      const result = this.store.importJson(json);
      this.importFailed.set(!result.ok);
      this.importMessage.set(result.ok ? 'Backup imported successfully.' : `Import failed: ${result.error}`);
    }).catch(error => { this.importFailed.set(true); this.importMessage.set(`Import failed: ${this.errorText(error)}`); }).finally(() => { input.value = ''; });
  }

  confirmReset(): void {
    const ref = this.dialog.open(ResetConfirmationDialog, { width: 'min(420px, calc(100vw - 32px))', ariaLabel: 'Confirm tracker reset' });
    ref.afterClosed().subscribe(confirmed => {
      if (!confirmed) return;
      try { this.store.reset(); this.importFailed.set(false); this.importMessage.set('Tracker data reset.'); }
      catch (error) { this.importFailed.set(true); this.importMessage.set(`Reset failed: ${this.errorText(error)}`); }
    });
  }

  private errorText(error: unknown): string { return error instanceof Error ? error.message : 'Unknown error.'; }
}

@Component({
  selector: 'app-reset-confirmation-dialog', standalone: true, imports: [MatDialogModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<h2 mat-dialog-title>Reset tracker data?</h2><mat-dialog-content><p>This clears all tracker data saved in this browser. This cannot be undone. Export a backup first if you might need this data later.</p></mat-dialog-content><mat-dialog-actions align="end"><button mat-button type="button" mat-dialog-close>Cancel</button><button mat-flat-button type="button" [mat-dialog-close]="true">Reset data</button></mat-dialog-actions>`,
})
export class ResetConfirmationDialog {}
