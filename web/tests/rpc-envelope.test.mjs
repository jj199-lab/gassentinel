import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeDashboardEnvelope } from '../lib/rpc-envelope.mjs'

test('normalizes omitted params for the two parameterless dashboard reads', () => {
  for (const method of ['eth_chainId', 'eth_blockNumber']) {
    const body = { jsonrpc: '2.0', id: 1, method }
    assert.deepEqual(normalizeDashboardEnvelope(body), { ...body, params: [] })
    assert.equal(Object.hasOwn(body, 'params'), false)
  }
})

test('does not repair explicit invalid params or nonempty argument lists', () => {
  for (const params of [null, {}, 'invalid', [1], []]) {
    const body = { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params }
    assert.equal(normalizeDashboardEnvelope(body), body)
  }
})

test('does not normalize other methods, batches, or malformed input', () => {
  for (const body of [
    { jsonrpc: '2.0', id: 1, method: 'eth_call' },
    { jsonrpc: '2.0', id: 1, method: 'eth_sendRawTransaction' },
    [{ jsonrpc: '2.0', id: 1, method: 'eth_chainId' }],
    null, 'invalid', 1,
  ]) assert.equal(normalizeDashboardEnvelope(body), body)
})
