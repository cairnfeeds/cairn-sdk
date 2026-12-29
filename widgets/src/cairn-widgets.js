// @cairnfeeds/widgets: framework-free web components for Cairn price feeds.
//   <cairn-price feed="ETH/USD"></cairn-price>
//   <cairn-chart feed="ETH/USD" points="24"></cairn-chart>
//   <cairn-feed-status feed="ETH/USD"></cairn-feed-status>
//   <cairn-badge></cairn-badge>
// Strict-CSP safe: no inline script or style, no eval, no innerHTML (Trusted Types pass), styles through
// constructable stylesheets, no cookies, no storage, no tracking. Light / dark / auto. Reduced motion respected.
// BETA: every signer is run by Gully Labs today.
import { ageText, displayPrice, findFeed, readRounds, subscribe } from './data.js';
import { DEFAULT_CHAIN_ID } from './addresses.js';

export * from './data.js';
export const VERSION = '0.1.0';
const SITE = 'https://cairnfeeds.xyz';
const APP = 'https://app.cairnfeeds.xyz';
const SVG = 'http://www.w3.org/2000/svg';

// Cairn kit B tokens (light and dark). The host page can override any of them on the element:
//   cairn-price { --cairn-accent: #06c; --cairn-font: inherit; }
const CSS = `
:host{--c-bg:var(--cairn-bg,#FBF8F3);--c-fg:var(--cairn-fg,#2A231C);--c-muted:var(--cairn-muted,#6A5D4F);--c-line:var(--cairn-line,#DDD2C3);--c-accent:var(--cairn-accent,#A84D27);--c-fresh:var(--cairn-fresh,#47693A);--c-stale:var(--cairn-stale,#A35A00);--c-error:var(--cairn-error,#B3261E);--c-paused:var(--cairn-paused,#6A5D4F);
  display:inline-block;box-sizing:border-box;font-family:var(--cairn-font,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);color:var(--c-fg);line-height:1.35;text-align:left}
:host([hidden]){display:none}
:host([theme="dark"]){--c-bg:var(--cairn-bg,#221D16);--c-fg:var(--cairn-fg,#F1EAE0);--c-muted:var(--cairn-muted,#B7AA97);--c-line:var(--cairn-line,#3B3329);--c-accent:var(--cairn-accent,#E3906A);--c-fresh:var(--cairn-fresh,#9DC07A);--c-stale:var(--cairn-stale,#E8A23C);--c-error:var(--cairn-error,#F08073);--c-paused:var(--cairn-paused,#A79A87)}
@media (prefers-color-scheme:dark){:host(:not([theme="light"])){--c-bg:var(--cairn-bg,#221D16);--c-fg:var(--cairn-fg,#F1EAE0);--c-muted:var(--cairn-muted,#B7AA97);--c-line:var(--cairn-line,#3B3329);--c-accent:var(--cairn-accent,#E3906A);--c-fresh:var(--cairn-fresh,#9DC07A);--c-stale:var(--cairn-stale,#E8A23C);--c-error:var(--cairn-error,#F08073);--c-paused:var(--cairn-paused,#A79A87)}}
*{box-sizing:border-box}
.card{background:var(--c-bg);border:1px solid var(--c-line);border-radius:14px;padding:12px 14px;min-width:200px}
.row{display:flex;align-items:center;gap:8px;justify-content:space-between}
.pair{font-size:13px;font-weight:600;color:var(--c-muted);letter-spacing:.02em}
.price{font-size:26px;font-weight:650;font-variant-numeric:tabular-nums;min-height:35px;margin-top:2px;overflow-wrap:anywhere}
.price .cur{color:var(--c-muted);font-weight:500;margin-right:1px}
.sub{font-size:12px;color:var(--c-muted);min-height:33px;margin-top:2px}
.chip{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;border:1px solid var(--c-line);border-radius:999px;padding:2px 9px 2px 7px;white-space:nowrap;color:var(--c-fg)}
.dot{width:8px;height:8px;border-radius:50%;background:var(--c-muted);flex:none}
.s-fresh .dot{background:var(--c-fresh)}.s-stale .dot{background:var(--c-stale)}.s-paused .dot{background:var(--c-paused)}.s-error .dot,.s-empty .dot{background:var(--c-error)}
.s-fresh .dot{animation:pulse 2.4s ease-in-out 3}
@keyframes pulse{50%{opacity:.35}}
a{color:inherit}
.by{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--c-muted);text-decoration:none;margin-top:8px}
.by:hover,.by:focus-visible{color:var(--c-fg);text-decoration:underline}
.by img{width:14px;height:14px;display:block}
.inline{display:inline-flex;align-items:baseline;gap:6px;font-variant-numeric:tabular-nums}
.inline .v{display:inline-block;min-width:9ch}
.inline .dot{align-self:center}
svg{display:block;width:100%;height:auto}
.line{fill:none;stroke:var(--c-accent);stroke-width:2;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
.area{fill:var(--c-accent);opacity:.12}
.end{fill:var(--c-accent)}
.axis{font-size:11px;color:var(--c-muted);display:flex;justify-content:space-between;margin-top:4px;min-height:15px}
.plot{position:relative}
.note{font-size:12px;color:var(--c-muted);position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:8px}
dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:8px 0 0;font-size:12px}
dt{color:var(--c-muted)}dd{margin:0;font-variant-numeric:tabular-nums;text-align:right}
.badge{display:inline-block;line-height:0;border-radius:11px}
.badge img{display:block;height:44px;width:176px}
.badge:focus-visible,.by:focus-visible{outline:2px solid var(--c-accent);outline-offset:2px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (prefers-reduced-motion:reduce){.s-fresh .dot{animation:none}}
`;

