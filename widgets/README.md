<!-- org-header: generated; do not edit by hand -->
<a href="https://cairnfeeds.xyz/"><img src="https://raw.githubusercontent.com/cairnfeeds/.github/main/profile/assets/banner-dark.png" alt="Cairn. Price feeds for chains and coins without one." width="100%"></a>

<p align="center"><b>Live Cairn prices on any web page: price, chart, feed status and badge as web components.</b></p>
<p align="center"><a href="https://cairnfeeds.xyz/">Website</a> · <a href="https://docs.cairnfeeds.xyz/">Docs</a> · <a href="https://app.cairnfeeds.xyz/">App</a> · <a href="https://status.gullylabs.xyz/">Status</a> · <a href="https://github.com/cairnfeeds">GitHub</a></p>
<p align="center"><code>@cairnfeeds/widgets</code> · <code>MIT</code></p>
<!-- /org-header -->
<!-- npm-readme: generated; do not edit by hand -->

## Install

```sh
npm install @cairnfeeds/widgets
```

## Quickstart

```js
import '@cairnfeeds/widgets' // registers the elements; keep the package's assets/ folder next to src/

// then in your HTML:
// <cairn-price feed="ETH/USD"></cairn-price>
// <cairn-chart feed="ETH/USD" points="24"></cairn-chart>
// <cairn-feed-status feed="ETH/USD"></cairn-feed-status>
// <cairn-badge></cairn-badge>
```

**Beta.** Every signer is run by Gully Labs today. For display only.

## What you can do

- Price, chart and feed status read from chain
- A stale or paused feed keeps its last number with a Stale or Paused label
- No framework, no cookies, no tracking; works under a strict CSP
- Light and dark, your colours through `--cairn-*` CSS variables

Docs: [docs.cairnfeeds.xyz](https://docs.cairnfeeds.xyz/)

<!-- /npm-readme -->

<details>
<summary>Full reference</summary>

Live Cairn prices on any web page. Plain web components: no framework, no build step, no cookies, no tracking.

**Beta.** Every signer is run by Gully Labs today. For display only.

```html
<script type="module" src="/path/to/cairn-widgets/src/cairn-widgets.js"></script>

<cairn-price feed="ETH/USD"></cairn-price>
<cairn-chart feed="ETH/USD" points="24"></cairn-chart>
<cairn-feed-status feed="ETH/USD"></cairn-feed-status>
<cairn-badge></cairn-badge>

<p>ETH is <cairn-price feed="ETH/USD" variant="inline"></cairn-price> right now.</p>
```

With a bundler: `import '@cairnfeeds/widgets';`. Keep the `assets/` folder next to `src/` (or set `assets="https://your.site/cairn-assets/"` on an element, or `window.CAIRN_WIDGET_ASSETS`): it holds the Cairn mark and badge files, which are used unchanged.

## Attributes

| Attribute | On | Meaning |
|---|---|---|
| `feed` | price, chart, status | Pair (`ETH/USD`), short name (`eth-usd`) or feed address. |
| `theme` | all | `light` or `dark`. Left out: follows the visitor's device. |
| `variant="inline"` | price | Just the number, inside a sentence. |
| `digits` | price | Decimal places shown. |
| `points` | chart | Rounds to draw (default 24, at most 100). |
| `refresh` | price, chart, status | Seconds between reads (default 30, never under 10). |
| `rpc` | price, chart, status | Your own RPC address. Default: the keyless public RPC of the network. |
| `api` | price, chart, status | Base address of a Cairn read API to use instead of the chain. |
| `chain` | price, chart, status | Chain id of a public Cairn network (default Kinetiq Elysium, 99901). |
| `credit="off"` | price, chart, status | Hides the small "Prices by Cairn" line. |

Each element fires a `cairn-update` event with `{ data, error }` after every read.

## What visitors see

A stale or paused feed keeps its last number with a **Stale** or **Paused** label and the words "Do not act on this price". If the chain does not answer, the widget says so and tries again. A price is never shown as fresh unless the feed says it is.

## Style

```css
cairn-price, cairn-chart, cairn-feed-status {
  --cairn-accent: #0b5fff;
  --cairn-font: inherit;
  /* also: --cairn-bg --cairn-fg --cairn-muted --cairn-line --cairn-fresh --cairn-stale --cairn-error --cairn-paused */
}
cairn-price::part(card) { border-radius: 4px; }
```

## Strict pages

No inline script or style, no `eval`, no HTML strings (Trusted Types pass with no policy), no storage. Your Content Security Policy needs: the script and image files where you host them, and `connect-src https://rpc.railhaus.xyz` (or your own `rpc` / `api` host). Ten widgets on one feed make one read; reads pause while the tab is hidden. The first-paint size of every card is reserved, so nothing jumps when the price arrives. The fresh dot pulses three times, and not at all under reduced motion.

## Data only

```js
import { readFeed, readRounds, subscribe } from '@cairnfeeds/widgets/data';
const eth = await readFeed('ETH/USD');   // { price, value, state: 'fresh' | 'stale' | 'paused' | 'empty', ageSeconds, ... }
```

Works in Node 18+ too. The module imports without a DOM, so server rendering does not break.

## Demo and tests

```sh
npm run demo            # http://127.0.0.1:4821/demo/ , served with the strictest policy (CSP + Trusted Types)
npm test                # data layer, no network (LIVE=1 adds one live read)
npm run test:browser    # real browser, 390 to 1920, light and dark, reduced motion (needs playwright)
```

MIT licence. No warranty.

</details>
