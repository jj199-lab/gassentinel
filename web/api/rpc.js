// Public read-only bridge for the fixed GasSentinel dashboard. No signing or broadcast.
import { encodeFunctionData, keccak256, toHex, parseAbi } from 'viem'
import { normalizeDashboardEnvelope } from '../lib/rpc-envelope.mjs'
const sentinel='0xef08f0f7da43fbf1d03aa6451222540ce2148925'
const registry='0x6971878d08a820dcd2ac83a879752788ade4f6c5'
const A='0x7772402c42ea1c02153190a4d448de031056dcd1', B='0xe20ff81c325fe41b3bf2bfa5c0daf2235a436738', C='0xa03edd838df9a03969f7ce31fdbf1431fbaaF8ae'.toLowerCase()
const abi=parseAbi(['function owner() view returns (address)','function registry() view returns (address)','function paused() view returns (bool)','function lockedBalance() view returns (uint256)','function expectedChainId() view returns (uint256)','function vaultExitPending() view returns (bool)','function getCapability(address,bytes32) view','function requiredCalldataHash(address,bytes32) view returns (bytes32)','function maxGasPriceOf(address) view returns (uint256)'])
const allowed=new Set()
function allow(target,functionName,args=[]){allowed.add(target+':'+encodeFunctionData({abi,functionName,args}).toLowerCase())}
for(const name of ['owner','registry','paused','lockedBalance','expectedChainId','vaultExitPending'])allow(sentinel,name)
allow(registry,'maxGasPriceOf',[sentinel])
for(const [wallet,cap] of [[A,'EXECUTION'],[A,'MAINTENANCE'],[B,'STANDARD'],[C,'EXECUTION']]){
 const id=keccak256(toHex(cap));allow(sentinel,'getCapability',[wallet,id]);if(wallet!==C)allow(sentinel,'requiredCalldataHash',[wallet,id])
}
export function permitted(body){
 if(!body||Array.isArray(body)||body.jsonrpc!=='2.0'||!(typeof body.id==='number'||typeof body.id==='string')||!Array.isArray(body.params))return false
 if(['eth_chainId','eth_blockNumber'].includes(body.method))return body.params.length===0
 if(body.method!=='eth_call'||body.params.length!==2)return false
 const [call,block]=body.params
 return !!call && typeof call.to==='string' && typeof call.data==='string' && Object.keys(call).every(k=>k==='to'||k==='data') && typeof block==='string' && /^0x[0-9a-f]{1,12}$/i.test(block) && allowed.has(call.to.toLowerCase()+':'+call.data.toLowerCase())
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 if(req.method!=='POST')return res.status(405).json({error:'POST required'})
 let body=req.body
 try {if(typeof body==='string')body=JSON.parse(body)}catch{return res.status(400).json({error:'Invalid JSON'})}
 body=normalizeDashboardEnvelope(body)
 if(!permitted(body))return res.status(403).json({jsonrpc:'2.0',id:body?.id??null,error:{code:-32601,message:'Request outside dashboard scope'}})
 try{
  const upstream=await fetch('https://atlantic.dplabs-internal.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:body.id,method:body.method,params:body.params}),signal:AbortSignal.timeout(6500)})
  if(!upstream.ok)throw new Error('RPC unavailable')
  return res.status(200).json(await upstream.json())
 }catch{return res.status(502).json({jsonrpc:'2.0',id:body.id,error:{code:-32000,message:'Atlantic RPC unavailable'}})}
}
