// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {T} from "./Vm.sol";
import {ICairnFeed} from "../src/ICairnFeed.sol";
import {CairnReader} from "../src/CairnReader.sol";
import {MockCairnFeed} from "../src/MockCairnFeed.sol";
import {CollateralValue} from "../src/examples/CollateralValue.sol";

/// @dev The library is internal, so the tests call it through this small harness (reverts need a call depth).
contract Harness {
    using CairnReader for ICairnFeed;

    function read(ICairnFeed f, uint256 maxAge) external view returns (uint256) {
        return f.read(maxAge);
    }

    function readWithTime(ICairnFeed f, uint256 maxAge) external view returns (uint256, uint256) {
        return f.readWithTime(maxAge);
    }

    function readScaled(ICairnFeed f, uint256 maxAge, uint8 to) external view returns (uint256) {
        return f.readScaled(maxAge, to);
    }

    function readOpen(ICairnFeed f, uint256 maxAge) external view returns (uint256) {
        return f.readOpen(maxAge);
    }

    function tryRead(ICairnFeed f, uint256 maxAge) external view returns (bool, uint256, uint256) {
        return f.tryRead(maxAge);
    }

    function scale(uint256 a, uint8 from, uint8 to) external pure returns (uint256) {
        return CairnReader.scale(a, from, to);
    }
}

