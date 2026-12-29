// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;

import {ICairnFeed} from "./ICairnFeed.sol";

/// @title MockCairnFeed
/// @notice A Cairn feed for your tests. On the read side it behaves like the real one: the same
///         reverts with the same error names when stale, paused or empty. Anyone can set anything.
/// @dev TESTS ONLY. Never deploy it where real value depends on it.
contract MockCairnFeed is ICairnFeed {
    error Paused();
    error NoData();
    error Stale(uint256 updatedAt, uint256 staleAfter, uint256 nowTs);
    error UnknownRound(uint80 roundId);

    struct Round {
        int256 answer;
        uint64 updatedAt;
        uint8 marketStatus;
    }

    uint8 public immutable decimals;
    string public description;
    uint256 public constant version = 1;
    uint256 public staleAfter = 2 hours;
    bool public paused;
    uint80 public latestRound;
    mapping(uint80 => Round) internal _rounds;

    constructor(string memory description_, uint8 decimals_) {
        description = description_;
        decimals = decimals_;
    }

    /// @notice Store a new round at the current block time, in a regular session.
    function setPrice(int256 answer) external {
        push(answer, uint64(block.timestamp), 2);
    }

    /// @notice Store a new round with every field chosen.
    function push(int256 answer, uint64 updatedAt, uint8 marketStatus) public {
        _rounds[++latestRound] = Round(answer, updatedAt, marketStatus);
    }

    function setPaused(bool paused_) external {
        paused = paused_;
    }

    function setStaleAfter(uint256 seconds_) external {
        staleAfter = seconds_;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        if (paused) revert Paused();
        uint80 id = latestRound;
        if (id == 0) revert NoData();
        Round memory r = _rounds[id];
        if (uint256(r.updatedAt) + staleAfter < block.timestamp) revert Stale(r.updatedAt, staleAfter, block.timestamp);
        return (id, r.answer, r.updatedAt, r.updatedAt, id);
    }

    function getRoundData(uint80 roundId) external view returns (uint80, int256, uint256, uint256, uint80) {
        if (roundId == 0 || roundId > latestRound) revert UnknownRound(roundId);
        Round memory r = _rounds[roundId];
        return (roundId, r.answer, r.updatedAt, r.updatedAt, roundId);
    }

    function readFlagged() external view returns (uint80, int256, uint64, uint8, bool, bool) {
        uint80 id = latestRound;
        if (id == 0) return (0, 0, 0, 0, true, paused);
        Round memory r = _rounds[id];
        return (id, r.answer, r.updatedAt, r.marketStatus, uint256(r.updatedAt) + staleAfter < block.timestamp, paused);
    }

    function marketStatusOf(uint80 roundId) external view returns (uint8) {
        if (roundId == 0 || roundId > latestRound) revert UnknownRound(roundId);
        return _rounds[roundId].marketStatus;
    }
}
