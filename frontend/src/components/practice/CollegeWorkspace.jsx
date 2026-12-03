import { useState } from 'react'
import { api } from '../../services/api'
import DataTable from '../common/DataTable'
import { ErrorMessage } from '../common/Feedback'
import { PracticeLayout } from './PracticeLayout'
import InstitutionAcademics from './InstitutionAcademics'
import { usePlatform } from '../../services/platform'
import { InstitutionRegistration, InstitutionVerification } from './InstitutionRegistration'
import { formatDate, post, readable, useAction, useResource } from './practiceApi'

const roleNames = { admin: 'Institution administrator', coordinator: 'Placement coordinator', mentor: 'Faculty or mentor', student: 'Student' }

function nullable(form, key) {
  return String(form.get(key) || '').trim() || null
}

function GroupFields() {
  return <>
    <label className="field-label">Department<input name="department" className="field-input" maxLength={60} /></label>
    <label className="field-label">Batch<input name="batch" className="field-input" maxLength={60} /></label>
  </>
}

function Institution({ institution, startAssignment, refreshInstitutions }) {
  const workspace = useResource('/college/' + institution.id)
  const action = useAction()
  const [kind, setKind] = useState('assessment')
  const [status, setStatus] = useState('')
  const data = workspace.value
  const path = '/college/' + institution.id
  const unverified = institution.trust_status === 'unverified'

  function send(event, suffix, getPayload, message) {
    event.preventDefault()
    const form = event.currentTarget
    const payload = getPayload(new FormData(form))
    action.run(async () => {
      await post(path + suffix, payload)
      form.reset()
      setStatus(message)
      workspace.refresh()
    })
  }

  return (
    <div className="practice-stack">
      {workspace.error && <ErrorMessage message={workspace.error} />}
      {action.error && <ErrorMessage message={action.error} />}
      {status && <p role="status" className="status-message success">{status}</p>}
      {!data && !workspace.error && <p role="status">Loading institution…</p>}
      {unverified && institution.role === 'admin' && <InstitutionVerification institutionId={institution.id} onVerified={() => {
        refreshInstitutions()
        workspace.refresh()
      }} />}
      {data && <>
        <section className="practice-panel practice-stack">
          <div className="practice-row"><h2>{data.name}</h2><span className="badge info">{roleNames[data.role]}</span></div>
          {institution.trust_status === 'domain-verified' && <p className="muted">Domain verified</p>}
          {unverified && <p className="muted">Unverified institution</p>}
          {data.department && <p>Department · {data.department}</p>}
          {data.batch && <p>Batch · {data.batch}</p>}
          <nav className="section-shortcuts" aria-label="Institution sections">
            <a href="#college-assignments">Assignments</a>
            {data.role === 'admin' && <a href="#college-academics">Academic groups</a>}
            {data.role === 'admin' && !unverified && <a href="#college-invitations">Manage invitations</a>}
            {data.role === 'coordinator' && <a href="#college-publish">Publish an assignment</a>}
            {['admin','coordinator'].includes(data.role) && <a href="#college-announce">Post an announcement</a>}
          </nav>
          <h3>Announcements</h3>
          {data.announcements.length === 0 && <p className="muted">No announcements yet.</p>}
          {data.announcements.map((item) => <article className="practice-inset" key={item.id}>
            <div className="practice-row"><h4>{item.title}</h4><span>{formatDate(item.created_at)}</span></div><p>{item.message}</p>
          </article>)}
        </section>
        {data.role === 'admin' && <InstitutionAcademics institutionId={institution.id} />}
        <section className="practice-panel practice-stack institution-assignments" id="college-assignments">
          <h2>Preparation assignments</h2>
          {data.assignments.length === 0 && <p className="muted">No assignments for your workspace yet.</p>}
          {data.assignments.map((item) => <article className="practice-inset practice-stack" key={item.id}>
            <div className="practice-row"><h3>{item.title}</h3><span className="badge">{readable(item.kind)}</span></div>
            <p>{item.instructions}</p>
            {item.topic && <p>Topic · {readable(item.topic)}</p>}
            {item.department && <p>Department · {item.department}</p>}
            {item.batch && <p>Batch · {item.batch}</p>}
            {item.due_at && <p>Due {formatDate(item.due_at)}</p>}
            {data.role === 'student' && (item.completed_at
              ? <p className="badge success">Completed {formatDate(item.completed_at)}</p>
              : <div className="workspace-actions">
                  <button type="button" className="primary-btn" onClick={() => startAssignment(item)}>Open {item.kind} practice</button>
                  <button type="button" className="secondary-btn" disabled={action.busy} onClick={() => action.run(async () => {
                    await post(path + '/assignments/' + item.id + '/complete')
                    workspace.refresh()
                  })}>Verify completion</button>
                </div>)}
            {data.role !== 'student' && (item.report
              ? <div><p>{item.report.completed} of {item.report.eligible} eligible students complete</p>
                  <progress aria-label={'Completion for ' + item.title} max={item.report.eligible} value={item.report.completed} /></div>
              : <p className="muted">Completion totals appear for groups of at least three students.</p>)}
          </article>)}
        </section>
        {data.role === 'admin' && !unverified && <section id="college-invitations" className="practice-panel practice-stack">
          <h2>Institution invitations</h2>
          <p>Invite a student or staff member using the email on their Drishya account. Invitations appear in their College Workspace.</p>
          <form className="practice-form" onSubmit={(event) => send(event, '/invitations', (form) => ({
            email: form.get('email'), role: form.get('role'), department: nullable(form, 'department'), batch: nullable(form, 'batch'),
          }), 'Invitation created.')}>
            <label className="field-label">Email<input type="email" name="email" className="field-input" required maxLength={320} /></label>
            <label className="field-label">Role<select name="role" className="field-input">
              <option value="student">Student</option><option value="coordinator">Placement coordinator</option><option value="mentor">Faculty or mentor</option>
            </select></label>
            <GroupFields />
            <button className="primary-btn" disabled={action.busy}>Create invitation</button>
          </form>
          {data.invitations.length > 0 && <DataTable label="Pending institution invitations" headings={['Email', 'Role', 'Expires', 'Actions']}>
            {data.invitations.map((item) => <tr key={item.id}>
              <td>{item.email}</td><td>{roleNames[item.role]}</td><td>{formatDate(item.expires_at)}</td>
              <td><button className="text-btn" type="button" disabled={action.busy} onClick={() => action.run(async () => {
                await api(path + '/invitations/' + item.id, { method: 'DELETE' })
                workspace.refresh()
              })}>Revoke invitation</button></td>
            </tr>)}
          </DataTable>}
        </section>}
        {data.role === 'coordinator' && <form id="college-publish" className="practice-panel practice-form" onSubmit={(event) => send(event, '/assignments', (form) => ({
          title: form.get('title'), instructions: form.get('instructions'), kind, topic: nullable(form, 'topic'),
          department: nullable(form, 'department'), batch: nullable(form, 'batch'),
          due_at: form.get('due_at') ? new Date(form.get('due_at')).toISOString() : null,
        }), 'Assignment published.')}>
          <h2 className="span-all">Publish preparation assignment</h2>
          <label className="field-label">Title<input className="field-input" name="title" minLength={3} maxLength={150} required /></label>
          <label className="field-label">Practice type<select className="field-input" value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="assessment">Assessment</option><option value="interview">Interview</option>
          </select></label>
          <label className="field-label">Topic
            {kind === 'assessment'
              ? <select name="topic" className="field-input"><option value="">Any topic</option>
                  {['technical', 'aptitude', 'logical-reasoning', 'programming-fundamentals'].map((item) => <option key={item} value={item}>{readable(item)}</option>)}</select>
              : <input name="topic" className="field-input" maxLength={100} placeholder="Optional interview subject" />}
          </label>
          <label className="field-label">Due date<input type="datetime-local" name="due_at" className="field-input" /></label>
          <GroupFields />
          <label className="field-label span-all">Instructions<textarea name="instructions" className="field-input" minLength={3} maxLength={2000} rows={3} required /></label>
          <button className="primary-btn" disabled={action.busy}>Publish assignment</button>
        </form>}
        {['admin', 'coordinator'].includes(data.role) && <form id="college-announce" className="practice-panel practice-form" onSubmit={(event) => send(event, '/announcements', (form) => ({
          title: form.get('title'), message: form.get('message'),
        }), 'Announcement published.')}>
          <h2 className="span-all">Publish announcement</h2>
          <label className="field-label span-all">Title<input name="title" className="field-input" minLength={3} maxLength={150} required /></label>
          <label className="field-label span-all">Message<textarea name="message" className="field-input" minLength={3} maxLength={2000} rows={3} required /></label>
          <button className="primary-btn" disabled={action.busy}>Publish announcement</button>
        </form>}
      </>}
    </div>
  )
}

