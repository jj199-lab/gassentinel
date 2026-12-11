// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {ISponsor, ISponsorRegistry} from "./interfaces/ISponsor.sol";

/// @title GasSentinel
/// @notice Capability-scoped native sponsorship policy for Pharos.
/// @dev Uses sender-local accounting to minimize shared-state contention.
contract GasSentinel is ISponsor {
    enum Decision {
        Approved,
        Paused,
        WrongChain,
        SenderMismatch,
        InvalidCapability,
        CapabilityRevoked,
        InvalidCallCount,
        InvalidTarget,
        NonZeroValue,
        InvalidCalldata,
        InvalidSelector,
        InvalidGasLimit,
        InvalidGasPrice,
        BudgetExceeded,
        CallLimitExceeded,
        InvalidCalldataHash
    }

    struct Capability {
        address target;
        bytes4 selector;
        uint32 calldataLength;
        uint64 maxGasLimit;
        uint128 maxFeePerGas;
        uint256 remainingBudget;
        uint64 remainingCalls;
        bool exists;
        bool revoked;
    }

    ISponsorRegistry public immutable registry;
    uint256 public immutable expectedChainId;
    address public immutable owner;

    bool public paused;

    mapping(address => mapping(bytes32 => bytes32)) public requiredCalldataHash;

    event IntentRestricted(address indexed user, bytes32 indexed capabilityId, bytes32 calldataHash);

    mapping(address => mapping(bytes32 => Capability)) private capabilities;

    error Unauthorized();
    error InvalidConfiguration();
    error CapabilityAlreadyExists();
    error CapabilityNotFound();

    event CapabilityGranted(
        address indexed user,
        bytes32 indexed capabilityId,
        address indexed target,
        bytes4 selector,
        uint256 budget,
        uint64 calls
    );

    event CapabilityRevoked(address indexed user, bytes32 indexed capabilityId);

    event SponsorshipReserved(
        address indexed sender,
        bytes32 indexed capabilityId,
        uint64 nonce,
        uint256 reservedWei,
        uint256 remainingBudget,
        uint64 remainingCalls
    );

    event PauseUpdated(bool paused);

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    constructor(address registryAddress, uint256 chainId) {
        if (registryAddress == address(0) || chainId == 0) revert InvalidConfiguration();

        registry = ISponsorRegistry(registryAddress);
        expectedChainId = chainId;
        owner = msg.sender;
    }

    function grantCapability(
        address user,
        bytes32 capabilityId,
        address target,
        bytes4 selector,
        uint32 calldataLength,
        uint64 maxGasLimit,
        uint128 maxFeePerGas,
        uint256 budget,
        uint64 callLimit
    ) external onlyOwner {
        if (
            user == address(0) || capabilityId == bytes32(0) || target == address(0) || selector == bytes4(0)
                || calldataLength < 4 || maxGasLimit == 0 || maxFeePerGas == 0 || budget == 0 || callLimit == 0
        ) revert InvalidConfiguration();

        Capability storage cap = capabilities[user][capabilityId];

        if (cap.exists) revert CapabilityAlreadyExists();

        capabilities[user][capabilityId] = Capability({
            target: target,
            selector: selector,
            calldataLength: calldataLength,
            maxGasLimit: maxGasLimit,
            maxFeePerGas: maxFeePerGas,
            remainingBudget: budget,
            remainingCalls: callLimit,
            exists: true,
            revoked: false
        });

        emit CapabilityGranted(user, capabilityId, target, selector, budget, callLimit);
    }

    /// @notice Irreversibly restrict a capability
    /// to an exact calldata hash.
    function restrictIntent(address user, bytes32 capabilityId, bytes32 calldataHash) external onlyOwner {
        Capability storage cap = capabilities[user][capabilityId];

        if (!cap.exists) revert CapabilityNotFound();

        if (cap.revoked || calldataHash == bytes32(0) || requiredCalldataHash[user][capabilityId] != bytes32(0)) {
            revert InvalidConfiguration();
        }

        requiredCalldataHash[user][capabilityId] = calldataHash;

        emit IntentRestricted(user, capabilityId, calldataHash);
    }

    function revokeCapability(address user, bytes32 capabilityId) external onlyOwner {
        Capability storage cap = capabilities[user][capabilityId];

        if (!cap.exists) revert CapabilityNotFound();

        cap.revoked = true;

        emit CapabilityRevoked(user, capabilityId);
    }

    function getCapability(address user, bytes32 capabilityId) external view returns (Capability memory) {
        return capabilities[user][capabilityId];
    }

    function setPaused(bool value) external onlyOwner {
        paused = value;
        emit PauseUpdated(value);
    }

    function setVaultMaxGasPrice(uint256 priceWei) external onlyOwner {
        registry.setMaxGasPrice(priceWei);
    }

    function fundAndLock() external payable onlyOwner {
        registry.lockFor{value: msg.value}(address(this));
    }

    function lockedBalance() external view returns (uint256) {
        return registry.lockedBalanceOf(address(this));
    }

    function requestVaultExit() external onlyOwner {
        registry.withdraw(registry.lockedBalanceOf(address(this)));
    }

    function claimVaultExit() external onlyOwner {
        registry.claim();
    }

    /// @notice Read-only prediction, not an execution guarantee.
    function preview(PaymentContext calldata ctx)
        external
        view
        returns (Decision decision, bytes32 capabilityId, uint256 reserve)
    {
        return _evaluate(ctx, ctx.sender);
    }

    function _evaluate(PaymentContext calldata ctx, address authenticatedSender)
        internal
        view
        returns (Decision, bytes32, uint256)
    {
        if (paused) {
            return (Decision.Paused, bytes32(0), 0);
        }

        if (ctx.chainId != expectedChainId) {
            return (Decision.WrongChain, bytes32(0), 0);
        }

        if (ctx.sender != authenticatedSender) {
            return (Decision.SenderMismatch, bytes32(0), 0);
        }

        if (ctx.payerData.length != 32) {
            return (Decision.InvalidCapability, bytes32(0), 0);
        }

        bytes32 id = abi.decode(ctx.payerData, (bytes32));

        Capability storage cap = capabilities[authenticatedSender][id];

        if (!cap.exists) {
            return (Decision.InvalidCapability, id, 0);
        }

        if (cap.revoked) {
            return (Decision.CapabilityRevoked, id, 0);
        }

        if (ctx.calls.length != 1) {
            return (Decision.InvalidCallCount, id, 0);
        }

        Call calldata c = ctx.calls[0];

        if (c.to != cap.target) {
            return (Decision.InvalidTarget, id, 0);
        }

        if (c.value != 0) {
            return (Decision.NonZeroValue, id, 0);
        }

        if (c.data.length < 4 || c.data.length != cap.calldataLength) {
            return (Decision.InvalidCalldata, id, 0);
        }

        bytes32 intentHash = requiredCalldataHash[authenticatedSender][id];

        if (intentHash != bytes32(0) && keccak256(c.data) != intentHash) {
            return (Decision.InvalidCalldataHash, id, 0);
        }

        if (bytes4(c.data[:4]) != cap.selector) {
            return (Decision.InvalidSelector, id, 0);
        }

        if (ctx.gasLimit == 0 || ctx.gasLimit > cap.maxGasLimit) {
            return (Decision.InvalidGasLimit, id, 0);
        }

        if (
            ctx.maxFeePerGas == 0 || ctx.maxFeePerGas > cap.maxFeePerGas
                || ctx.effectivePriorityFeePerGas > ctx.maxFeePerGas
        ) {
            return (Decision.InvalidGasPrice, id, 0);
        }

        // Multiplication is bounded by uint64 * uint128.
        uint256 reserve = uint256(ctx.gasLimit) * ctx.maxFeePerGas;

        if (cap.remainingCalls == 0) {
            return (Decision.CallLimitExceeded, id, reserve);
        }

        if (reserve > cap.remainingBudget) {
            return (Decision.BudgetExceeded, id, reserve);
        }

        return (Decision.Approved, id, reserve);
    }

    /// @inheritdoc ISponsor
    function willPay(PaymentContext calldata ctx) external override returns (bool) {
        (Decision decision, bytes32 id, uint256 reserve) = _evaluate(ctx, msg.sender);

        if (decision != Decision.Approved) return false;

        Capability storage cap = capabilities[msg.sender][id];

        cap.remainingBudget -= reserve;
        cap.remainingCalls -= 1;

        emit SponsorshipReserved(msg.sender, id, ctx.nonce, reserve, cap.remainingBudget, cap.remainingCalls);

        return true;
    }
}
