import { createPublicClient, http } from 'viem'
import { atlantic } from './config'

export const client = createPublicClient({
  chain: atlantic,
  transport: http(import.meta.env.DEV ? '/rpc' : '/api/rpc', {
    timeout: 9000,
    retryCount: 0,
  }),
})