let sheet = null;
function styles() {
  if (sheet) return sheet;
  sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  return sheet;
}

/** createElement helper: h('div', { class: 'x' }, child, 'text') . Text is always set as text, never as HTML. */
function h(tag, attrs, ...kids) {
  const el = tag === 'svg' || tag === 'path' || tag === 'circle' ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : String(v));
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k);
  return el;
}

const STATE_WORD = { fresh: 'Fresh', stale: 'Stale', paused: 'Paused', empty: 'No rounds yet', error: 'No answer', loading: 'Loading' };

/** Where the brand files live: next to this module, or the `assets` attribute / window.CAIRN_WIDGET_ASSETS. */
function asset(el, name) {
  const base = el.getAttribute('assets') || globalThis.CAIRN_WIDGET_ASSETS || new URL('../assets/', import.meta.url).href;
  return base.replace(/\/?$/, '/') + name;
}
function isDark(el) {
  const t = el.getAttribute('theme');
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

// On a server (no DOM) the module still imports: the classes extend an empty base and nothing is registered.
const Base = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};

class CairnElement extends Base {
  static get observedAttributes() { return ['feed', 'chain', 'rpc', 'api', 'refresh', 'theme', 'digits', 'points', 'variant', 'credit']; }
  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    this.root.adoptedStyleSheets = [styles()];
    this.data = null;
    this.error = null;
    this._off = null;
    this._mq = null;
  }
  get opts() {
    return { chainId: Number(this.getAttribute('chain')) || DEFAULT_CHAIN_ID, rpc: this.getAttribute('rpc') || undefined, api: this.getAttribute('api') || undefined, refresh: Number(this.getAttribute('refresh')) || 30 };
  }
  connectedCallback() {
    this._start();
    if (typeof matchMedia === 'function') {
      this._mq = matchMedia('(prefers-color-scheme: dark)');
      this._onMq = () => this.render();
      this._mq.addEventListener?.('change', this._onMq);
    }
  }
  disconnectedCallback() {
    this._off?.();
    this._off = null;
    this._mq?.removeEventListener?.('change', this._onMq);
  }
  attributeChangedCallback(name, a, b) {
    if (a === b || !this.isConnected) return;
    if (['feed', 'chain', 'rpc', 'api', 'refresh'].includes(name)) this._start();
    else this.render();
  }
  _start() {
    this._off?.();
    this._off = null;
    const ref = this.getAttribute('feed');
    if (!this.needsFeed) return this.render();
    if (!ref || !findFeed(ref, this.opts.chainId)) {
      this.data = null;
      this.error = new Error(ref ? `Unknown feed "${ref}"` : 'Set the feed attribute, for example feed="ETH/USD"');
      return this.render();
    }
    this.render();
    this._off = subscribe(ref, this.opts, (data, error) => {
      this.data = data;
      this.error = error;
      this.render();
      this.onData?.(data);
      this.dispatchEvent(new CustomEvent('cairn-update', { detail: { data, error: error ? String(error.message || error) : null } }));
    });
  }
  get needsFeed() { return true; }
  get state() { return this.data ? this.data.state : this.error ? 'error' : 'loading'; }
  chip() {
    const s = this.state;
    return h('span', { class: `chip s-${s}`, role: 'status' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), STATE_WORD[s]);
  }
  credit() {
    if (this.getAttribute('credit') === 'off') return null;
    const slug = this.data?.slug;
    return h('a', { class: 'by', href: slug ? `${APP}/feeds/${slug}/` : SITE, target: '_blank', rel: 'noopener' }, h('img', { src: asset(this, isDark(this) ? 'mark-color-dark.svg' : 'mark-color-light.svg'), alt: '', width: 14, height: 14 }), 'Prices by Cairn');
  }
  paint(...nodes) { this.root.replaceChildren(...nodes.filter(Boolean)); }
  render() {}
}

