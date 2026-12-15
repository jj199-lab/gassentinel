// Reconstruct the evidence index from the frozen published evidence.
import {readFileSync, writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('../../',import.meta.url))
const read=path=>readFileSync(resolve(root,path))
const json=path=>JSON.parse(read(path))
const sha=path=>createHash('sha256').update(read(path)).digest('hex')
const stress=json('evidence/stress/stress-summary.json')
const runtime=json('evidence/stress/runtime-verification.json')
const creation=json('evidence/stress/creation-verification.json')
const sourceChecks=read('evidence/stress/release-checksums.txt').toString().trim().split(/\r?\n/).map(line=>{
 const [hash,path]=line.trim().split(/\s+/)
 assert.equal(sha(path),hash,path)
 return {path,sha256:hash,kind:'frozen source or test'}
})
const regression=stress.campaigns.map(c=>{
 const path='evidence/stress/'+c.file
 assert.equal(sha(path),c.sha256,path)
 return {path,sha256:c.sha256,kind:'recorded regression log',testsPassed:c.testsPassed,fuzzIterations:c.fuzzIterations,invariantCalls:c.invariantCalls}
})
const experiments=['01','02','03','07','08'].map(n=>{
 const id='GS-'+n
 const path='evidence/atlantic/native/'+id+'-result.json'
 const d=json(path)
 assert.equal(d.passed,true,id)
 assert.ok(Object.values(d.checks).every(v=>v===true),id)
 return {id,path,sha256:sha(path),transactionHash:d.transactionHash,acceptanceChecks:Object.keys(d.checks).length,receiptStatus:d.receipt.status,sponsorFeeWei:String(d.reconciliation.vaultDebitWei),senderFeeWei:String(d.reconciliation.senderDebitWei)}
})
assert.equal(experiments.reduce((n,e)=>n+e.acceptanceChecks,0),40)
const manifest={
 schema:'gassentinel.verification-manifest.v1',
 scope:'Recorded, not live. No independent security audit or formal proof.',
 sourceCommit:'1432ddc3c9cd1d24afac78e7548dd1a38aeebf87',
 repository:'https://github.com/jj199-lab/gassentinel',
 network:{name:'Pharos Atlantic testnet',chainId:688689,contract:'0xef08f0f7da43FBF1D03AA6451222540ce2148925',deploymentTransaction:creation.transactionHash},
 recorded:{regressionExecutions:stress.totalTestExecutions,fuzzIterations:stress.totalFuzzIterations,invariantHandlerCalls:stress.totalInvariantCalls,invariantSequences:stress.totalInvariantRuns,unexpectedInvariantReverts:stress.totalInvariantReverts,nativeExperiments:experiments.length,nativeAcceptanceChecks:40},
 deploymentComparisons:{creationInputBytes:creation.deploymentInputBytes,creationInputSha256:creation.deploymentInputSha256,exactCreationInputMatch:creation.exactCreationInputMatch,runtimeBytes:runtime.runtimeBytes,runtimeSha256:runtime.deployedRuntimeSha256,immutableReferences:runtime.immutableReferences,exactReconstructedRuntimeMatch:runtime.exactRuntimeMatch},
 artifacts:[...sourceChecks,...regression,...['creation-verification.json','runtime-verification.json','stress-summary.json','release-checksums.txt'].map(name=>{const path='evidence/stress/'+name;return {path,sha256:sha(path),kind:'verification record'}})],
 experiments,
 limitations:['Native budget and call exhaustion, revocation and paused-policy refusal remain outstanding.','Vault lifecycle tested with a mock registry; external protocol assumptions remain.','75% branch coverage; five documented lint warnings.','Receipt links are references to recorded evidence, not fresh chain reads.']
}
const outputs=['web/public/verification-manifest.json','web/src/evidence/verification-manifest.json'].map(path=>resolve(root,path))
const serialized=JSON.stringify(manifest,null,2)+'\n'
for(const output of outputs){
 if(process.argv.includes('--check')) assert.equal(readFileSync(output,'utf8'),serialized,'Manifest differs from frozen artifacts')
 else writeFileSync(output,serialized)
}
console.log('Verified',manifest.artifacts.length,'artifact fingerprints and',manifest.experiments.length,'recorded native results.')
