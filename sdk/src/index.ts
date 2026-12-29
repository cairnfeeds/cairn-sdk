// @cairnfeeds/sdk: read Cairn price feeds with viem.
// BETA. Every signer is run by Gully Labs today.
import {
  createPublicClient,
  defineChain,
  formatUnits,
  getAddress,
  http,
  isAddress,
  type Account,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type Transport,
  type WalletClient,
} from 'viem';
import { accessAbi, councilAbi, feedAbi } from './abi.js';
import { deployments, elysium } from './addresses.js';
import {
  CairnError,
  NoDataError,
  PausedFeedError,
  PullNotSupportedError,
  StaleFeedError,
  UnknownFeedError,
  UnsupportedChainError,
  toCairnError,
} from './errors.js';
import { MARKET_STATUS, type Deployment, type FeedEntry, type FeedInfo, type FeedRef, type MarketStatus, type Observation, type Price, type Round, type SignedRound, type SignerSet } from './types.js';

export * from './abi.js';
export * from './errors.js';
export * from './types.js';
export { deployments, elysium } from './addresses.js';

/** Anything with viem's public actions. A wallet client extended with publicActions works too. */
export type ReadClient = Pick<PublicClient, 'readContract' | 'getChainId'> & { chain?: Chain | undefined };

/** viem chain object of Kinetiq Elysium, on the keyless public RPC. */
export const elysiumChain: Chain = /*#__PURE__*/ defineChain({
  id: elysium.chainId,
  name: elysium.name,
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  rpcUrls: { default: { http: [elysium.rpcUrl] } },
  blockExplorers: { default: { name: 'Kinetiq explorer', url: elysium.explorer } },
});

/**
 * A public client for a Cairn network. Default: Kinetiq Elysium through the keyless public RPC.
 * The public RPC is rate limited per visitor: the SDK sends its reads one at a time on purpose.
 */
export function createCairnClient(options: { deployment?: Deployment; rpcUrl?: string } = {}): PublicClient<Transport, Chain> {
  const d = options.deployment ?? elysium;
  const chain =
    d.chainId === elysium.chainId
      ? elysiumChain
      : defineChain({ id: d.chainId, name: d.name, nativeCurrency: { name: d.nativeSymbol, symbol: d.nativeSymbol, decimals: 18 }, rpcUrls: { default: { http: [d.rpcUrl] } } });
  return createPublicClient({ chain, transport: http(options.rpcUrl ?? d.rpcUrl, { retryCount: 3, retryDelay: 800 }) });
}

export interface NetworkOptions {
  /** The deployment to use. Default: the public deployment on the client's chain. */
  deployment?: Deployment;
}

const chainIds = new WeakMap<object, number>();
async function chainIdOf(client: ReadClient): Promise<number> {
  if (client.chain?.id) return client.chain.id;
  const known = chainIds.get(client);
  if (known) return known;
  const id = await client.getChainId();
  chainIds.set(client, id);
  return id;
}

async function deploymentOf(client: ReadClient, options?: NetworkOptions): Promise<Deployment | undefined> {
  if (options?.deployment) return options.deployment;
  return deployments[await chainIdOf(client)];
}

const isAddr = (s: string): s is Address => isAddress(s, { strict: false });
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Find a feed of a deployment by pair ("ETH/USD"), slug ("eth-usd") or address. Throws UnknownFeedError. */
export function findFeed(deployment: Deployment, ref: string): FeedEntry {
  if (isAddr(ref)) {
    const hit = Object.values(deployment.feeds).find((f) => f.address.toLowerCase() === ref.toLowerCase());
    if (hit) return hit;
  } else {
    const hit = deployment.feeds[norm(ref)];
    if (hit) return hit;
  }
  throw new UnknownFeedError(ref, deployment.chainId);
}

/** List the feeds of a deployment (default: Kinetiq Elysium). */
export function listFeeds(deployment: Deployment = elysium): FeedEntry[] {
  return Object.values(deployment.feeds);
}

interface Resolved {
  pair: string;
  address: Address;
  chainId: number;
  decimals?: number;
  version?: number;
  deployment?: Deployment;
}

const decimalsCache = new Map<string, number>();

