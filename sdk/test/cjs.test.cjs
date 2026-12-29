// The CommonJS build loads and exposes the same API.
const { test } = require('node:test');
const assert = require('node:assert/strict');
test('require() works', () => {
  const sdk = require('../dist/cjs/index.js');
  for (const k of ['getPrice', 'watchPrice', 'getRound', 'getRounds', 'getSigners', 'pullUpdate', 'readStrict', 'StaleFeedError', 'PausedFeedError', 'elysium', 'feedAbi']) assert.ok(sdk[k], k);
  assert.equal(sdk.elysium.chainId, 99901);
  assert.throws(() => require('@cairnfeeds/sdk/testnet'), /Cannot find|not defined by "exports"|ERR_PACKAGE_PATH_NOT_EXPORTED|MODULE_NOT_FOUND/);
  assert.ok(new sdk.StaleFeedError('0x0000000000000000000000000000000000000001', 1, 2) instanceof sdk.CairnError);
});
