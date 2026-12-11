# GasSentinel Security Model

## Trusted Components

- Pharos native sponsorship execution.
- The configured SponsorRegistry.
- The GasSentinel administrator.

## Untrusted Components

- Sponsored accounts.
- Transaction calldata.
- Capability identifiers supplied in payerData.
- Transaction gas and fee parameters.
- External recovery recipients.

## Security Objectives

1. Prevent cross-account sponsorship entitlement theft.
2. Enforce capability-specific authorization.
3. Reject unauthorized destinations and selectors.
4. Enforce exact calldata restrictions where configured.
5. Prevent capability budget overruns.
6. Preserve accounting on rejected requests.
7. Prevent unauthorized administrative recovery.
8. Block policy resumption during pending withdrawal.

## Static Analysis

Foundry reports five warnings involving external calls
in administrative lifecycle functions.

The implementation uses owner authorization and a
lifecycle reentrancy guard activated before protected
external interactions.

Adversarial tests demonstrate rejection of nested
recovery calls from an authorized owner contract.

These tests are targeted and do not establish that all
reported warnings are false positives.

## Direct Invocation

GasSentinel authenticates the PaymentContext sender
against msg.sender.

An authorized caller may directly invoke willPay and
consume its own capability entitlement.

This behavior does not itself provide native gas
sponsorship or authorize another account's entitlement.

## Funding Policy

Organizer-provided sponsorship funding must be handled
in accordance with the organizer's funding conditions.

Withdrawal and recovery functions must not be used to
remove organizer-provided funds without authorization.

## Deployment Status

The current release is locally verified.

Native custom-sponsor execution and deployed registry
integration remain pending.

This document is not an independent audit.