async function resolve(client: ReadClient, ref: FeedRef, options?: NetworkOptions): Promise<Resolved> {
  if (typeof ref === 'object') {
    return { pair: ref.pair, address: ref.address, chainId: options?.deployment?.chainId ?? (await chainIdOf(client)), decimals: ref.decimals, version: ref.version, deployment: options?.deployment };
  }
  const deployment = await deploymentOf(client, options);
  if (deployment) {
    try {
      const f = findFeed(deployment, ref);
      return { pair: f.pair, address: f.address, chainId: deployment.chainId, decimals: f.decimals, version: f.version, deployment };
    } catch (e) {
      if (!isAddr(ref)) throw e;
    }
  }
  if (isAddr(ref)) return { pair: ref, address: getAddress(ref), chainId: deployment?.chainId ?? (await chainIdOf(client)), deployment };
  if (!deployment) throw new UnsupportedChainError(await chainIdOf(client));
  throw new UnknownFeedError(ref, deployment.chainId);
}

async function decimalsOf(client: ReadClient, r: Resolved): Promise<number> {
  if (r.decimals !== undefined) return r.decimals;
  const key = `${r.chainId}:${r.address.toLowerCase()}`;
  const hit = decimalsCache.get(key);
  if (hit !== undefined) return hit;
  const d = Number(await client.readContract({ address: r.address, abi: feedAbi, functionName: 'decimals' }));
  decimalsCache.set(key, d);
  return d;
}

const statusName = (code: number): MarketStatus => MARKET_STATUS[code] ?? 'unknown';
const nowSeconds = () => Math.floor(Date.now() / 1000);

export interface GetPriceOptions extends NetworkOptions {
  /** Throw StaleFeedError / PausedFeedError / NoDataError instead of returning flags. Default false. */
  strict?: boolean;
  /** Your own freshness limit, seconds. A round older than this counts as stale even when the feed still accepts it. */
  maxAgeSeconds?: number;
  /** Clock used for `ageSeconds`, unix seconds. Default: this machine's clock. */
  now?: number;
}

/**
 * The latest price of a feed, with its freshness. One RPC call for feeds in the address book.
 *
 * It reads `readFlagged()`, which never reverts, so a stale or paused feed comes back with `stale` / `paused`
 * set and its LAST price. Check the flags (or pass `strict: true`) before you act on the number.
 * Contracts that move money must read `latestRoundData()` on chain instead (see `readStrict` and CairnReader.sol).
 */
export async function getPrice(client: ReadClient, feed: FeedRef, options: GetPriceOptions = {}): Promise<Price> {
  const r = await resolve(client, feed, options);
  const decimals = await decimalsOf(client, r);
  const [roundId, answer, updatedAt64, status, staleFlag, paused] = await client.readContract({ address: r.address, abi: feedAbi, functionName: 'readFlagged' });
  const updatedAt = Number(updatedAt64);
  const ageSeconds = roundId === 0n ? 0 : Math.max(0, (options.now ?? nowSeconds()) - updatedAt);
  const stale = staleFlag || roundId === 0n || (options.maxAgeSeconds !== undefined && ageSeconds > options.maxAgeSeconds);
  if (options.strict) {
    if (paused) throw new PausedFeedError(r.address);
    if (roundId === 0n) throw new NoDataError(r.address);
    if (stale) throw new StaleFeedError(r.address, updatedAt, ageSeconds);
  }
  const price = formatUnits(answer, decimals);
  return {
    feed: { pair: r.pair, address: r.address, chainId: r.chainId },
    price,
    value: Number(price),
    answer,
    decimals,
    roundId,
    updatedAt,
    ageSeconds,
    stale,
    paused,
    marketStatus: statusName(Number(status)),
  };
}

/**
 * The fail-closed read, the same call a contract makes: `latestRoundData()`.
 * Throws StaleFeedError, PausedFeedError, NoDataError or NotSubscribedError when the feed reverts.
 * `account` is the address the call is made from (it matters only for subscription feeds).
 */
export async function readStrict(client: ReadClient, feed: FeedRef, options: NetworkOptions & { account?: Address; now?: number } = {}): Promise<Price> {
  const r = await resolve(client, feed, options);
  const decimals = await decimalsOf(client, r);
  try {
    const [roundId, answer, , updatedAtBig] = await client.readContract({ address: r.address, abi: feedAbi, functionName: 'latestRoundData', ...(options.account ? { account: options.account } : {}) });
    const updatedAt = Number(updatedAtBig);
    const price = formatUnits(answer, decimals);
    return { feed: { pair: r.pair, address: r.address, chainId: r.chainId }, price, value: Number(price), answer, decimals, roundId, updatedAt, ageSeconds: Math.max(0, (options.now ?? nowSeconds()) - updatedAt), stale: false, paused: false, marketStatus: 'unknown' };
  } catch (e) {
    throw toCairnError(e, r.address);
  }
}

export interface WatchPriceOptions extends NetworkOptions {
  /** Called with the first read and then whenever a new round lands or the stale / paused flags change. */
  onPrice: (price: Price, previous: Price | undefined) => void;
  onError?: (error: unknown) => void;
  /** Milliseconds between reads. Default 15000. Rounds land at most every few minutes: do not poll faster than 5000. */
  pollingInterval?: number;
  maxAgeSeconds?: number;
}

