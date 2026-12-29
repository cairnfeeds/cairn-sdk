// node --test test/unit.test.mjs   (run `npm run build` first)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  FeedRevertError,
  NoDataError,
  NotSubscribedError,
  PausedFeedError,
  PullNotSupportedError,
  StaleFeedError,
  UnknownFeedError,
  UnsupportedChainError,
  deployments,
  elysium,
  elysiumChain,
  fetchSignedRound,
  findFeed,
  getFeedInfo,
  getPrice,
  getRound,
  getRounds,
  getSigners,
  getUpdateFee,
  listFeeds,
  pullUpdate,
  readStrict,
  watchPrice,
} from '../dist/esm/index.js';
import * as main from '../dist/esm/index.js';
import { fakeChain } from './fake-chain.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ETH = elysium.feeds['eth-usd'].address;
const T0 = 1_800_000_000;

test('address book: Elysium mainnet only, no testnet anywhere (485590 retired 2026-12-17)', () => {
  assert.equal(elysium.chainId, 99901);
  assert.equal(elysium.audited, false);
  assert.deepEqual(Object.keys(deployments), ['99901']);
  assert.deepEqual(listFeeds().map((f) => f.pair), ['ETH / USD', 'BTC / USD', 'USDC / USD', 'HYPE / USD']);
  assert.equal(elysiumChain.id, 99901);
  const text = JSON.stringify(main) + fs.readFileSync(path.join(HERE, '..', 'dist', 'esm', 'addresses.js'), 'utf8') + fs.readFileSync(path.join(HERE, '..', 'dist', 'esm', 'index.js'), 'utf8');
  assert.ok(!/485590/.test(text), 'the main entry must not carry the retired testnet chain id');
  // what npm would ship: no ./testnet export, no testnet file, no retired chain or name anywhere in dist or the README
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'));
  assert.deepEqual(Object.keys(pkg.exports), ['.', './package.json']);
  const shipped = [];
  const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else shipped.push(p); } };
  walk(path.join(HERE, '..', 'dist'));
  shipped.push(path.join(HERE, '..', 'README.md'));
  assert.ok(!shipped.some((p) => /testnet/i.test(path.basename(p))), 'a testnet file would ship');
  for (const p of shipped) assert.ok(!/485590|gullyTestnet|Gully ?Chain|gullyscan/i.test(fs.readFileSync(p, 'utf8')), `retired chain named in ${path.relative(path.join(HERE, '..'), p)}`);
});

test('address books match the deploy records (skipped outside the monorepo)', (t) => {
  const records = path.resolve(HERE, '..', '..', '..', '..', 'l3', 'generated', 'gully-oracle-99901.json');
  if (!fs.existsSync(records)) return t.skip('no records here');
  execFileSync(process.execPath, [path.resolve(HERE, '..', '..', 'scripts', 'gen-addresses.mjs'), '--check']);
});

test('findFeed takes a pair, a slug or an address', () => {
  for (const ref of ['ETH/USD', 'eth / usd', 'eth-usd', 'ETH-USD', ETH, ETH.toLowerCase()]) assert.equal(findFeed(elysium, ref).address, ETH);
  assert.throws(() => findFeed(elysium, 'DOGE/USD'), UnknownFeedError);
});

test('getPrice: a fresh feed, one RPC call, exact decimal text', async () => {
  const c = fakeChain({ now: T0 });
  c.addFeed(ETH, { rounds: [{ answer: 167390123456n, updatedAt: T0 - 60 }] });
  const p = await getPrice(c.client, 'ETH/USD', { now: T0 });
  assert.equal(p.price, '1673.90123456');
  assert.equal(p.value, 1673.90123456);
  assert.equal(p.answer, 167390123456n);
  assert.equal(p.decimals, 8);
  assert.equal(p.roundId, 1n);
  assert.equal(p.updatedAt, T0 - 60);
  assert.equal(p.ageSeconds, 60);
  assert.equal(p.stale, false);
  assert.equal(p.paused, false);
  assert.equal(p.marketStatus, 'regular');
  assert.equal(p.confidence, undefined);
  assert.deepEqual(p.feed, { pair: 'ETH / USD', address: ETH, chainId: 99901 });
  assert.deepEqual(c.calls, ['eth_chainId', 'eth_call']);
});

