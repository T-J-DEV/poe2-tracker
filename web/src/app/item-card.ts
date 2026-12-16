import { Component, Input, signal } from '@angular/core';
import { Item, SLOT, cleanGameText, NamedValue, Mod } from './models';

function nv(p: NamedValue, sep = ' · '): string {
  return cleanGameText((p.name ?? '') + (p.values?.length
    ? sep + p.values.map(v => Array.isArray(v) ? v[0] : v).join(', ')
    : ''));
}

@Component({
  selector: 'app-item-card',
  template: `
    <article class="item" [class.expanded]="open()" role="button" tabindex="0"
             [attr.aria-expanded]="open()" (click)="toggle()"
             (keydown.enter)="toggle()" (keydown.space.prevent)="toggle()">
      @if (item.icon) { <img [src]="item.icon" alt="" loading="lazy"> } @else { <div></div> }
      <div>
        <div class="slot">{{ slot }}</div>
        <div class="itemname" [class]="'itemname r-' + (item.rarity || 'Normal')">{{ item.name || item.baseType || 'Unknown item' }}</div>
        <div class="itembase">{{ item.baseType || item.typeLine || '' }}</div>
        <div class="itemmeta">{{ item.rarity || 'Normal' }}{{ item.ilvl ? ' · item level ' + item.ilvl : '' }}{{ item.identified === false ? ' · unidentified' : '' }}{{ item.corrupted ? ' · corrupted' : '' }}</div>
      </div>
      <div class="itemmods">
        @for (line of lines(); track line) {
          @if (line.startsWith('req:')) { <div class="mod req">{{ line.slice(4) }}</div> }
          @else if (line.startsWith('sub:')) { <div class="mod sub">{{ line.slice(4) }}</div> }
          @else if (line.startsWith('prop:')) { <div class="mod prop">{{ line.slice(5) }}</div> }
          @else { <div class="mod">{{ line }}</div> }
        } @empty { <span class="sub">No additional properties supplied</span> }
      </div>
    </article>`,
})
export class ItemCardComponent {
  @Input({ required: true }) item!: Item;
  readonly open = signal(false);
  toggle(): void { this.open.update(v => !v); }
  get slot(): string { return SLOT[this.item.inventoryId ?? ''] ?? this.item.inventoryId ?? 'Equipment'; }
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