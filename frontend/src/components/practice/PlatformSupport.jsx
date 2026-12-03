import { useState } from 'react'
import { api } from '../../services/api'
import { usePlatform } from '../../services/platform'
import { ErrorMessage } from '../common/Feedback'
import { formatDate, post, readable, useAction, useResource } from './practiceApi'

const categories = [
  ['bug', 'Report a bug'], ['feature', 'Suggest a feature'], ['usability', 'Usability'],
  ['performance', 'Performance'], ['ai', 'Nova response'], ['institution', 'Institution Workspace'],
  ['data-export', 'Request my data'], ['account-deletion', 'Request account deletion'], ['other', 'Other'],
]
const statuses = ['submitted', 'under-review', 'planned', 'in-progress', 'resolved', 'closed']

function FeedbackCard({ item, internal, saved }) {
  const action = useAction()
  function review(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    action.run(async () => {
      await api('/platform/operator/feedback/' + item.id, {
        method: 'PATCH', body: JSON.stringify({ status: fields.get('status'), notes: fields.get('notes') }),
      })
      saved()
    })
  }
  return <details className="practice-inset">
    <summary>{item.title} · {readable(item.status)}</summary>
    <p className="muted">{readable(item.category)} · {formatDate(item.created_at)}</p>
    <p className="platform-text">{item.description}</p>
    {internal && <form className="practice-stack" onSubmit={review}>
      <label className="field-label">Status<select className="field-input" name="status" defaultValue={item.status}>
        {statuses.map((status) => <option value={status} key={status}>{readable(status)}</option>)}
      </select></label>
      <label className="field-label">Internal notes<textarea className="field-input" name="notes" maxLength={1000} rows={2} defaultValue={item.notes} /></label>
      <div><button className="secondary-btn" disabled={action.busy}>Save review</button></div>
      {action.error && <ErrorMessage message={action.error} />}
    </form>}
  </details>
}

function FeedbackList({ internal }) {
  const [filter, setFilter] = useState('')
  const [cursor, setCursor] = useState(null)
  const params = new URLSearchParams()
  if (filter) params.set('status', filter)
  if (cursor) params.set('before_id', cursor)
  const feedback = useResource('/platform/' + (internal ? 'operator/' : '') + 'feedback?' + params)
  return <div className="practice-stack">
    {internal && <label className="field-label">Filter by status<select className="field-input" value={filter} onChange={(event) => {
      setFilter(event.target.value)
      setCursor(null)
    }}>
      <option value="">All statuses</option>
      {statuses.map((status) => <option value={status} key={status}>{readable(status)}</option>)}
    </select></label>}
    {feedback.error && <ErrorMessage message={feedback.error} />}
    {feedback.value?.items.length === 0 && <p className="muted">No reports to show.</p>}
    {feedback.value?.items.map((item) => <FeedbackCard key={item.id} item={item} internal={internal} saved={feedback.refresh} />)}
    <div className="workspace-actions">
      {cursor && <button className="secondary-btn" type="button" onClick={() => setCursor(null)}>Newest reports</button>}
      {feedback.value?.next_before_id && <button className="secondary-btn" type="button" onClick={() => setCursor(feedback.value.next_before_id)}>Older reports</button>}
    </div>
  </div>
}

