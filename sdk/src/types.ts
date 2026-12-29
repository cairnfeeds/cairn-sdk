import type { Address, Hex } from 'viem';

/** One feed of a deployment, as listed in the address book. */
export interface FeedEntry {
  /** Human name, e.g. "ETH / USD". */
  readonly pair: string;
  /** URL-safe name, e.g. "eth-usd". */
  readonly slug: string;
  readonly address: Address;
  /** Decimals of the answer (8 on every feed today). */
  readonly decimals: number;
  /** Contract version: 1 = free push feed, 2 = feed with the fee module (pull updates). */
  readonly version: number;
  /** Longest wait between two rounds, seconds. */
  readonly heartbeat?: number;
  /** Reads revert when the newest round is older than this, seconds. */
  readonly staleAfter?: number;
  /** Price move (basis points) that makes a round due before the heartbeat. */
  readonly deviationBps?: number;
}

/** One chain where Cairn feeds are deployed. */
export interface Deployment {
  readonly key: string;
  readonly chainId: number;
  readonly name: string;
  /** "beta" on mainnet today. */
  readonly stage: string;
  /** Whether the feed contracts have had an outside audit. */
  readonly audited: boolean;
  readonly nativeSymbol: string;
  /** Keyless public RPC (rate limited per visitor). */
  readonly rpcUrl: string;
  readonly explorer: string;
  readonly fromBlock: number;
  /** The Safe that owns every contract. It can pause and change rules after a 7-day notice; it cannot write a price. */
  readonly owner: Address;
  readonly council: Address;
  readonly batcher: Address;
  readonly threshold: number;
  readonly signers: readonly Address[];
  /** Fee module, null while reads are free and there is no fee contract on this chain. */
  readonly access: Address | null;
  readonly factory: Address | null;
  /** Base URL that serves signed rounds for pull updates, null until it is public. */
  readonly reportUrl: string | null;
  readonly feeds: Readonly<Record<string, FeedEntry>>;
}

/** A feed: its pair ("ETH/USD", "ETH / USD"), its slug ("eth-usd"), its address, or an address-book entry. */
export type FeedRef = string | Address | FeedEntry;

export const MARKET_STATUS = ['unknown', 'pre', 'regular', 'post', 'overnight', 'closed'] as const;
export type MarketStatus = (typeof MARKET_STATUS)[number];

export interface Price {
  readonly feed: { readonly pair: string; readonly address: Address; readonly chainId: number };
  /** Exact decimal text of the answer, e.g. "1673.90123456". Nothing is rounded. */
  readonly price: string;
  /** The same price as a JavaScript number, for display only. */
  readonly value: number;
  /** The raw on-chain answer (an integer with `decimals` decimals). */
  readonly answer: bigint;
  readonly decimals: number;
  readonly roundId: bigint;
  /** Unix seconds of the round. */
  readonly updatedAt: number;
  /** Seconds between `updatedAt` and now. */
  readonly ageSeconds: number;
  /** True when the feed says the round is too old, when there is no round yet, or when it is older than your `maxAgeSeconds`. */
  readonly stale: boolean;
  /** True when the owner Safe paused the feed. */
  readonly paused: boolean;
  readonly marketStatus: MarketStatus;
  /**
   * Half-width of the published confidence interval, in the same units as `price`.
   * Undefined today: the live feeds store no confidence value on chain.
   */
  readonly confidence?: string;
}

export interface Round {
  readonly roundId: bigint;
  readonly answer: bigint;
  readonly price: string;
  readonly value: number;
  readonly decimals: number;
  readonly updatedAt: number;
  readonly marketStatus?: MarketStatus;
}

export interface FeedInfo {
  readonly pair: string;
  readonly address: Address;
  readonly chainId: number;
  readonly description: string;
  readonly decimals: number;
  readonly version: number;
  readonly latestRound: bigint;
  readonly paused: boolean;
  readonly params: {
    readonly heartbeat: number;
    readonly staleAfter: number;
    readonly deviationBps: number;
    readonly jumpBps: number;
    readonly confirmWindow: number;
    readonly maxSpreadBps: number;
    readonly maxObservationAge: number;
  };
}

export interface SignerSet {
  readonly council: Address;
  readonly signers: readonly Address[];
  /** How many signers must agree for a round to land. */
  readonly threshold: number;
}

/** One signed observation, as the feed contract takes it. */
export interface Observation {
  readonly answer: bigint;
  readonly observedAt: bigint;
  readonly marketStatus: number;
}

/** A bundle of signed observations that anyone may carry on chain. */
export interface SignedRound {
  readonly observations: readonly Observation[];
  readonly signatures: readonly Hex[];
}
