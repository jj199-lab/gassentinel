// JSON-RPC permits omitted params for methods that take no arguments.
// Normalize only the two parameterless dashboard reads; validation of the
// complete envelope and the fixed eth_call allowlist still occurs afterward.
export function normalizeDashboardEnvelope(body) {
  if (
    body !== null &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    !Object.hasOwn(body, 'params') &&
    (body.method === 'eth_chainId' || body.method === 'eth_blockNumber')
  ) {
    return { ...body, params: [] }
  }
  return body
}
