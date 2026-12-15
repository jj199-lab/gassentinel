import manifest from './evidence/verification-manifest.json'
import './studio.css'

const source=(path:string)=>manifest.repository+'/blob/'+manifest.sourceCommit+'/'+path
const explorer='https://atlantic.pharosscan.xyz'
function downloadManifest(){
 const url=URL.createObjectURL(new Blob([JSON.stringify(manifest,null,2)+'\n'],{type:'application/json'}))
 const a=document.createElement('a')
 a.href=url
 a.download='gassentinel-verification-manifest.json'
 document.body.appendChild(a)
 a.click()
 a.remove()
 window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export default function Verification(){
 return <main tabIndex={-1} id="gs-content" className="gs-section gs-page gs-verification">
 <header className="studio-heading"><div><h2>Verify the evidence.</h2><p>One reproducible index of the release's recorded artifacts, transaction receipts and source fingerprints.</p></div><button type="button" className="gs-btn gs-primary" onClick={downloadManifest}>Download manifest <span aria-hidden="true">↓</span></button></header>
 <div className="verify-summary"><article><strong>{manifest.artifacts.length}</strong><span>Indexed artifact fingerprints</span></article><article><strong>{manifest.recorded.nativeExperiments}</strong><span>Recorded native results</span></article><article><strong>{manifest.recorded.regressionExecutions}</strong><span>Recorded regression executions</span></article></div>
 <section className="studio-panel"><h3>Independent reproduction</h3><p>Run these read-only or local checks against the pinned public source. No wallet keys or sponsor funds are required.</p><div className="verify-steps">
 <article><h3>1. Rebuild the local test suite</h3><pre>{'git clone https://github.com/jj199-lab/gassentinel.git\ncd gassentinel\ngit checkout '+manifest.sourceCommit+'\nsha256sum -c evidence/stress/release-checksums.txt\nforge test'}</pre><p>Requires Git, Foundry, the pinned Solidity toolchain and dependencies. A new run checks your local build, not native lifecycle behavior.</p></article>
 <article><h3>2. Inspect deployment authenticity</h3><p>The recorded creation input matched {manifest.deploymentComparisons.creationInputBytes.toLocaleString()} bytes. Reconstructed runtime matched {manifest.deploymentComparisons.runtimeBytes.toLocaleString()} bytes, including {manifest.deploymentComparisons.immutableReferences} compiler-declared immutable references.</p><div className="verify-links"><a href={explorer+'/address/'+manifest.network.contract}>Contract source</a><a href={source('evidence/stress/creation-verification.json')}>Creation record</a><a href={source('evidence/stress/runtime-verification.json')}>Runtime record</a></div></article>
 <article><h3>3. Inspect native receipts</h3><p>Five historical transactions passed 40 recorded acceptance checks. Compare the receipt with the corresponding reconciliation result, not just its transaction type.</p><div className="verify-links">{manifest.experiments.map(e=><a key={e.id} href={explorer+'/tx/'+e.transactionHash}>{e.id} receipt</a>)}</div></article>
 </div></section>
 <section className="studio-panel" style={{marginTop:24}}><h3>Artifact fingerprints</h3><p>SHA-256 digests of the pinned files. The manifest is an index, not a signature or a fresh security assessment.</p><div className="gs-table-wrap verify-table"><table><thead><tr><th>File</th><th>Kind</th><th>SHA-256</th></tr></thead><tbody>{manifest.artifacts.map(a=><tr key={a.path}><td><a href={source(a.path)}>{a.path}</a></td><td>{a.kind}</td><td className="verify-hash">{a.sha256}</td></tr>)}{manifest.experiments.map(e=><tr key={e.path}><td><a href={source(e.path)}>{e.id} result</a></td><td>Recorded native reconciliation</td><td className="verify-hash">{e.sha256}</td></tr>)}</tbody></table></div></section>
 <section className="studio-next"><div><h3>Scope and remaining limitations</h3><ul className="studio-note">{manifest.limitations.map(l=><li key={l}>{l}</li>)}</ul></div><a className="gs-btn" href="#evidence">Evidence archive</a></section>
 </main>
}
