// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {GasSentinel} from "../src/GasSentinel.sol";
import {ISponsor} from "../src/interfaces/ISponsor.sol";

contract GasSentinelTest is Test {
    GasSentinel internal sentinel;

    address internal A = address(0xA1);
    address internal B = address(0xB1);
    address internal C = address(0xC1);

    address internal TARGET = address(0x1000);

    bytes32 internal CAP1 = keccak256("EXECUTION");
    bytes32 internal CAP2 = keccak256("MAINTENANCE");

    bytes4 internal SELECTOR = 0xa444f5e9;

    uint256 internal constant CHAIN = 688689;
    uint256 internal constant BUDGET = 0.02 ether;
    uint256 internal constant FEE = 10 gwei;
    uint64 internal constant GAS_LIMIT = 100000;

    function setUp() public {
        sentinel = new GasSentinel(address(0x9999), CHAIN);

        _grant(A, CAP1, BUDGET, 10);
        _grant(A, CAP2, BUDGET, 10);
        _grant(B, CAP1, BUDGET, 10);
    }

    function _grant(address user, bytes32 id, uint256 budget, uint64 calls) internal {
        sentinel.grantCapability(user, id, TARGET, SELECTOR, 36, GAS_LIMIT, uint128(FEE), budget, calls);
    }

    function _context(address user, bytes32 id) internal view returns (ISponsor.PaymentContext memory ctx) {
        ISponsor.Call[] memory calls = new ISponsor.Call[](1);

        calls[0] = ISponsor.Call({to: TARGET, value: 0, data: abi.encodeWithSelector(SELECTOR, uint256(1))});

        ctx = ISponsor.PaymentContext({
            chainId: CHAIN,
            sender: user,
            nonce: 1,
            gasLimit: GAS_LIMIT,
            maxFeePerGas: FEE,
            effectivePriorityFeePerGas: 0,
            calls: calls,
            payerData: abi.encode(id)
        });
    }

    function _budget(address user, bytes32 id) internal view returns (uint256) {
        return sentinel.getCapability(user, id).remainingBudget;
    }

    function testAuthorizedExecution() public {
        vm.prank(A);
        assertTrue(sentinel.willPay(_context(A, CAP1)));

        assertEq(_budget(A, CAP1), BUDGET - uint256(GAS_LIMIT) * FEE);

        assertEq(sentinel.getCapability(A, CAP1).remainingCalls, 9);
    }

    function testSenderSpoofBlocked() public {
        vm.prank(C);
        assertFalse(sentinel.willPay(_context(A, CAP1)));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testUnauthorizedAccountBlocked() public {
        vm.prank(C);
        assertFalse(sentinel.willPay(_context(C, CAP1)));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testWrongTargetBlocked() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        ctx.calls[0].to = address(0xDEAD);

        vm.prank(A);
        assertFalse(sentinel.willPay(ctx));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testWrongSelectorBlocked() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        ctx.calls[0].data = abi.encodeWithSelector(bytes4(0xdeadbeef), uint256(1));

        vm.prank(A);
        assertFalse(sentinel.willPay(ctx));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testNonZeroValueBlocked() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        ctx.calls[0].value = 1;

        vm.prank(A);
        assertFalse(sentinel.willPay(ctx));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testExcessiveGasBlocked() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        ctx.gasLimit = GAS_LIMIT + 1;

        vm.prank(A);
        assertFalse(sentinel.willPay(ctx));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testExcessiveFeeBlocked() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        ctx.maxFeePerGas = FEE + 1;

        vm.prank(A);
        assertFalse(sentinel.willPay(ctx));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testIdentityIsolation() public {
        vm.prank(A);
        assertTrue(sentinel.willPay(_context(A, CAP1)));

        assertEq(_budget(B, CAP1), BUDGET);
    }

    function testCapabilityIsolation() public {
        vm.prank(A);
        assertTrue(sentinel.willPay(_context(A, CAP1)));

        assertEq(_budget(A, CAP2), BUDGET);
    }

    function testRevocation() public {
        sentinel.revokeCapability(A, CAP1);

        vm.prank(A);
        assertFalse(sentinel.willPay(_context(A, CAP1)));

        vm.prank(A);
        assertTrue(sentinel.willPay(_context(A, CAP2)));
    }

    function testPause() public {
        sentinel.setPaused(true);

        vm.prank(A);
        assertFalse(sentinel.willPay(_context(A, CAP1)));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testGrantCannotResetBudget() public {
        vm.prank(A);
        assertTrue(sentinel.willPay(_context(A, CAP1)));

        vm.expectRevert(GasSentinel.CapabilityAlreadyExists.selector);

        _grant(A, CAP1, BUDGET, 10);
    }

    function testUnauthorizedGrantBlocked() public {
        vm.prank(C);

        vm.expectRevert(GasSentinel.Unauthorized.selector);

        _grant(C, CAP1, BUDGET, 10);
    }

    function testWrongChainBlocked() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        ctx.chainId = 1;

        vm.prank(A);
        assertFalse(sentinel.willPay(ctx));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testMalformedPayerDataBlocked() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        ctx.payerData = hex"1234";

        vm.prank(A);
        assertFalse(sentinel.willPay(ctx));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testMalformedCalldataBlocked() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        ctx.calls[0].data = hex"a444f5e9";

        vm.prank(A);
        assertFalse(sentinel.willPay(ctx));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testCallLimitExhaustion() public {
        for (uint64 i = 0; i < 10; i++) {
            ISponsor.PaymentContext memory ctx = _context(A, CAP1);

            ctx.nonce = i;

            vm.prank(A);
            assertTrue(sentinel.willPay(ctx));
        }

        uint256 remaining = _budget(A, CAP1);

        vm.prank(A);
        assertFalse(sentinel.willPay(_context(A, CAP1)));

        assertEq(_budget(A, CAP1), remaining);
        assertEq(_budget(A, CAP2), BUDGET);
    }

    function testBudgetExhaustion() public {
        bytes32 id = keccak256("SMALL_BUDGET");

        _grant(A, id, 0.001 ether, 100);

        vm.prank(A);
        assertTrue(sentinel.willPay(_context(A, id)));

        assertEq(_budget(A, id), 0);

        vm.prank(A);
        assertFalse(sentinel.willPay(_context(A, id)));
    }

    function testMultiCallBlocked() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        ISponsor.Call[] memory calls = new ISponsor.Call[](2);

        calls[0] = ctx.calls[0];
        calls[1] = ctx.calls[0];

        ctx.calls = calls;

        vm.prank(A);
        assertFalse(sentinel.willPay(ctx));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testPreviewDoesNotConsumeBudget() public view {
        (GasSentinel.Decision decision, bytes32 id, uint256 reserve) = sentinel.preview(_context(A, CAP1));

        assertEq(uint256(decision), uint256(GasSentinel.Decision.Approved));

        assertEq(id, CAP1);
        assertEq(reserve, uint256(GAS_LIMIT) * FEE);
        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testFuzzUnauthorizedSender(address caller) public {
        vm.assume(caller != A);

        vm.prank(caller);
        assertFalse(sentinel.willPay(_context(A, CAP1)));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testFuzzGasLimitBoundary(uint64 requested) public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        ctx.gasLimit = requested;

        bool expected = requested > 0 && requested <= GAS_LIMIT;

        vm.prank(A);

        assertEq(sentinel.willPay(ctx), expected);

        uint256 spent = expected ? uint256(requested) * FEE : 0;

        assertEq(_budget(A, CAP1), BUDGET - spent);
        assertEq(_budget(A, CAP2), BUDGET);
        assertEq(_budget(B, CAP1), BUDGET);
    }

    function testExactIntentApproved() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        sentinel.restrictIntent(A, CAP1, keccak256(ctx.calls[0].data));

        vm.prank(A);
        assertTrue(sentinel.willPay(ctx));
    }

    function testExactIntentWrongArgumentBlocked() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        sentinel.restrictIntent(A, CAP1, keccak256(ctx.calls[0].data));

        ctx.calls[0].data = abi.encodeWithSelector(SELECTOR, uint256(0));

        vm.prank(A);
        assertFalse(sentinel.willPay(ctx));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testIntentRestrictionCannotBeReplaced() public {
        bytes32 hash = keccak256(abi.encodeWithSelector(SELECTOR, uint256(1)));

        sentinel.restrictIntent(A, CAP1, hash);

        vm.expectRevert(GasSentinel.InvalidConfiguration.selector);

        sentinel.restrictIntent(A, CAP1, keccak256("replacement"));
    }

    function testUnauthorizedIntentRestrictionBlocked() public {
        vm.prank(C);

        vm.expectRevert(GasSentinel.Unauthorized.selector);

        sentinel.restrictIntent(A, CAP1, keccak256("unauthorized"));
    }

    function testIntentRestrictionIsCapabilityLocal() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        sentinel.restrictIntent(A, CAP1, keccak256(ctx.calls[0].data));

        assertEq(sentinel.requiredCalldataHash(A, CAP2), bytes32(0));

        assertEq(sentinel.requiredCalldataHash(B, CAP1), bytes32(0));

        assertEq(_budget(A, CAP1), BUDGET);
    }

    function testFuzzExactIntent(uint256 argument) public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        sentinel.restrictIntent(A, CAP1, keccak256(ctx.calls[0].data));

        ctx.calls[0].data = abi.encodeWithSelector(SELECTOR, argument);

        vm.prank(A);

        assertEq(sentinel.willPay(ctx), argument == 1);
    }

    function testDirectInvocationIsSelfScoped() public {
        ISponsor.PaymentContext memory ctx = _context(A, CAP1);

        uint256 reserve = uint256(ctx.gasLimit) * ctx.maxFeePerGas;

        vm.prank(A);

        assertTrue(sentinel.willPay(ctx));

        assertEq(_budget(A, CAP1), BUDGET - reserve);

        assertEq(_budget(B, CAP1), BUDGET);
        assertEq(_budget(A, CAP2), BUDGET);
    }

    function testDirectInvocationCannotDebitVictim() public {
        ISponsor.PaymentContext memory ctx = _context(B, CAP1);

        vm.prank(A);

        assertFalse(sentinel.willPay(ctx));

        assertEq(_budget(B, CAP1), BUDGET);
        assertEq(_budget(A, CAP1), BUDGET);
    }
}