test('getPrice: stale, paused and empty feeds come back flagged; strict throws typed errors', async () => {
  const c = fakeChain({ now: T0 });
  const st = c.addFeed(ETH, { rounds: [{ answer: 100n * 10n ** 8n, updatedAt: T0 - 7201 }] });
  const stale = await getPrice(c.client, 'eth-usd', { now: T0 });
  assert.equal(stale.stale, true);
  assert.equal(stale.price, '100');
  await assert.rejects(getPrice(c.client, 'eth-usd', { now: T0, strict: true }), (e) => e instanceof StaleFeedError && e.ageSeconds === 7201 && e.feed === ETH);

  st.rounds[0].updatedAt = T0 - 10;
  st.paused = true;
  assert.equal((await getPrice(c.client, 'eth-usd', { now: T0 })).paused, true);
  await assert.rejects(getPrice(c.client, 'eth-usd', { now: T0, strict: true }), PausedFeedError);

  st.paused = false;
  st.rounds = [];
  const empty = await getPrice(c.client, 'eth-usd', { now: T0 });
  assert.equal(empty.stale, true);
  assert.equal(empty.roundId, 0n);
  await assert.rejects(getPrice(c.client, 'eth-usd', { now: T0, strict: true }), NoDataError);
});

test('getPrice: your own maxAgeSeconds is stricter than the feed', async () => {
  const c = fakeChain({ now: T0 });
  c.addFeed(ETH, { rounds: [{ answer: 1n, updatedAt: T0 - 600 }] });
  assert.equal((await getPrice(c.client, ETH, { now: T0, maxAgeSeconds: 900 })).stale, false);
  assert.equal((await getPrice(c.client, ETH, { now: T0, maxAgeSeconds: 300 })).stale, true);
  await assert.rejects(getPrice(c.client, ETH, { now: T0, maxAgeSeconds: 300, strict: true }), StaleFeedError);
});

test('getPrice: a feed outside the address book works by address and reads its decimals', async () => {
  const c = fakeChain({ now: T0, chainId: 1234 });
  const other = '0x00000000000000000000000000000000000000F1';
  c.addFeed(other, { decimals: 18, rounds: [{ answer: 5n * 10n ** 17n, updatedAt: T0, status: 5 }] });
  const p = await getPrice(c.client, other, { now: T0 });
  assert.equal(p.price, '0.5');
  assert.equal(p.marketStatus, 'closed');
  assert.equal(p.feed.chainId, 1234);
  await assert.rejects(getPrice(c.client, 'ETH/USD'), UnsupportedChainError);
});

test('readStrict maps the contract reverts to typed errors', async () => {
  const c = fakeChain({ now: T0 });
  const st = c.addFeed(ETH, { rounds: [{ answer: 42n * 10n ** 8n, updatedAt: T0 - 5 }] });
  assert.equal((await readStrict(c.client, 'ETH/USD', { now: T0 })).price, '42');
  st.rounds[0].updatedAt = T0 - 9000;
  await assert.rejects(readStrict(c.client, 'ETH/USD'), (e) => e instanceof StaleFeedError && e.updatedAt === T0 - 9000 && e.ageSeconds === 9000);
  st.paused = true;
  await assert.rejects(readStrict(c.client, 'ETH/USD'), PausedFeedError);
  st.paused = false;
  st.rounds = [];
  await assert.rejects(readStrict(c.client, 'ETH/USD'), NoDataError);
  st.rounds = [{ answer: 1n, updatedAt: T0 }];
  st.gated = true;
  await assert.rejects(readStrict(c.client, 'ETH/USD', { account: '0x00000000000000000000000000000000000000bb' }), NotSubscribedError);
});

test('getRound, getRounds and getFeedInfo', async () => {
  const c = fakeChain({ now: T0 });
  c.addFeed(ETH, { rounds: [1, 2, 3, 4, 5].map((i) => ({ answer: BigInt(i) * 10n ** 8n, updatedAt: T0 - (6 - i) * 3600, status: i === 5 ? 5 : 2 })) });
  const r = await getRound(c.client, 'ETH/USD', 2);
  assert.equal(r.price, '2');
  assert.equal(r.roundId, 2n);
  assert.equal(r.marketStatus, undefined);
  assert.equal((await getRound(c.client, 'ETH/USD', 5n, { withMarketStatus: true })).marketStatus, 'closed');
  await assert.rejects(getRound(c.client, 'ETH/USD', 9), (e) => e instanceof FeedRevertError && e.reason === 'UnknownRound');
  const rounds = await getRounds(c.client, 'ETH/USD', { limit: 3 });
  assert.deepEqual(rounds.map((x) => x.roundId), [5n, 4n, 3n]);
  assert.deepEqual((await getRounds(c.client, 'ETH/USD', { limit: 10, before: 3n })).map((x) => x.roundId), [2n, 1n]);
  const info = await getFeedInfo(c.client, 'ETH/USD');
  assert.equal(info.description, 'ETH / USD');
  assert.equal(info.params.heartbeat, 3600);
  assert.equal(info.params.staleAfter, 7200);
  assert.equal(info.latestRound, 5n);
  assert.equal(info.version, 1);
});

test('getSigners reads the council of the deployment', async () => {
  const c = fakeChain();
  c.addCouncil(elysium.council, [...elysium.signers], 3);
  const s = await getSigners(c.client);
  assert.equal(s.threshold, 3);
  assert.equal(s.signers.length, 5);
  assert.equal(s.council, elysium.council);
});

