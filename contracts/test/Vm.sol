// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @dev The few Foundry cheatcodes these tests use, so the project needs no dependency.
interface Vm {
    function warp(uint256) external;
    function expectRevert(bytes calldata) external;
    function expectRevert(bytes4) external;
    function expectRevert() external;
    function envOr(string calldata, string calldata) external view returns (string memory);
    function createSelectFork(string calldata) external returns (uint256);
    function assume(bool) external pure;
}

abstract contract T {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function eq(uint256 a, uint256 b) internal pure {
        require(a == b, "not equal");
    }

    function yes(bool c) internal pure {
        require(c, "not true");
    }
}
