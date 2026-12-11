# GasSentinel

Capability-scoped native gas sponsorship security for Pharos.

![Network](https://img.shields.io/badge/Network-Pharos%20Atlantic-blue)
![Solidity](https://img.shields.io/badge/Solidity-0.8.24-blue)
![Tests](https://img.shields.io/badge/Foundry-50%20Passing-brightgreen)
![Invariants](https://img.shields.io/badge/Security%20Invariants-5-brightgreen)
![Status](https://img.shields.io/badge/Status-Testnet%20Deployed-brightgreen)

## Overview

GasSentinel is a programmable native gas sponsorship
policy designed for autonomous agents and applications
operating on Pharos.

Rather than simply determining who receives gas
subsidies, GasSentinel constrains what sponsored
identities can execute, which transaction intents
they can submit, and how much sponsorship they consume.

GasSentinel implements the native Pharos ISponsor
interface through willPay(PaymentContext).

## Problem

Unrestricted gas sponsorship creates financial and
operational risks for application operators.

An authorized account may submit unwanted transactions,
exhaust sponsorship budgets, repeatedly execute reverting
calls, or exceed its intended permissions.

These risks become particularly relevant when
transactions are initiated by autonomous agents.

## Solution

GasSentinel implements capability-scoped sponsorship
permissions. Each capability independently defines:

- Authorized sender.
- Authorized destination contract.
- Authorized function selector.
- Exact calldata length.
- Optional exact calldata hash.
- Maximum gas limit.
- Maximum gas price.
- Remaining sponsorship budget.
- Remaining authorized calls.
- Revocation status.

Capabilities can be irreversibly restricted or revoked.

## Architecture

    Native Pharos Sponsored Transaction
                   |
             PaymentContext
                   |
           GasSentinel willPay()
                   |
          Sender Authentication
                   |
          Capability Validation
                   |
           Exact Intent Check
                   |
          Gas and Budget Limits
                   |
             Policy Decision
              /         \
         Approved      Rejected
            |              |
     Reserve Budget   No Budget Debit

## Authorization Modes

### Function-scoped authorization

Allows a specific function on an authorized destination,
subject to calldata length, gas, fee and budget limits.

### Exact-intent authorization

Additionally binds authorization to a specific calldata
hash.

For example, a capability may authorize run(1) while
rejecting run(0) and run(2), even though all three calls
share the same function selector.

## Security Model

GasSentinel uses conservative upfront accounting:

    reservation = gasLimit * maxFeePerGas

Approved requests consume the corresponding capability
budget and call allowance.

Reservations represent policy entitlement consumption,
not necessarily the final settled transaction fee.

The native protocol determines actual fee settlement.

## Verification

| Verification | Result |
|---|---:|
| Core sponsorship tests | 31 |
| Vault lifecycle tests | 16 |
| Adversarial reentrancy tests | 2 |
| Grouped invariant suite | 1 |
| Total Foundry test results | 50 |
| Security invariant properties | 5 |
| Fuzz iterations | 3000 |
| Randomized stateful operations | 16384 |
| Unexpected invariant reverts | 0 |
| Failed tests | 0 |

### Security Invariants

1. Atomic accounting.
2. Budget conservation.
3. Cross-capability isolation.
4. Decision consistency.
5. Unauthorized account budget protection.

## Vault Lifecycle

GasSentinel supports owner-controlled registry funding,
gas-price configuration, emergency pause, delayed vault
withdrawal and authorized recovery of unlocked funds.

A pending vault withdrawal prevents policy resumption.

Administrative lifecycle operations are protected by
a reentrancy guard.

Local vault lifecycle tests use a mock registry with
the observed Atlantic withdrawal delay of 256 blocks.

## Known Limitations

- Native custom-sponsor execution remains pending.

- Local registry tests do not establish complete
  equivalence with the deployed SponsorRegistry.

- Ordinary direct calls to willPay may consume the
  authenticated caller's own capability entitlement.
  Cross-account entitlement consumption is rejected.

- Exact-intent authorization restricts calldata, not
  every possible external state-dependent effect.

- Policy reservations are conservative and are not
  automatically refunded according to actual gas usage.

- The administrator is trusted to configure capabilities
  and manage authorized vault operations.

- Five static-analysis warnings concerning administrative
  external calls remain under review. Targeted adversarial
  recovery callback tests passed.

- The implementation has not undergone an independent
  professional security audit.

## Reproduce

Requirements:

- Foundry
- Solidity 0.8.24

Run:

    forge build
    forge test -vv
    forge test --gas-report
    forge lint

The forge-std dependency is included in the repository.

## Repository Structure

    src/
      GasSentinel.sol
      interfaces/
        ISponsor.sol

    test/
      GasSentinel.t.sol
      GasSentinelInvariant.t.sol
      GasSentinelVault.t.sol
      GasSentinelReentrancy.t.sol

    evidence/
      local/

    docs/

## Network

- Network: Pharos Atlantic Testnet
- Chain ID: 688689
- Explorer: https://atlantic.pharosscan.xyz
- Deployment: Confirmed
- Contract: `0xef08f0f7da43FBF1D03AA6451222540ce2148925`
- Deployment block: 34384578
- Deployment gas: 1707761
- Deployment fee: 0.001707761 PROS
- Deployment transaction: [View on PharosScan](https://atlantic.pharosscan.xyz/tx/0x1f7f1bbd87011e375de1a0a11ab5a81e869c7d8e8bde859c84a4e4391e32c61b)
- Registry funding: Pending organizer approval
- Native custom-sponsor execution: Pending

## Competition

Developed for the Build Gasless on Pharos Developer
Challenge.

Track 1: Custom Sponsor Policy Contract.

## Author

Jay

GitHub: https://github.com/jj199-lab

## License

Apache-2.0
