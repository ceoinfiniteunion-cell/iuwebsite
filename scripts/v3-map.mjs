// Redesign v3: bakes design/v3/europe-dots.html (d3 + world-atlas from the network) into a static SVG once.
// Output: assets/img/europe-dots.svg (dark) and europe-dots-light.svg. Usage: node scripts/v3-map.mjs
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { startServer } from './lib/design-server.mjs';
import { V3 } from './lib/capture-v3.mjs';
const srv = await startServer(V3);
const b = await chromium.launch();
try {
  for (const [q, out] of [['', 'europe-dots.svg'], ['?theme=light', 'europe-dots-light.svg']]) {
    const p = await b.newPage();
    await p.goto(`http://127.0.0.1:${srv.port}/europe-dots.html${q}`);
    await p.waitForSelector('#map circle', { timeout: 30000 });
    const svg = await p.evaluate(light => {
      const s = document.querySelector('#map').cloneNode(true);
      s.removeAttribute('id'); s.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const st = document.createElementNS('http://www.w3.org/2000/svg', 'style');
      st.textContent = `@keyframes p{0%,100%{opacity:1}50%{opacity:.55}}.hi{fill:#d40000;animation:p 2.4s ease-in-out infinite}.lo{fill:${light ? '#c9c5c0' : '#3a3a3c'}}@media (prefers-reduced-motion:reduce){.hi{animation:none}}`;
      s.prepend(st);
      s.querySelectorAll('circle').forEach(c => { ['cx', 'cy', 'r'].forEach(a => c.setAttribute(a, (+c.getAttribute(a)).toFixed(2).replace(/\.?0+$/, ''))); });
      return s.outerHTML;
    }, !!q);
    fs.writeFileSync('assets/img/' + out, svg + '\n');
    console.log(out, (svg.length / 1024).toFixed(1) + ' KB', (svg.match(/<circle/g) || []).length + ' dots');
    await p.close();
  }
} finally { await b.close(); srv.close(); }
