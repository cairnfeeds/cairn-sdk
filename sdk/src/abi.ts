import { parseAbi } from 'viem';

/** Read and pull interface of a Cairn feed (GullyOracleFeed v1 and v2). */
export const feedAbi = parseAbi([
  'struct Observation { int256 answer; uint64 observedAt; uint8 marketStatus; }',
  'function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
  'function getRoundData(uint80 roundId) view returns (uint80 id, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
  'function readFlagged() view returns (uint80 roundId, int256 answer, uint64 updatedAt, uint8 marketStatus, bool stale, bool isPaused)',
  'function marketStatusOf(uint80 roundId) view returns (uint8)',
  'function decimals() view returns (uint8)',
  'function description() view returns (string)',
  'function version() view returns (uint256)',
  'function latestRound() view returns (uint80)',
  'function paused() view returns (bool)',
  'function council() view returns (address)',
  'function feedId() view returns (bytes32)',
  'function params() view returns (uint32 heartbeat, uint32 staleAfter, uint16 deviationBps, uint16 jumpBps, uint32 confirmWindow, uint16 maxSpreadBps, uint32 maxObservationAge)',
  // v2 only
  'function access() view returns (address)',
  'function canRead(address consumer) view returns (bool)',
  'function marketState() view returns (uint8 status, bool open, bool halted, bool stale, uint64 updatedAt)',
  'function submit(Observation[] obs, bytes[] sigs) returns (bool committed)',
  'function updateWithFee(Observation[] obs, bytes[] sigs) payable returns (bool committed)',
  'event RoundReported(uint80 indexed roundId, int256 answer, uint64 updatedAt, uint8 marketStatus, uint256 signerBitmap)',
  'event PulledUpdate(uint80 indexed roundId, address indexed payer, uint256 fee)',
  'event PausedSet(bool paused)',
  'error Paused()',
  'error NoData()',
  'error Stale(uint256 updatedAt, uint256 staleAfter, uint256 nowTs)',
  'error UnknownRound(uint80 roundId)',
  'error LengthMismatch()',
  'error TooFewObservations(uint256 got, uint256 threshold)',
  'error TooManyObservations(uint256 got, uint256 signerCount)',
  'error NotASigner(address recovered)',
  'error DuplicateSigner(address signer)',
  'error BadAnswer(int256 answer)',
  'error BadStatus(uint8 status)',
  'error ObservationTooOld(uint64 observedAt)',
  'error ObservationFromFuture(uint64 observedAt)',
  'error NoAgreement(uint256 agreeing, uint256 threshold)',
  'error StatusDisagreement()',
  'error NotNewer(uint64 updatedAt, uint64 latest)',
  'error NotDue()',
  'error NotSubscribed(address consumer)',
  'error FeeRequired(uint256 fee)',
  'error UnexpectedValue()',
]);

/** The signer set every feed of a deployment reads (GullyOracleCouncil). */
export const councilAbi = parseAbi([
  'function signers() view returns (address[])',
  'function threshold() view returns (uint8)',
  'function signerCount() view returns (uint256)',
  'function isSigner(address signer) view returns (bool)',
]);

/** The fee module of v2 feeds (GullyOracleAccess). */
export const accessAbi = parseAbi([
  'function updateFee(address feed) view returns (uint256)',
  'function canRead(address consumer, address feed) view returns (bool)',
  'function feeExempt(address relayer) view returns (bool)',
  'function quote(address feed, uint256 periods, bool inToken) view returns (uint256)',
]);
