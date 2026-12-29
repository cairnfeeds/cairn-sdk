// Live read test against Kinetiq Elysium through the keyless public RPC. Reads only.
// node --test test/live.test.mjs      (CAIRN_RPC_URL overrides the RPC)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CairnError, createCairnClient, elysium, getFeedInfo, getPrice, getRounds, getSigners, listFeeds, readStrict } from '../dist/esm/index.js';

const client = createCairnClient({ rpcUrl: process.env.CAIRN_RPC_URL });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test('every Elysium feed answers with a round and a positive price', async () => {
  for (const f of listFeeds()) {
    const p = await getPrice(client, f.pair);
    console.log(`${f.pair}: ${p.price} round ${p.roundId} age ${p.ageSeconds}s stale=${p.stale} paused=${p.paused} market=${p.marketStatus}`);
    assert.ok(p.roundId > 0n, f.pair + ' has a round');
    assert.ok(p.answer > 0n, f.pair + ' price is positive');
    assert.equal(p.decimals, 8);
    assert.equal(p.feed.chainId, 99901);
    assert.equal(p.feed.address, f.address);
    await pause(300);
  }
});

test('the fail-closed read answers, or fails with a typed Cairn error', async () => {
  try {
    const p = await readStrict(client, 'ETH/USD');
    assert.ok(p.answer > 0n);
    assert.ok(p.ageSeconds < elysium.feeds['eth-usd'].staleAfter + 600);
  } catch (e) {
    assert.ok(e instanceof CairnError, 'a revert must map to a typed error, got ' + e);
    console.log('fail-closed read refused: ' + e.name);
  }
});

test('the signer set, the feed rules and the last rounds match the address book', async () => {
  const s = await getSigners(client);
  assert.equal(s.threshold, elysium.threshold);
  assert.deepEqual(s.signers.map((a) => a.toLowerCase()).sort(), elysium.signers.map((a) => a.toLowerCase()).sort());
  await pause(300);
  const info = await getFeedInfo(client, 'HYPE/USD');
  assert.equal(info.description, 'HYPE / USD');
  assert.equal(info.params.heartbeat, elysium.feeds['hype-usd'].heartbeat);
  assert.equal(info.params.staleAfter, elysium.feeds['hype-usd'].staleAfter);
  assert.equal(info.params.deviationBps, elysium.feeds['hype-usd'].deviationBps);
  assert.equal(info.version, 1);
  await pause(300);
  const rounds = await getRounds(client, 'BTC/USD', { limit: 3 });
  assert.ok(rounds.length >= 1);
  for (let i = 1; i < rounds.length; i++) assert.ok(rounds[i].updatedAt <= rounds[i - 1].updatedAt);
});
