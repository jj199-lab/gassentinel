# Official Pharos Challenge Baseline

Cohort: cohort_91
Network: Pharos Atlantic
Chain ID: 688689

Source: Recorded official starter-kit exercises.

## Account B clean control

- Outcome: INCLUDED
- Status: SUCCESS (0x1)
- Classification: SPONSORED_EXECUTION_SUCCESS
- Transaction:
  0xee4a155950e2fcceca355fb1b03ef30e2a4a0296e9c5148667652ed0f19b133e

## Boundary evidence

Two sponsorship refusals were recorded in the
identity and call isolation exercise.

Transaction references:

- 0x4af847389c4ba4b79d4247860e019350b8861d3b0691f0967d26ace3252bac74
- 0xadabe512c4095dff42f3b665692794241888f981f968099b70a47fc86258d5f8

Both were classified as SPONSOR_DECLINED_AT_EXECUTION.

## Ledger attribution

Sponsored application revert:

- 0x38119519f7b83ced96df284529c4d75d8301d3932cf524b7ef4dab43baf1b81b
- Classification: SPONSORED_EXECUTION_REVERTED

Self-paid standard transaction:

- 0x4875df1ca355033ff370bbfdadc46d129c10baf0a07aa07e7fb8af0402ac854a
- Classification: SELF_PAID_STANDARD_TX

## Evidence scope

This index summarizes recorded starter-kit results.
These results are separate from GasSentinel's five
custom-sponsor native experiments.

Transactions can be independently inspected on
https://atlantic.pharosscan.xyz/.

Raw starter-kit reports are retained locally.
No private keys are included.
