import { Component, Input } from '@angular/core';
import { MatExpansionModule } from '@angular/material/expansion';
import { Item, SLOT, cleanGameText, NamedValue, Mod } from './models';

function nv(p: NamedValue, sep = ' · '): string {
  return cleanGameText((p.name ?? '') + (p.values?.length
    ? sep + p.values.map(v => Array.isArray(v) ? v[0] : v).join(', ')
    : ''));
}

@Component({
  selector: 'app-item-card',
  imports: [MatExpansionModule],
  template: `
    <mat-expansion-panel [class]="'item r-' + (item.rarity || 'Normal')">
      <mat-expansion-panel-header>
        <mat-panel-title>
          <span class="itemtitle">
            @if (item.icon) { <img [src]="item.icon" alt="" loading="lazy"> }
            <span class="itemnames">
              <span class="slot">{{ slot }}</span>
              <span class="itemname">{{ item.name || item.baseType || 'Unknown item' }}</span>
            </span>
          </span>
        </mat-panel-title>
        <mat-panel-description class="itemmeta">{{ metaLine }}</mat-panel-description>
      </mat-expansion-panel-header>
      <div class="itembody">
        <div class="itembase">{{ item.baseType || item.typeLine || '' }}</div>
        <div class="itemmods">
          @for (line of lines(); track line) {
            @if (line.startsWith('req:')) { <div class="mod req">{{ line.slice(4) }}</div> }
            @else if (line.startsWith('sub:')) { <div class="mod sub">{{ line.slice(4) }}</div> }
            @else if (line.startsWith('prop:')) { <div class="mod prop">{{ line.slice(5) }}</div> }
            @else { <div class="mod">{{ line }}</div> }
          } @empty { <span class="sub">No additional properties supplied</span> }
        </div>
      </div>
    </mat-expansion-panel>`,
})
export class ItemCardComponent {
  @Input({ required: true }) item!: Item;
  get slot(): string { return SLOT[this.item.inventoryId ?? ''] ?? this.item.inventoryId ?? 'Equipment'; }
  get metaLine(): string {
    const it = this.item;
    return [it.rarity || 'Normal', it.ilvl ? 'item level ' + it.ilvl : '',
      it.identified === false ? 'unidentified' : '', it.corrupted ? 'corrupted' : '',
    ].filter(Boolean).join(' · ');
  }
  lines(): string[] {
    const it = this.item;
    const mods: Mod[] = [...(it.implicitMods ?? []), ...(it.explicitMods ?? [])];
    const req = (it.requirements ?? []).map(p => nv(p, ' '));
    return [
      ...(it.properties ?? []).map(p => 'prop:' + nv(p)),
      ...mods.map(m => cleanGameText(m.description ?? m)),
      ...(it.additionalProperties ?? []).map(p => 'prop:' + nv(p)),
      ...(it.descrText ? ['sub:' + cleanGameText(it.descrText)] : []),
      ...(req.length ? ['req:Requires ' + req.join(' · ')] : []),
    ];
  }
}