# GasSentinel Security Assurance

## Release scope

- Contract: GasSentinel v0.3.0
- Network: Pharos Atlantic
- Chain ID: 688689
- Solidity: 0.8.24
- Optimizer: enabled, 200 runs
- EVM version: Cancun
- Public source verification: successful
- Exact deployment creation input: verified

## Regression evidence

- Distinct Foundry tests: 50
- Extended regression executions: 200/200
- Extended fuzz iterations: 120000
- Extended invariant sequences: 4096
- Randomized invariant handler calls: 524288
- Unexpected invariant reverts: 0
- Invariant properties: 5
- Native acceptance checks: 40/40
- Deployed policy previews: 16/16
- SDK round trips: 256/256

## Production coverage

- Lines: 99.15%
- Statements: 94.59%
- Branches: 75.00%
- Functions: 100.00%

Coverage measures exercised instrumented code,
not the absence of vulnerabilities.

## Lifecycle assurance

Local regression tests cover capability management,
budget and call limits, revocation, suspension,
delayed vault withdrawal, recovery authorization,
failed recovery and lifecycle guard reset.

Vault withdrawal and recovery tests use a mock
registry. Complete native lifecycle verification
has not been established.

Organizer-provided funding is excluded from
withdrawal and recovery experiments.

## Static analysis disposition

Five Foundry lint warnings remain documented.

Lifecycle functions use owner authorization and
a shared lifecycle reentrancy guard.

Recovery reentrancy protection is supported by
dedicated regression tests.

Registry-dependent interactions and event
accounting retain external dependency assumptions.

Warnings have not been suppressed.

## Deployment assurance

The original deployment input matches the local
creation artifact and constructor arguments
byte for byte.

Public source verification succeeded on PharosScan.

Exact local runtime equivalence has been verified
across all 7660 bytes, including 19 immutable references.

The final targeted lifecycle regression passed
18 of 18 tests.

Verification evidence:
evidence/stress/runtime-verification.json

The v0.3.0 contract is frozen for the competition,
subject to the documented residual limitations.

## Residual limitations

- Incomplete instrumented branch coverage.
- Incomplete native lifecycle verification.
- Trusted administrative ownership.
- External registry and protocol assumptions.
- Conservative gas reservation accounting.
- No independent third-party security audit.

## Release decision

Preserve the verified deployment and organizer
funding. Do not redeploy solely to increase
coverage or suppress lint warnings.

This assessment is not a formal security proof
or an independent audit.