export default function CollegeWorkspace({ startAssignment }) {
  const colleges = useResource('/college')
  const platform = usePlatform()
  const action = useAction()
  const [selected, setSelected] = useState('')
  const institution = colleges.value?.institutions.find((item) => item.id === selected) || colleges.value?.institutions[0]

  return (
    <PracticeLayout title="College Workspace" description="Find institution announcements and placement preparation assignments." resource={colleges}>
      {action.error && <ErrorMessage message={action.error} />}
      {colleges.value?.invitations.length > 0 && <section className="practice-panel practice-stack">
        <h2>Invitations</h2>
        {colleges.value.invitations.map((item) => <div className="practice-row" key={item.id}>
          <span>{item.institution} · {roleNames[item.role]}</span>
          <button type="button" className="primary-btn" disabled={action.busy} onClick={() => action.run(async () => {
            const result = await post('/college/invitations/' + item.id + '/accept')
            setSelected(result.institution_id)
            colleges.refresh()
          })}>Accept invitation</button>
        </div>)}
      </section>}
      {colleges.value && platform?.features.institution_registration !== false && <InstitutionRegistration onCreated={(id) => { setSelected(id); colleges.refresh() }} />}
      {colleges.value && !institution && <section className="practice-panel">
        <h2>Your institution workspace</h2><p className="muted">An institution admin can invite you using the email on your Drishya account.</p>
      </section>}
      {institution && <>
        {colleges.value.institutions.length > 1 && <label className="field-label">Institution
          <select className="field-input" value={institution.id} onChange={(event) => setSelected(Number(event.target.value))}>
            {colleges.value.institutions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>}
        <Institution key={institution.id} institution={institution} startAssignment={startAssignment} refreshInstitutions={colleges.refresh} />
      </>}
    </PracticeLayout>
  )
}