function OperatorPanel() {
  const [section, setSection] = useState('overview')
  const overview = useResource('/platform/operator/overview')
  const audit = useResource('/platform/operator/audit')
  const counts = overview.value
  return <section className="practice-panel practice-stack">
    <h2>Platform operations</h2>
    <div className="workspace-actions">
      {['overview', 'feedback', 'audit'].map((item) => <button type="button" key={item} className="secondary-btn"
        aria-pressed={section === item} onClick={() => { setSection(item); if (item === 'audit') audit.refresh() }}>{readable(item)}</button>)}
    </div>
    {section === 'overview' && <>
      {overview.error && <ErrorMessage message={overview.error} />}
      {counts && <>
        <dl className="platform-metrics">
          {[
            ['Accounts', counts.users], ['Institutions', counts.institutions], ['Domain-verified institutions', counts.domain_verified_institutions],
            ['Written interviews', counts.completed_interviews.written ?? 0], ['Voice interviews', counts.completed_interviews.voice ?? 0],
            ['Video interviews', counts.completed_interviews.video ?? 0], ['Resume uploads', counts.resume_uploads],
            ['Resume drafts', counts.resume_drafts], ['Resume analyses', counts.analyzed_resumes],
            ['Completed assessments', counts.completed_assessments], ['New reports', counts.new_feedback],
            ['Free space on upload volume', counts.upload_volume_free_bytes === null ? 'Unavailable' : Math.round(counts.upload_volume_free_bytes / 1048576) + ' MiB'],
          ].map(([label, value]) => <div className="practice-inset" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <h3>Nova provider activity in this worker</h3>
        {counts.providers.length ? <ul>{counts.providers.map((item) => <li key={item.provider}>{item.provider} · {item.requests} requests · {item.failures} failures · {item.quota_errors} quota responses{item.cooldown ? ' · On cooldown' : ''}</li>)}</ul>
          : <p className="muted">No providers configured.</p>}
        <h3>Availability</h3>
        <p>{counts.maintenance ? 'Maintenance active' : 'Normal operation'}</p>
        <p className="muted">{Object.entries(counts.features).filter(([, enabled]) => !enabled).map(([key]) => readable(key.replaceAll('_', '-'))).join(', ') || 'All release features enabled.'}</p>
      </>}
    </>}
    {section === 'feedback' && <FeedbackList internal />}
    {section === 'audit' && <>
      {audit.error && <ErrorMessage message={audit.error} />}
      {audit.value?.items.length === 0 && <p className="muted">No operator audit events.</p>}
      <ul>{audit.value?.items.map((row) => <li key={row.id}>{formatDate(row.created_at)} · {readable(row.action)} · Record {row.object_id}</li>)}</ul>
    </>}
  </section>
}

export default function PlatformSupport() {
  const access = useResource('/platform/account')
  const platform = usePlatform()
  const action = useAction()
  const [notice, setNotice] = useState('')
  const [version, setVersion] = useState(0)

  return <>
    <section className="practice-panel practice-stack">
      <h2>Feedback and data requests</h2>
      <p className="muted">Send a report to the platform team. Leave out passwords, verification codes, and private documents.</p>
      {action.error && <ErrorMessage message={action.error} />}
      {notice && <p role="status">{notice}</p>}
      <form className="practice-form" onSubmit={(event) => {
        event.preventDefault()
        const form = event.currentTarget
        const fields = Object.fromEntries(new FormData(form))
        action.run(async () => {
          await post('/platform/feedback', fields)
          form.reset()
          setNotice('Your request was submitted for review.')
          setVersion((value) => value + 1)
        })
      }}>
        <label className="field-label">Category<select name="category" className="field-input">
          {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="field-label">Title<input className="field-input" name="title" minLength={4} maxLength={120} required /></label>
        <label className="field-label span-all">Description<textarea className="field-input" name="description" minLength={10} maxLength={2000} rows={3} required /></label>
        <div><button className="primary-btn" disabled={action.busy}>Submit request</button></div>
      </form>
      <h3>My requests</h3>
      <FeedbackList key={version} />
    </section>
    <section className="practice-panel practice-stack">
      <h2>What’s new</h2>
      {platform?.version && <p className="muted">Version {platform.version}</p>}
      <p>Nova Live adds conversational practice and local replay. Resume Builder adds editable drafts, version history and exports. This release adds a feedback inbox and platform status.</p>
      <p>Interview recordings stay in this browser. Dictation may use your browser’s speech service. Nova sends relevant submitted text to its configured AI providers.</p>
    </section>
    {access.value?.operator && <OperatorPanel />}
  </>
}