/** Poll a feed and call `onPrice` on every change. Returns a function that stops the watch. */
export function watchPrice(client: ReadClient, feed: FeedRef, options: WatchPriceOptions): () => void {
  const every = Math.max(1000, options.pollingInterval ?? 15_000);
  let last: Price | undefined;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = async () => {
    try {
      const p = await getPrice(client, feed, { deployment: options.deployment, maxAgeSeconds: options.maxAgeSeconds });
      if (stopped) return;
      if (!last || p.roundId !== last.roundId || p.stale !== last.stale || p.paused !== last.paused) {
        const previous = last;
        last = p;
        options.onPrice(p, previous);
      }
    } catch (e) {
      if (!stopped) options.onError?.(e);
    }
    if (!stopped) timer = setTimeout(tick, every);
  };
  void tick();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}

/** One past round, as stored. History has no staleness check. Throws FeedRevertError("UnknownRound") for an id that does not exist. */
export async function getRound(client: ReadClient, feed: FeedRef, roundId: bigint | number, options: NetworkOptions & { withMarketStatus?: boolean } = {}): Promise<Round> {
  const r = await resolve(client, feed, options);
  const decimals = await decimalsOf(client, r);
  try {
    const [id, answer, , updatedAt] = await client.readContract({ address: r.address, abi: feedAbi, functionName: 'getRoundData', args: [BigInt(roundId)] });
    const price = formatUnits(answer, decimals);
    const round: Round = { roundId: id, answer, price, value: Number(price), decimals, updatedAt: Number(updatedAt) };
    if (!options.withMarketStatus) return round;
    const status = await client.readContract({ address: r.address, abi: feedAbi, functionName: 'marketStatusOf', args: [id] });
    return { ...round, marketStatus: statusName(Number(status)) };
  } catch (e) {
    throw toCairnError(e, r.address);
  }
}

/** The newest rounds of a feed, newest first. Reads one round per call, one at a time. Default limit 24, at most 200. */
export async function getRounds(client: ReadClient, feed: FeedRef, options: NetworkOptions & { limit?: number; before?: bigint } = {}): Promise<Round[]> {
  const r = await resolve(client, feed, options);
  const entry: FeedEntry = { pair: r.pair, slug: norm(r.pair), address: r.address, decimals: await decimalsOf(client, r), version: r.version ?? 1 };
  const limit = Math.min(200, Math.max(1, options.limit ?? 24));
  const latest = options.before !== undefined ? options.before - 1n : await client.readContract({ address: r.address, abi: feedAbi, functionName: 'latestRound' });
  const out: Round[] = [];
  for (let id = BigInt(latest); id >= 1n && out.length < limit; id--) out.push(await getRound(client, entry, id, options));
  return out;
}

/** The rules of a feed, read from the chain. */
export async function getFeedInfo(client: ReadClient, feed: FeedRef, options: NetworkOptions = {}): Promise<FeedInfo> {
  const r = await resolve(client, feed, options);
  const read = <N extends 'description' | 'version' | 'latestRound' | 'paused' | 'params'>(functionName: N) => client.readContract({ address: r.address, abi: feedAbi, functionName } as never) as Promise<unknown>;
  const description = (await read('description')) as string;
  const decimals = await decimalsOf(client, r);
  const version = Number(await read('version'));
  const latestRound = (await read('latestRound')) as bigint;
  const paused = (await read('paused')) as boolean;
  const p = (await read('params')) as readonly [number, number, number, number, number, number, number];
  return {
    pair: isAddr(r.pair) ? description : r.pair,
    address: r.address,
    chainId: r.chainId,
    description,
    decimals,
    version,
    latestRound,
    paused,
    params: { heartbeat: p[0], staleAfter: p[1], deviationBps: p[2], jumpBps: p[3], confirmWindow: p[4], maxSpreadBps: p[5], maxObservationAge: p[6] },
  };
}

/** The live signer set and how many must agree, read from the council contract. */
export async function getSigners(client: ReadClient, options: NetworkOptions & { council?: Address } = {}): Promise<SignerSet> {
  const council = options.council ?? (await deploymentOf(client, options))?.council;
  if (!council) throw new UnsupportedChainError(await chainIdOf(client));
  const signers = await client.readContract({ address: council, abi: councilAbi, functionName: 'signers' });
  const threshold = await client.readContract({ address: council, abi: councilAbi, functionName: 'threshold' });
  return { council, signers, threshold: Number(threshold) };
}

