// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ICairnFeed} from "../ICairnFeed.sol";
import {CairnReader} from "../CairnReader.sol";

/// @notice Example consumer: values an 18-decimals collateral amount in USD (18 decimals).
/// @dev The feed address is a constructor argument: take it from the address list on
///      docs.cairnfeeds.xyz for your network. An example, not a product.
contract CollateralValue {
    using CairnReader for ICairnFeed;

    ICairnFeed public immutable feed;
    /// @notice Oldest price this contract accepts. Tighter than the feed's own rule.
    uint256 public constant MAX_AGE = 90 minutes;

    constructor(ICairnFeed feed_) {
        feed = feed_;
    }

    /// @notice USD value (18 decimals) of `amount` (18 decimals). Reverts when no fresh price exists.
    function valueOf(uint256 amount) external view returns (uint256) {
        return amount * feed.readScaled(MAX_AGE, 18) / 1e18;
    }

    /// @notice The same without a revert, for callers that have their own way to stop.
    function tryValueOf(uint256 amount) external view returns (bool ok, uint256 value) {
        (bool fresh, uint256 price,) = feed.tryRead(MAX_AGE);
        if (!fresh) return (false, 0);
        return (true, amount * CairnReader.scale(price, feed.decimals(), 18) / 1e18);
    }
}
