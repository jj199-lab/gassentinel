import { useCallback, useEffect, useState } from 'react'
import { formatEther, formatGwei } from 'viem'

import {
  ShieldCheck,
  Activity,
  RefreshCw,
  ExternalLink,
  AlertTriangle,
  Lock,
  Wallet,
  CheckCircle,
} from 'lucide-react'

import {
  refreshSnapshot, initialSnapshot,
  type NetworkSnapshot,
} from './lib/inspector'

import { CONTRACTS, DEPLOYMENT } from './lib/config'

import './App.css'

function App() {
  const [snapshot, setSnapshot] =
    useState<NetworkSnapshot>(initialSnapshot)

  const [loading, setLoading] = useState(true)
  const [live, setLive] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      setSnapshot(await refreshSnapshot())
      setLive(true)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : String(err)
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    refreshSnapshot()
      .then((result) => {
        if (!cancelled) {
          setSnapshot(result)
          setLive(true)
          setError(null)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : String(err)
          )
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  const totalBudget = snapshot?.capabilities.reduce(
    (sum, cap) => sum + cap.remainingBudget,
    0n,
  ) ?? 0n

  const totalCalls = snapshot?.capabilities.reduce(
    (sum, cap) => sum + cap.remainingCalls,
    0n,
  ) ?? 0n

  return (
    <div className="console">
      <header className="topbar">
        <div className="brand">
          <ShieldCheck size={38} />
          <div>
            <h1>Network monitor</h1>
            <p>Read-only Atlantic inspection</p>
          </div>
        </div>

        <div className="network">
          <span className={error ? 'offline' : 'online'}>
            <Activity size={15} />
            {loading ? 'Refreshing' :
              error ? 'RPC unavailable' : 'Live snapshot'}
          </span>

          <button onClick={refresh} disabled={loading}>
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>
      </header>

      <section className="hero">
        <div className="eyebrow">
          NATIVE SPONSORSHIP / TRACK 01
        </div>

        <h2>Sponsor state.</h2>

        <p>
          Capability-based authorization for autonomous
          agents using Pharos native gas sponsorship.
        </p>

        <a
          href={`https://atlantic.pharosscan.xyz/address/${CONTRACTS.sentinel}`}
          target="_blank"
          rel="noreferrer"
        >
          Inspect deployed contract <ExternalLink size={14} />
        </a>
      </section>

      {error && (
        <section className="warning">
          <AlertTriangle size={22} />
          <div>
            <strong>Unable to refresh live network state</strong>
            <p>{error}</p>
            {snapshot && <p>Displayed data is historical, not current network state.</p>}
          </div>
        </section>
      )}

      <section className="snapshot-note" aria-label="Snapshot provenance"><strong>Block {snapshot.blockNumber.toString()}</strong> · {snapshot.updatedAt}<p>{loading ? "Refreshing recorded or cached state." : error ? "Last available snapshot; RPC unavailable." : "Read completed; values may change after this block."}</p></section>
      <section className="metrics" aria-label="Sponsor state" aria-busy={loading}>
        <p className="snapshot-note" role="status">{loading ? "Refreshing — displaying previous recorded data." : error ? "Historical snapshot — live RPC unavailable." : live ? "Live read completed at the block below." : "Recorded snapshot."}</p>
        <article>
          <CheckCircle />
          <span>Security tests</span>
          <strong className="green">50/50</strong>
          <small>Historical · four local test suites</small>
        </article>

        <article>
          <Lock />
          <span>Policy status</span>
          <strong>
            {!snapshot ? 'Unknown' :
              snapshot.paused ? 'Paused' : 'Enabled'}
          </strong>
          <small>Global policy · see snapshot status</small>
        </article>

        <article>
          <ShieldCheck />
          <span>Tracked entitlement</span>
          <strong>
            {snapshot ? formatEther(totalBudget) : '—'}
          </strong>
          <small>PROS · Three configured capabilities</small>
        </article>

        <article>
          <Wallet />
          <span>Locked sponsor balance</span>
          <strong>
            {snapshot ?
              formatEther(snapshot.lockedBalance) : '—'}
          </strong>
          <small>PROS · Remaining locked funding (not revenue)</small>
        </article>
      </section>

      {snapshot && (
        <>
          <section className="statusbar">
            <span>Chain {snapshot.chainId}</span>
            <span>
              {error ? 'Stale block' : loading ? 'Previous block' : 'Snapshot block'} {snapshot.blockNumber.toString()}
            </span>
            <span>
              Gas cap {formatGwei(snapshot.maxGasPrice)} gwei
            </span>
            <span>{totalCalls.toString()} tracked calls remaining</span>
            <span>Vault exit {snapshot.vaultExitPending ? 'pending' : 'not pending'}</span>
          </section>

          <div className="section-title">
            <h3>Tracked capabilities</h3>
            <span>{snapshot.capabilities.length} configured</span>
          </div>

          <section className="capabilities">
            {snapshot.capabilities.map((cap) => {
              const percent = Number(
                cap.remainingBudget * 10000n /
                cap.initialBudget
              ) / 100

              return (
                <article key={cap.name}>
                  <div className="cap-header">
                    <ShieldCheck size={22} />
                    <div>
                      <h4>{cap.name}</h4>
                      <small>Wallet {cap.wallet}</small>
                    </div>
                    <span className="tag">
                      {cap.revoked ? 'Revoked' :
                        cap.exists ? 'Configured' : 'Missing'}
                    </span>
                  </div>

                  <div className="budget">
                    {formatEther(cap.remainingBudget)} PROS
                  </div>

                  <div className="progress">
                    <div style={{
                      width: `${Math.max(0, Math.min(100, percent))}%`
                    }} />
                  </div>

                  <dl>
                    <dt>Intended scope</dt>
                    <dd>{cap.intent}</dd>
                    <dt>Remaining calls</dt>
                    <dd>{cap.remainingCalls.toString()}</dd>
                    <dt>Gas ceiling</dt>
                    <dd>{cap.maxGasLimit.toString()}</dd>
                    <dt>Maximum gas price</dt>
                    <dd>{formatGwei(cap.maxFeePerGas)} gwei</dd>
                    <dt>Calldata length</dt>
                    <dd>{cap.calldataLength} bytes</dd>
                    <dt>Intent hash</dt>
                    <dd title={cap.requiredHash}>
                      {cap.requiredHash.slice(0, 12)}...
                    </dd>
                  </dl>
                </article>
              )
            })}
          </section>

          <section className="warning">
            <AlertTriangle size={22} />
            <div>
              <strong>
                {snapshot.unauthorizedExecutionExists
                  ? 'Unexpected Wallet C capability'
                  : 'Wallet C: no EXECUTION entitlement'}
              </strong>
              <p>
                {snapshot.paused
                  ? 'Global sponsorship policy is paused.'
                  : 'Global sponsorship policy is enabled.'}
                {' '}
                {snapshot.lockedBalance === 0n
                  ? 'No sponsorship funds are locked.'
                  : 'Registry funds detected. Five recorded native experiments are available in Evidence.'}
              </p>
            </div>
          </section>
        </>
      )}

      <div className="section-title">
        <h3>Deployment evidence</h3>
        <span>Recorded Atlantic receipt</span>
      </div>

      <section className="evidence">
        <dl>
          <dt>Contract</dt>
          <dd>{CONTRACTS.sentinel}</dd>
          <dt>Deployment block</dt>
          <dd>{DEPLOYMENT.block.toString()}</dd>
          <dt>Deployment gas</dt>
          <dd>{DEPLOYMENT.gasUsed.toString()}</dd>
          <dt>Deployment fee</dt>
          <dd>{formatEther(DEPLOYMENT.feeWei)} PROS</dd>
          <dt>Owner</dt>
          <dd>{snapshot?.owner ?? 'Awaiting RPC'}</dd>
        </dl>

        <a
          href={`https://atlantic.pharosscan.xyz/tx/${DEPLOYMENT.txHash}`}
          target="_blank"
          rel="noreferrer"
        >
          View deployment receipt <ExternalLink size={14} />
        </a>
      </section>

      <footer>
        GasSentinel v0.3.0 contract · Read-only inspection
        {snapshot && ` · Snapshot: ${snapshot.updatedAt}`}
      </footer>
    </div>
  )
}

export default App
