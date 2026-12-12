import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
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

const require = createRequire(
  new URL('../../starter-kit/package.json', import.meta.url)
);

const { ethers } = require('ethers');

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const DIR = path.join(ROOT, 'evidence/atlantic/native');

const SENTINEL =
  '0xef08f0f7da43fbf1d03aa6451222540ce2148925';

const APP =
  '0x8c8bd92385a2945b1c9dc3e6e33b4b24e09c0983';

const REGISTRY =
  '0x6971878d08a820dcd2ac83a879752788ade4f6c5';

const A =
  '0x7772402c42ea1c02153190a4d448de031056dcd1';

const B =
  '0xe20ff81c325fe41b3bf2bfa5c0daf2235a436738';

const C =
  '0xa03edd838df9a03969f7ce31fdbf1431fbaaf8ae';

const EXECUTION = ethers.id('EXECUTION');
const MAINTENANCE = ethers.id('MAINTENANCE');
const STANDARD = ethers.id('STANDARD');

const GAS_LIMIT = 76246n;
const MAX_FEE = 10000000000n;
const RESERVE = GAS_LIMIT * MAX_FEE;

const abi = new ethers.Interface([
  'function paused() view returns (bool)',
  'function lockedBalance() view returns (uint256)',
  'function vaultExitPending() view returns (bool)',
  'function preview((uint256,address,uint64,uint64,uint256,uint256,(address,uint256,bytes)[],bytes)) view returns (uint8,bytes32,uint256)',
  'function getCapability(address,bytes32) view returns (tuple(address target,bytes4 selector,uint32 calldataLength,uint64 maxGasLimit,uint128 maxFeePerGas,uint256 remainingBudget,uint64 remainingCalls,bool exists,bool revoked))',
  'event SponsorshipReserved(address indexed sender,bytes32 indexed capabilityId,uint64 nonce,uint256 reservedWei,uint256 remainingBudget,uint64 remainingCalls)',
]);

const registryAbi = new ethers.Interface([
  'function maxGasPriceOf(address) view returns (uint256)',
]);

const appAbi = new ethers.Interface([
  'function run(uint256)',
]);

const scenarios = {
  'GS-02': {
    name: 'Unauthorized argument modification',
    slot: 'A',
    sender: A,
    argument: 2n,
    expected: 15n,
    reason: 'InvalidCalldataHash',
  },
  'GS-03': {
    name: 'Unauthorized sender capability reuse',
    slot: 'C',
    sender: C,
    argument: 1n,
    expected: 4n,
    reason: 'InvalidCapability',
  },
};

const json = obj => JSON.stringify(
  obj,
  (_, v) => typeof v === 'bigint' ? v.toString() : v,
  2
);

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

function check(condition, message) {
  if (!condition) throw new Error(message);
}

let rpc;
let knownHash;

async function read(fn, args = [], block = 'latest') {
  const result = await rpc.call('eth_call', [{
    to: SENTINEL,
    data: abi.encodeFunctionData(fn, args),
  }, block]);

  return abi.decodeFunctionResult(fn, result);
}

async function capability(sender, id, block) {
  const [cap] = await read(
    'getCapability',
    [sender, id],
    block
  );

  return {
    budgetWei: cap.remainingBudget,
    calls: cap.remainingCalls,
    exists: cap.exists,
    revoked: cap.revoked,
  };
}

async function snapshot(sender, block = 'latest') {
  if (block === 'latest') {
    block = await rpc.call('eth_blockNumber');
  }

  const balance = await rpc.call(
    'eth_getBalance', [sender, block]
  );

  const [locked] = await read('lockedBalance', [], block);
  const [paused] = await read('paused', [], block);

  return {
    block,
    senderBalanceWei: BigInt(balance),
    lockedBalanceWei: locked,
    paused,
    capabilities: {
      execution: await capability(A, EXECUTION, block),
      maintenance: await capability(A, MAINTENANCE, block),
      standard: await capability(B, STANDARD, block),
      unauthorizedC: await capability(C, EXECUTION, block),
    },
  };
}

