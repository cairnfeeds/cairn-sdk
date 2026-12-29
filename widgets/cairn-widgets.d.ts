export interface CairnFeedData {
  pair: string; slug: string; address: string; chainId: number; network: string; decimals: number;
  roundId: number; price: string | null; value: number | null; updatedAt: number | null; ageSeconds: number | null;
  stale: boolean; paused: boolean; marketStatus: 'unknown' | 'pre' | 'regular' | 'post' | 'overnight' | 'closed';
  state: 'fresh' | 'stale' | 'paused' | 'empty';
  heartbeat: number | null; staleAfter: number | null; deviationBps: number | null;
  threshold: number; signers: number; audited: boolean; stage: string;
}
export interface CairnRoundPoint { roundId: number; price: string; value: number; updatedAt: number }
export interface CairnReadOptions { chainId?: number; rpc?: string; api?: string; fetch?: typeof fetch; now?: number; refresh?: number; limit?: number; latestRound?: number }
export const VERSION: string;
export const MARKET_STATUS: readonly string[];
export function readFeed(feed: string, options?: CairnReadOptions): Promise<CairnFeedData>;
export function readRounds(feed: string, options?: CairnReadOptions): Promise<CairnRoundPoint[]>;
export function subscribe(feed: string, options: CairnReadOptions, cb: (data: CairnFeedData | null, error: unknown) => void): () => void;
export function findFeed(feed: string, chainId?: number): { feed: { pair: string; slug: string; address: string; decimals: number }; net: { chainId: number; name: string } } | null;
export function listFeeds(chainId?: number): { pair: string; slug: string; address: string; decimals: number }[];
export function formatAnswer(answer: bigint, decimals: number): string;
export function displayPrice(value: number, digits?: number, locale?: string): string;
export function ageText(seconds: number | null): string;
export function slugOf(pair: string): string;
export function chartPath(values: number[], width?: number, height?: number, pad?: number): { line: string; area: string; last: [number, number]; min: number; max: number } | null;
export function defineCairnWidgets(registry?: CustomElementRegistry): void;
export class CairnPrice extends HTMLElement {}
export class CairnChart extends HTMLElement {}
export class CairnFeedStatus extends HTMLElement {}
export class CairnBadge extends HTMLElement {}
declare global {
  interface HTMLElementTagNameMap {
    'cairn-price': CairnPrice;
    'cairn-chart': CairnChart;
    'cairn-feed-status': CairnFeedStatus;
    'cairn-badge': CairnBadge;
  }
  interface HTMLElementEventMap {
    'cairn-update': CustomEvent<{ data: CairnFeedData | null; error: string | null }>;
  }
}
