import { Component, Input, computed } from '@angular/core';
import { Snapshot, fmt } from './models';

@Component({
  selector: 'app-spark',
  template: `
    @if (points()) {
      <svg class="history" viewBox="0 0 1000 190" preserveAspectRatio="none" role="img"
           [attr.aria-label]="note()">
        <defs>
          <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#d3a45d" stop-opacity=".35" />
            <stop offset="1" stop-color="#d3a45d" stop-opacity="0" />
          </linearGradient>
        </defs>
        <polygon [attr.points]="'10,170 ' + points() + ' 990,170'" fill="url(#sparkFill)" />
        <polyline [attr.points]="points()" fill="none" stroke="#d3a45d" stroke-width="3" />
        @for (p of dots(); track p) { <circle [attr.cx]="p.split(',')[0]" [attr.cy]="p.split(',')[1]" r="4" fill="#f0cb83" /> }
      </svg>
    }
    <div class="history-note">{{ note() }}</div>`,
})
export class SparkComponent {
  @Input({ required: true }) history: Snapshot[] = [];

  private readonly xy = computed(() => {
    const h = this.history;
    if (h.length < 2) return null;
    const W = 1000, H = 180, p = 10;
    const min = Math.min(...h.map(x => x.xp)), max = Math.max(...h.map(x => x.xp));
    const span = Math.max(1, max - min);
    return h.map((v, i) => {
      const x = p + i / (h.length - 1) * (W - 2 * p);
      const y = H - p - (v.xp - min) / span * (H - 2 * p - 18);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
  });

  readonly points = computed(() => (this.xy() ?? []).join(' '));
  readonly dots = computed(() => this.xy() ?? []);
  readonly note = computed(() => {
    const h = this.history;
    if (h.length < 2) return h.length
      ? 'First snapshot recorded. Return after another session to build the progression chart.'
      : 'No snapshots recorded yet.';
    const last = h[h.length - 1], first = h[0];
    return `${h.length} snapshots · ${fmt(last.xp - first.xp)} XP gained · level ${first.level} → ${last.level}`;
  });
}