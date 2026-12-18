// Run in the console on /account in a signed-out development build.
// Resize the viewport and rerun. Reload to discard the in-memory fixture.
(async () => {
  const page = ng.getComponent(document.querySelector('app-account-page'));
  const svc = page.svc;
  const item = {
    icon: '/favicon.ico', inventoryId: 'Weapon', rarity: 'Unique', ilvl: 82,
    name: 'The Everlasting Crown of the Twilight King', baseType: 'Greathelm',
    corrupted: true, identified: false, explicitMods: ['+35% to Fire Resistance'],
  };
  const character = {
    name: 'LayoutTestStormweaver', class: 'Stormweaver', level: 82, league: 'Standard',
    experience: 1200000000, equipment: Array(6).fill(item), jewels: [item],
    skills: [{ name: 'Lightning Conduit', typeLine: 'Spell' }], passives: { hashes: [123, 456] },
  };
  svc.status.set({ connected: true, characters: [character] });
  svc.selected.set(character.name);
  svc.character.set(character);
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const failures = [];
  for (const tab of page.tabs) {
    svc.pane.set(tab.id);
    await frame();
    const panel = document.querySelector('mat-tab-nav-panel');
    const shell = document.querySelector('.shell');
    if (!panel.innerText.trim() || shell.scrollWidth > shell.clientWidth + 1) failures.push(tab.label);
    if (tab.id !== 'equipment' && tab.id !== 'overview') continue;
    const headers = panel.querySelectorAll('mat-expansion-panel-header');
    if (!headers.length) throw Error('No item headers');
    for (const header of headers) {
      const name = header.querySelector('.itemname').getBoundingClientRect();
      const meta = header.querySelector('.itemmeta').getBoundingClientRect();
      if (!meta.height || meta.top < name.bottom || meta.bottom > header.getBoundingClientRect().bottom + 1) {
        failures.push(`${tab.label}: crowded or hidden metadata`);
        break;
      }
    }
  }
  svc.pane.set('equipment');
  await frame();
  if (failures.length) throw Error(failures.join(', '));
  return 'Account layout passed';
})();
