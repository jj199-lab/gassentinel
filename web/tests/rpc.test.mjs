import test from 'node:test'
import assert from 'node:assert/strict'
import { permitted } from '../api/rpc.js'
const req=(method,params=[])=>({jsonrpc:'2.0',id:1,method,params})
const target='0xef08f0f7da43fbf1d03aa6451222540ce2148925'
test('allows chain and block reads',()=>{assert.equal(permitted(req('eth_chainId')),true);assert.equal(permitted(req('eth_blockNumber')),true)})
test('allows a fixed dashboard getter',()=>assert.equal(permitted(req('eth_call',[{to:target,data:'0x5c975abb'},'0x20e90ad'])),true))
test('rejects write, arbitrary target, invalid input and batches',()=>{for(const v of [req('eth_sendRawTransaction'),req('eth_call',[{to:'0x'+'1'.repeat(40),data:'0x5c975abb'},'0x20e90ad']),req('eth_call',[{to:target,data:'0x5c975abb',value:'0x1'},'0x20e90ad']),req('eth_call',[{to:target,data:'0x12345678'},'latest']),[req('eth_chainId')]])assert.equal(permitted(v),false)})
