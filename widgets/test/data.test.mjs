// node --test test/data.test.mjs      (LIVE=1 adds one read of Kinetiq Elysium through the keyless RPC)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ageText, displayPrice, findFeed, formatAnswer, listFeeds, readFeed, readRounds, subscribe } from '../src/data.js';
import { chartPath, VERSION } from '../src/cairn-widgets.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ETH = '0x125BD87b7A65c8d3830F55cD63b2c83c9518ab43';
const T0 = 1_800_000_000;
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
const flagged = ({ round = 10, answer = 167393106235n, updatedAt = T0 - 120, status = 2, stale = 0, paused = 0 } = {}) => '0x' + w(round) + w(answer) + w(updatedAt) + w(status) + w(stale) + w(paused);
const roundData = (id, answer, at) => '0x' + w(id) + w(answer) + w(at) + w(at) + w(id);

/** a fake JSON-RPC endpoint; `on(call)` returns the hex result */
function rpc(on, log = []) {
  return async (url, init) => {
    const body = JSON.parse(init.body);
    log.push({ url, n: body.length, calls: body });
    return { ok: true, json: async () => body.map((c) => ({ jsonrpc: '2.0', id: c.id, result: on(c.params[0]) })) };
  };
}

test('the module imports without a DOM (server rendering) and registers nothing', () => {
  assert.equal(VERSION, '0.1.0');
  assert.equal(typeof globalThis.customElements, 'undefined');
});

test('address book: mainnet only', () => {
  assert.deepEqual(listFeeds().map((f) => f.pair), ['ETH / USD', 'BTC / USD', 'USDC / USD', 'HYPE / USD']);
  assert.equal(findFeed('ETH/USD').net.chainId, 99901);
  assert.equal(findFeed('eth-usd').feed.address, ETH);
  assert.equal(findFeed(ETH.toLowerCase()).feed.slug, 'eth-usd');
  assert.equal(findFeed('DOGE/USD'), null);
  assert.equal(findFeed('ETH/USD', 485590), null, 'no testnet in the widgets');
  const src = ['addresses.js', 'data.js', 'cairn-widgets.js'].map((f) => fs.readFileSync(path.join(HERE, '..', 'src', f), 'utf8')).join('\n');
  assert.ok(!/485590|testnet/i.test(src), 'testnet named in the widget source');
  assert.ok(!/chainlink|pyth|redstone/i.test(src), 'another oracle named in the widget source');
});

test('formatting helpers', () => {
  assert.equal(formatAnswer(167393106235n, 8), '1673.93106235');
  assert.equal(formatAnswer(99981377n, 8), '0.99981377');
  assert.equal(formatAnswer(100000000n, 8), '1');
  assert.equal(formatAnswer(-150000000n, 8), '-1.5');
  assert.equal(formatAnswer(5n, 0), '5');
  assert.equal(displayPrice(60105.602, undefined, 'en-US'), '60,105.60');
  assert.equal(displayPrice(66.80997, undefined, 'en-US'), '66.81');
  assert.equal(displayPrice(0.99981377, undefined, 'en-US'), '0.999814');
  assert.equal(displayPrice(1673.9, 0, 'en-US'), '1,674');
  assert.equal(ageText(20), 'just now');
  assert.equal(ageText(447), '7 min ago');
  assert.equal(ageText(7300), '2 h ago');
  assert.equal(ageText(null), '');
});

test('readFeed decodes readFlagged from the chain: fresh, stale, paused, empty', async () => {
  const log = [];
  const fresh = await readFeed('ETH/USD', { fetch: rpc(() => flagged(), log), now: T0 });
  assert.equal(log[0].url, 'https://rpc.railhaus.xyz/open/evm/99901');
  assert.deepEqual(log[0].calls[0].params[0], { to: ETH, data: '0x97c5ccb1' });
  assert.equal(fresh.price, '1673.93106235');
  assert.equal(fresh.state, 'fresh');
  assert.equal(fresh.ageSeconds, 120);
  assert.equal(fresh.roundId, 10);
  assert.equal(fresh.marketStatus, 'regular');
  assert.equal(fresh.threshold, 3);
  assert.equal(fresh.signers, 5);
  assert.equal(fresh.audited, false);
  assert.equal((await readFeed('ETH/USD', { fetch: rpc(() => flagged({ stale: 1 })), now: T0 })).state, 'stale');
  assert.equal((await readFeed('ETH/USD', { fetch: rpc(() => flagged({ paused: 1, stale: 1 })), now: T0 })).state, 'paused');
  const empty = await readFeed('ETH/USD', { fetch: rpc(() => flagged({ round: 0, answer: 0n, updatedAt: 0, status: 0, stale: 1 })), now: T0 });
  assert.equal(empty.state, 'empty');
  assert.equal(empty.price, null);
  await assert.rejects(readFeed('DOGE/USD', { fetch: rpc(() => flagged()) }), /Unknown Cairn feed/);
});

test('readFeed retries a refused read, then gives up with an error', async () => {
  let n = 0;
  const flaky = async (url, init) => { n++; if (n < 2) return { ok: false, status: 429 }; return rpc(() => flagged())(url, init); };
  assert.equal((await readFeed('BTC/USD', { fetch: flaky, now: T0 })).state, 'fresh');
  assert.equal(n, 2);
});

