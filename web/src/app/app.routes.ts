import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard-page').then(m => m.DashboardPageComponent) },
  { path: 'characters', loadComponent: () => import('./features/characters/characters-page').then(m => m.CharactersPageComponent) },
  { path: 'campaign', loadComponent: () => import('./features/campaign/campaign-page').then(m => m.CampaignPageComponent) },
  { path: 'atlas', loadComponent: () => import('./features/endgame/endgame-page').then(m => m.EndgamePageComponent) },
  { path: 'builds', loadComponent: () => import('./features/build/build-page').then(m => m.BuildPageComponent) },
  { path: 'goals', loadComponent: () => import('./features/goals/goals-page').then(m => m.GoalsPageComponent) },
  { path: 'account', loadComponent: () => import('./features/account/account-page').then(m => m.AccountPageComponent) },
  { path: 'settings', loadComponent: () => import('./features/settings/settings-page').then(m => m.SettingsPageComponent) },
  { path: '**', redirectTo: 'dashboard' },
];
