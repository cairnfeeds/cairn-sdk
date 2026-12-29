// A tiny in-memory chain that answers eth_call for Cairn feeds through a viem custom transport.
// It runs the real viem encode/decode path, so the SDK is tested end to end without a network.
import { createPublicClient, custom, decodeFunctionData, encodeErrorResult, encodeFunctionResult } from 'viem';
import { accessAbi, councilAbi, feedAbi } from '../dist/esm/index.js';

export function fakeChain({ chainId = 99901, now = 1_800_000_000 } = {}) {
  const feeds = new Map(); // address(lower) -> state
  const councils = new Map();
  const access = new Map();
  const calls = [];
  const sent = [];
  const revert = (abi, errorName, args) => {
    const e = new Error('execution reverted');
    e.code = 3;
    e.data = encodeErrorResult({ abi, errorName, args });
    throw e;
  };
  const feedCall = (st, to, data, from) => {
    const { functionName, args } = decodeFunctionData({ abi: feedAbi, data });
    const out = (result) => encodeFunctionResult({ abi: feedAbi, functionName, result });
    const latest = st.rounds.length;
    const last = st.rounds[latest - 1];
    const stale = !last || last.updatedAt + st.staleAfter < st.now();
    switch (functionName) {
      case 'readFlagged':
        if (!last) return out([0n, 0n, 0n, 0, true, st.paused]);
        return out([BigInt(latest), last.answer, BigInt(last.updatedAt), last.status ?? 2, stale, st.paused]);
      case 'latestRoundData':
        if (st.paused) revert(feedAbi, 'Paused');
        if (st.gated && !st.subscribers.has((from || '').toLowerCase())) revert(feedAbi, 'NotSubscribed', [from || '0x0000000000000000000000000000000000000000']);
        if (!last) revert(feedAbi, 'NoData');
        if (stale) revert(feedAbi, 'Stale', [BigInt(last.updatedAt), BigInt(st.staleAfter), BigInt(st.now())]);
        return out([BigInt(latest), last.answer, BigInt(last.updatedAt), BigInt(last.updatedAt), BigInt(latest)]);
      case 'getRoundData': {
        const id = Number(args[0]);
        if (id < 1 || id > latest) revert(feedAbi, 'UnknownRound', [args[0]]);
        const r = st.rounds[id - 1];
        return out([BigInt(id), r.answer, BigInt(r.updatedAt), BigInt(r.updatedAt), BigInt(id)]);
      }
      case 'marketStatusOf':
        return out(st.rounds[Number(args[0]) - 1].status ?? 2);
      case 'decimals':
        return out(st.decimals);
      case 'description':
        return out(st.description);
      case 'version':
        return out(BigInt(st.version));
      case 'latestRound':
        return out(BigInt(latest));
      case 'paused':
        return out(st.paused);
      case 'params':
        return out([3600, st.staleAfter, 50, 1000, 600, 100, 300]);
      case 'access':
        return out(st.access ?? '0x0000000000000000000000000000000000000000');
      case 'updateWithFee': {
        if (st.paused) revert(feedAbi, 'Paused');
        const [obs] = args;
        if (st.value < st.fee) revert(feedAbi, 'FeeRequired', [st.fee]);
        if (last && Number(obs[0].observedAt) <= last.updatedAt) revert(feedAbi, 'NotNewer', [obs[0].observedAt, BigInt(last.updatedAt)]);
        return out(true);
      }
      default:
        throw new Error('fake feed: no ' + functionName);
    }
  };
  const request = async ({ method, params }) => {
    calls.push(method);
    if (method === 'eth_chainId') return '0x' + chainId.toString(16);
    if (method === 'eth_call') {
      const [{ to, data, from, value }] = params;
      const key = to.toLowerCase();
      if (feeds.has(key)) {
        const st = feeds.get(key);
        st.value = value ? BigInt(value) : 0n;
        return feedCall(st, to, data, from);
      }
      if (councils.has(key)) {
        const c = councils.get(key);
        const { functionName } = decodeFunctionData({ abi: councilAbi, data });
        return encodeFunctionResult({ abi: councilAbi, functionName, result: functionName === 'signers' ? c.signers : c.threshold });
      }
      if (access.has(key)) {
        const { functionName } = decodeFunctionData({ abi: accessAbi, data });
        return encodeFunctionResult({ abi: accessAbi, functionName, result: access.get(key).fee });
      }
      throw new Error('fake chain: unknown contract ' + to);
    }
    throw new Error('fake chain: no ' + method);
  };
  const client = createPublicClient({ transport: custom({ request }, { retryCount: 0 }) });
  return {
    client,
    calls,
    sent,
    clock: { now },
    addFeed(address, o = {}) {
      const clock = this.clock;
      const st = { decimals: 8, description: 'ETH / USD', version: 1, staleAfter: 7200, paused: false, rounds: [], gated: false, subscribers: new Set(), fee: 0n, value: 0n, now: () => clock.now, ...o };
      feeds.set(address.toLowerCase(), st);
      return st;
    },
    addCouncil(address, signers, threshold) {
      councils.set(address.toLowerCase(), { signers, threshold });
    },
    addAccess(address, fee) {
      access.set(address.toLowerCase(), { fee });
    },
    wallet: {
      account: { address: '0x00000000000000000000000000000000000000aa', type: 'json-rpc' },
      writeContract: async (req) => {
        sent.push(req);
        return '0x' + 'ab'.repeat(32);
      },
    },
  };
}
