// Fork test: a local anvil fork of Kinetiq Elysium, so stale and paused states are real contract states.
// node --test test/fork.test.mjs      (needs `anvil`; FORK_URL overrides the RPC to fork from)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createTestClient, http, parseAbi, publicActions, walletActions } from 'viem';
import { PausedFeedError, StaleFeedError, elysium, elysiumChain, getPrice, getRound, getSigners, readStrict } from '../dist/esm/index.js';

const PORT = Number(process.env.ANVIL_PORT || 8599);
const FORK_URL = process.env.FORK_URL || elysium.rpcUrl;
let anvil;
let client;
const log = [];

// The first local block is mined at once: anvil cannot run a call on a forked head block that has no blob-gas fields.
before(async () => {
  // ANVIL_URL: use an anvil fork that is already running (for example in its own container) instead of starting one
  if (!process.env.ANVIL_URL) anvil = spawn(process.env.ANVIL || 'anvil', ['--fork-url', FORK_URL, '--port', String(PORT), '--silent', '--no-rate-limit', '--fork-retry-backoff', '1500', '--retries', '8'], { stdio: ['ignore', 'pipe', 'pipe'] });
  anvil?.stderr.on('data', (d) => log.push(String(d)));
  client = createTestClient({ mode: 'anvil', chain: elysiumChain, transport: http(process.env.ANVIL_URL || `http://127.0.0.1:${PORT}`, { timeout: 60_000 }) }).extend(publicActions).extend(walletActions);
  for (let i = 0; i < 60; i++) {
    try { await client.getBlockNumber(); await client.mine({ blocks: 1 }); return; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  throw new Error('anvil did not start: ' + log.join(''));
});
after(() => anvil?.kill());

const blockTime = async () => Number((await client.getBlock()).timestamp);

test('fork: fresh read, then a real stale state, then a real pause by the owner Safe', async () => {
  const ETH = elysium.feeds['eth-usd'];
  let now = await blockTime();
  const fresh = await getPrice(client, 'ETH/USD', { now });
  console.log(`fork ETH/USD ${fresh.price} round ${fresh.roundId} age ${fresh.ageSeconds}s stale=${fresh.stale}`);
  assert.ok(fresh.roundId > 0n && fresh.answer > 0n);
  assert.equal(fresh.paused, false);
  const past = await getRound(client, 'ETH/USD', fresh.roundId);
  assert.equal(past.answer, fresh.answer);
  assert.equal((await getSigners(client)).threshold, 3);
  if (!fresh.stale) assert.equal((await readStrict(client, 'ETH/USD', { now })).answer, fresh.answer);

  // 1. no round for longer than staleAfter: the feed itself says stale and the fail-closed read reverts
  await client.increaseTime({ seconds: ETH.staleAfter + 600 });
  await client.mine({ blocks: 1 });
  now = await blockTime();
  const stale = await getPrice(client, 'ETH/USD', { now });
  assert.equal(stale.stale, true);
  assert.equal(stale.answer, fresh.answer, 'the last price is still shown, flagged');
  await assert.rejects(getPrice(client, 'ETH/USD', { now, strict: true }), StaleFeedError);
  await assert.rejects(readStrict(client, 'ETH/USD'), (e) => e instanceof StaleFeedError && e.updatedAt === fresh.updatedAt);

  // 2. the owner Safe pauses the feed (impersonated on the fork only)
  await client.impersonateAccount({ address: elysium.owner });
  await client.setBalance({ address: elysium.owner, value: 10n ** 18n });
  const hash = await client.writeContract({ account: elysium.owner, address: ETH.address, abi: parseAbi(['function pause()']), functionName: 'pause' });
  await client.mine({ blocks: 1 });
  assert.equal((await client.getTransactionReceipt({ hash })).status, 'success');
  const paused = await getPrice(client, 'ETH/USD', { now });
  assert.equal(paused.paused, true);
  await assert.rejects(getPrice(client, 'ETH/USD', { now, strict: true }), PausedFeedError);
  await assert.rejects(readStrict(client, 'ETH/USD'), PausedFeedError);
});