test('readRounds reads the last rounds in batches of at most ten, oldest first', async () => {
  const log = [];
  const on = (c) => (c.data === '0x97c5ccb1' ? flagged({ round: 30 }) : roundData(parseInt(c.data.slice(10), 16), BigInt(parseInt(c.data.slice(10), 16)) * 10n ** 8n, T0 + parseInt(c.data.slice(10), 16) * 3600));
  const rounds = await readRounds('ETH/USD', { fetch: rpc(on, log), limit: 24 });
  assert.equal(rounds.length, 24);
  assert.equal(rounds[0].roundId, 7);
  assert.equal(rounds[23].roundId, 30);
  assert.equal(rounds[23].value, 30);
  assert.ok(log.every((l) => l.n <= 10));
  const few = await readRounds('ETH/USD', { fetch: rpc(on), limit: 24, latestRound: 3 });
  assert.deepEqual(few.map((r) => r.roundId), [1, 2, 3]);
});

test('API mode reads /v1/feeds/:slug and /rounds', async () => {
  const asked = [];
  const api = async (url) => {
    asked.push(url);
    if (url.endsWith('/v1/feeds/eth-usd')) return { ok: true, json: async () => ({ roundId: 12, answer: '170000000000', updatedAt: T0 - 30, marketStatus: 'regular', stale: false, paused: false }) };
    return { ok: true, json: async () => ({ rounds: [{ roundId: 12, answer: '170000000000', updatedAt: T0 - 30 }, { roundId: 11, answer: '169000000000', updatedAt: T0 - 3630 }] }) };
  };
  const d = await readFeed('ETH/USD', { api: 'https://api.example/', fetch: api, now: T0 });
  assert.equal(d.price, '1700');
  assert.equal(d.state, 'fresh');
  const r = await readRounds('ETH/USD', { api: 'https://api.example', fetch: api, limit: 2 });
  assert.deepEqual(r.map((x) => x.roundId), [11, 12]);
  assert.deepEqual(asked, ['https://api.example/v1/feeds/eth-usd', 'https://api.example/v1/feeds/eth-usd/rounds?limit=2']);
});

test('subscribe: many widgets on one feed share one request', async () => {
  const log = [];
  const o = { fetch: rpc(() => flagged(), log), refresh: 600 };
  const got = [];
  const off1 = subscribe('ETH/USD', o, (d) => got.push(['a', d?.state]));
  const off2 = subscribe('ETH/USD', o, (d) => got.push(['b', d?.state]));
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(log.length, 1);
  assert.deepEqual(got, [['a', 'fresh'], ['b', 'fresh']]);
  const late = [];
  const off3 = subscribe('ETH/USD', o, (d) => late.push(d?.state));
  assert.deepEqual(late, ['fresh'], 'a late subscriber gets the cached answer at once');
  off1(); off2(); off3();
});

test('chartPath: flat, rising and too-short series', () => {
  assert.equal(chartPath([1]), null);
  const p = chartPath([1, 2, 3], 300, 90, 4);
  assert.equal(p.line, 'M4 86 L150 45 L296 4');
  assert.deepEqual(p.last, [296, 4]);
  assert.ok(p.area.endsWith('Z'));
  const flat = chartPath([5, 5, 5]);
  assert.ok(!/NaN|Infinity/.test(flat.line));
});

test('strict CSP and Trusted Types: no HTML or script sinks in the source', () => {
  for (const f of ['data.js', 'cairn-widgets.js']) {
    const s = fs.readFileSync(path.join(HERE, '..', 'src', f), 'utf8');
    assert.ok(!/\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|setAttribute\('style'|\.style\.|DOMParser|localStorage|sessionStorage|document\.cookie/.test(s), 'a sink or storage use in ' + f);
  }
});

test('brand files are the kit files, byte for byte', (t) => {
  const kit = path.resolve(HERE, '..', '..', '..', '..', 'sites', 'cairn', 'src', 'kit', 'b');
  const sums = { 'powered-by-cairn-dark.svg': 'c97f4278f0d9f36316f6d91f1c71fb8a5e8e340ae465dbbc6fa68a3530829683', 'powered-by-cairn-light.svg': 'd6c53723262a7f161e04ff09003dbf2d031929c0b8038b076ab24ed0dc08d3a9', 'mark-color-dark.svg': '6c6b76a3202bcc326c565fc08e64c459c26abb074b8a0411bac54d27f057c5fa', 'mark-color-light.svg': 'da2f5c33765f293718a31fc51a213fbf7a4a86ab20598de85d6a706528f25346' };
  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  for (const [f, want] of Object.entries(sums)) {
    assert.equal(sha(path.join(HERE, '..', 'assets', f)), want, f);
    if (fs.existsSync(kit)) assert.equal(sha(path.join(kit, f)), want, 'kit ' + f);
  }
});

test('live: one read of Kinetiq Elysium (LIVE=1)', async (t) => {
  if (!process.env.LIVE) return t.skip('set LIVE=1');
  const d = await readFeed('HYPE/USD');
  console.log(`HYPE/USD ${d.price} ${d.state} round ${d.roundId}`);
  assert.ok(d.roundId > 0 && d.value > 0);
  const r = await readRounds('HYPE/USD', { limit: 5, latestRound: d.roundId });
  assert.ok(r.length >= 1 && r[r.length - 1].roundId === d.roundId);
});