contract CairnReaderTest is T {
    MockCairnFeed feed;
    Harness h;
    uint256 constant T0 = 1_800_000_000;

    function setUp() public {
        vm.warp(T0);
        feed = new MockCairnFeed("ETH / USD", 8);
        h = new Harness();
        feed.setPrice(1673_90123456);
    }

    function test_read_fresh() public view {
        eq(h.read(feed, 15 minutes), 1673_90123456);
        (uint256 p, uint256 at) = h.readWithTime(feed, 0);
        eq(p, 1673_90123456);
        eq(at, T0);
    }

    function test_readScaled() public view {
        eq(h.readScaled(feed, 0, 18), 1673_90123456 * 1e10);
        eq(h.readScaled(feed, 0, 8), 1673_90123456);
        eq(h.readScaled(feed, 0, 6), 1673_901234);
        eq(h.readScaled(feed, 0, 0), 1673);
    }

    function test_read_reverts_past_my_maxAge_while_the_feed_still_answers() public {
        vm.warp(T0 + 16 minutes);
        eq(h.read(feed, 0), 1673_90123456); // the feed's own rule (2 h) still accepts it
        eq(h.read(feed, 16 minutes), 1673_90123456); // exactly at the limit
        vm.expectRevert(abi.encodeWithSelector(CairnReader.CairnPriceTooOld.selector, T0, 15 minutes, T0 + 16 minutes));
        h.read(feed, 15 minutes);
    }

    function test_feed_stale_revert_bubbles_up() public {
        vm.warp(T0 + 2 hours + 1);
        vm.expectRevert(abi.encodeWithSelector(MockCairnFeed.Stale.selector, T0, 2 hours, T0 + 2 hours + 1));
        h.read(feed, 0);
    }

    function test_paused_and_empty_revert() public {
        feed.setPaused(true);
        vm.expectRevert(MockCairnFeed.Paused.selector);
        h.read(feed, 0);
        MockCairnFeed empty = new MockCairnFeed("BTC / USD", 8);
        vm.expectRevert(MockCairnFeed.NoData.selector);
        h.read(empty, 0);
    }

    function test_non_positive_answer_reverts() public {
        feed.setPrice(0);
        vm.expectRevert(abi.encodeWithSelector(CairnReader.CairnBadPrice.selector, int256(0)));
        h.read(feed, 0);
        feed.setPrice(-5);
        vm.expectRevert(abi.encodeWithSelector(CairnReader.CairnBadPrice.selector, int256(-5)));
        h.read(feed, 0);
    }

    function test_readOpen_needs_a_regular_session() public {
        eq(h.readOpen(feed, 0), 1673_90123456);
        feed.push(1700_00000000, uint64(T0), 5); // closed
        vm.expectRevert(abi.encodeWithSelector(CairnReader.CairnMarketNotOpen.selector, uint8(5)));
        h.readOpen(feed, 0);
        eq(h.read(feed, 0), 1700_00000000); // the plain read does not look at the session
    }

    function test_tryRead_never_reverts() public {
        (bool ok, uint256 p, uint256 at) = h.tryRead(feed, 15 minutes);
        yes(ok);
        eq(p, 1673_90123456);
        eq(at, T0);
        vm.warp(T0 + 20 minutes);
        (ok, p,) = h.tryRead(feed, 15 minutes);
        yes(!ok && p == 0);
        (ok,,) = h.tryRead(feed, 0);
        yes(ok);
        vm.warp(T0 + 3 hours);
        (ok,,) = h.tryRead(feed, 0);
        yes(!ok);
        vm.warp(T0);
        feed.setPaused(true);
        (ok,,) = h.tryRead(feed, 0);
        yes(!ok);
        feed.setPaused(false);
        feed.setPrice(0);
        (ok,,) = h.tryRead(feed, 0);
        yes(!ok);
    }

    function test_scale_bounds() public {
        eq(h.scale(123, 8, 8), 123);
        eq(h.scale(0, 8, 77), 0);
        vm.expectRevert(abi.encodeWithSelector(CairnReader.CairnBadDecimals.selector, uint8(8), uint8(78)));
        h.scale(1, 8, 78);
    }

    function testFuzz_scale_up_then_down_is_exact(uint128 amount, uint8 from, uint8 up) public view {
        from = from % 19;
        up = up % 19;
        eq(h.scale(h.scale(amount, from, from + up), from + up, from), amount);
    }

    function testFuzz_read_matches_the_stored_round(int192 answer, uint32 age, uint32 maxAge) public {
        vm.assume(answer > 0);
        age = age % 2 hours;
        feed.push(answer, uint64(T0), 2);
        vm.warp(T0 + age);
        if (maxAge != 0 && age > maxAge) {
            vm.expectRevert();
            h.read(feed, maxAge);
        } else {
            eq(h.read(feed, maxAge), uint256(int256(answer)));
        }
    }

    function test_mock_history_and_flags() public {
        feed.setPrice(1700_00000000);
        (uint80 id, int256 a,,,) = feed.getRoundData(1);
        yes(id == 1 && a == 1673_90123456);
        (uint80 rid, int256 ans, uint64 at, uint8 status, bool stale, bool isPaused) = feed.readFlagged();
        yes(rid == 2 && ans == 1700_00000000 && at == T0 && status == 2 && !stale && !isPaused);
        vm.warp(T0 + 3 hours);
        (,,,, stale,) = feed.readFlagged();
        yes(stale);
        vm.expectRevert(abi.encodeWithSelector(MockCairnFeed.UnknownRound.selector, uint80(3)));
        feed.getRoundData(3);
    }

    function test_example_collateral_value() public {
        CollateralValue c = new CollateralValue(feed);
        eq(c.valueOf(2 ether), 2 * 1673_90123456 * 1e10);
        vm.warp(T0 + 91 minutes);
        (bool ok,) = c.tryValueOf(1 ether);
        yes(!ok);
        vm.expectRevert();
        c.valueOf(1 ether);
    }

    /// @dev Runs only with CAIRN_FORK_URL set (an RPC of Kinetiq Elysium): reads the live ETH / USD feed
    ///      through the library. Passes without doing anything when the variable is empty.
    function test_fork_live_feed_reads_through_the_library() public {
        string memory url = vm.envOr("CAIRN_FORK_URL", "");
        if (bytes(url).length == 0) return;
        vm.createSelectFork(url);
        ICairnFeed live = ICairnFeed(0x125BD87b7A65c8d3830F55cD63b2c83c9518ab43);
        Harness hh = new Harness();
        eq(live.decimals(), 8);
        (uint80 rid, int256 ans, uint64 at,, bool stale, bool isPaused) = live.readFlagged();
        yes(rid > 0 && ans > 0 && !isPaused);
        (bool ok, uint256 p,) = hh.tryRead(live, 0);
        yes(ok == !stale);
        if (ok) {
            eq(p, uint256(ans));
            eq(hh.readScaled(live, 0, 18), uint256(ans) * 1e10);
            eq(hh.readOpen(live, 0), uint256(ans)); // crypto feed: always a regular session
            // a consumer limit tighter than the round's age refuses it
            if (block.timestamp > uint256(at) + 1) {
                vm.expectRevert();
                hh.read(live, 1);
            }
        }
    }
}
