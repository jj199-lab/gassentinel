const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

import { createRequire } from 'node:module';
import { writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  loadKitConfig,
  loadAccountWallet,
  createAtlanticRpc,
  redactError,
} from '../../starter-kit/lib/env_and_rpc.mjs';

import {
  signSponsoredTransaction,
  decodeSponsoredTransaction,
} from '../../starter-kit/lib/sponsored_tx.js';

import {
  sizeSponsoredGas,
} from '../../starter-kit/lib/gas_sizer.mjs';

const require = createRequire(
  new URL('../../starter-kit/package.json', import.meta.url)
);

const { ethers } = require('ethers');

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const EVIDENCE = path.join(
  ROOT, 'evidence', 'atlantic', 'native'
);

const SENTINEL = '0xef08f0f7da43fbf1d03aa6451222540ce2148925';
const REGISTRY = '0x6971878d08a820dcd2ac83a879752788ade4f6c5';
const APP = '0x8c8bd92385a2945b1c9dc3e6e33b4b24e09c0983';
const EXPECTED_A = '0x7772402c42ea1c02153190a4d448de031056dcd1';

const CAP = ethers.id('MAINTENANCE');

const FEE_CAP = 10000000000n;
const GAS_CAP = 300000n;

const WATER_LEVEL = ethers.parseEther('200');

const abi = new ethers.Interface([
  'function paused() view returns (bool)',
  'function vaultExitPending() view returns (bool)',
  'function lockedBalance() view returns (uint256)',
  'function expectedChainId() view returns (uint256)',
  'function getCapability(address,bytes32) view returns (tuple(address target,bytes4 selector,uint32 calldataLength,uint64 maxGasLimit,uint128 maxFeePerGas,uint256 remainingBudget,uint64 remainingCalls,bool exists,bool revoked))',
  'function preview((uint256,address,uint64,uint64,uint256,uint256,(address,uint256,bytes)[],bytes)) view returns (uint8,bytes32,uint256)',
  'function requiredCalldataHash(address,bytes32) view returns (bytes32)',
  'event SponsorshipReserved(address indexed sender,bytes32 indexed capabilityId,uint64 nonce,uint256 reservedWei,uint256 remainingBudget,uint64 remainingCalls)',
]);

const registryAbi = new ethers.Interface([
  'function maxGasPriceOf(address) view returns (uint256)',
]);

const appAbi = new ethers.Interface([
  'function run(uint256)',
]);

const decisions = [
  'Approved',
  'Paused',
  'WrongChain',
  'SenderMismatch',
  'InvalidCapability',
  'CapabilityRevoked',
  'InvalidCallCount',
  'InvalidTarget',
  'NonZeroValue',
  'InvalidCalldata',
  'InvalidSelector',
  'InvalidGasLimit',
  'InvalidGasPrice',
  'BudgetExceeded',
  'CallLimitExceeded',
  'InvalidCalldataHash',
];

const json = (obj) => JSON.stringify(
  obj,
  (_, value) => typeof value === 'bigint'
    ? value.toString()
    : value,
  2
);

function check(condition, message) {
  if (!condition) throw new Error(message);
}

const mode = process.argv[2] || '--dry-run';

check(
  ['--dry-run', '--broadcast'].includes(mode),
  'Invalid execution mode'
);

const broadcast = mode === '--broadcast';

let rpc;
let knownHash;

async function read(
  target, iface, fn, args = [], block = 'latest'
) {
  const result = await rpc.call('eth_call', [{
    to: target,
    data: iface.encodeFunctionData(fn, args),
  }, block]);

  return iface.decodeFunctionResult(fn, result);
}

async function snapshot(sender, block = 'latest') {
  if (block === 'latest') {
    block = await rpc.call('eth_blockNumber');
  }

  const [balance, locked, cap, paused] = await Promise.all([
    rpc.call('eth_getBalance', [sender, block]),
    read(SENTINEL, abi, 'lockedBalance', [], block),
    read(SENTINEL, abi, 'getCapability', [sender, CAP], block),
    read(SENTINEL, abi, 'paused', [], block),
  ]);

  const unrelated = {};

  for (const [name, address, id] of [
    [
      'execution',
      EXPECTED_A,
      ethers.id('EXECUTION')
    ],
    [
      'standard',
      '0xe20ff81c325fe41b3bf2bfa5c0daf2235a436738',
      ethers.id('STANDARD')
    ],
    [
      'unauthorizedC',
      '0xa03edd838df9a03969f7ce31fdbf1431fbaaf8ae',
      ethers.id('EXECUTION')
    ]
  ]) {
    const [entry] = await read(
      SENTINEL,
      abi,
      'getCapability',
      [address, id],
      block
    );

    unrelated[name] = {
      budgetWei: entry.remainingBudget,
      calls: entry.remainingCalls,
      exists: entry.exists,
      revoked: entry.revoked
    };
  }

  return {
    unrelated,
    block,
    senderBalanceWei: BigInt(balance),
    lockedBalanceWei: locked[0],
    remainingBudgetWei: cap[0].remainingBudget,
    remainingCalls: cap[0].remainingCalls,
    paused: paused[0],
  };
}

