<!-- org-header: generated; do not edit by hand -->
<a href="https://cairnfeeds.xyz/"><img src="https://raw.githubusercontent.com/cairnfeeds/.github/main/profile/assets/banner-dark.png" alt="Cairn. Price feeds for chains and coins without one." width="100%"></a>

<p align="center"><b>Solidity helpers for Cairn price feeds: the feed interface, a safe reader with a max age, and a mock feed for tests.</b></p>
<p align="center"><a href="https://cairnfeeds.xyz/">Website</a> · <a href="https://docs.cairnfeeds.xyz/">Docs</a> · <a href="https://app.cairnfeeds.xyz/">App</a> · <a href="https://status.gullylabs.xyz/">Status</a> · <a href="https://github.com/cairnfeeds">GitHub</a></p>
<p align="center"><code>@cairnfeeds/contracts</code> · <code>MIT</code></p>
<!-- /org-header -->
<!-- npm-readme: generated; do not edit by hand -->

## Install

```sh
npm install @cairnfeeds/contracts
```

## Quickstart

```solidity
import {ICairnFeed} from "@cairnfeeds/contracts/src/ICairnFeed.sol";
import {CairnReader} from "@cairnfeeds/contracts/src/CairnReader.sol";

contract Lending {
    using CairnReader for ICairnFeed;
    ICairnFeed public immutable feed;
    constructor(ICairnFeed feed_) { feed = feed_; }

    function collateralValue(uint256 amount) public view returns (uint256) {
        // oldest price accepted: 90 minutes; scaled from 8 to 18 decimals
        return amount * feed.readScaled(90 minutes, 18) / 1e18;
    }
}
```

**Beta.** Every signer is run by Gully Labs today.

## What you can do

- `ICairnFeed`: the read interface of a feed
- `CairnReader`: reads that revert on a stale, paused, empty or too old price
- `MockCairnFeed` for your tests, reverting like the real feed
- Works with Foundry and Hardhat; nothing to deploy or link

Docs: [docs.cairnfeeds.xyz](https://docs.cairnfeeds.xyz/)

<!-- /npm-readme -->

<details>
<summary>Full reference</summary>

Solidity helpers for reading Cairn price feeds.

**Beta.** Every signer is run by Gully Labs today. Read [what beta means](https://docs.cairnfeeds.xyz/#/beta) before real value depends on a feed.

| File | What it is |
|---|---|
| `src/ICairnFeed.sol` | Read interface of a feed. Its first functions are the common AggregatorV3 read interface. |
| `src/CairnReader.sol` | Internal library: `read`, `readWithTime`, `readScaled`, `readOpen`, `tryRead`, `scale`. Nothing to deploy or link. |
| `src/MockCairnFeed.sol` | A feed for your tests. Reverts like the real one (`Paused`, `NoData`, `Stale`). Tests only. |
| `src/examples/CollateralValue.sol` | A small consumer that uses the library. |

Licence: **MIT**. These are new consumer-side files, so any project can copy them whatever its own licence. The feed contracts you call are GPL-2.0-or-later; calling a contract does not make your code a derived work of it.

## Use

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ICairnFeed} from "@cairnfeeds/contracts/src/ICairnFeed.sol";
import {CairnReader} from "@cairnfeeds/contracts/src/CairnReader.sol";

contract Lending {
    using CairnReader for ICairnFeed;

    ICairnFeed public immutable feed;

    constructor(ICairnFeed feed_) { feed = feed_; }

    function collateralValue(uint256 amount) public view returns (uint256) {
        // Oldest price accepted: 90 minutes. Scaled from 8 to 18 decimals.
        return amount * feed.readScaled(90 minutes, 18) / 1e18;
    }
}
```

Every `read*` reverts when the feed is stale, paused or empty (the feed's own revert), when the round is older than your `maxAge` (`CairnPriceTooOld`), or when the answer is not positive (`CairnBadPrice`). `maxAge = 0` relies on the feed's own stale rule only. `tryRead` never reverts and returns `ok = false` instead. `readOpen` also requires a regular trading session (`CairnMarketNotOpen`); crypto feeds are always in one.

Take feed addresses from the address list on docs.cairnfeeds.xyz, or from `@cairnfeeds/sdk` (`elysium.feeds['eth-usd'].address`). Pass them to your constructor; do not hard-code a test address into production code.

## Foundry

```sh
forge test                                                         # 14 tests, no dependency to install
CAIRN_FORK_URL=<an RPC of Kinetiq Elysium> forge test --match-test test_fork   # reads the live ETH / USD feed through the library
```

In your own tests:

```solidity
MockCairnFeed feed = new MockCairnFeed("ETH / USD", 8);
feed.setPrice(1700e8);                 // fresh round at the current block time
vm.warp(block.timestamp + 3 hours);    // now stale
vm.expectRevert();
lending.collateralValue(1 ether);
```

`push(answer, updatedAt, marketStatus)` stores a round with every field chosen; `setPaused`, `setStaleAfter` change the state.

## Hardhat

```js
const Mock = await ethers.getContractFactory("MockCairnFeed");
const feed = await Mock.deploy("ETH / USD", 8);
await feed.setPrice(1700n * 10n ** 8n);
const lending = await (await ethers.getContractFactory("Lending")).deploy(await feed.getAddress());
expect(await lending.collateralValue(ethers.parseEther("1"))).to.equal(ethers.parseEther("1700"));

await feed.setPaused(true);
await expect(lending.collateralValue(1n)).to.be.revertedWithCustomError(feed, "Paused");
```

Add the package path to `paths.sources` or import the files from `node_modules/@cairnfeeds/contracts/src/`.

</details>
