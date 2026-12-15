<p align="center"><img src="web/public/social.png" alt="GasSentinel — native gas sponsorship with programmable spending boundaries" width="800" /></p>

# GasSentinel

**Freedom to act. Boundaries to trust.**

Native gas sponsorship with programmable spending boundaries for autonomous agents on Pharos Atlantic.

[Live application](https://gassentinel.vercel.app) · [Verified contract](https://atlantic.pharosscan.xyz/address/0xef08f0f7da43fbf1d03aa6451222540ce2148925) · [Security assurance](docs/SECURITY_ASSURANCE.md) · [Evidence archive](evidence/)

**Pharos Build Gasless Challenge — Track 1 | Contract v0.3.0 | Frontend V7 Studio**

## The problem

Autonomous agents need gas to execute transactions, but funding an agent without narrowly defined permissions creates financial exposure. A sponsor must be able to specify which actions it will fund, how much it will reserve, and when its permission ends. Gasless access should not mean unlimited access to a sponsor's balance.

GasSentinel brings these boundaries into Pharos's native sponsorship decision. An agent receives a scoped permission rather than unrestricted access to sponsor funds. The policy checks that permission before authorizing sponsorship, and accounts for the maximum reserved gas cost against the permission's remaining allowance.

## How it works

```mermaid
flowchart LR
    A[Agent requests sponsored gas] --> B[GasSentinel checks permission and limits]
    B -->|Approved| C[Sponsor pays eligible gas]
    B -->|Refused| D[No sponsorship authorized]
```

1. **Request:** An agent submits a transaction requesting sponsored gas.
2. **Decide:** GasSentinel checks the sender's permission, transaction scope, gas limits and remaining allowance.
3. **Account:** An eligible request consumes its reserved allowance; an ineligible request receives no sponsorship authorization. Refusal does not necessarily prevent the sender from incurring their own network fees.

A fictional example: give an agent a 0.5 PROS gas allowance for a narrowly defined task instead of unrestricted sponsorship. The live Intent Lab illustrates spending boundaries with fictional requests; it is not a transaction broadcaster or a complete contract-equivalent simulator.

## Studio and Verification Center

- [Studio](https://gassentinel.vercel.app/#studio): offline planning with illustrative task and agent labels, exact integer gas-reservation arithmetic, fee-cap sensitivity, call limits and downloadable non-executable policy drafts.
- [Verification Center](https://gassentinel.vercel.app/#verification): downloadable JSON evidence manifest with pinned source references, transaction hashes and file fingerprints. It indexes historical evidence, not live chain observations.
- Reproduce the new planning checks with Node 22.18+ (or Node 24): `node --test web/tests/studio.test.mjs`. Rebuild or check the manifest against the archived files using `node web/tests/create-verification-manifest.mjs --check`.

Studio does not broadcast, sign, construct executable calldata or reproduce the full native authorization policy. The existing verified Solidity deployment is unchanged.

## Evidence at a glance

| Evidence | Recorded result |
|---|---:|
| Extended regression executions, four campaigns | 200/200 |
| Fuzz iterations | 120,000 |
| Randomized invariant handler calls | 524,288 |
| Invariant sequences | 4,096 |
| Unexpected invariant reverts | 0 |
| Native acceptance checks, five experiments | 40/40 |
| Deployed read-only policy previews | 16/16 |
| SDK round trips | 256/256 |
| Additional targeted local regression executions | 22/22 |
| Creation input match | 8,066 / 8,066 bytes |
| Runtime match, immutable references reconstructed | 7,660 / 7,660 bytes |
| Sponsor expenditure on the two recorded refused requests | 0 PROS |

These are recorded test results, not a formal proof of security. The extended campaign reports 50 executions per seed; the test inventory lists 54 functions including five invariant properties. The targeted 22 executions repeat existing tests and are not additional distinct tests.

## What makes GasSentinel different?

- **Native integration:** the deployed policy implements Pharos's native sponsorship interface rather than relying solely on an off-chain approval service.
- **Scoped permission:** a capability binds an agent to an allowed transaction scope and bounded gas/call allowances, with optional exact-intent restrictions.
- **Conservative accounting:** authorization reserves gas against a capability's allowance; the reserved amount and actual network fee are deliberately distinguished.
- **Control:** administrative revocation, suspension and a guarded vault lifecycle are implemented and locally tested.
- **Inspectable evidence:** receipts, local test logs, bytecode comparison artifacts and a public read-only console make claims independently examinable.

## Native transaction evidence

The five recorded Atlantic experiments provide evidence of both approvals and refusals. The transaction type alone is not sufficient to establish who paid: fee attribution and observed state changes were checked separately.

| Experiment | Recorded outcome | Sponsor fee (PROS) | Receipt |
|---|---|---:|---|
| GS-01 | Authorized execution succeeded | 0.000049834 | [Inspect](https://atlantic.pharosscan.xyz/tx/0xa01f9830f6f460226039aaff809cb74a8b113106193fb1b675b526a5d3146cd8) |
| GS-02 | Intent mismatch refused | 0 | [Inspect](https://atlantic.pharosscan.xyz/tx/0xde88e12aafb7ac2e8c311f25f202f899dad36128b8a726826cb1db82e5db07fc) |
| GS-03 | Unauthorized sender refused | 0 | [Inspect](https://atlantic.pharosscan.xyz/tx/0x29d58008edd223acc69248727e813999fdeddf8cba6a4dfeda77b92496e5fd40) |
| GS-07 | Sponsored application reverted; reservation persisted | 0.000049451 | [Inspect](https://atlantic.pharosscan.xyz/tx/0xe0df785639c567caa6666c8bedd32787355706be598a6a2fd1409bb1d27eb18f) |
| GS-08 | Authorized maintenance succeeded; other capabilities unchanged | 0.000049834 | [Inspect](https://atlantic.pharosscan.xyz/tx/0x0db3bc119cdac8117403b6df94e41c4257fb94b813c0211e8902a7237bc63fcf) |

[Native evidence files](evidence/atlantic/native/) · [Recorded policy preview matrix](evidence/atlantic/native/policy-matrix.json)

## Financial accountability

| Recorded funding and accounting | PROS |
|---|---:|
| Organizer-provided locked funding | 205.000000000 |
| Actual sponsor expenditure | 0.000149119 |
| Actual sender expenditure | 0.000061423 |
| Remaining locked funds | 204.999850881 |
| Conservative allowance reservations | 0.003024920 |
| Remaining tracked allowance | 0.036975080 |

The recorded funding is testnet sponsor funding, not revenue or customer TVL. The remaining locked balance is historical, not a live balance claim. Reservations are upper-bound allowances, not actual gas payments. The recorded sponsor ledger reconciles: 205 − 0.000149119 = 204.999850881 PROS. No organizer funding was withdrawn for lifecycle experiments.

## Architecture

```mermaid
flowchart TD
    A[Agent transaction] --> B[Pharos native sponsorship protocol]
    B --> C[GasSentinel policy]
    C --> D[Scoped authorization and allowance accounting]
    B --> E[Pharos sponsor registry and settlement]
    F[React and Vite public console] --> G[Restricted read-only Vercel API]
    G --> H[Atlantic RPC]
    I[Recorded evidence archive] --> F
```

The public frontend is an inspection and educational interface. It does not hold private keys, authorize spending, or provide administrative signing. The console distinguishes recorded snapshots from fresh network data. The educational demo is deliberately simplified.

### Public deployment

| Item | Value |
|---|---|
| Network | Pharos Atlantic testnet |
| Chain ID | 688689 |
| Contract | [`0xef08f0f7da43fbf1d03aa6451222540ce2148925`](https://atlantic.pharosscan.xyz/address/0xef08f0f7da43fbf1d03aa6451222540ce2148925) |
| Deployment block | 34,384,578 |
| Deployment transaction | [View on PharosScan](https://atlantic.pharosscan.xyz/tx/0x1f7f1bbd87011e375de1a0a11ab5a81e869c7d8e8bde859c84a4e4391e32c61b) |
| Compiler | Solidity 0.8.24, optimizer 200 runs, Cancun |
| Frontend release | V7 Studio (see repository history) |
| Hosting | [gassentinel.vercel.app](https://gassentinel.vercel.app) |

## Security assurance

Production source coverage: **99.15% lines, 94.59% statements, 75% branches, 100% functions.** Coverage measures exercised instrumented code, not absence of defects.

| Boundary | Local regression | Recorded native evidence |
|---|---|---|
| Sender, intent and capability isolation | Covered | Confirmed in relevant experiments |
| Budget and call exhaustion | Passed | Outstanding |
| Revocation | Passed | Outstanding |
| Emergency pause | Passed | Native paused-policy refusal outstanding |
| Reverted application accounting | Recorded separately | Confirmed |
| Withdrawal and recovery | Mock registry tests passed | Complete native lifecycle outstanding |
| Recovery reentrancy | Targeted tests passed | Local only |

Five Foundry lint warnings remain documented. Owner authorization, mock-registry gas-price initialization, withdrawal delay, balance accounting, pending exit handling and recovery reentrancy have relevant local assertions. Explicit event-field and ordering assertions remain outstanding; external registry behavior is a separate dependency assumption. Warnings were not suppressed.

### Deployment authenticity

The recorded verification artifacts establish an exact match of the original creation input (including constructor arguments), and an exact runtime match after reconstructing 19 compiler-declared immutable references using the known deployment values. This comparison is not an independent constructor replay. Public source verification succeeded on PharosScan.

[Creation verification](evidence/stress/creation-verification.json) · [Runtime verification](evidence/stress/runtime-verification.json) · [Coverage summary](evidence/stress/coverage-summary.txt) · [Extended campaigns](evidence/stress/stress-summary.json) · [Targeted boundary regression](evidence/assurance/policy-boundaries.txt) · [Targeted lifecycle regression](evidence/assurance/lifecycle-regression.txt)

### Gas measurement scope

The local policy benchmark records an average of 35,938 gas across 17,255 measured `willPay` calls. GS-01 records 49,834 gas at native transaction level. These measure different execution scopes and are not a like-for-like performance comparison.

## Reproduce the local checks

Prerequisites: Git, Foundry, Solidity 0.8.24 (managed by Foundry), and Node.js/npm compatible with the frontend dependencies. No wallet keys or funded account are required for the local checks.

```bash
git clone --recurse-submodules https://github.com/jj199-lab/gassentinel.git
cd gassentinel
forge test
```

If the Foundry dependency is missing, initialize the repository's submodules before testing. The default local suite is not the extended multi-seed campaign; its recorded configurations and results are available in the evidence archive.

For the frontend:

```bash
cd web
npm ci
npm run build
npm run lint
node --test tests/rpc.test.mjs
npm run dev -- --host 127.0.0.1
```

Open the local URL printed by Vite. Network availability may affect live console synchronization; the recorded evidence remains independently accessible. The production API is restricted to dashboard reads. Local request validation is not a production load or abuse-resistance assessment.

## Repository map

| Path | Purpose |
|---|---|
| `src/` | Frozen Solidity contract and interfaces |
| `test/` | Local policy, invariant, vault and reentrancy tests |
| `evidence/atlantic/native/` | Recorded native transaction and preview artifacts |
| `evidence/stress/` | Extended test campaigns and bytecode verification |
| `evidence/assurance/` | Focused boundary and lifecycle regression logs |
| `docs/SECURITY_ASSURANCE.md` | Scope, limitations and release decision |
| `web/` | Public console, educational demo, evidence explorer and deployment configuration |

## Limitations and release decision

GasSentinel is a competition-stage testnet project, not an independently audited production financial service. Remaining limitations include incomplete native lifecycle verification, incomplete branch coverage, explicit event assertions, trusted administrative ownership, external registry/protocol assumptions, conservative reservation accounting, and no independent security audit. Production load testing and comprehensive accessibility validation have not been established. The frozen contract is preserved rather than redeployed solely to increase test counts or silence warnings.

## Try it

Visit [GasSentinel](https://gassentinel.vercel.app), explore the Console, compare approved and refused requests in Intent Lab, and inspect the Evidence page. Verify the deployed source and recorded transactions directly on PharosScan.

**Gasless should not mean limitless.**
