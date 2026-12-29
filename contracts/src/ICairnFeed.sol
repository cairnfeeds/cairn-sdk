// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;

/// @title ICairnFeed
/// @notice Read interface of a Cairn price feed. The first five functions are the widely used
///         AggregatorV3 read interface, so existing consumer code works unchanged.
/// @dev BETA: read docs.cairnfeeds.xyz/#/beta first.
interface ICairnFeed {
    /// @notice The latest round. REVERTS when the feed is paused, empty or stale (fail closed).
    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);

    /// @notice A past round, as stored. No staleness check. Reverts for a round that does not exist.
    function getRoundData(uint80 roundId)
        external
        view
        returns (uint80 id, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);

    /// @notice Decimals of `answer` (8 on the live feeds).
    function decimals() external view returns (uint8);

    /// @notice The pair, for example "ETH / USD".
    function description() external view returns (string memory);

    function version() external view returns (uint256);

    /// @notice The latest round with flags instead of reverts. For display and monitoring only:
    ///         never price anything that moves money with it.
    function readFlagged()
        external
        view
        returns (uint80 roundId, int256 answer, uint64 updatedAt, uint8 marketStatus, bool stale, bool isPaused);

    /// @notice Market status of a round: 0 unknown, 1 pre, 2 regular, 3 post, 4 overnight, 5 closed.
    ///         Crypto feeds report 2 (regular) all the time.
    function marketStatusOf(uint80 roundId) external view returns (uint8);

    function latestRound() external view returns (uint80);

    function paused() external view returns (bool);
}
