import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, DOCUMENT, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatSidenav, MatSidenavModule } from '@angular/material/sidenav';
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
    <mat-sidenav-container class="tracker-shell">
      <mat-sidenav #drawer id="main-nav" class="side-nav" [mode]="mobile() ? 'over' : 'side'" [opened]="!mobile()" role="navigation" aria-label="Main navigation">
        <div class="nav-content">
          @if (mobile()) {
            <button mat-icon-button class="close-nav" type="button" (click)="drawer.close()" aria-label="Close navigation"><mat-icon>close</mat-icon></button>
          }
          <a class="brand" routerLink="/dashboard" (click)="closeOnMobile(drawer)">POE II <span>TRACKER</span></a>
          <div class="nav-label">TRACKER</div>
          <mat-nav-list aria-label="Tracker pages">
            @for (item of nav; track item.path) {
              <a mat-list-item [routerLink]="item.path" routerLinkActive="nav-active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: true }" (click)="closeOnMobile(drawer)">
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
              <a mat-menu-item routerLink="/characters" (click)="closeOnMobile(drawer)"><mat-icon>groups</mat-icon><span>Manage characters</span></a>
            </mat-menu>
          </div>
          <div class="side-footer"><a routerLink="/settings" (click)="closeOnMobile(drawer)" routerLinkActive="nav-active" ariaCurrentWhenActive="page"><mat-icon>settings</mat-icon> Settings</a></div>
        </div>
      </mat-sidenav>
      <mat-sidenav-content #content>
        <mat-toolbar class="topbar">
          @if (mobile()) { <button mat-icon-button type="button" (click)="drawer.toggle()" aria-label="Open navigation" aria-controls="main-nav" [attr.aria-expanded]="drawer.opened"><mat-icon>menu</mat-icon></button> }
          <span class="top-title">Path of Exile II <span>· Character tracker</span></span><span class="spacer"></span>
          @if (store.activeCharacter(); as character) { <span class="active-chip">{{ character.name }} · Lv {{ character.level }}</span> }
          <a mat-icon-button routerLink="/settings" aria-label="Settings"><mat-icon>settings</mat-icon></a>
        </mat-toolbar>
        <main class="page-content"><router-outlet (activate)="content.scrollTo({ top: 0 })" /></main>
      </mat-sidenav-content>
    </mat-sidenav-container>
  `,
  styles: [`
    .tracker-shell { height:100dvh; background:var(--page); color:var(--text); }
    .side-nav { width:min(268px, 90vw); background:var(--surface); color:var(--text); border-right:1px solid var(--border); }
    .nav-content { display:flex; flex-direction:column; min-height:100%; padding:16px 12px; box-sizing:border-box; position:relative; }
    .close-nav { position:absolute; top:12px; right:8px; }
    .brand { padding:8px 38px 22px 12px; color:var(--accent); font:800 17px var(--heading-font); letter-spacing:.08em; text-decoration:none; }
    .brand span { font-weight:400; }
    .nav-label { padding:14px 14px 7px; color:var(--muted); font-size:.7rem; letter-spacing:.12em; }
    mat-nav-list a, .side-footer a { border-radius:8px; color:inherit; text-decoration:none; }
    .nav-active { background:var(--accent-soft); color:var(--accent); }
    .nav-active mat-icon, .nav-active [matListItemTitle], .side-footer a.nav-active { color:var(--accent); }
    .character-picker { margin:20px 0; }
    .character-button { width:100%; justify-content:flex-start; color:inherit; }
    .character-button span { display:block; max-width:15ch; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .side-footer { margin-top:auto; }
    .side-footer a { display:flex; gap:12px; align-items:center; padding:12px; }
    .topbar { position:sticky; top:0; z-index:2; border-bottom:1px solid var(--border); background:var(--surface); color:inherit; }
    .top-title { font-size:.95rem; }
    .top-title span { color:var(--muted); }
    .spacer { flex:1; }
    .active-chip { color:var(--accent); font-size:.85rem; margin-right:12px; overflow:hidden; text-overflow:ellipsis; }
    @media(max-width:959.98px) { .top-title span,.active-chip { display:none; } }
  `],
})
export class App {
  readonly store = inject(TrackerStoreService);
  readonly mobile = toSignal(
    inject(BreakpointObserver).observe('(max-width: 959.98px)').pipe(map(state => state.matches)),
    { requireSync: true },
  );
  readonly nav = [
    { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { path: '/characters', label: 'Characters', icon: 'groups' },
    { path: '/campaign', label: 'Campaign', icon: 'flag' },
    { path: '/atlas', label: 'Atlas & Endgame', icon: 'public' },
    { path: '/builds', label: 'Builds', icon: 'construction' },
    { path: '/goals', label: 'Goals', icon: 'track_changes' },
    { path: '/account', label: 'GGG Account', icon: 'account_circle' },
  ];

  constructor() {
    const root = inject(DOCUMENT).documentElement;
    effect(() => {
      const { theme, accent, compactMode } = this.store.settings();
      root.dataset['theme'] = theme;
      root.dataset['accent'] = accent;
      root.classList.toggle('compact', compactMode);
    });
  }

  closeOnMobile(drawer: MatSidenav): void {
    if (this.mobile()) void drawer.close();
  }
}