/** <cairn-price feed="ETH/USD" [variant="inline"] [digits="2"] [theme] [chain] [rpc] [api] [refresh] [credit="off"]> */
export class CairnPrice extends CairnElement {
  render() {
    const d = this.data;
    const digits = this.hasAttribute('digits') ? Number(this.getAttribute('digits')) : undefined;
    const text = d && d.value != null ? displayPrice(d.value, digits) : '';
    const pair = d?.pair || findFeed(this.getAttribute('feed'), this.opts.chainId)?.feed.pair || this.getAttribute('feed') || '';
    const sub = this.error && !d ? String(this.error.message || 'The chain did not answer') : d ? (d.state === 'fresh' ? `Updated ${ageText(d.ageSeconds)}` : d.state === 'stale' ? `Last round ${ageText(d.ageSeconds)}. Do not act on this price.` : d.state === 'paused' ? 'Paused by the feed owner. Do not act on this price.' : 'No round yet') : '';
    if (this.getAttribute('variant') === 'inline') {
      return this.paint(h('span', { class: `inline s-${this.state}`, title: `${pair}: ${STATE_WORD[this.state]}${sub ? '. ' + sub : ''}` }, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', { class: 'v' }, text ? '$' + text : '…'), h('span', { class: 'sr' }, `${pair}, ${STATE_WORD[this.state]}`)));
    }
    this.paint(
      h('div', { class: 'card', part: 'card' },
        h('div', { class: 'row' }, h('span', { class: 'pair', part: 'pair' }, pair), this.chip()),
        h('div', { class: 'price', part: 'price', 'aria-live': 'polite' }, text ? [h('span', { class: 'cur' }, '$'), text] : ' '),
        h('div', { class: 'sub', part: 'sub' }, sub || ' '),
        this.credit()),
    );
  }
}

/** Pure: SVG path data for a series in a w x hgt box. Returns { line, area, last: [x, y] } or null under two points. */
export function chartPath(values, w = 300, hgt = 90, pad = 4) {
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const min = Math.min(...v);
  const max = Math.max(...v);
  const span = max - min || Math.abs(max) * 0.001 || 1;
  const x = (i) => pad + (i * (w - 2 * pad)) / (v.length - 1);
  const y = (val) => pad + (hgt - 2 * pad) * (1 - (val - min) / span);
  const pts = v.map((val, i) => [Math.round(x(i) * 100) / 100, Math.round(y(val) * 100) / 100]);
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px} ${py}`).join(' ');
  return { line, area: `${line} L${pts[pts.length - 1][0]} ${hgt} L${pts[0][0]} ${hgt} Z`, last: pts[pts.length - 1], min, max };
}

/** <cairn-chart feed="ETH/USD" [points="24"] ...> : the feed's own last rounds, read from the chain. */
export class CairnChart extends CairnElement {
  constructor() { super(); this.rounds = null; this.roundsFor = 0; this.roundsError = null; }
  async onData(d) {
    if (!d || !d.roundId || d.roundId === this.roundsFor || this._loading) return;
    this._loading = true;
    try {
      this.rounds = await readRounds(this.getAttribute('feed'), { ...this.opts, limit: Number(this.getAttribute('points')) || 24, latestRound: d.roundId });
      this.roundsFor = d.roundId;
      this.roundsError = null;
    } catch (e) { this.roundsError = e; }
    this._loading = false;
    this.render();
  }
  render() {
    const d = this.data;
    const pair = d?.pair || findFeed(this.getAttribute('feed'), this.opts.chainId)?.feed.pair || this.getAttribute('feed') || '';
    const W = 300, H = 90;
    const p = this.rounds ? chartPath(this.rounds.map((r) => r.value), W, H) : null;
    const svg = h('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': p ? `${pair}: last ${this.rounds.length} rounds, low ${displayPrice(p.min)}, high ${displayPrice(p.max)}, now ${displayPrice(this.rounds[this.rounds.length - 1].value)}` : `${pair} chart` });
    if (p) svg.append(h('path', { class: 'area', d: p.area }), h('path', { class: 'line', d: p.line }), h('circle', { class: 'end', cx: p.last[0], cy: p.last[1], r: 3 }));
    const note = p ? null : this.error && !d ? 'The chain did not answer.' : this.roundsError ? 'The rounds could not be read. Trying again.' : this.rounds && this.rounds.length < 2 ? 'Not enough rounds yet to draw a line.' : 'Reading rounds…';
    const first = this.rounds?.[0], last = this.rounds?.[this.rounds.length - 1];
    const span = first && last ? last.updatedAt - first.updatedAt : 0;
    this.paint(
      h('div', { class: 'card', part: 'card' },
        h('div', { class: 'row' }, h('span', { class: 'pair' }, pair), this.chip()),
        h('div', { class: 'price' }, d && d.value != null ? [h('span', { class: 'cur' }, '$'), displayPrice(d.value)] : ' '),
        h('div', { class: 'plot' }, svg, note && h('div', { class: 'note' }, note)),
        h('div', { class: 'axis' }, h('span', {}, p ? `${this.rounds.length} rounds${span ? ', ' + (span >= 172800 ? Math.round(span / 86400) + ' d' : Math.round(span / 3600) + ' h') : ''}` : ' '), h('span', {}, p ? `${displayPrice(p.min)} to ${displayPrice(p.max)}` : '')),
        this.credit()),
    );
  }
}

/** <cairn-feed-status feed="ETH/USD" ...> : state, age, round and the feed's rules. */
export class CairnFeedStatus extends CairnElement {
  render() {
    const d = this.data;
    const hit = findFeed(this.getAttribute('feed'), this.opts.chainId);
    const pair = d?.pair || hit?.feed.pair || this.getAttribute('feed') || '';
    // The rules come from the address book, so every row is drawn at once and only the first one waits for the chain:
    // the card keeps its height while it loads (no layout shift).
    const f = hit?.feed, net = hit?.net;
    const rows = hit ? [
      ['Last round', d ? (d.roundId ? `#${d.roundId}, ${ageText(d.ageSeconds)}` : 'none yet') : this.error ? 'not read yet, trying again' : '…'],
      f.heartbeat ? ['Heartbeat', `${Math.round(f.heartbeat / 60)} min`] : null,
      f.deviationBps ? ['Moves on', `${f.deviationBps / 100}%`] : null,
      f.staleAfter ? ['Stale after', `${Math.round(f.staleAfter / 60)} min`] : null,
      ['Signers', `${net.threshold} of ${net.signers.length} must agree`],
      ['Network', net.name],
      ['Stage', `${net.stage[0].toUpperCase()}${net.stage.slice(1)}`],
    ].filter(Boolean) : [];
    const dl = h('dl', {});
    for (const [k, v] of rows) dl.append(h('dt', {}, k), h('dd', {}, v));
    this.paint(
      h('div', { class: 'card', part: 'card' },
        h('div', { class: 'row' }, h('span', { class: 'pair' }, pair), this.chip()),
        hit ? dl : h('div', { class: 'sub' }, String(this.error?.message || 'Set the feed attribute')),
        this.credit()),
    );
  }
}

/** <cairn-badge [theme]> : the Cairn kit badge (official file, unchanged), linked to the Cairn site. */
export class CairnBadge extends CairnElement {
  get needsFeed() { return false; }
  render() {
    this.paint(h('a', { class: 'badge', href: SITE, target: '_blank', rel: 'noopener', 'aria-label': 'Prices by Cairn (opens the Cairn site)' }, h('img', { src: asset(this, isDark(this) ? 'powered-by-cairn-dark.svg' : 'powered-by-cairn-light.svg'), alt: 'Powered by Cairn', width: 176, height: 44 })));
  }
}

/** Register the elements. Called on import; safe to call twice. */
export function defineCairnWidgets(registry = globalThis.customElements) {
  if (!registry) return;
  for (const [name, cls] of [['cairn-price', CairnPrice], ['cairn-chart', CairnChart], ['cairn-feed-status', CairnFeedStatus], ['cairn-badge', CairnBadge]]) if (!registry.get(name)) registry.define(name, cls);
}
if (typeof HTMLElement !== 'undefined') defineCairnWidgets();
