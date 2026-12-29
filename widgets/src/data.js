// Data layer of the Cairn widgets. No dependency, works in a browser and in Node 18+.
// Reads a feed straight from the chain (JSON-RPC, keyless public RPC by default) or from a read API.
// Everything on a page shares one cache and one poller per feed, so ten widgets cost one read.
import { DEPLOYMENTS, DEFAULT_CHAIN_ID } from './addresses.js';

const SEL = { readFlagged: '0x97c5ccb1', getRoundData: '0x9a6fc8f5' };
export const MARKET_STATUS = ['unknown', 'pre', 'regular', 'post', 'overnight', 'closed'];
const BATCH = 5;
const word = (hex, i) => hex.slice(2 + i * 64, 2 + (i + 1) * 64);
const u = (w) => BigInt('0x' + (w || '0'));
const i256 = (w) => { const v = u(w); return v >= 1n << 255n ? v - (1n << 256n) : v; };
export const slugOf = (pair) => String(pair).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Exact decimal text of an integer answer. */
export function formatAnswer(answer, decimals) {
  const neg = answer < 0n;
  const s = (neg ? -answer : answer).toString().padStart(decimals + 1, '0');
  const int = s.slice(0, s.length - decimals);
  const frac = decimals ? s.slice(s.length - decimals).replace(/0+$/, '') : '';
  return `${neg ? '-' : ''}${int}${frac ? '.' + frac : ''}`;
}

/** Price text for people: thousands separators, digits that fit the size of the number. */
export function displayPrice(value, digits, locale) {
  if (!Number.isFinite(value)) return '';
  const d = digits ?? (value >= 1000 ? 2 : value >= 1 ? 4 : 6);
  return new Intl.NumberFormat(locale, { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d }).format(value);
}

