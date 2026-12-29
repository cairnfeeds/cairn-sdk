// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;

import {ICairnFeed} from "./ICairnFeed.sol";

/// @title CairnReader
/// @notice Safe reads of a Cairn price feed: a maximum age you choose, a positive price,
///         decimals scaling and an optional market-open check.
/// @dev All functions are internal, so the library is compiled into your contract: nothing to deploy
///      or link. BETA: read docs.cairnfeeds.xyz/#/beta first.
///
///      using CairnReader for ICairnFeed;
///      uint256 price = feed.read(15 minutes);           // feed decimals (8)
///      uint256 wad   = feed.readScaled(15 minutes, 18); // 18 decimals
library CairnReader {
    /// @notice Market status code of a regular trading session (the only status crypto feeds report).
    uint8 internal constant STATUS_REGULAR = 2;

    /// @notice The round is older than the caller's `maxAge`.
    error CairnPriceTooOld(uint256 updatedAt, uint256 maxAge, uint256 nowTs);
    /// @notice The feed answered zero or a negative number.
    error CairnBadPrice(int256 answer);
    /// @notice The market of this feed is not in a regular session.
    error CairnMarketNotOpen(uint8 marketStatus);
    /// @notice The decimals are out of range.
    error CairnBadDecimals(uint8 from, uint8 to);

    /// @notice The latest price in the feed's own decimals.
    /// @dev Reverts when the feed is stale, paused or empty (the feed's own revert bubbles up), when the
    ///      round is older than `maxAge` seconds, or when the answer is not positive.
    /// @param maxAge Oldest round you accept, in seconds. 0 = rely on the feed's own stale rule only.
    function read(ICairnFeed feed, uint256 maxAge) internal view returns (uint256 price) {
        (price,) = readWithTime(feed, maxAge);
    }

    /// @notice As `read`, and also returns when the round was made (unix seconds).
    function readWithTime(ICairnFeed feed, uint256 maxAge) internal view returns (uint256 price, uint256 updatedAt) {
        int256 answer;
        (, answer,, updatedAt,) = feed.latestRoundData();
        _check(answer, updatedAt, maxAge);
        price = uint256(answer);
    }

    /// @notice The latest price scaled to `toDecimals` decimals (for example 18).
    function readScaled(ICairnFeed feed, uint256 maxAge, uint8 toDecimals) internal view returns (uint256) {
        return scale(read(feed, maxAge), feed.decimals(), toDecimals);
    }

    /// @notice As `read`, but only while the feed's market is in a regular session.
    /// @dev Use it for assets with trading hours. Crypto feeds are always in a regular session.
    function readOpen(ICairnFeed feed, uint256 maxAge) internal view returns (uint256 price) {
        (uint80 roundId, int256 answer,, uint256 updatedAt,) = feed.latestRoundData();
        _check(answer, updatedAt, maxAge);
        uint8 status = feed.marketStatusOf(roundId);
        if (status != STATUS_REGULAR) revert CairnMarketNotOpen(status);
        price = uint256(answer);
    }

    /// @notice A read that never reverts: `ok` is false when no acceptable price is available.
    /// @dev Stop the action when `ok` is false. Do not fall back to an older number.
    function tryRead(ICairnFeed feed, uint256 maxAge) internal view returns (bool ok, uint256 price, uint256 updatedAt) {
        try feed.latestRoundData() returns (uint80, int256 answer, uint256, uint256 at, uint80) {
            if (answer <= 0) return (false, 0, at);
            if (maxAge != 0 && block.timestamp > at && block.timestamp - at > maxAge) return (false, 0, at);
            return (true, uint256(answer), at);
        } catch {
            return (false, 0, 0);
        }
    }

    /// @notice Convert `amount` from `from` decimals to `to` decimals. Scaling down rounds toward zero.
    function scale(uint256 amount, uint8 from, uint8 to) internal pure returns (uint256) {
        if (from == to) return amount;
        if (from > 77 || to > 77) revert CairnBadDecimals(from, to);
        if (to > from) return amount * 10 ** uint256(to - from);
        return amount / 10 ** uint256(from - to);
    }

    function _check(int256 answer, uint256 updatedAt, uint256 maxAge) private view {
        if (answer <= 0) revert CairnBadPrice(answer);
        if (maxAge != 0 && block.timestamp > updatedAt && block.timestamp - updatedAt > maxAge) {
            revert CairnPriceTooOld(updatedAt, maxAge, block.timestamp);
        }
    }
}
