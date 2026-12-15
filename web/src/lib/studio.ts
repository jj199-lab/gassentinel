// Offline planning only. This model deliberately does not construct transactions
// or claim to simulate all Pharos or GasSentinel admission rules.
export type Draft = {
  name: string
  task: string
  budget: string
  calls: string
  gas: string
  price: string
  scope: 'exact' | 'selector'
}

export const presets: Record<string, Draft> = {
  execution: {name:'Execution agent',task:'run(1)',budget:'0.02',calls:'10',gas:'150000',price:'10',scope:'exact'},
  maintenance: {name:'Maintenance agent',task:'run(2)',budget:'0.01',calls:'5',gas:'100000',price:'10',scope:'exact'},
  standard: {name:'Standard agent',task:'run(uint256)',budget:'0.01',calls:'5',gas:'100000',price:'10',scope:'selector'},
}
const UNIT = 10n ** 18n

function decimal(value: string, precision: number, max: bigint, label: string) {
  if (!/^\d{1,12}(\.\d{1,18})?$/.test(value)) throw new Error(label + ' must be a nonnegative decimal.')
  const [whole, fraction = ''] = value.split('.')
  if (fraction.length > precision) throw new Error(label + ' has too many decimal places.')
  const result = BigInt(whole) * 10n ** BigInt(precision) + BigInt(fraction.padEnd(precision, '0') || '0')
  if (result > max) throw new Error(label + ' exceeds the Studio planning range.')
  return result
}
function positiveInteger(value: string, max: bigint, label: string) {
  if (!/^\d{1,9}$/.test(value)) throw new Error(label + ' must be a whole number.')
  const n = BigInt(value)
  if (n < 1n || n > max) throw new Error(label + ' is outside the Studio planning range.')
  return n
}
export function formatPros(wei: bigint) {
  const whole = wei / UNIT
  const fraction = (wei % UNIT).toString().padStart(18,'0').replace(/0+$/,'')
  return fraction ? whole + '.' + fraction : whole.toString()
}
export function forecast(budget: bigint, calls: bigint, gas: bigint, price: bigint) {
  if (budget < 0n || calls < 0n || gas <= 0n || price <= 0n) throw new Error('Invalid planning values.')
  const reserve = gas * price
  const budgetCapacity = budget / reserve
  const capacity = budgetCapacity < calls ? budgetCapacity : calls
  const reserved = capacity * reserve
  const remainder = budget - reserved
  const limit = budgetCapacity === calls ? 'Both limits' : budgetCapacity < calls ? 'Budget' : 'Call allowance'
  return {reserve, capacity, reserved, remainder, limit}
}
export function parseDraft(draft: Draft) {
  const name = draft.name.trim()
  const task = draft.task.trim()
  if (!name || name.length > 60 || !task || task.length > 80) throw new Error('Enter a task and agent label within the displayed length limits.')
  if (draft.scope !== 'exact' && draft.scope !== 'selector') throw new Error('Choose a scope.')
  const budget = decimal(draft.budget,18,1000n*UNIT,'Allowance')
  const calls = positiveInteger(draft.calls,1000000n,'Calls')
  const gas = positiveInteger(draft.gas,30000000n,'Gas limit')
  const price = decimal(draft.price,9,1000n*10n**9n,'Gas price')
  if (price === 0n) throw new Error('Gas price must be greater than zero.')
  return {name,task,scope:draft.scope,budget,calls,gas,price}
}
export function exportDraft(draft: Draft) {
  const p = parseDraft(draft)
  const result = forecast(p.budget,p.calls,p.gas,p.price)
  return {
    schema:'gassentinel.studio.draft.v1',
    mode:'offline-planning-only',
    networkReference:{name:'Pharos Atlantic testnet',chainId:688689},
    draft:{agentLabel:p.name,taskLabel:p.task,intentScope:p.scope,budgetWei:p.budget.toString(),callAllowance:p.calls.toString(),gasLimit:p.gas.toString(),maxFeePerGasWei:p.price.toString()},
    forecast:{reservationWei:result.reserve.toString(),requestCapacity:result.capacity.toString(),totalReservedWei:result.reserved.toString(),remainingWei:result.remainder.toString(),limitingFactor:result.limit},
    limitations:['Fictional labels, not executable contract addresses or calldata.','Not an authorization, transaction, or protocol admission guarantee.','Assumes identical maximum-cost requests; reservations are not actual gas fees.']
  }
}
