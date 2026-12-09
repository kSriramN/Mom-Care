import { useState } from 'react'
import { version } from '../../package.json'

declare const __SEVASETU_BUILD_ID__: string

type UpdateState =
  | { status: 'idle' | 'checking' | 'current' | 'failed' }
  | { status: 'available'; version: string }

export function UpdatePanel() {
  const [state, setState] = useState<UpdateState>({ status: 'idle' })

  async function check() {
    setState({ status: 'checking' })
    try {
      const url = new URL('/version.json', window.location.origin)
      url.searchParams.set('check', String(Date.now()))
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(12000) })
      if (!response.ok) throw new Error('Release information unavailable')
      const latest: unknown = await response.json()
      if (typeof latest !== 'object' || latest === null ||
        !('version' in latest) || typeof latest.version !== 'string' ||
        !('buildId' in latest) || typeof latest.buildId !== 'string' || !latest.buildId) {
        throw new Error('Invalid release information')
      }
      setState(latest.buildId === __SEVASETU_BUILD_ID__
        ? { status: 'current' }
        : { status: 'available', version: latest.version })
    } catch {
      setState({ status: 'failed' })
    }
  }

  function openUpdate() {
    const url = new URL(window.location.href)
    url.searchParams.set('app-update', String(Date.now()))
    window.location.replace(url)
  }

  return <section className="card">
    <h2>App version</h2>
    <p>SevaSetu v{version}</p>
    <div className="tabs">
      <button type="button" className="secondary" disabled={state.status === 'checking'} onClick={() => void check()}>
        {state.status === 'checking' ? 'Checking…' : 'Check for updates'}
      </button>
      {state.status === 'available' && <button type="button" className="primary" onClick={openUpdate}>Reload to update</button>}
    </div>
    {state.status === 'current' && <p role="status">You’re already on the latest published build.</p>}
    {state.status === 'available' && <p role="status">A new build is available (v{state.version}). Save any open changes before reloading.</p>}
    {state.status === 'failed' && <p className="error" role="alert">Couldn’t check for updates. Check your connection and try again.</p>}
  </section>
}