async function main() {
  await mkdir(EVIDENCE, { recursive: true });

  const attemptFile = path.join(
    EVIDENCE, 'GS-08-attempt.json'
  );

  check(
    !broadcast || !existsSync(attemptFile),
    'GS-08 attempt already recorded. Inspect it before retrying.'
  );

  const config = await loadKitConfig();

  rpc = createAtlanticRpc(config);

  const retryableMethods = new Set([
    'eth_chainId',
    'eth_blockNumber',
    'eth_call',
    'eth_getBalance',
    'eth_getTransactionCount',
    'eth_getTransactionReceipt',
    'eth_getTransactionByHash',
    'eth_getBlockByNumber',
    'eth_gasPrice'
  ]);

  let client = rpc;

  rpc = {
    async call(method, params = []) {
      if (!retryableMethods.has(method)) {
        return client.call(method, params);
      }

      for (let attempt = 1; attempt <= 4; attempt++) {
        try {
          return await client.call(method, params);
        } catch (err) {
          const retryable =
            /timeout|429|502|503|504|network|socket|ECONNRESET|ETIMEDOUT/i
              .test(String(err.code) + ' ' + String(err.message));

          if (!retryable || attempt === 4) {
            throw err;
          }

          console.warn(
            `[RPC RETRY] ${method} attempt ${attempt}/4`
          );

          client.destroy();

          await sleep(1000 * 2 ** (attempt - 1));

          client = createAtlanticRpc(config);
        }
      }
    },

    async checkPendingCap(address) {
      const latest = BigInt(await this.call(
        'eth_getTransactionCount', [address, 'latest']
      ));

      const pending = BigInt(await this.call(
        'eth_getTransactionCount', [address, 'pending']
      ));

      return {
        latestNonce: latest,
        pendingNonce: pending
      };
    },

    destroy() {
      client.destroy();
    }
  };

  const { wallet } = loadAccountWallet('A');

  check(
    wallet.address.toLowerCase() === EXPECTED_A,
    'Unexpected Wallet A identity'
  );

  const chain = BigInt(await rpc.call('eth_chainId'));

  check(chain === 688689n, 'Wrong network');

  const [expectedChain, exit, registryCap] =
    await Promise.all([
      read(SENTINEL, abi, 'expectedChainId'),
      read(SENTINEL, abi, 'vaultExitPending'),
      read(REGISTRY, registryAbi, 'maxGasPriceOf', [SENTINEL]),
    ]);

  check(expectedChain[0] === chain, 'Contract chain mismatch');
  check(!exit[0], 'Vault exit is pending');
  check(registryCap[0] === FEE_CAP, 'Unexpected registry cap');

  const before = await snapshot(wallet.address);

  check(
    before.lockedBalanceWei > WATER_LEVEL,
    'Sponsor vault is below its required funding level'
  );

  const data = appAbi.encodeFunctionData('run', [2n]);

  const [capResult, hashResult] = await Promise.all([
    read(SENTINEL, abi, 'getCapability', [
      wallet.address, CAP
    ]),
    read(SENTINEL, abi, 'requiredCalldataHash', [
      wallet.address, CAP
    ]),
  ]);

  const cap = capResult[0];

  check(cap.exists && !cap.revoked, 'Capability unavailable');

  check(
    cap.target.toLowerCase() === APP &&
    cap.selector === '0xa444f5e9' &&
    cap.calldataLength === 36n &&
    cap.maxGasLimit === GAS_CAP &&
    cap.maxFeePerGas === FEE_CAP,
    'Unexpected capability configuration'
  );

  check(
    hashResult[0] === ethers.keccak256(data),
    'Exact intent hash mismatch'
  );

  const gas = await sizeSponsoredGas(
    rpc,
    {
      from: wallet.address,
      to: APP,
      data,
      value: 0n,
      payer: SENTINEL,
      payerData: CAP,
      estimateGasCeiling: GAS_CAP,
    },
    config
  );

  const gasSummary = {
    estimatedGas: gas.estimatedGas,
    gasLimit: gas.gasLimit,
    maxFeePerGas: gas.maxFeePerGas,
    priorityFee: gas.maxPriorityFeePerGas,
    baseFee: gas.baseFeePerGas,
    networkGasPrice: gas.networkGasPrice,
    reserveWei: gas.upfrontReserveWei,
    estimationError: gas.estimationError
      ? redactError(gas.estimationError)
      : null,
  };

  console.log('=== GAS SIZING ===');
  console.log(json(gasSummary));

  if (before.paused) {
    check(!broadcast, 'Policy is paused');

    console.log(
      'Policy paused. Gas estimation may fail until unpaused.'
    );

    console.log('No transaction signed or broadcast.');
    return;
  }

  check(
    gas.estimatedGas !== null,
    'Gas estimation failed; refusing to use fallback for GS-08'
  );

  check(
    gas.gasLimit > 0n && gas.gasLimit <= GAS_CAP,
    'Gas limit exceeds capability ceiling'
  );

  check(
    gas.maxFeePerGas > 0n &&
    gas.maxFeePerGas <= FEE_CAP &&
    gas.maxPriorityFeePerGas <= gas.maxFeePerGas &&
    gas.maxFeePerGas >= gas.baseFeePerGas,
    'Fee parameters violate policy'
  );

  check(
    before.remainingBudgetWei >= gas.upfrontReserveWei &&
    before.remainingCalls > 0n,
    'Insufficient capability entitlement'
  );

  check(
    before.lockedBalanceWei - gas.upfrontReserveWei >= WATER_LEVEL,
    'Insufficient sponsorship buffer'
  );

  const nonces = await rpc.checkPendingCap(wallet.address);

  check(
    nonces.latestNonce === nonces.pendingNonce,
    'Pending transactions detected; stop before broadcasting'
  );

  const nonce = nonces.pendingNonce;

  const availableTip = gas.maxFeePerGas - gas.baseFeePerGas;

  const effectiveTip = gas.maxPriorityFeePerGas < availableTip
    ? gas.maxPriorityFeePerGas
    : availableTip;

  const context = [
    chain,
    wallet.address,
    nonce,
    gas.gasLimit,
    gas.maxFeePerGas,
    effectiveTip,
    [[APP, 0n, data]],
    CAP,
  ];

  const [decision, capabilityId, reserve] =
    await read(SENTINEL, abi, 'preview', [context]);

  console.log('=== ON-CHAIN POLICY PREVIEW ===');

  console.log(json({
    decision,
    reason: decisions[Number(decision)],
    capabilityId,
    reserveWei: reserve,
    reservePros: ethers.formatEther(reserve),
  }));

  check(decision === 0n, 'Contract preview denied transaction');

  check(
    capabilityId === CAP &&
    reserve === gas.upfrontReserveWei,
    'Preview reservation mismatch'
  );

  const fields = {
    chainId: chain,
    nonce,
    gasLimit: gas.gasLimit,
    maxFeePerGas: gas.maxFeePerGas,
    maxPriorityFeePerGas: gas.maxPriorityFeePerGas,
    to: APP,
    value: 0n,
    data,
    payer: SENTINEL,
    payerData: CAP,
    accessList: [],
  };

  const signed = signSponsoredTransaction(wallet, fields);

  const decoded = decodeSponsoredTransaction(signed.raw);

  knownHash = signed.hash;

  check(
    decoded.type === '0x53' &&
    decoded.hash === signed.hash &&
    decoded.sender.toLowerCase() === EXPECTED_A &&
    decoded.payer.toLowerCase() === SENTINEL &&
    decoded.to.toLowerCase() === APP &&
    decoded.chainId === chain &&
    decoded.nonce === nonce &&
    decoded.gasLimit === fields.gasLimit &&
    decoded.maxFeePerGas === fields.maxFeePerGas &&
    decoded.maxPriorityFeePerGas === fields.maxPriorityFeePerGas &&
    decoded.value === 0n &&
    decoded.payerData === CAP &&
    decoded.data === data,
    'Signed envelope verification failed'
  );

  const record = {
    scenario: 'GS-08',
    description: 'Positive capability isolation',
    mode,
    transactionHash: signed.hash,
    decoded,
    gas: gasSummary,
    preview: {
      decision,
      capabilityId,
      reserveWei: reserve,
    },
    before,
  };

  console.log('=== VERIFIED NATIVE ENVELOPE ===');
  console.log(json(decoded));

  if (!broadcast) {
    await writeFile(
      path.join(EVIDENCE, 'GS-08-preview.json'),
      json(record) + '\n'
    );

    console.log('DRY RUN PASSED. Nothing broadcast.');
    return;
  }

  // Save the hash before submitting to avoid accidental
  // duplicate transactions after an RPC timeout.
  await writeFile(
    attemptFile,
    json(record) + '\n',
    { flag: 'wx' }
  );

  console.log('Submitting:', signed.hash);

  const returnedHash = await rpc.call(
    'eth_sendRawTransaction',
    [signed.raw]
  );

  check(
    returnedHash.toLowerCase() === signed.hash.toLowerCase(),
    'RPC transaction hash mismatch'
  );

  let receipt;

  for (let i = 0; i < 45; i++) {
    receipt = await rpc.call(
      'eth_getTransactionReceipt', [signed.hash]
    );

    if (receipt) break;

    await new Promise(resolve => setTimeout(resolve, 2000));
  }

  check(
    receipt,
    'INCONCLUSIVE_TIMEOUT: inspect existing hash before retrying'
  );

  await writeFile(
    path.join(EVIDENCE, 'GS-08-receipt.json'),
    json(receipt) + '\n'
  );

  const after = await snapshot(
    wallet.address,
    receipt.blockNumber
  );

  const fee =
    BigInt(receipt.gasUsed) *
    BigInt(receipt.effectiveGasPrice);

  const senderDebit =
    before.senderBalanceWei - after.senderBalanceWei;

  const vaultDebit =
    before.lockedBalanceWei - after.lockedBalanceWei;

  const budgetDebit =
    before.remainingBudgetWei - after.remainingBudgetWei;

  const callDebit =
    before.remainingCalls - after.remainingCalls;

  const reservationEvents = [];

  for (const log of receipt.logs || []) {
    if (log.address.toLowerCase() !== SENTINEL) continue;

    try {
      const event = abi.parseLog(log);

      if (event?.name === 'SponsorshipReserved') {
        reservationEvents.push(event.args.toObject());
      }
    } catch {
      // Ignore logs with unrelated event signatures.
    }
  }

  const eventMatches = reservationEvents.some(event =>
    event.sender.toLowerCase() === EXPECTED_A &&
    event.capabilityId === CAP &&
    event.nonce === nonce &&
    event.reservedWei === reserve &&
    event.remainingBudget === after.remainingBudgetWei &&
    event.remainingCalls === after.remainingCalls
  );

  const checks = {
    unrelatedCapabilitiesUnchanged:
      json(before.unrelated) === json(after.unrelated),
    nativeType: BigInt(receipt.type) === 0x53n,
    executionSuccess: BigInt(receipt.status) === 1n,
    senderPaidZero: senderDebit === 0n,
    vaultPaidExactFee: vaultDebit === fee,
    capabilityReservationMatched: budgetDebit === reserve,
    callAllowanceConsumed: callDebit === 1n,
    reservationEventMatched: eventMatches,
  };

  const result = {
    ...record,
    receipt,
    after,
    reservationEvents,
    reconciliation: {
      actualFeeWei: fee,
      senderDebitWei: senderDebit,
      vaultDebitWei: vaultDebit,
      budgetDebitWei: budgetDebit,
      callDebit,
      reservationMinusFeeWei: reserve - fee,
    },
    checks,
    passed: Object.values(checks).every(Boolean),
  };

  await writeFile(
    path.join(EVIDENCE, 'GS-08-result.json'),
    json(result) + '\n'
  );

  console.log('=== GS-08 RECONCILIATION ===');
  console.log(json(result));

  check(result.passed, 'One or more evidence checks failed');

  console.log('GS-08 PASSED');
}

try {
  await main();
} catch (err) {
  console.error(json(redactError(
    err, knownHash ? [knownHash] : []
  )));

  if (knownHash && broadcast) {
    console.error('Inspect transaction hash:', knownHash);
    console.error('Do not blindly retry.');
  }

  process.exitCode = 1;
} finally {
  rpc?.destroy();
}
