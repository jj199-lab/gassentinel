import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseDraft, forecast, formatPros, exportDraft, presets} from '../src/lib/studio.ts'

test('default exact wei forecast without floating point rounding',()=>{
 const p=parseDraft(presets.execution)
 const f=forecast(p.budget,p.calls,p.gas,p.price)
 assert.equal(f.reserve,1500000000000000n)
 assert.equal(f.capacity,10n)
 assert.equal(f.remainder,5000000000000000n)
 assert.equal(f.limit,'Call allowance')
})
test('exact boundary, one wei below, and zero budget',()=>{
 assert.deepEqual([forecast(15n,3n,3n,5n).capacity,forecast(14n,3n,3n,5n).capacity,forecast(0n,3n,3n,5n).capacity],[1n,0n,0n])
 assert.equal(forecast(15n,1n,3n,5n).limit,'Both limits')
})
test('rejects malformed, negative, overprecision and zero fee inputs',()=>{
 for(const change of [{budget:'1e-3'},{budget:'-1'},{budget:'0.0000000000000000001'},{gas:'1.2'},{calls:'0'},{price:'0'},{price:'0.0000000001'},{name:' '}]) assert.throws(()=>parseDraft({...presets.execution,...change}))
})
test('decimal exactness and sensitivity are monotonic',()=>{
 const p=parseDraft({...presets.execution,budget:'0.000000000000000001',price:'0.000000001',gas:'1'})
 assert.equal(forecast(p.budget,p.calls,p.gas,p.price).capacity,1n)
 assert.equal(formatPros(p.budget),'0.000000000000000001')
 assert.equal(forecast(p.budget,p.calls,p.gas,p.price*2n).capacity,0n)
})
test('export is JSON-safe and explicitly non-executable',()=>{
 const d=exportDraft(presets.maintenance)
 assert.equal(d.mode,'offline-planning-only')
 assert.equal(d.draft.budgetWei,'10000000000000000')
 assert.equal(d.forecast.requestCapacity,'5')
 assert.equal(JSON.parse(JSON.stringify(d)).schema,'gassentinel.studio.draft.v1')
 assert.equal('calldata' in d.draft,false)
})