test('watchPrice calls back on the first read and on each new round, and stops', async () => {
  const c = fakeChain({ now: T0 });
  const st = c.addFeed(ETH, { rounds: [{ answer: 1n * 10n ** 8n, updatedAt: T0 }] });
  const seen = [];
  const stop = watchPrice(c.client, 'ETH/USD', { pollingInterval: 1000, onPrice: (p, prev) => seen.push([p.price, prev?.price]) });
  await new Promise((r) => setTimeout(r, 300));
  st.rounds.push({ answer: 2n * 10n ** 8n, updatedAt: T0 + 10 });
  await new Promise((r) => setTimeout(r, 1300));
  stop();
  st.rounds.push({ answer: 3n * 10n ** 8n, updatedAt: T0 + 20 });
  await new Promise((r) => setTimeout(r, 1200));
  assert.deepEqual(seen, [['1', undefined], ['2', '1']]);
});

const ROUND = { observations: [1, 2, 3].map(() => ({ answer: 5n * 10n ** 8n, observedAt: BigInt(T0 + 100), marketStatus: 2 })), signatures: ['0x' + '11'.repeat(65), '0x' + '22'.repeat(65), '0x' + '33'.repeat(65)] };

test('pullUpdate: v1 feeds have no pull update', async () => {
  const c = fakeChain({ now: T0 });
  c.addFeed(ETH, { rounds: [{ answer: 1n, updatedAt: T0 }] });
  await assert.rejects(getUpdateFee(c.client, 'ETH/USD'), PullNotSupportedError);
  await assert.rejects(pullUpdate(c.client, c.wallet, 'ETH/USD', { round: ROUND }), PullNotSupportedError);
  assert.equal(c.sent.length, 0);
});

test('pullUpdate: reads the fee from the chain, simulates, then sends exactly the fee', async () => {
  const c = fakeChain({ now: T0, chainId: 777 });
  const feed = '0x00000000000000000000000000000000000000F2';
  const acc = '0x00000000000000000000000000000000000000AC';
  const st = c.addFeed(feed, { version: 2, access: acc, fee: 123_000_000_000_000n, rounds: [{ answer: 4n * 10n ** 8n, updatedAt: T0 }] });
  c.addAccess(acc, 123_000_000_000_000n);
  assert.equal(await getUpdateFee(c.client, feed), 123_000_000_000_000n);
  const res = await pullUpdate(c.client, c.wallet, feed, { round: ROUND });
  assert.equal(res.fee, 123_000_000_000_000n);
  assert.equal(c.sent.length, 1);
  assert.equal(c.sent[0].functionName, 'updateWithFee');
  assert.equal(c.sent[0].value, 123_000_000_000_000n);
  assert.equal(c.sent[0].args[0].length, 3);

  // a round the feed would refuse costs nothing: the simulation throws a typed error
  st.rounds.push({ answer: 5n * 10n ** 8n, updatedAt: T0 + 100 });
  await assert.rejects(pullUpdate(c.client, c.wallet, feed, { round: ROUND }), (e) => e instanceof FeedRevertError && e.reason === 'NotNewer');
  st.paused = true;
  await assert.rejects(pullUpdate(c.client, c.wallet, feed, { round: ROUND }), PausedFeedError);
  assert.equal(c.sent.length, 1);
  // no round given and no report endpoint known
  st.paused = false;
  await assert.rejects(pullUpdate(c.client, c.wallet, feed), PullNotSupportedError);
});

test('fetchSignedRound parses a report and refuses a broken one', async () => {
  const body = { observations: [{ answer: '500000000', observedAt: T0, marketStatus: 2 }], signatures: ['0x' + '11'.repeat(65)] };
  let asked;
  const ok = await fetchSignedRound('https://reports.example/', ETH, { fetch: async (u) => { asked = u; return { ok: true, json: async () => body }; } });
  assert.equal(asked, `https://reports.example/v1/rounds/latest?feed=${ETH}`);
  assert.equal(ok.observations[0].answer, 500000000n);
  assert.equal(ok.observations[0].observedAt, BigInt(T0));
  await assert.rejects(fetchSignedRound('https://reports.example', ETH, { fetch: async () => ({ ok: false, status: 404 }) }), /404/);
  await assert.rejects(fetchSignedRound('https://reports.example', ETH, { fetch: async () => ({ ok: true, json: async () => ({ observations: [], signatures: [] }) }) }), /no usable/);
});

test('the package never compares itself with, or reads, another oracle', () => {
  const files = ['dist/esm/index.js', 'dist/esm/abi.js', 'README.md'].map((f) => path.join(HERE, '..', f)).filter((f) => fs.existsSync(f));
  for (const f of files) assert.ok(!/chainlink|pyth|redstone|api3/i.test(fs.readFileSync(f, 'utf8')), 'another oracle is named in ' + f);
});
