import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatListModule } from '@angular/material/list';
import { TrackerStoreService } from './tracker-store.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatSidenavModule, MatToolbarModule, MatButtonModule, MatIconModule, MatMenuModule, MatListModule],
  template: `
    <mat-sidenav-container class="tracker-shell" [attr.data-theme]="settings().theme" [attr.data-accent]="settings().accent" [class.theme-dark]="settings().theme === 'dark'" [class.theme-light]="settings().theme === 'light'">
      <mat-sidenav #drawer class="side-nav" [mode]="compact() ? 'over' : 'side'" [opened]="!compact()" role="navigation" aria-label="Main navigation">
        <a class="brand" routerLink="/dashboard" (click)="closeOnCompact(drawer)">POE II <span>TRACKER</span></a>
        <div class="nav-label">TRACKER</div>
        <mat-nav-list aria-label="Tracker pages">
          @for (item of nav; track item.path) {
            <a mat-list-item [routerLink]="item.path" routerLinkActive="nav-active" [routerLinkActiveOptions]="{ exact: true }" (click)="closeOnCompact(drawer)">
              <mat-icon matListItemIcon aria-hidden="true">{{ item.icon }}</mat-icon><span matListItemTitle>{{ item.label }}</span>
            </a>
          }
        </mat-nav-list>
        <div class="character-picker"><div class="nav-label">ACTIVE CHARACTER</div>
          <button mat-button class="character-button" [matMenuTriggerFor]="characterMenu" aria-label="Select active character"><mat-icon>person</mat-icon><span>{{ store.activeCharacter()?.name || 'No character selected' }}</span><mat-icon>arrow_drop_down</mat-icon></button>
          <mat-menu #characterMenu="matMenu" aria-label="Choose active character">
            @for (character of store.characters(); track character.id) {
              <button mat-menu-item (click)="store.selectCharacter(character.id)"><mat-icon aria-hidden="true">{{ character.id === store.activeCharacter()?.id ? 'check' : 'person_outline' }}</mat-icon><span>{{ character.name }} · Lv {{ character.level }}</span></button>
            } @empty { <button mat-menu-item disabled>No characters yet</button> }
            <a mat-menu-item routerLink="/characters"><mat-icon>groups</mat-icon><span>Manage characters</span></a>
          </mat-menu>
        </div>
        <div class="side-footer"><a routerLink="/settings" routerLinkActive="nav-active"><mat-icon>settings</mat-icon> Settings</a></div>
      </mat-sidenav>
      <mat-sidenav-content>
        <mat-toolbar class="topbar">
          @if (compact()) { <button mat-icon-button type="button" (click)="drawer.toggle()" aria-label="Open navigation"><mat-icon>menu</mat-icon></button> }
          <span class="top-title">Path of Exile II <span>· Character tracker</span></span><span class="spacer"></span>
          @if (store.activeCharacter(); as character) { <span class="active-chip">{{ character.name }} · Lv {{ character.level }}</span> }
          <a mat-icon-button routerLink="/settings" aria-label="Settings"><mat-icon>settings</mat-icon></a>
        </mat-toolbar>
        <main class="page-content"><router-outlet /></main>
      </mat-sidenav-content>
    </mat-sidenav-container>
  `,
  styles: [`
    :host { display:block; min-height:100dvh; }
    .tracker-shell { min-height:100dvh; background:var(--app-bg, #111316); color:var(--app-fg, #ece7dc); }
    .side-nav { width:256px; padding:20px 12px; box-sizing:border-box; background:var(--surface-1, #191c20); border-right:1px solid var(--border, #34383d); }
    .brand { display:block; padding:8px 14px 30px; color:var(--accent, #d99b51); font-weight:800; letter-spacing:.12em; text-decoration:none; }
    .brand span { color:inherit; font-weight:400; }.nav-label { padding:14px 14px 7px; color:var(--muted, #92979d); font-size:.68rem; letter-spacing:.12em; }
    mat-nav-list a, .side-footer a { border-radius:8px; color:inherit; text-decoration:none; }.nav-active { background:color-mix(in srgb, var(--accent, #d99b51) 16%, transparent); color:var(--accent, #d99b51)!important; }
    .character-picker { margin-top:24px; }.character-button { width:100%; justify-content:flex-start; color:inherit; }.character-button span { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .side-footer { position:absolute; bottom:16px; left:24px; right:24px; }.side-footer a { display:flex; gap:12px; align-items:center; padding:12px; }
    .topbar { position:sticky; top:0; z-index:2; border-bottom:1px solid var(--border, #34383d); background:var(--surface-1, #191c20); color:inherit; }
    .top-title { font-size:.95rem; }.top-title span { color:var(--muted, #92979d); }.spacer { flex:1; }.active-chip { color:var(--accent, #d99b51); font-size:.85rem; margin-right:12px; }
    .page-content { max-width:1500px; margin:auto; padding:24px; }
    @media(max-width:900px) { .top-title span,.active-chip { display:none; } }
    @media(max-width:700px) { .page-content { padding:14px; } }
  `],
})
export class App {
  readonly store = inject(TrackerStoreService);
  readonly settings = this.store.settings;
  readonly compact = computed(() => typeof window !== 'undefined' && window.innerWidth < 960);
  readonly nav = [
    { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { path: '/characters', label: 'Characters', icon: 'groups' },
    { path: '/campaign', label: 'Campaign', icon: 'flag' },
    { path: '/atlas', label: 'Atlas & Endgame', icon: 'public' },
    { path: '/builds', label: 'Builds', icon: 'construction' },
    { path: '/goals', label: 'Goals', icon: 'track_changes' },
    { path: '/account', label: 'GGG Account', icon: 'account_circle' },
  ];
  closeOnCompact(drawer: { close(): void }): void { if (this.compact()) drawer.close(); }
}
