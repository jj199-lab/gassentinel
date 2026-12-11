// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {GasSentinel} from "../src/GasSentinel.sol";

contract ReentrantOwner {
    GasSentinel public immutable sentinel;

    bool public attempted;
    bool public reentrySucceeded;
    bytes4 public rejectionSelector;

    constructor() {
        sentinel = new GasSentinel(address(0x9999), 688689);
    }

    function pause() external {
        sentinel.setPaused(true);
    }

    function executeRecovery(uint256 amount) external {
        sentinel.recoverUnlockedFunds(payable(address(this)), amount);
    }

    receive() external payable {
        if (!attempted) {
            attempted = true;

            (bool success, bytes memory reason) = address(sentinel)
                .call(
                    abi.encodeWithSelector(GasSentinel.recoverUnlockedFunds.selector, payable(address(this)), 1 ether)
                );

            reentrySucceeded = success;

            if (reason.length >= 4) {
                rejectionSelector = bytes4(reason);
            }
        }
    }
}

contract GasSentinelReentrancyTest is Test {
    ReentrantOwner internal ownerContract;
    GasSentinel internal sentinel;

    function setUp() public {
        ownerContract = new ReentrantOwner();
        sentinel = ownerContract.sentinel();

        vm.deal(address(sentinel), 2 ether);

        ownerContract.pause();
    }

    function testReentrantRecoveryBlocked() public {
        ownerContract.executeRecovery(1 ether);

        assertTrue(ownerContract.attempted());

        assertFalse(ownerContract.reentrySucceeded());

        assertEq(ownerContract.rejectionSelector(), GasSentinel.LifecycleReentrancy.selector);

        assertEq(address(sentinel).balance, 1 ether);

        assertEq(address(ownerContract).balance, 1 ether);
    }

    function testLifecycleGuardResetsAfterRecovery() public {
        ownerContract.executeRecovery(1 ether);

        ownerContract.executeRecovery(1 ether);

        assertEq(address(sentinel).balance, 0);

        assertEq(address(ownerContract).balance, 2 ether);
    }
}
