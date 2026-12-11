import { createPublicClient, http } from 'viem'
import { atlantic } from './config'

export const client = createPublicClient({
  chain: atlantic,
  transport: http('/rpc', {
    timeout: 15000,
    retryCount: 1,
  }),
})
