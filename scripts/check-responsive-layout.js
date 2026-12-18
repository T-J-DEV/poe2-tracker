// Run in the browser console on the tracker with a demo profile.
// Each route must survive resizing without a reload or horizontal scrolling.
(async () => {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;inset:0;height:800px;border:0;z-index:1000';
  frame.title = 'Responsive layout check';
  document.body.append(frame);
  const failures = [];
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  try {
    for (const route of ['dashboard', 'characters', 'campaign', 'atlas', 'builds', 'goals', 'account', 'settings']) {
      frame.style.width = '1440px';
      await new Promise(resolve => {
        frame.onload = resolve;
        frame.src = '/' + route;
      });
      const doc = frame.contentDocument;
      for (let i = 0; i < 100 && !doc.querySelector('router-outlet + *'); i++) await wait(50);
      await doc.fonts.ready;
      for (const width of [1440, 360, 768, 1024]) {
        frame.style.width = `${width}px`;
        // Wait for the embedded viewport to resize and the drawer transition to finish.
        for (let i = 0; i < 40; i++) {
          const right = doc.querySelector('mat-sidenav')?.getBoundingClientRect().right;
          if (frame.contentWindow.innerWidth === width && (width < 960 ? right <= 1 : right > 1)) break;
          await wait(50);
        }
        await wait(400);
        const page = doc.querySelector('main.page-content');
        const drawer = doc.querySelector('mat-sidenav');
        const menu = doc.querySelector('[aria-label="Open navigation"]');
        const mobile = width < 960;
        if (doc.location.pathname !== '/' + route || !page?.innerText.trim()) failures.push(`${route}: missing content`);
        if (!!menu !== mobile || !drawer || (drawer.getBoundingClientRect().right > 1) === mobile) failures.push(`${route} ${width}: navigation`);
        for (const el of [page, doc.querySelector('mat-sidenav-content')]) {
          if (el && el.scrollWidth > el.clientWidth + 1) failures.push(`${route} ${width}: ${el.tagName} overflow`);
        }
      }
    }
  } finally {
    frame.remove();
  }
  if (failures.length) throw Error(failures.join(', '));
  return 'Responsive layout passed';
})();
