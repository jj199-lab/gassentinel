import { defineChain, keccak256, toHex } from 'viem'

export const atlantic = defineChain({
  id: 688689,
  name: 'Pharos Atlantic',
  nativeCurrency: {
    name: 'Pharos',
    symbol: 'PROS',
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: ['https://atlantic.dplabs-internal.com'],
    },
  },
  blockExplorers: {
    default: {
      name: 'PharosScan',
      url: 'https://atlantic.pharosscan.xyz',
    },
  },
  testnet: true,
})

export const CONTRACTS = {
  sentinel: '0xef08f0f7da43fbf1d03aa6451222540ce2148925',
  registry: '0x6971878d08a820dcd2ac83a879752788ade4f6c5',
  referenceApp: '0x8c8bd92385a2945b1c9dc3e6e33b4b24e09c0983',
} as const

export const WALLETS = {
  A: '0x7772402c42ea1c02153190a4d448de031056dcd1',
  B: '0xe20ff81c325fe41b3bf2bfa5c0daf2235a436738',
  C: '0xa03edd838df9a03969f7ce31fdbf1431fbaaf8ae',
} as const

export const CAPABILITIES = {
  EXECUTION: keccak256(toHex('EXECUTION')),
  MAINTENANCE: keccak256(toHex('MAINTENANCE')),
  STANDARD: keccak256(toHex('STANDARD')),
} as const

export const DEPLOYMENT = {
  block: 34384578n,
  gasUsed: 1707761n,
  feeWei: 1707761000000000n,
  txHash: '0x1f7f1bbd87011e375de1a0a11ab5a81e869c7d8e8bde859c84a4e4391e32c61b',
} as const

export const DECISIONS = [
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
] as const
