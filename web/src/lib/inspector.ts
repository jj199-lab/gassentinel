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
  const [chainId, blockNumber] = await Promise.all([client.getChainId(), client.getBlockNumber()])

  if (chainId !== 688689) {
    throw new Error(`Unexpected network: ${chainId}`)
  }


  const statePromise = Promise.all([
      client.readContract({ ...sentinel, functionName: 'owner', blockNumber }),
      client.readContract({ ...sentinel, functionName: 'registry', blockNumber }),
      client.readContract({ ...sentinel, functionName: 'paused', blockNumber }),
      client.readContract({ ...sentinel, functionName: 'lockedBalance', blockNumber }),
      client.readContract({ ...sentinel, functionName: 'expectedChainId', blockNumber }),
      client.readContract({ address: CONTRACTS.registry, abi: registryABI as Abi, functionName: 'maxGasPriceOf', args: [CONTRACTS.sentinel], blockNumber }),
      client.readContract({ ...sentinel, functionName: 'vaultExitPending', blockNumber }),
  ])
  const capabilitiesPromise = Promise.all(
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

  const unauthorizedPromise = client.readContract({
    ...sentinel,
    functionName: 'getCapability',
    args: [WALLETS.C, CAPABILITIES.EXECUTION],
    blockNumber,
  }) as Promise<Capability>

  const [[owner, registry, paused, lockedBalance, expectedChainId, maxGasPrice, vaultExitPending], capabilities, unauthorized] = await Promise.all([statePromise, capabilitiesPromise, unauthorizedPromise])
  if (expectedChainId !== 688689n || String(registry).toLowerCase() !== CONTRACTS.registry) throw new Error("Deployment configuration mismatch")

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

export function recordedSnapshot(): NetworkSnapshot {
  return { chainId: 688689, blockNumber: 34508973n, owner: WALLETS.B, registry: CONTRACTS.registry, paused: false, lockedBalance: 204999850881000000000n, maxGasPrice: 10000000000n, vaultExitPending: false, unauthorizedExecutionExists: false, updatedAt: 'Recorded December 12, 2026 (GS-08; historical evidence)', capabilities: definitions.map((d,i)=>({...d,target:CONTRACTS.referenceApp,selector:'0xa444f5e9' as Hex,calldataLength:36,maxGasLimit:300000n,maxFeePerGas:10000000000n,remainingBudget:[19237540000000000n,9237540000000000n,8500000000000000n][i],remainingCalls:[9n,4n,4n][i],exists:true,revoked:false,requiredHash: ['0xd7815b9a0482fe155d64be6d6c6f65bb1972bbca79a1896cc46417ea2bb4d227','0xee9cb06801bda2a80d518b37f4663ae1ddeb6ea756e6792a628a1b7df04139fc','0x'+'0'.repeat(64)][i] as Hex})) }
}
let lastSnapshot: NetworkSnapshot | undefined
let pending: Promise<NetworkSnapshot> | undefined
const storageKey = 'gassentinel:atlantic:542f339:snapshot:v1'
function readStoredSnapshot(): NetworkSnapshot | undefined {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw || raw.length > 25000) return undefined
    const cached = JSON.parse(raw)
    const base = recordedSnapshot()
    const uint = (v: unknown) => {
      if (typeof v !== 'string' || !/^\d{1,78}$/.test(v)) throw new Error('Invalid cached integer')
      return BigInt(v)
    }
    const flag = (v: unknown) => { if (typeof v !== 'boolean') throw new Error('Invalid cached flag'); return v }
    if (cached.chainId !== 688689 || typeof cached.updatedAt !== 'string' || !Number.isFinite(Date.parse(cached.updatedAt)) || cached.owner?.toLowerCase() !== WALLETS.B || cached.registry?.toLowerCase() !== CONTRACTS.registry || !Array.isArray(cached.capabilities) || cached.capabilities.length !== 3) return undefined
    const capabilities = base.capabilities.map((d,i)=>{
      const c = cached.capabilities[i]
      if (c.id !== d.id || c.address !== d.address || !/^0x[0-9a-f]{40}$/i.test(c.target) || !/^0x[0-9a-f]{8}$/i.test(c.selector) || !/^0x[0-9a-f]{64}$/i.test(c.requiredHash) || !Number.isSafeInteger(c.calldataLength) || c.calldataLength < 0) throw new Error('Invalid cached capability')
      return {...d, target:c.target as Address, selector:c.selector as Hex, requiredHash:c.requiredHash as Hex, calldataLength:c.calldataLength as number, maxGasLimit:uint(c.maxGasLimit),maxFeePerGas:uint(c.maxFeePerGas),remainingBudget:uint(c.remainingBudget),remainingCalls:uint(c.remainingCalls),exists:flag(c.exists),revoked:flag(c.revoked)}
    })
    return {...base,blockNumber:uint(cached.blockNumber),paused:flag(cached.paused),lockedBalance:uint(cached.lockedBalance),maxGasPrice:uint(cached.maxGasPrice),vaultExitPending:flag(cached.vaultExitPending),unauthorizedExecutionExists:flag(cached.unauthorizedExecutionExists),updatedAt:cached.updatedAt,capabilities}
  } catch {return undefined}
}
function saveSnapshot(s: NetworkSnapshot){try {localStorage.setItem(storageKey,JSON.stringify(s,(_key,value)=>typeof value==='bigint'?value.toString():value))}catch{/* private browsing or unavailable storage */}}
export function initialSnapshot(){return lastSnapshot ?? readStoredSnapshot() ?? recordedSnapshot()}
export function refreshSnapshot(){
  if (!pending) pending = inspectContract().then(s=>{lastSnapshot=s;saveSnapshot(s);return s}).finally(()=>{pending=undefined})
  return pending
}
