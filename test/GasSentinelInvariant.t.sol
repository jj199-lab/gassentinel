// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {GasSentinel} from "../src/GasSentinel.sol";
import {ISponsor} from "../src/interfaces/ISponsor.sol";

contract SentinelHandler is Test {
    GasSentinel public immutable sentinel;

    address public constant A = address(0xA1);
    address public constant B = address(0xB1);
    address public constant C = address(0xC1);

    address public constant TARGET = address(0x1000);

    bytes32 public constant CAP1 = keccak256("EXECUTION");
    bytes32 public constant CAP2 = keccak256("MAINTENANCE");

    uint256 public constant INITIAL_BUDGET = 0.02 ether;
    uint64 public constant INITIAL_CALLS = 100;

    uint64 public constant GAS_CAP = 100000;
    uint256 public constant FEE_CAP = 10 gwei;

    mapping(address => mapping(bytes32 => uint256)) public totalReserved;

    mapping(address => mapping(bytes32 => uint256)) public totalApproved;

    bool public accountingViolation;
    bool public isolationViolation;
    bool public decisionViolation;

    uint256 public approvedRequests;
    uint256 public rejectedRequests;

    constructor(GasSentinel policy) {
        sentinel = policy;
    }

    function exercise(uint256 actorSeed, uint256 capabilitySeed, uint256 gasSeed, uint256 feeSeed, uint256 mutationSeed)
        external
    {
        address actor = actorSeed % 3 == 0 ? A : actorSeed % 3 == 1 ? B : C;

        bytes32 id = capabilitySeed % 2 == 0 ? CAP1 : CAP2;

        uint64 requestedGas = uint64(bound(gasSeed, 0, 150000));

        uint256 requestedFee = bound(feeSeed, 0, 15 gwei);

        ISponsor.Call[] memory calls = new ISponsor.Call[](1);

        calls[0] = ISponsor.Call({to: TARGET, value: 0, data: abi.encodeWithSelector(bytes4(0xa444f5e9), uint256(1))});

        ISponsor.PaymentContext memory ctx = ISponsor.PaymentContext({
            chainId: 688689,
            sender: actor,
            nonce: uint64(approvedRequests + rejectedRequests),
            gasLimit: requestedGas,
            maxFeePerGas: requestedFee,
            effectivePriorityFeePerGas: 0,
            calls: calls,
            payerData: abi.encode(id)
        });

        uint256 mutation = mutationSeed % 10;

        if (mutation == 1) {
            ctx.sender = actor == A ? B : A;
        } else if (mutation == 2) {
            ctx.calls[0].to = address(0xDEAD);
        } else if (mutation == 3) {
            ctx.calls[0].value = 1;
        } else if (mutation == 4) {
            ctx.calls[0].data = abi.encodeWithSelector(bytes4(0xdeadbeef), uint256(1));
        } else if (mutation == 5) {
            ctx.payerData = hex"1234";
        } else if (mutation == 6) {
            ctx.chainId = 1;
        }

        _execute(actor, id, ctx, mutation);
    }

    function _execute(address actor, bytes32 id, ISponsor.PaymentContext memory ctx, uint256 mutation) internal {
        GasSentinel.Capability memory beforeCap = sentinel.getCapability(actor, id);

        address other = actor == A ? B : A;

        bytes32 otherId = id == CAP1 ? CAP2 : CAP1;

        bytes32 otherAccountBefore = keccak256(abi.encode(sentinel.getCapability(other, id)));

        bytes32 otherCapabilityBefore = keccak256(abi.encode(sentinel.getCapability(actor, otherId)));

        uint256 reserve = uint256(ctx.gasLimit) * ctx.maxFeePerGas;

        bool expected = (mutation == 0 || mutation >= 7) && beforeCap.exists && !beforeCap.revoked && ctx.gasLimit > 0
            && ctx.gasLimit <= GAS_CAP && ctx.maxFeePerGas > 0 && ctx.maxFeePerGas <= FEE_CAP
            && beforeCap.remainingCalls > 0 && reserve <= beforeCap.remainingBudget;

        vm.prank(actor);
        bool approved = sentinel.willPay(ctx);

        GasSentinel.Capability memory afterCap = sentinel.getCapability(actor, id);

        if (approved != expected) {
            decisionViolation = true;
        }

        if (approved) {
            approvedRequests++;

            totalReserved[actor][id] += reserve;
            totalApproved[actor][id]++;

            if (
                afterCap.remainingBudget + reserve != beforeCap.remainingBudget
                    || afterCap.remainingCalls + 1 != beforeCap.remainingCalls
            ) {
                accountingViolation = true;
            }
        } else {
            rejectedRequests++;

            if (keccak256(abi.encode(beforeCap)) != keccak256(abi.encode(afterCap))) {
                accountingViolation = true;
            }
        }

        if (
            otherAccountBefore != keccak256(abi.encode(sentinel.getCapability(other, id)))
                || otherCapabilityBefore != keccak256(abi.encode(sentinel.getCapability(actor, otherId)))
        ) {
            isolationViolation = true;
        }
    }
}

contract GasSentinelInvariantTest is StdInvariant, Test {
    GasSentinel internal sentinel;
    SentinelHandler internal handler;

    address internal constant A = address(0xA1);
    address internal constant B = address(0xB1);
    address internal constant C = address(0xC1);

    bytes32 internal constant CAP1 = keccak256("EXECUTION");
    bytes32 internal constant CAP2 = keccak256("MAINTENANCE");

    uint256 internal constant BUDGET = 0.02 ether;
    uint64 internal constant CALLS = 100;

    function setUp() public {
        sentinel = new GasSentinel(address(0x9999), 688689);

        _grant(A, CAP1);
        _grant(A, CAP2);
        _grant(B, CAP1);
        _grant(B, CAP2);

        handler = new SentinelHandler(sentinel);

        bytes4[] memory selectors = new bytes4[](1);
        selectors[0] = SentinelHandler.exercise.selector;

        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));

        targetContract(address(handler));
    }

    function _grant(address actor, bytes32 id) internal {
        sentinel.grantCapability(
            actor, id, address(0x1000), bytes4(0xa444f5e9), 36, 100000, uint128(10 gwei), BUDGET, CALLS
        );
    }

    function _checkConservation(address actor, bytes32 id) internal view {
        GasSentinel.Capability memory cap = sentinel.getCapability(actor, id);

        assertEq(cap.remainingBudget + handler.totalReserved(actor, id), BUDGET);

        assertEq(uint256(cap.remainingCalls) + handler.totalApproved(actor, id), uint256(CALLS));
    }

    function invariant_BudgetConservation() public view {
        _checkConservation(A, CAP1);
        _checkConservation(A, CAP2);
        _checkConservation(B, CAP1);
        _checkConservation(B, CAP2);
    }

    function invariant_AtomicAccounting() public view {
        assertFalse(handler.accountingViolation());
    }

    function invariant_CrossCapabilityIsolation() public view {
        assertFalse(handler.isolationViolation());
    }

    function invariant_DecisionConsistency() public view {
        assertFalse(handler.decisionViolation());
    }

    function invariant_UnauthorizedAccountHasNoBudget() public view {
        assertEq(sentinel.getCapability(C, CAP1).remainingBudget, 0);

        assertEq(sentinel.getCapability(C, CAP2).remainingBudget, 0);

        assertEq(handler.totalReserved(C, CAP1), 0);
        assertEq(handler.totalReserved(C, CAP2), 0);

        assertEq(handler.totalApproved(C, CAP1), 0);
        assertEq(handler.totalApproved(C, CAP2), 0);
    }
}
