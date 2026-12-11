import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';

import {
  loadKitConfig,
  createAtlanticRpc,
  redactError,
} from '../../starter-kit/lib/env_and_rpc.mjs';

const require = createRequire(
  new URL('../../starter-kit/package.json', import.meta.url)
);

const { ethers } = require('ethers');

const SENTINEL =
  '0xef08f0f7da43fbf1d03aa6451222540ce2148925';

const APP =
  '0x8c8bd92385a2945b1c9dc3e6e33b4b24e09c0983';

const A =
  '0x7772402c42ea1c02153190a4d448de031056dcd1';

const B =
  '0xe20ff81c325fe41b3bf2bfa5c0daf2235a436738';

const C =
  '0xa03edd838df9a03969f7ce31fdbf1431fbaaf8ae';

const EXECUTION = ethers.id('EXECUTION');
const MAINTENANCE = ethers.id('MAINTENANCE');
const STANDARD = ethers.id('STANDARD');

const abi = new ethers.Interface([
  'function paused() view returns (bool)',
  'function preview((uint256,address,uint64,uint64,uint256,uint256,(address,uint256,bytes)[],bytes)) view returns (uint8,bytes32,uint256)',
  'function getCapability(address,bytes32) view returns (tuple(address target,bytes4 selector,uint32 calldataLength,uint64 maxGasLimit,uint128 maxFeePerGas,uint256 remainingBudget,uint64 remainingCalls,bool exists,bool revoked))',
]);

const appAbi = new ethers.Interface([
  'function run(uint256)',
]);

const run = (n) =>
  appAbi.encodeFunctionData('run', [n]);

const REASONS = [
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
  (_, v) => typeof v === 'bigint' ? v.toString() : v,
  2
);

let rpc;

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

async function rpcRead(method, params = []) {
  const allowed = new Set([
    'eth_chainId',
    'eth_blockNumber',
    'eth_call',
    'eth_getTransactionCount',
  ]);

  if (!allowed.has(method)) {
    throw new Error('Retry wrapper permits read-only RPC methods');
  }

  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return await rpc.call(method, params);
    } catch (err) {
      const safe = redactError(err);

      const retryable =
        /timeout|429|502|503|504|rate.limit|network|socket|ECONNRESET|ETIMEDOUT/i
          .test(`${safe.code} ${safe.message}`);

      if (!retryable || attempt === 4) {
        throw err;
      }

      const delay = 1000 * (2 ** (attempt - 1));

      console.warn(
        `[RPC RETRY] ${method}: attempt ${attempt}/4 failed`
      );

      await sleep(delay);
    }
  }
}


async function read(fn, args, block) {
  const raw = await rpcRead('eth_call', [{
    to: SENTINEL,
    data: abi.encodeFunctionData(fn, args),
  }, block]);

  return abi.decodeFunctionResult(fn, raw);
}

