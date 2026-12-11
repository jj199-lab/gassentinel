// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {GasSentinel} from "../src/GasSentinel.sol";

contract MockSponsorRegistry {
    mapping(address => uint256) public lockedBalanceOf;
    mapping(address => uint256) public maxGasPriceOf;

    struct Exit {
        uint256 amount;
        uint256 readyBlock;
    }

    mapping(address => Exit) public withdrawalOf;

    uint256 public constant getWithdrawDelayBlocks = 256;

    function lockFor(address sponsor) external payable {
        require(withdrawalOf[sponsor].amount == 0, "exit pending");

        lockedBalanceOf[sponsor] += msg.value;
    }

    function setMaxGasPrice(uint256 price) external {
        maxGasPriceOf[msg.sender] = price;
    }

    function withdraw(uint256 amount) external {
        require(amount > 0 && amount == lockedBalanceOf[msg.sender], "invalid amount");

        require(withdrawalOf[msg.sender].amount == 0, "exit pending");

        withdrawalOf[msg.sender] = Exit({amount: amount, readyBlock: block.number + 256});
    }

    function claim() external {
        Exit memory exit = withdrawalOf[msg.sender];

        require(exit.amount > 0, "no exit");
        require(block.number >= exit.readyBlock, "not ready");

        delete withdrawalOf[msg.sender];
        lockedBalanceOf[msg.sender] -= exit.amount;

        (bool success,) = payable(msg.sender).call{value: exit.amount}("");

        require(success, "transfer failed");
    }
}

contract RejectFunds {
    receive() external payable {
        revert("reject funds");
    }
}

contract GasSentinelVaultTest is Test {
    GasSentinel internal sentinel;
    MockSponsorRegistry internal registry;

    address internal attacker = address(0xBAD);
    address payable internal recipient = payable(address(0xBEEF));

    uint256 internal constant FUNDING = 1 ether;

    function setUp() public {
        registry = new MockSponsorRegistry();

        sentinel = new GasSentinel(address(registry), 688689);

        vm.deal(address(this), 10 ether);

        sentinel.setVaultMaxGasPrice(10 gwei);

        sentinel.fundAndLock{value: FUNDING}();
    }

    function testVaultFunding() public view {
        assertEq(sentinel.lockedBalance(), FUNDING);

        assertEq(registry.maxGasPriceOf(address(sentinel)), 10 gwei);
    }

    function testVaultExitPausesPolicy() public {
        sentinel.requestVaultExit();

        assertTrue(sentinel.paused());

        (uint256 amount, uint256 readyBlock) = registry.withdrawalOf(address(sentinel));

        assertEq(amount, FUNDING);
        assertEq(readyBlock, block.number + 256);
    }

    function testPrematureClaimBlocked() public {
        sentinel.requestVaultExit();

        vm.expectRevert();
        sentinel.claimVaultExit();
    }

    function testClaimAfterDelay() public {
        sentinel.requestVaultExit();

        vm.roll(block.number + 256);

        sentinel.claimVaultExit();

        assertEq(address(sentinel).balance, FUNDING);
        assertEq(sentinel.lockedBalance(), 0);
    }

    function testFullRecoveryLifecycle() public {
        sentinel.requestVaultExit();

        vm.roll(block.number + 256);

        sentinel.claimVaultExit();

        uint256 beforeBalance = recipient.balance;

        sentinel.recoverUnlockedFunds(recipient, FUNDING);

        assertEq(recipient.balance - beforeBalance, FUNDING);

        assertEq(address(sentinel).balance, 0);
    }

    function testUnauthorizedExitBlocked() public {
        vm.expectRevert(GasSentinel.Unauthorized.selector);

        vm.prank(attacker);

        sentinel.requestVaultExit();
    }

    function testUnauthorizedClaimBlocked() public {
        vm.expectRevert(GasSentinel.Unauthorized.selector);

        vm.prank(attacker);

        sentinel.claimVaultExit();
    }

    function testUnauthorizedRecoveryBlocked() public {
        vm.deal(address(sentinel), FUNDING);

        sentinel.setPaused(true);

        vm.expectRevert(GasSentinel.Unauthorized.selector);

        vm.prank(attacker);

        sentinel.recoverUnlockedFunds(payable(attacker), FUNDING);

        assertEq(address(sentinel).balance, FUNDING);
    }

    function testRecoveryWhileActiveBlocked() public {
        vm.deal(address(sentinel), FUNDING);

        vm.expectRevert(GasSentinel.PolicyMustBePaused.selector);

        sentinel.recoverUnlockedFunds(recipient, FUNDING);
    }

    function testRecoveryCannotExceedBalance() public {
        sentinel.setPaused(true);

        vm.expectRevert(GasSentinel.InvalidConfiguration.selector);

        sentinel.recoverUnlockedFunds(recipient, FUNDING);
    }

    function testRecoveryRevertPreservesFunds() public {
        RejectFunds rejector = new RejectFunds();

        vm.deal(address(sentinel), FUNDING);

        sentinel.setPaused(true);

        vm.expectRevert(GasSentinel.RecoveryFailed.selector);

        sentinel.recoverUnlockedFunds(payable(address(rejector)), FUNDING);

        assertEq(address(sentinel).balance, FUNDING);
    }

    function testUnauthorizedGasPriceChangeBlocked() public {
        vm.expectRevert(GasSentinel.Unauthorized.selector);

        vm.prank(attacker);

        sentinel.setVaultMaxGasPrice(20 gwei);
    }

    function testCannotResumeDuringPendingExit() public {
        sentinel.requestVaultExit();

        assertTrue(sentinel.vaultExitPending());

        vm.expectRevert(GasSentinel.VaultExitPending.selector);

        sentinel.setPaused(false);

        assertTrue(sentinel.paused());
    }

    function testPendingExitClearedAfterClaim() public {
        sentinel.requestVaultExit();

        assertTrue(sentinel.vaultExitPending());

        vm.roll(block.number + 256);

        sentinel.claimVaultExit();

        assertFalse(sentinel.vaultExitPending());
        assertTrue(sentinel.paused());
    }

    function testPrematureClaimPreservesPendingExit() public {
        sentinel.requestVaultExit();

        vm.expectRevert();
        sentinel.claimVaultExit();

        assertTrue(sentinel.vaultExitPending());
        assertTrue(sentinel.paused());
    }

    function testResumeAfterCompletedExit() public {
        sentinel.requestVaultExit();

        vm.roll(block.number + 256);

        sentinel.claimVaultExit();

        sentinel.setPaused(false);

        assertFalse(sentinel.paused());
    }
}