/* ------------------------------------------------------------------ pull updates (version 2 feeds) */

const ZERO = '0x0000000000000000000000000000000000000000';

/** What one pulled update of a feed costs, in wei of the chain's native coin. 0 for free feeds. Throws PullNotSupportedError on v1 feeds. */
export async function getUpdateFee(client: ReadClient, feed: FeedRef, options: NetworkOptions = {}): Promise<bigint> {
  const r = await resolve(client, feed, options);
  const version = r.version && r.version >= 2 ? r.version : Number(await client.readContract({ address: r.address, abi: feedAbi, functionName: 'version' }));
  if (version < 2) throw new PullNotSupportedError(r.address);
  const access = await client.readContract({ address: r.address, abi: feedAbi, functionName: 'access' });
  if (access.toLowerCase() === ZERO) return 0n;
  return client.readContract({ address: access, abi: accessAbi, functionName: 'updateFee', args: [r.address] });
}

/**
 * Fetch the newest signed round of a feed from a report endpoint (`GET {reportUrl}/v1/rounds/latest?feed=`).
 * The answer is only a carrier: the feed contract checks every signature itself.
 */
export async function fetchSignedRound(reportUrl: string, feed: Address, init?: { fetch?: typeof fetch; signal?: AbortSignal }): Promise<SignedRound> {
  const f = init?.fetch ?? globalThis.fetch;
  const res = await f(`${reportUrl.replace(/\/$/, '')}/v1/rounds/latest?feed=${feed}`, { signal: init?.signal });
  if (!res.ok) throw new CairnError(`No signed round for ${feed}: the report endpoint answered ${res.status}.`);
  const body = (await res.json()) as { observations?: { answer: string; observedAt: number; marketStatus: number }[]; signatures?: Hex[] };
  if (!Array.isArray(body.observations) || !Array.isArray(body.signatures) || body.observations.length !== body.signatures.length || !body.observations.length) {
    throw new CairnError(`The report endpoint sent no usable signed round for ${feed}.`);
  }
  return {
    observations: body.observations.map((o) => ({ answer: BigInt(o.answer), observedAt: BigInt(o.observedAt), marketStatus: Number(o.marketStatus) })),
    signatures: body.signatures,
  };
}

export interface PullUpdateOptions extends NetworkOptions {
  /** The signed round to carry. Default: fetched from `reportUrl`. */
  round?: SignedRound;
  /** Report endpoint base URL. Default: the deployment's `reportUrl`. */
  reportUrl?: string;
  /** Sender. Default: the wallet client's account. */
  account?: Account | Address;
  /** Pay more than the fee (the extra is a tip to the treasury). Default: exactly the fee. */
  value?: bigint;
}

export interface PullUpdateResult {
  readonly hash: Hex;
  /** Wei sent with the transaction. */
  readonly fee: bigint;
  readonly feed: Address;
}

/**
 * Carry a fresh signed round on chain and pay the feed's update fee (`updateWithFee`).
 * Works on version 2 feeds only. The call is simulated first, so a round the feed would refuse
 * (not newer, too few signers, paused) throws a typed error and costs nothing.
 * The fee is read from the chain each time: nothing is hard-coded.
 */
export async function pullUpdate(publicClient: ReadClient & Pick<PublicClient, 'simulateContract'>, walletClient: Pick<WalletClient, 'writeContract' | 'account'>, feed: FeedRef, options: PullUpdateOptions = {}): Promise<PullUpdateResult> {
  const r = await resolve(publicClient, feed, options);
  const fee = await getUpdateFee(publicClient, { pair: r.pair, slug: norm(r.pair), address: r.address, decimals: r.decimals ?? 8, version: r.version ?? 0 }, options);
  const account = options.account ?? walletClient.account;
  if (!account) throw new CairnError('pullUpdate needs an account: pass { account } or a wallet client that has one.');
  let round = options.round;
  if (!round) {
    const url = options.reportUrl ?? r.deployment?.reportUrl ?? (await deploymentOf(publicClient, options))?.reportUrl;
    if (!url) throw new PullNotSupportedError(r.address, 'no report endpoint is public for this network yet; pass { round } or { reportUrl }');
    round = await fetchSignedRound(url, r.address);
  }
  const value = options.value ?? fee;
  try {
    const { request } = await publicClient.simulateContract({
      address: r.address,
      abi: feedAbi,
      functionName: 'updateWithFee',
      args: [round.observations as Observation[], round.signatures as Hex[]],
      value,
      account,
    });
    const hash = await walletClient.writeContract(request as never);
    return { hash, fee: value, feed: r.address };
  } catch (e) {
    throw toCairnError(e, r.address);
  }
}
