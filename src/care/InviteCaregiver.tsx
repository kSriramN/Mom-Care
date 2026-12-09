import { useState } from 'react'
import { inviteLink } from '../access/invitationUrl'
import type { CareStore, Patient } from './care'
import { EditForm, field, useOperation } from './forms'

export function InviteCaregiver({ patient, store }: { patient: Patient; store: CareStore }) {
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const copy = useOperation()
  return <details>
    <summary>Invite by email</summary>
    <EditForm label="Create invitation link" save={async values => {
      const token = await store.createInvitation(patient.id, field(values, 'invite-email'),
        field(values, 'invite-role') === 'viewer' ? 'viewer' : 'caregiver', values.has('invite-finance'))
      setLink(inviteLink(window.location.origin, token))
      setCopied(false)
    }}>
      <label>Caregiver email<input type="email" name="invite-email" maxLength={254} required /></label>
      <label>Invitation role<select name="invite-role" defaultValue="caregiver">
        <option value="caregiver">Caregiver</option>
        <option value="viewer">Viewer</option>
      </select></label>
      <label className="check"><input type="checkbox" name="invite-finance" /> Include expense access</label>
    </EditForm>
    {link && <>
      <p>Send this one-time link to the caregiver. It expires in 48 hours.</p>
      <label>Invitation link<input value={link} readOnly onFocus={event => event.target.select()} /></label>
      <button className="secondary" onClick={() => void copy.run(async () => {
        await navigator.clipboard.writeText(link)
        setCopied(true)
      })} disabled={copy.busy}>Copy invitation link</button>
      {copied && <p role="status">Link copied.</p>}
      {copy.error && <p role="alert" className="error">Select and copy the link manually.</p>}
    </>}
  </details>
}
