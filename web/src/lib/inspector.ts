import type { Abi, Address, Hex } from 'viem'
import { client } from './client'
import { CONTRACTS, WALLETS, CAPABILITIES } from './config'

import sentinelABI from './GasSentinel.abi.json'
import registryABI from './ISponsorRegistry.abi.json'

const sentinel = {
  address: CONTRACTS.sentinel,
  abi: sentinelABI as Abi,
}

export interface Capability {
  target: Address
  selector: Hex
  calldataLength: number
  maxGasLimit: bigint
  maxFeePerGas: bigint
  remainingBudget: bigint
  remainingCalls: bigint
  exists: boolean
  revoked: boolean
}

const definitions = [
  {
    name: 'EXECUTION',
    wallet: 'A',
    address: WALLETS.A,
    id: CAPABILITIES.EXECUTION,
    initialBudget: 20000000000000000n,
    intent: 'run(1)',
  },
  {
    name: 'MAINTENANCE',
    wallet: 'A',
    address: WALLETS.A,
    id: CAPABILITIES.MAINTENANCE,
    initialBudget: 10000000000000000n,
    intent: 'run(2)',
  },
  {
    name: 'STANDARD',
    wallet: 'B',
    address: WALLETS.B,
    id: CAPABILITIES.STANDARD,
    initialBudget: 10000000000000000n,
    intent: 'run(uint256)',
  },
] as const

export async function inspectContract() {
  const chainId = await client.getChainId()

  if (chainId !== 688689) {
    throw new Error(`Unexpected network: ${chainId}`)
  }

  const blockNumber = await client.getBlockNumber()

  const [owner, registry, paused, lockedBalance,
    expectedChainId, maxGasPrice, vaultExitPending] =
    await Promise.all([
      client.readContract({
        ...sentinel,
        functionName: 'owner',
        blockNumber,
      }),
      client.readContract({
        ...sentinel,
        functionName: 'registry',
        blockNumber,
      }),
      client.readContract({
        ...sentinel,
        functionName: 'paused',
        blockNumber,
      }),
      client.readContract({
        ...sentinel,
        functionName: 'lockedBalance',
        blockNumber,
      }),
      client.readContract({
        ...sentinel,
        functionName: 'expectedChainId',
        blockNumber,
      }),
      client.readContract({
        address: CONTRACTS.registry,
        abi: registryABI as Abi,
        functionName: 'maxGasPriceOf',
        args: [CONTRACTS.sentinel],
        blockNumber,
      }),
      client.readContract({
        ...sentinel,
        functionName: 'vaultExitPending',
        blockNumber,
      }),
    ])

  if (expectedChainId !== 688689n) {
    throw new Error('Contract chain configuration mismatch')
  }

  if (String(registry).toLowerCase() !== CONTRACTS.registry) {
    throw new Error('Sponsor registry mismatch')
  }

  const capabilities = await Promise.all(
    definitions.map(async (definition) => {
      const [capability, requiredHash] = await Promise.all([
        client.readContract({
          ...sentinel,
          functionName: 'getCapability',
          args: [definition.address, definition.id],
          blockNumber,
        }),
        client.readContract({
          ...sentinel,
          functionName: 'requiredCalldataHash',
          args: [definition.address, definition.id],
          blockNumber,
        }),
      ])

      return {
        ...definition,
        ...(capability as Capability),
        requiredHash: requiredHash as Hex,
      }
    }),
  )

  const unauthorized = await client.readContract({
    ...sentinel,
    functionName: 'getCapability',
    args: [WALLETS.C, CAPABILITIES.EXECUTION],
    blockNumber,
  }) as Capability

  return {
    chainId,
    blockNumber,
    owner: owner as Address,
    registry: registry as Address,
    paused: paused as boolean,
    lockedBalance: lockedBalance as bigint,
    maxGasPrice: maxGasPrice as bigint,
    vaultExitPending: vaultExitPending as boolean,
    capabilities,
    unauthorizedExecutionExists: unauthorized.exists,
    updatedAt: new Date().toISOString(),
  }
}

export type NetworkSnapshot =
  Awaited<ReturnType<typeof inspectContract>>