async function main() {
  const id = process.argv[2];
  const mode = process.argv[3] || '--dry-run';

  const scenario = scenarios[id];

  check(scenario, 'Expected GS-02 or GS-03');
  check(
    ['--dry-run', '--broadcast'].includes(mode),
    'Invalid mode'
  );

  const broadcast = mode === '--broadcast';

  await mkdir(DIR, { recursive: true });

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

  const { wallet } = loadAccountWallet(scenario.slot);

  check(
    wallet.address.toLowerCase() === scenario.sender,
    'Unexpected wallet identity'
  );

  const chain = BigInt(await rpc.call('eth_chainId'));
  check(chain === 688689n, 'Wrong network');

  const before = await snapshot(wallet.address);

  check(!before.paused, 'Policy is paused');

  const [exitPending] = await read('vaultExitPending');

  check(!exitPending, 'Vault exit pending');

  check(
    before.lockedBalanceWei - RESERVE >
      ethers.parseEther('200'),
    'Insufficient vault buffer'
  );

  check(
    before.senderBalanceWei >= RESERVE,
    'Sender cannot cover possible self-paid gas'
  );

  const registryRaw = await rpc.call('eth_call', [{
    to: REGISTRY,
    data: registryAbi.encodeFunctionData(
      'maxGasPriceOf', [SENTINEL]
    ),
  }, 'latest']);

  const [registryCap] = registryAbi.decodeFunctionResult(
    'maxGasPriceOf', registryRaw
  );

  check(registryCap === MAX_FEE, 'Registry cap changed');

  const networkFee = BigInt(
    await rpc.call('eth_gasPrice')
  );

  const block = await rpc.call(
    'eth_getBlockByNumber', ['latest', false]
  );

  check(networkFee <= MAX_FEE, 'Network gas price too high');

  check(
    BigInt(block.baseFeePerGas ?? '0x0') <= MAX_FEE,
    'Network base fee too high'
  );

  const nonces = await rpc.checkPendingCap(wallet.address);

  check(
    nonces.latestNonce === nonces.pendingNonce,
    'Pending transaction detected'
  );

  const nonce = nonces.pendingNonce;

  const data = appAbi.encodeFunctionData(
    'run', [scenario.argument]
  );

  const context = [
    chain,
    wallet.address,
    nonce,
    GAS_LIMIT,
    MAX_FEE,
    0n,
    [[APP, 0n, data]],
    EXECUTION,
  ];

  const [decision, capabilityId, reserve] =
    await read('preview', [context]);

  check(
    decision === scenario.expected && reserve === 0n,
    'Unexpected policy decision'
  );

  const fields = {
    chainId: chain,
    nonce,
    maxPriorityFeePerGas: 0n,
    maxFeePerGas: MAX_FEE,
    gasLimit: GAS_LIMIT,
    to: APP,
    value: 0n,
    data,
    payer: SENTINEL,
    payerData: EXECUTION,
    accessList: [],
  };

  const signed = signSponsoredTransaction(wallet, fields);
  const decoded = decodeSponsoredTransaction(signed.raw);

  knownHash = signed.hash;

  check(
    decoded.type === '0x53' &&
    decoded.hash === signed.hash &&
    decoded.chainId === chain &&
    decoded.sender.toLowerCase() === scenario.sender &&
    decoded.payer.toLowerCase() === SENTINEL &&
    decoded.to.toLowerCase() === APP &&
    decoded.nonce === nonce &&
    decoded.data === data &&
    decoded.value === 0n &&
    decoded.gasLimit === GAS_LIMIT &&
    decoded.maxFeePerGas === MAX_FEE &&
    decoded.maxPriorityFeePerGas === 0n &&
    decoded.payerData === EXECUTION,
    'Signed envelope mismatch'
  );

  const record = {
    id,
    name: scenario.name,
    mode,
    transactionHash: signed.hash,
    decoded,
    before,
    preview: {
      decision,
      reason: scenario.reason,
      capabilityId,
      reservedWei: reserve,
    },
  };

  console.log('=== ADVERSARIAL PREVIEW ===');
  console.log(json(record));

  if (!broadcast) {
    await writeFile(
      path.join(DIR, `${id}-preview.json`),
      json(record) + '\n'
    );

    console.log(`${id} DRY RUN PASSED`);
    console.log('Nothing broadcast.');
    return;
  }

  await writeFile(
    path.join(DIR, `${id}-attempt.json`),
    json(record) + '\n',
    { flag: 'wx' }
  );

  console.log('Submitting:', signed.hash);

  try {
    const returnedHash = await rpc.call(
      'eth_sendRawTransaction', [signed.raw]
    );

    check(
      returnedHash.toLowerCase() === signed.hash.toLowerCase(),
      'Returned transaction hash mismatch'
    );
  } catch (err) {
    const result = {
      ...record,
      outcome: 'SUBMISSION_ERROR_INCONCLUSIVE',
      error: redactError(err, [signed.hash]),
      passed: false,
    };

    await writeFile(
      path.join(DIR, `${id}-submission-error.json`),
      json(result) + '\n'
    );

    throw new Error(
      'Submission error. Inspect recorded hash before retrying.'
    );
  }

  let receipt;

  for (let i = 0; i < 45; i++) {
    receipt = await rpc.call(
      'eth_getTransactionReceipt', [signed.hash]
    );

    if (receipt) break;

    await sleep(2000);
  }

  check(
    receipt,
    'Receipt timeout. Outcome inconclusive; do not retry.'
  );

  await writeFile(
    path.join(DIR, `${id}-receipt.json`),
    json(receipt) + '\n'
  );

  const after = await snapshot(
    wallet.address, receipt.blockNumber
  );

  const actualFee =
    BigInt(receipt.gasUsed) *
    BigInt(receipt.effectiveGasPrice);

  const senderDebit =
    before.senderBalanceWei - after.senderBalanceWei;

  const vaultDebit =
    before.lockedBalanceWei - after.lockedBalanceWei;

  const reservationTopic =
    abi.getEvent('SponsorshipReserved').topicHash;

  const reservationLogs = (receipt.logs || []).filter(
    log =>
      log.address.toLowerCase() === SENTINEL &&
      log.topics[0] === reservationTopic
  );

  const checks = {
    nativeType: BigInt(receipt.type) === 0x53n,
    transactionHashMatched:
      receipt.transactionHash.toLowerCase() === signed.hash,
    senderMatched:
      receipt.from.toLowerCase() === scenario.sender,
    targetMatched:
      receipt.to?.toLowerCase() === APP,
    executionReverted: BigInt(receipt.status) === 0n,
    senderPaidActualFee:
      actualFee > 0n && senderDebit === actualFee,
    vaultUnchanged: vaultDebit === 0n,
    allCapabilitiesUnchanged:
      json(before.capabilities) === json(after.capabilities),
    noReservationEvent: reservationLogs.length === 0,
  };

  const result = {
    ...record,
    outcome: 'INCLUDED',
    receipt,
    after,
    reconciliation: {
      actualFeeWei: actualFee,
      senderDebitWei: senderDebit,
      vaultDebitWei: vaultDebit,
      reservationEventCount: reservationLogs.length,
    },
    checks,
    passed: Object.values(checks).every(Boolean),
  };

  await writeFile(
    path.join(DIR, `${id}-result.json`),
    json(result) + '\n'
  );

  console.log('=== ADVERSARIAL RECONCILIATION ===');
  console.log(json(result));

  check(result.passed, 'Evidence checks failed');

  console.log(`${id} PASSED`);
}

try {
  await main();
} catch (err) {
  console.error(json(redactError(
    err, knownHash ? [knownHash] : []
  )));

  if (knownHash) {
    console.error('Transaction hash:', knownHash);
  }

  process.exitCode = 1;
} finally {
  rpc?.destroy();
}
