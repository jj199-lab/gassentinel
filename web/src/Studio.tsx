import { useState } from 'react'
import { presets, parseDraft, forecast, formatPros, exportDraft } from './lib/studio'
import type { Draft } from './lib/studio'
import './studio.css'

function saveJson(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}))
  const a = document.createElement('a')
  a.href=url
  a.download=name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function Field({label,value,onChange,suffix,decimal=false}: {label:string,value:string,onChange:(s:string)=>void,suffix:string,decimal?:boolean}) {
  return <label className="studio-field"><span>{label}</span><span className="studio-input"><input inputMode={decimal?'decimal':'numeric'} value={value} onChange={e=>onChange(e.target.value)} maxLength={32}/><span>{suffix}</span></span></label>
}
export default function Studio() {
  const [draft,setDraft]=useState<Draft>({...presets.execution})
  const [selected,setSelected]=useState('execution')
  const update=<K extends keyof Draft>(key:K,value:Draft[K])=>{setDraft(prev=>({...prev,[key]:value}));setSelected('custom')}
  let plan:ReturnType<typeof parseDraft>|null=null
  let error=''
  try {plan=parseDraft(draft)} catch(err) {error=err instanceof Error?err.message:'Invalid input.'}
  const result=plan?forecast(plan.budget,plan.calls,plan.gas,plan.price):null
  const used=plan&&result&&plan.budget>0n?Number(result.reserved*10000n/plan.budget)/100:0
  return <main tabIndex={-1} id="gs-content" className="gs-section gs-page gs-studio">
    <header className="studio-heading"><div><h2>Design the boundaries.</h2><p>Plan a scoped sponsorship allowance, see how many requests it can support, and export a reusable configuration draft.</p></div><span className="studio-offline"><span/> Offline planner</span></header>
    <div className="studio-grid">
      <section className="studio-panel" aria-labelledby="studio-policy">
        <div className="studio-panel-head"><div><h3 id="studio-policy">Policy builder</h3><p>Start with a fictional role or edit its parameters.</p></div><button type="button" className="studio-reset" onClick={()=>{setDraft({...presets.execution});setSelected('execution')}}>Reset</button></div>
        <div className="studio-presets" aria-label="Example policy presets">{Object.entries(presets).map(([key,preset])=><button type="button" key={key} aria-pressed={selected===key} onClick={()=>{setDraft({...preset});setSelected(key)}}>{preset.name.replace(' agent','')}</button>)}</div>
        <div className="studio-fields">
          <label className="studio-field"><span>Agent label</span><input value={draft.name} maxLength={60} onChange={e=>update('name',e.target.value)}/></label>
          <label className="studio-field"><span>Task label</span><input value={draft.task} maxLength={80} onChange={e=>update('task',e.target.value)}/></label>
          <Field label="Sponsorship budget" value={draft.budget} onChange={v=>update('budget',v)} suffix="PROS" decimal/>
          <Field label="Authorized calls" value={draft.calls} onChange={v=>update('calls',v)} suffix="calls"/>
          <Field label="Gas limit per request" value={draft.gas} onChange={v=>update('gas',v)} suffix="gas"/>
          <Field label="Maximum fee per gas" value={draft.price} onChange={v=>update('price',v)} suffix="gwei" decimal/>
        </div>
        <fieldset className="studio-scope"><legend>Intended scope</legend><label><input type="radio" name="studio-scope" checked={draft.scope==='exact'} onChange={()=>update('scope','exact')}/> <span><strong>Exact intent</strong><small>One specific task and argument set.</small></span></label><label><input type="radio" name="studio-scope" checked={draft.scope==='selector'} onChange={()=>update('scope','selector')}/> <span><strong>Function scope</strong><small>One function, with variable arguments.</small></span></label></fieldset>
        <p className="studio-note">Labels describe intended scope only. Actual addresses, selectors, hashes, authorization and signing are intentionally excluded.</p>
        {error&&<p role="alert" className="studio-error">{error}</p>}
        <button type="button" className="gs-btn gs-primary studio-download" disabled={!plan} onClick={()=>saveJson('gassentinel-policy-draft.json',exportDraft(draft))}>Export policy draft <span aria-hidden="true">↓</span></button>
      </section>
      <section className="studio-panel studio-forecast" aria-labelledby="studio-forecast">
        <div className="studio-panel-head"><div><h3 id="studio-forecast">Budget forecaster</h3><p>Conservative reservation at the selected gas cap.</p></div></div>
        {plan&&result?<div aria-live="polite"><div className="studio-capacity"><span>Estimated request capacity</span><strong>{result.capacity.toLocaleString('en-US')}</strong><small>of {plan.calls.toLocaleString('en-US')} authorized calls</small></div>
          <div className="studio-gauge"><div style={{width:used+'%'}}/></div><div className="studio-gauge-caption"><span>{used.toFixed(2)}% of allowance reserved</span><span>{result.limit} limits capacity</span></div>
          <dl className="studio-ledger"><div><dt>Reservation per request</dt><dd>{formatPros(result.reserve)} PROS</dd></div><div><dt>Maximum total reserved</dt><dd>{formatPros(result.reserved)} PROS</dd></div><div><dt>Unreserved allowance</dt><dd>{formatPros(result.remainder)} PROS</dd></div></dl>
          <h4>Fee-cap sensitivity</h4><p className="studio-note">Identical gas limits and call allowance at hypothetical fee caps.</p>
          <div className="studio-sensitivity">{[1n,2n,3n].map(mult=>{const f=forecast(plan.budget,plan.calls,plan.gas,plan.price*mult);return <div key={String(mult)}><span>{String(mult)}× cap</span><progress max={Number(plan.calls)} value={Number(f.capacity)} aria-label={String(mult)+' times fee cap capacity'}/><strong>{f.capacity.toLocaleString('en-US')}</strong></div>})}</div>
        </div>:<p className="studio-empty">Enter valid parameters to see your estimate.</p>}
        <p className="studio-disclaimer">Capacity = min(call allowance, floor(budget ÷ (gas limit × fee cap))). This is an offline estimate, not a complete contract simulation, live quota, actual settlement cost or guarantee of protocol admission.</p>
        <a className="studio-textlink" href="#intent-lab">Compare with recorded native transactions</a>
      </section>
    </div>
    <section className="studio-next"><div><h3>Verify the implementation behind the idea.</h3><p>Review the recorded receipts, source integrity and reproducible local results.</p></div><a className="gs-btn" href="#verification">Verification center</a></section>
  </main>
}
