import { BaseError, ContractFunctionRevertedError, type Address } from 'viem';

/** Base class of every error this SDK throws on purpose. */
export class CairnError extends Error {
  override name = 'CairnError';
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
  }
}

/** The newest round is older than the feed (or you) allow. Stop the action: do not use an old price. */
export class StaleFeedError extends CairnError {
  override name = 'StaleFeedError';
  constructor(
    readonly feed: Address,
    readonly updatedAt: number,
    readonly ageSeconds: number,
    options?: { cause?: unknown },
  ) {
    super(`Cairn feed ${feed} is stale: the last round is ${ageSeconds} s old.`, options);
  }
}

/** The owner Safe paused the feed. */
export class PausedFeedError extends CairnError {
  override name = 'PausedFeedError';
  constructor(readonly feed: Address, options?: { cause?: unknown }) {
    super(`Cairn feed ${feed} is paused.`, options);
  }
}

/** The feed has no round yet. */
export class NoDataError extends CairnError {
  override name = 'NoDataError';
  constructor(readonly feed: Address, options?: { cause?: unknown }) {
    super(`Cairn feed ${feed} has no round yet.`, options);
  }
}

/** The name is not in the address book of this chain. */
export class UnknownFeedError extends CairnError {
  override name = 'UnknownFeedError';
  constructor(readonly ref: string, readonly chainId: number | undefined) {
    super(`No Cairn feed "${ref}" on chain ${chainId ?? 'unknown'}. Pass a feed address or a deployment.`);
  }
}

/** Cairn is not deployed on the client's chain. */
export class UnsupportedChainError extends CairnError {
  override name = 'UnsupportedChainError';
  constructor(readonly chainId: number | undefined) {
    super(`No public Cairn deployment on chain ${chainId ?? 'unknown'}. Pass { deployment } to use another network.`);
  }
}

/** The feed is a v1 (free push) feed: it has no pull update. Its rounds arrive on their own. */
export class PullNotSupportedError extends CairnError {
  override name = 'PullNotSupportedError';
  constructor(readonly feed: Address, reason = 'it is a version 1 feed') {
    super(`Cairn feed ${feed} takes no pull update: ${reason}.`);
  }
}

/** The caller is not allowed to read a subscription feed's fail-closed path. */
export class NotSubscribedError extends CairnError {
  override name = 'NotSubscribedError';
  constructor(readonly feed: Address, readonly consumer?: Address, options?: { cause?: unknown }) {
    super(`${consumer ?? 'The caller'} has no subscription to Cairn feed ${feed}.`, options);
  }
}

/** A feed contract refused the call. `reason` is the contract's own error name (for example "NotNewer"). */
export class FeedRevertError extends CairnError {
  override name = 'FeedRevertError';
  constructor(readonly feed: Address, readonly reason: string, readonly args: readonly unknown[], options?: { cause?: unknown }) {
    super(`Cairn feed ${feed} refused the call: ${reason}${args.length ? `(${args.map(String).join(', ')})` : ''}.`, options);
  }
}

/** Turn a viem revert of a feed call into a typed Cairn error. Returns the input when it is not a known feed revert. */
export function toCairnError(err: unknown, feed: Address): unknown {
  if (err instanceof CairnError) return err;
  if (!(err instanceof BaseError)) return err;
  const revert = err.walk((e) => e instanceof ContractFunctionRevertedError);
  if (!(revert instanceof ContractFunctionRevertedError) || !revert.data?.errorName) return err;
  const { errorName, args = [] } = revert.data;
  const a = args as readonly unknown[];
  switch (errorName) {
    case 'Paused':
      return new PausedFeedError(feed, { cause: err });
    case 'NoData':
      return new NoDataError(feed, { cause: err });
    case 'Stale': {
      const updatedAt = Number(a[0] ?? 0);
      return new StaleFeedError(feed, updatedAt, Math.max(0, Number(a[2] ?? 0) - updatedAt), { cause: err });
    }
    case 'NotSubscribed':
      return new NotSubscribedError(feed, a[0] as Address | undefined, { cause: err });
    default:
      return new FeedRevertError(feed, errorName, a, { cause: err });
  }
}
