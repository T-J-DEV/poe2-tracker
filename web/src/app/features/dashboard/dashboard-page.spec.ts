import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it } from 'vitest';
import { DashboardPageComponent } from './dashboard-page';
import { CAMPAIGN_ACTS } from '../campaign/campaign-data';

afterEach(() => localStorage.clear());

it('shows progress across the full checklist, not just Act 1', () => {
  const fixture = TestBed.createComponent(DashboardPageComponent);
  const store = fixture.componentInstance.store;
  const character = store.characters()[0];
  store.setCampaign(character.id, {
    ...character.campaign,
    completedCheckpointIds: CAMPAIGN_ACTS[0].checkpoints.map(point => point.id),
    currentActId: CAMPAIGN_ACTS[1].id,
  });
  fixture.detectChanges();
  const dashboard: HTMLElement = fixture.nativeElement;
  const total = CAMPAIGN_ACTS.flatMap(act => act.checkpoints).length;
  const percent = Math.round(100 * CAMPAIGN_ACTS[0].checkpoints.length / total);
  expect(dashboard.querySelector('.ring')?.textContent).toContain(`${percent}%`);
  expect(dashboard.querySelector('.progress-copy')?.textContent).toContain(CAMPAIGN_ACTS[1].label);
  expect(dashboard.textContent).toContain(CAMPAIGN_ACTS[1].checkpoints[0].label);
});
