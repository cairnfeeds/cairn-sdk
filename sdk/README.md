<!-- org-header: generated; do not edit by hand -->
<a href="https://cairnfeeds.xyz/"><img src="https://raw.githubusercontent.com/cairnfeeds/.github/main/profile/assets/banner-dark.png" alt="Cairn. Price feeds for chains and coins without one." width="100%"></a>

<p align="center"><b>Read Cairn price feeds with viem: the latest price with its stale and paused flags, rounds and signers.</b></p>
<p align="center"><a href="https://cairnfeeds.xyz/">Website</a> · <a href="https://docs.cairnfeeds.xyz/">Docs</a> · <a href="https://app.cairnfeeds.xyz/">App</a> · <a href="https://status.gullylabs.xyz/">Status</a> · <a href="https://github.com/cairnfeeds">GitHub</a></p>
<p align="center"><code>@cairnfeeds/sdk</code> · <code>MIT</code></p>
<!-- /org-header -->
<!-- npm-readme: generated; do not edit by hand -->

## Install

```sh
npm install @cairnfeeds/sdk viem
```

## Quickstart

```ts
import { createCairnClient, getPrice } from '@cairnfeeds/sdk'

const price = await getPrice(createCairnClient(), 'ETH/USD')
console.log(price.price, price.stale || price.paused ? 'do not use' : 'fresh', price.ageSeconds + ' s old')
```

**Beta.** Every signer is run by Gully Labs today. Public network: Kinetiq Elysium (chain 99901).

## What you can do

- The latest price of a feed in one call to the chain
- Trading session per feed: a closed market is not a stale feed
- Rounds, feed details, the signer set and the update fee
- `strict: true` gives an error on a stale or paused feed, never an old price
- Typed, ESM and CommonJS, viem as the only peer

Docs: [docs.cairnfeeds.xyz](https://docs.cairnfeeds.xyz/)

<!-- /npm-readme -->

<details>
<summary>Full reference</summary>

Read Cairn price feeds with [viem](https://viem.sh).

**Beta.** Every signer is run by Gully Labs today. Public network: Kinetiq Elysium (chain 99901).

```sh
npm install @cairnfeeds/sdk viem
```

```ts
import { createCairnClient, getPrice } from '@cairnfeeds/sdk';

const price = await getPrice(createCairnClient(), 'ETH/USD');
console.log(price.price, price.stale || price.paused ? 'do not use' : 'fresh', price.ageSeconds + ' s old');
```

## What you get back

`getPrice(client, feed, options?)` makes one call to the chain and returns:

| Field | Meaning |
|---|---|
| `price` | Exact decimal text, for example `"1673.93106235"`. Never rounded. |
| `value` | The same as a number, for display. |
| `answer`, `decimals` | The whole number stored on chain and its decimals (8). |
| `roundId`, `updatedAt`, `ageSeconds` | Which round, when it was made, how old it is. |
| `stale` | The feed's own stale flag, or older than your `maxAgeSeconds`, or no round yet. |
| `paused` | The owner Safe paused the feed. |
| `marketStatus` | `regular` on crypto feeds; `pre`, `post`, `overnight`, `closed` on feeds with trading hours. |
| `confidence` | Not set today: the live feeds store no confidence value. |

A stale or paused feed still returns its **last** price, flagged. Check the flags, or pass `strict: true` to get an error instead:

```ts
import { getPrice, StaleFeedError, PausedFeedError } from '@cairnfeeds/sdk';

try {
  const p = await getPrice(client, 'BTC/USD', { strict: true, maxAgeSeconds: 900 });
} catch (e) {
  if (e instanceof StaleFeedError || e instanceof PausedFeedError) {
    // stop the action: no price is better than a wrong one
  } else throw e;
}
```

## Everything else

```ts
import { readStrict, watchPrice, getRound, getRounds, getFeedInfo, getSigners, listFeeds, elysium } from '@cairnfeeds/sdk';

await readStrict(client, 'ETH/USD');                  // the call a contract makes: throws when the feed refuses
const stop = watchPrice(client, 'HYPE/USD', { onPrice: (p, previous) => console.log(p.price) });
await getRounds(client, 'ETH/USD', { limit: 24 });    // newest first
await getRound(client, 'ETH/USD', 7n);
await getFeedInfo(client, 'USDC/USD');                // heartbeat, stale rule, deviation, version
await getSigners(client);                             // { signers, threshold, council }
listFeeds();                                          // the address book of Kinetiq Elysium
elysium.feeds['eth-usd'].address;
```

A feed is named by its pair (`'ETH/USD'`), its short name (`'eth-usd'`) or its address. Any viem public client works; `createCairnClient()` makes one for Kinetiq Elysium on the keyless public RPC. That RPC limits each visitor, so the SDK sends its reads one at a time. Pass your own RPC with `createCairnClient({ rpcUrl })` for heavier use.

## Errors

All extend `CairnError`: `StaleFeedError`, `PausedFeedError`, `NoDataError`, `NotSubscribedError`, `UnknownFeedError`, `UnsupportedChainError`, `PullNotSupportedError`, and `FeedRevertError` (its `reason` is the contract's own error name).

## Pull an update

On feeds with the fee module (version 2), anyone can carry a fresh signed round on chain and pay the update fee:

```ts
import { getUpdateFee, pullUpdate } from '@cairnfeeds/sdk';

const fee = await getUpdateFee(publicClient, feed);            // wei, read from the chain every time
const { hash } = await pullUpdate(publicClient, walletClient, feed, { reportUrl });
```

`pullUpdate` simulates the call first, so a round the feed would refuse throws a typed error and costs nothing. The feeds live on Kinetiq Elysium today are version 1 (free, rounds arrive on their own): on those, `pullUpdate` throws `PullNotSupportedError`.

## For contracts

Never price anything that moves money from a script. A contract reads `latestRoundData()` on chain, which reverts when the feed is stale or paused. See `@cairnfeeds/contracts` (`CairnReader.sol`).

MIT licence. No warranty.

</details>
