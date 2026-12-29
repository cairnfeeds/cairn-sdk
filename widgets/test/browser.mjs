// Real-browser check of the widgets under a strict CSP with Trusted Types enforced.
// node test/browser.mjs       needs `playwright` or `playwright-core` (PLAYWRIGHT=<module path> to point at one,
//                             BROWSER_CHANNEL=msedge|chrome to use an installed browser). Reads Kinetiq Elysium live.
// OFFLINE=1 answers the chain reads from a fixture instead (no network), for boxes without a route to the RPC.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { start } from '../demo/serve.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
async function loadPlaywright() {
  for (const name of [process.env.PLAYWRIGHT, 'playwright', 'playwright-core'].filter(Boolean)) {
    try { return await import(path.isAbsolute(name) ? pathToFileURL(require.resolve(name)).href : name); } catch { /* next */ }
  }
  console.log('SKIP: playwright is not installed here');
  process.exit(0);
}
const pw = await loadPlaywright();
const chromium = pw.chromium || pw.default.chromium;
const PORT = Number(process.env.PORT) || 4821;
const server = await start(PORT);
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
const T = Math.floor(Date.now() / 1000);
const findings = [];
let checks = 0;
const ok = (cond, what) => { checks++; if (!cond) findings.push(what); };

for (const [width, height] of [[390, 844], [768, 1024], [1440, 900], [1920, 1080]]) {
  for (const scheme of ['dark', 'light']) {
    for (const motion of width === 1440 ? ['no-preference', 'reduce'] : ['no-preference']) {
      const tag = `${width} ${scheme}${motion === 'reduce' ? ' reduced-motion' : ''}`;
      const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, reducedMotion: motion });
      const page = await ctx.newPage();
      const errors = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.addInitScript(() => {
        window.__csp = [];
        document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
        window.__cls = 0;
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
      });
      if (process.env.OFFLINE) {
        await page.route('https://rpc.railhaus.xyz/**', async (route) => {
          const body = JSON.parse(route.request().postData());
          const result = (c) => (c.params[0].data === '0x97c5ccb1' ? '0x' + w(30) + w(167393106235n) + w(T - 240) + w(2) + w(0) + w(0) : (() => { const id = parseInt(c.params[0].data.slice(10), 16); return '0x' + w(id) + w(160000000000n + BigInt(id) * 250000000n) + w(T - (30 - id) * 3600) + w(T) + w(id); })());
          await route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body.map((c) => ({ jsonrpc: '2.0', id: c.id, result: result(c) }))) });
        });
      }
      await page.goto(`http://127.0.0.1:${PORT}/demo/`);
      const price = (sel) => page.locator(sel).first().evaluate((el) => el.shadowRoot.textContent);
      try {
        await page.waitForFunction(() => [...document.querySelectorAll('cairn-price:not([variant])')].every((el) => /\$\s*[\d,]+/.test(el.shadowRoot.textContent)), null, { timeout: 45_000 });
        await page.waitForFunction(() => [...document.querySelectorAll('cairn-chart')].every((el) => el.shadowRoot.querySelector('path.line') || /Not enough rounds/.test(el.shadowRoot.textContent)), null, { timeout: 45_000 });
      } catch { ok(false, `${tag}: widgets did not fill in 45 s (${await price('cairn-price')})`); }
      const r = await page.evaluate(() => {
        const q = (s) => [...document.querySelectorAll(s)];
        const badge = document.querySelector('cairn-badge').shadowRoot.querySelector('img');
        const dot = document.querySelector('cairn-price').shadowRoot.querySelector('.dot');
        const card = document.querySelector('cairn-price').shadowRoot.querySelector('.card');
        return {
          prices: q('cairn-price').map((el) => el.shadowRoot.textContent),
          chips: q('cairn-price:not([variant])').map((el) => el.shadowRoot.querySelector('.chip').textContent),
          charts: q('cairn-chart').map((el) => !!el.shadowRoot.querySelector('path.line') || /Not enough rounds/.test(el.shadowRoot.textContent)),
          status: q('cairn-feed-status').map((el) => el.shadowRoot.textContent),
          badge: badge.complete && badge.naturalWidth > 0, badgeSrc: badge.getAttribute('src'),
          marks: q('cairn-price:not([variant])').map((el) => { const i = el.shadowRoot.querySelector('.by img'); return i.complete && i.naturalWidth > 0; }),
          sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          csp: window.__csp, cls: window.__cls,
          anim: getComputedStyle(dot).animationName, bg: getComputedStyle(card).backgroundColor,
          overflow: q('cairn-price, cairn-chart, cairn-feed-status').filter((el) => { const c = el.shadowRoot.querySelector('.card'); return c && c.scrollWidth > c.clientWidth + 1; }).length,
        };
      });
      ok(r.prices.every((t) => /\$\s*[\d,]+/.test(t)), `${tag}: a price is missing: ${JSON.stringify(r.prices)}`);
      ok(r.chips.every((t) => ['Fresh', 'Stale', 'Paused'].includes(t)), `${tag}: state chips ${JSON.stringify(r.chips)}`);
      ok(r.charts.every(Boolean), `${tag}: a chart did not draw`);
      ok(/must agree/.test(r.status[0]) && /Beta/.test(r.status[0]) && !/audit/i.test(r.status[0]), `${tag}: feed status rows missing`);
      ok(/Unknown feed/.test(r.status[1]), `${tag}: an unknown feed must say so`);
      ok(r.badge && r.marks.every(Boolean), `${tag}: a brand image did not load`);
      ok(r.badgeSrc.endsWith(scheme === 'dark' ? 'powered-by-cairn-dark.svg' : 'powered-by-cairn-light.svg'), `${tag}: badge file ${r.badgeSrc}`);
      ok(r.bg === (scheme === 'dark' ? 'rgb(34, 29, 22)' : 'rgb(251, 248, 243)'), `${tag}: card ground ${r.bg}`);
      ok(!r.sideways && !r.overflow, `${tag}: sideways scroll or a clipped card`);
      ok(r.csp.length === 0, `${tag}: CSP violations ${JSON.stringify(r.csp)}`);
      ok(errors.length === 0, `${tag}: console errors ${JSON.stringify(errors)}`);
      ok(r.cls <= 0.02, `${tag}: layout shift ${r.cls.toFixed(4)}`);
      if (motion === 'reduce') ok(r.anim === 'none', `${tag}: the dot still animates (${r.anim})`);
      // explicit theme attribute beats the OS setting
      await page.click('#theme'); // dark
      const forced = await page.evaluate(() => getComputedStyle(document.querySelector('cairn-price').shadowRoot.querySelector('.card')).backgroundColor);
      ok(forced === 'rgb(34, 29, 22)', `${tag}: theme="dark" not applied (${forced})`);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `widgets-${width}-${scheme}${motion === 'reduce' ? '-reduced' : ''}.png`), fullPage: true });
      console.log(`${tag}: ${r.prices[0].replace(/\s+/g, ' ').slice(0, 60)} | cls ${r.cls.toFixed(4)}`);
      await ctx.close();
    }
  }
}
await browser.close();
server.close();
if (findings.length) { console.log(`WIDGET BROWSER CHECK FAILED: ${findings.length} of ${checks}`); for (const f of findings) console.log(' - ' + f); process.exit(1); }
console.log(`WIDGET BROWSER CHECK PASSED: ${checks} checks`);
