import { useState } from 'react'
import { ErrorMessage } from '../common/Feedback'
import { post, useAction, useResource } from './practiceApi'

const registrationFields = [
  ['name', 'Institution name', 'text', 150, true],
  ['website', 'Official website', 'url', 400, false],
  ['official_email', 'Official institution email', 'email', 254, true],
  ['phone', 'Contact number', 'tel', 60, false],
  ['country', 'Country', 'text', 150, true],
  ['state', 'State or region', 'text', 150, false],
  ['city', 'City', 'text', 150, false],
  ['address', 'Address', 'text', 300, false],
  ['representative', 'Authorized representative', 'text', 150, true],
  ['designation', 'Representative designation', 'text', 150, true],
]

export function InstitutionRegistration({ onCreated }) {
  const [expanded, setExpanded] = useState(false)
  const action = useAction()
  return <section className="practice-panel practice-stack">
    <div className="workspace-actions">
      <button className="secondary-btn" type="button" aria-expanded={expanded} aria-controls="institution-registration"
        onClick={() => setExpanded(!expanded)}>Create institution workspace</button>
    </div>
    {expanded && <form id="institution-registration" className="practice-form" onSubmit={(event) => {
      event.preventDefault()
      const values = Object.fromEntries(new FormData(event.currentTarget))
      values.website = values.website.trim() || null
      action.run(async () => {
        const institution = await post('/college/registration', values)
        setExpanded(false)
        onCreated(institution.id)
      })
    }}>
      <p className="muted span-all">Use your verified institutional email and official website to enable DNS domain verification. Workspaces can be created before verification. Invitations are available after verification.</p>
      {action.error && <div className="span-all"><ErrorMessage message={action.error} /></div>}
      {registrationFields.map(([name, label, type, maxLength, required]) => <label className="field-label" key={name}>{label}
        <input className="field-input" name={name} type={type} maxLength={maxLength} required={required} />
      </label>)}
      <label className="field-label">Institution type<select className="field-input" name="institution_type">
        <option value="college">College</option>
        <option value="university">University</option>
        <option value="training-institute">Training institute</option>
      </select></label>
      <label className="field-label span-all">Institution description<textarea name="description" className="field-input" maxLength={1200} rows={3} /></label>
      <div className="workspace-actions span-all"><button className="primary-btn" disabled={action.busy}>Create workspace</button></div>
    </form>}
  </section>
}

export function InstitutionVerification({ institutionId, onVerified }) {
  const path = '/college/' + institutionId + '/verification'
  const verification = useResource(path)
  const action = useAction()
  const record = verification.value?.record
  return <section className="practice-panel practice-stack">
    <h3>Verify institution domain</h3>
    {verification.error && <>
      <ErrorMessage message={verification.error} />
      <button className="secondary-btn" type="button" onClick={verification.refresh}>Retry</button>
    </>}
    {action.error && <ErrorMessage message={action.error} />}
    {verification.value?.status === 'domain-verified' && <p role="status">Verified domain · {verification.value.domain}</p>}
    {verification.value?.status === 'unverified' && (record ? <>
      <p>Ask your DNS administrator to publish this TXT record, then check verification.</p>
      <dl>
        <dt>Record name</dt><dd className="institution-dns"><code>{record.name}</code></dd>
        <dt>TXT value</dt><dd className="institution-dns"><code>{record.value}</code></dd>
      </dl>
      <div className="workspace-actions"><button className="primary-btn" type="button" disabled={action.busy} onClick={() => action.run(async () => {
        const result = await post(path)
        verification.setValue(result)
        onVerified()
      })}>Check DNS record</button></div>
    </> : <p>Domain verification requires the official website and the same verified institution email on your Drishya account.</p>)}
  </section>
}
