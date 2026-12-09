import type { CareStore } from '../care/care'
import { useOperation } from '../care/forms'

export function AcceptCaregiverInvitation({ email, token, store, accepted, dismiss }: {
  email: string
  token: string
  store: CareStore
  accepted: () => void
  dismiss: () => void
}) {
  const operation = useOperation()
  return <section className="card">
    <h2>Caregiver invitation</h2>
    <p>Accept this invitation as {email}.</p>
    <div className="tabs">
      <button className="primary" disabled={operation.busy} onClick={() => void operation.run(async () => {
        await store.acceptInvitation(token)
        accepted()
      })}>{operation.busy ? 'Accepting…' : 'Accept invitation'}</button>
      <button className="secondary" disabled={operation.busy} onClick={dismiss}>Dismiss</button>
    </div>
    {operation.error && <p className="error" role="alert">{operation.error}</p>}
  </section>
}
