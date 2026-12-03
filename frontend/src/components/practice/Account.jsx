import { useState } from 'react'
import { api } from '../../services/api'
import { ErrorMessage } from '../common/Feedback'
import PlatformSupport from './PlatformSupport'
import { PracticeLayout } from './PracticeLayout'
import { useAction, useResource } from './practiceApi'

export default function Account({ theme, setTheme, logout }) {
  const account = useResource('/users/me')
  const action = useAction()
  const [notice, setNotice] = useState('')

  return (
    <PracticeLayout title="Account settings" description="Update your profile, manage your appearance, or end this session." resource={account}>
      {action.error && <ErrorMessage message={action.error} />}
      {notice && <p role="status" className="status-message success">{notice}</p>}
      {account.value && (
        <form className="practice-panel practice-stack" onSubmit={(event) => {
          event.preventDefault()
          const name = new FormData(event.currentTarget).get('name')
          action.run(async () => {
            const result = await api('/users/me', { method: 'PATCH', body: JSON.stringify({ name }) })
            account.setValue(result)
            setNotice('Profile updated.')
          })
        }}>
          <h2>Profile</h2>
          <label className="field-label">Name<input name="name" autoComplete="name" className="field-input" defaultValue={account.value.name} minLength={2} maxLength={100} required /></label>
          <p><strong>Verified email</strong> · {account.value.email}</p>
          <div><button className="primary-btn" disabled={action.busy}>Save profile</button></div>
        </form>
      )}
      <section className="practice-panel practice-stack">
        <h2>Appearance</h2>
        <label className="field-label">Theme<select className="field-input" value={theme} onChange={(event) => setTheme(event.target.value)}>
          <option value="system">Follow system</option><option value="light">Light</option><option value="dark">Dark</option>
        </select></label>
      </section>
      <section className="practice-panel practice-stack">
        <h2>Security</h2>
        <div><button type="button" className="secondary-btn" onClick={() => action.run(logout)} disabled={action.busy}>Sign out</button></div>
      </section>
      {account.value && <PlatformSupport />}
    </PracticeLayout>
  )
}