/** "3 min ago" style age, in plain words. */
export function ageText(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '';
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86400)} d ago`;
}

/** Find the feed and its network. `ref` = pair, slug or address. Returns null when unknown. */
export function findFeed(ref, chainId = DEFAULT_CHAIN_ID) {
  const net = DEPLOYMENTS[chainId];
  if (!net || !ref) return null;
  const r = String(ref).trim();
  const feed = /^0x[0-9a-fA-F]{40}$/.test(r) ? Object.values(net.feeds).find((f) => f.address.toLowerCase() === r.toLowerCase()) : net.feeds[slugOf(r)];
  return feed ? { feed, net } : null;
}
export const listFeeds = (chainId = DEFAULT_CHAIN_ID) => Object.values(DEPLOYMENTS[chainId]?.feeds || {});

// One request at a time per gateway for the whole page: a public gateway refuses bursts, so every
// widget waits its turn instead of all asking at once.
const lanes = new Map();
function rpcBatch(rpcUrl, calls, fetchFn) {
  const prev = lanes.get(rpcUrl) || Promise.resolve();
  const run = prev.catch(() => {}).then(() => rpcBatchNow(rpcUrl, calls, fetchFn));
  lanes.set(rpcUrl, run.catch(() => {}));
  return run;
}
async function rpcBatchNow(rpcUrl, calls, fetchFn) {
  const out = [];
  for (let i = 0; i < calls.length; i += BATCH) {
    const part = calls.slice(i, i + BATCH);
    if (i) await sleep(250);
    let done = null;
    let err = null;
    // a busy public gateway may refuse a read: try again with a growing pause before giving up
    for (const wait of [0, 800, 2000, 4000, 8000]) {
      if (wait) await sleep(wait);
      try {
        const res = await fetchFn(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(part.map((c, id) => ({ jsonrpc: '2.0', id, method: c[0], params: c[1] }))) });
        if (!res.ok) throw new Error('rpc ' + res.status);
        const j = await res.json();
        const byId = new Map((Array.isArray(j) ? j : [j]).map((x) => [x.id, x]));
        done = part.map((_, id) => { const x = byId.get(id); if (!x || x.error || typeof x.result !== 'string') throw new Error('read refused'); return x.result; });
        err = null;
        break;
      } catch (e) { err = e; }
    }
    if (err) throw err;
    out.push(...done);
  }
  return out;
}

function shape(feed, net, f, nowS) {
  const answer = f.answer;
  const price = f.roundId ? formatAnswer(answer, feed.decimals) : null;
  const age = f.roundId ? Math.max(0, nowS - f.updatedAt) : null;
  const state = f.paused ? 'paused' : !f.roundId ? 'empty' : f.stale ? 'stale' : 'fresh';
  return { pair: feed.pair, slug: feed.slug, address: feed.address, chainId: net.chainId, network: net.name, decimals: feed.decimals, roundId: f.roundId, price, value: price == null ? null : Number(price), updatedAt: f.updatedAt || null, ageSeconds: age, stale: f.stale, paused: f.paused, marketStatus: MARKET_STATUS[f.marketStatus] || 'unknown', state, heartbeat: feed.heartbeat ?? null, staleAfter: feed.staleAfter ?? null, deviationBps: feed.deviationBps ?? null, threshold: net.threshold, signers: net.signers.length, audited: net.audited, stage: net.stage };
}

/**
 * Read one feed. Options: { chainId, rpc, api, fetch, now }.
 * With `api` the read goes to `GET {api}/v1/feeds/{slug}`; otherwise to the chain.
 */
export async function readFeed(ref, o = {}) {
  const hit = findFeed(ref, o.chainId);
  if (!hit) throw new Error(`Unknown Cairn feed "${ref}"`);
  const { feed, net } = hit;
  const fetchFn = o.fetch || globalThis.fetch.bind(globalThis);
  const nowS = o.now ?? Math.floor(Date.now() / 1000);
  if (o.api) {
    const res = await fetchFn(`${o.api.replace(/\/$/, '')}/v1/feeds/${feed.slug}`);
    if (!res.ok) throw new Error('api ' + res.status);
    const j = await res.json();
    return shape(feed, net, { roundId: Number(j.roundId || 0), answer: BigInt(j.answer || '0'), updatedAt: Number(j.updatedAt || 0), marketStatus: Math.max(0, MARKET_STATUS.indexOf(j.marketStatus)), stale: !!j.stale, paused: !!j.paused }, nowS);
  }
  const [rf] = await rpcBatch(o.rpc || net.rpcUrl, [['eth_call', [{ to: feed.address, data: SEL.readFlagged }, 'latest']]], fetchFn);
  return shape(feed, net, { roundId: Number(u(word(rf, 0))), answer: i256(word(rf, 1)), updatedAt: Number(u(word(rf, 2))), marketStatus: Number(u(word(rf, 3))), stale: u(word(rf, 4)) === 1n, paused: u(word(rf, 5)) === 1n }, nowS);
}

/** The newest `limit` rounds of a feed, oldest first: [{ roundId, value, price, updatedAt }]. At most 100. */
export async function readRounds(ref, o = {}) {
  const hit = findFeed(ref, o.chainId);
  if (!hit) throw new Error(`Unknown Cairn feed "${ref}"`);
  const { feed, net } = hit;
  const fetchFn = o.fetch || globalThis.fetch.bind(globalThis);
  const limit = Math.min(100, Math.max(2, o.limit || 24));
  if (o.api) {
    const res = await fetchFn(`${o.api.replace(/\/$/, '')}/v1/feeds/${feed.slug}/rounds?limit=${limit}`);
    if (!res.ok) throw new Error('api ' + res.status);
    const j = await res.json();
    return (j.rounds || []).map((r) => ({ roundId: Number(r.roundId), price: formatAnswer(BigInt(r.answer), feed.decimals), value: Number(formatAnswer(BigInt(r.answer), feed.decimals)), updatedAt: Number(r.updatedAt) })).sort((a, b) => a.roundId - b.roundId);
  }
  const latest = o.latestRound ?? (await readFeed(ref, o)).roundId;
  if (!latest) return [];
  const ids = [];
  for (let id = Math.max(1, latest - limit + 1); id <= latest; id++) ids.push(id);
  const res = await rpcBatch(o.rpc || net.rpcUrl, ids.map((id) => ['eth_call', [{ to: feed.address, data: SEL.getRoundData + id.toString(16).padStart(64, '0') }, 'latest']]), fetchFn);
  return res.map((hex, k) => { const price = formatAnswer(i256(word(hex, 1)), feed.decimals); return { roundId: ids[k], price, value: Number(price), updatedAt: Number(u(word(hex, 3))) }; });
}

/* ------------------------------------------------------------------ shared store: one poller per feed */

const stores = new Map();
/**
 * Subscribe to a feed. `cb(data, error)` is called with each read. Returns an unsubscribe function.
 * All subscribers of the same feed and source share one request, repeated every `refresh` seconds
 * (the shortest any subscriber asked for, never under 10) and paused while the page is hidden.
 */
export function subscribe(ref, o, cb) {
  const hit = findFeed(ref, o.chainId);
  const key = `${o.chainId || DEFAULT_CHAIN_ID}|${hit ? hit.feed.slug : ref}|${o.api || ''}|${o.rpc || ''}`;
  let s = stores.get(key);
  if (!s) {
    s = { subs: new Set(), data: null, error: null, timer: null, busy: false, refresh: 60 };
    s.tick = async () => {
      if (s.busy) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      s.busy = true;
      try { s.data = await readFeed(ref, o); s.error = null; } catch (e) { s.error = e; }
      s.busy = false;
      for (const fn of s.subs) fn(s.data, s.error);
    };
    stores.set(key, s);
  }
  const want = Math.max(10, Number(o.refresh) || 30);
  s.subs.add(cb);
  if (!s.timer || want < s.refresh) {
    s.refresh = Math.min(s.refresh, want);
    clearInterval(s.timer);
    s.timer = setInterval(s.tick, s.refresh * 1000);
    s.timer.unref?.();
  }
  if (s.data || s.error) cb(s.data, s.error);
  else s.tick();
  return () => {
    s.subs.delete(cb);
    if (!s.subs.size) { clearInterval(s.timer); stores.delete(key); }
  };
}