async function main() {
  const config = await loadKitConfig();

  rpc = createAtlanticRpc(config);

  const chain = BigInt(await rpcRead('eth_chainId'));

  if (chain !== 688689n) {
    throw new Error('Unexpected network');
  }

  const block = await rpcRead('eth_blockNumber');

  const [paused] = await read('paused', [], block);

  if (paused) {
    throw new Error('Policy is paused');
  }

  const nonceA = BigInt(await rpcRead(
    'eth_getTransactionCount', [A, block]
  ));

  const nonceB = BigInt(await rpcRead(
    'eth_getTransactionCount', [B, block]
  ));

  const nonceC = BigInt(await rpcRead(
    'eth_getTransactionCount', [C, block]
  ));

  const baseline = {
    chainId: chain,
    sender: A,
    nonce: nonceA,
    gasLimit: 76246n,
    maxFee: 10000000000n,
    priorityFee: 0n,
    calls: [[APP, 0n, run(1n)]],
    payerData: EXECUTION,
  };

  const scenarios = [
    {
      id: 'PM-01',
      name: 'Authorized exact intent',
      expected: 0,
      overrides: {},
    },
    {
      id: 'PM-02',
      name: 'Modified argument',
      expected: 15,
      overrides: {
        calls: [[APP, 0n, run(2n)]],
      },
    },
    {
      id: 'PM-03',
      name: 'Unauthorized Wallet C',
      expected: 4,
      overrides: {
        sender: C,
        nonce: nonceC,
      },
    },
    {
      id: 'PM-04',
      name: 'Unauthorized destination',
      expected: 7,
      overrides: {
        calls: [[B, 0n, run(1n)]],
      },
    },
    {
      id: 'PM-05',
      name: 'Nonzero value',
      expected: 8,
      overrides: {
        calls: [[APP, 1n, run(1n)]],
      },
    },
    {
      id: 'PM-06',
      name: 'Excessive gas limit',
      expected: 11,
      overrides: {
        gasLimit: 300001n,
      },
    },
    {
      id: 'PM-07',
      name: 'Excessive gas price',
      expected: 12,
      overrides: {
        maxFee: 10000000001n,
      },
    },
    {
      id: 'PM-08',
      name: 'Multiple calls',
      expected: 6,
      overrides: {
        calls: [
          [APP, 0n, run(1n)],
          [APP, 0n, run(1n)],
        ],
      },
    },
    {
      id: 'PM-09',
      name: 'Unknown capability',
      expected: 4,
      overrides: {
        payerData: ethers.id('UNAUTHORIZED'),
      },
    },
    {
      id: 'PM-10',
      name: 'Malformed capability data',
      expected: 4,
      overrides: {
        payerData: '0x1234',
      },
    },
    {
      id: 'PM-11',
      name: 'Wrong chain',
      expected: 2,
      overrides: {
        chainId: 1n,
      },
    },
    {
      id: 'PM-12',
      name: 'Authorized maintenance intent',
      expected: 0,
      overrides: {
        calls: [[APP, 0n, run(2n)]],
        payerData: MAINTENANCE,
      },
    },
    {
      id: 'PM-13',
      name: 'Execution intent under maintenance capability',
      expected: 15,
      overrides: {
        payerData: MAINTENANCE,
      },
    },
    {
      id: 'PM-14',
      name: 'Wallet B standard capability',
      expected: 0,
      overrides: {
        sender: B,
        nonce: nonceB,
        payerData: STANDARD,
      },
    },
    {
      id: 'PM-15',
      name: 'Wallet B borrowing Wallet A capability',
      expected: 4,
      overrides: {
        sender: B,
        nonce: nonceB,
      },
    },
    {
      id: 'PM-16',
      name: 'Truncated calldata',
      expected: 9,
      overrides: {
        calls: [[APP, 0n, '0xa444f5e9']],
      },
    },
  ];

  const results = [];

  for (const scenario of scenarios) {
    const tx = {
      ...baseline,
      ...scenario.overrides,
    };

    const context = [
      tx.chainId,
      tx.sender,
      tx.nonce,
      tx.gasLimit,
      tx.maxFee,
      tx.priorityFee,
      tx.calls,
      tx.payerData,
    ];

    const [decision, capability, reserved] =
      await read('preview', [context], block);

    const actual = Number(decision);

    const reservationCorrect =
      actual === 0
        ? reserved === tx.gasLimit * tx.maxFee
        : reserved === 0n;

    const passed =
      actual === scenario.expected &&
      reservationCorrect;

    results.push({
      id: scenario.id,
      name: scenario.name,
      context: tx,
      expected: REASONS[scenario.expected],
      actual: REASONS[actual],
      decision: actual,
      capability,
      reservedWei: reserved,
      reservationCorrect,
      passed,
    });

    console.log(
      `[${passed ? 'PASS' : 'FAIL'}] ` +
      `${scenario.id} ${scenario.name}: ` +
      `${REASONS[actual]}`
    );
  }

  const passed =
    results.filter(r => r.passed).length;

  const report = {
    network: 'Pharos Atlantic',
    chainId: chain,
    contract: SENTINEL,
    block,
    evidenceType: 'READ_ONLY_ONCHAIN_PREVIEW',
    broadcast: false,
    passed,
    failed: results.length - passed,
    total: results.length,
    results,
  };

  await mkdir(
    'evidence/atlantic/native',
    { recursive: true }
  );

  await writeFile(
    'evidence/atlantic/native/policy-matrix.json',
    json(report) + '\n'
  );

  console.log('\n=== POLICY MATRIX SUMMARY ===');
  console.log(`Passed: ${passed}/${results.length}`);
  console.log(`Failed: ${results.length - passed}`);
  console.log('Transactions broadcast: 0');

  if (passed !== results.length) {
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (err) {
  console.error(json(redactError(err)));
  process.exitCode = 1;
} finally {
  rpc?.destroy();
}
