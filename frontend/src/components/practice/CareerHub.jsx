import { useState } from 'react'
import { api } from '../../services/api'
import DataTable from '../common/DataTable'
import { ErrorMessage } from '../common/Feedback'
import { PracticeLayout } from './PracticeLayout'
import { formatDate, post, put, readable, useAction, useResource } from './practiceApi'

const statuses = ['saved', 'applied', 'interviewing', 'offer', 'closed']
const newApplication = { role: '', company: '', status: 'saved', notes: '', checklist: [] }

function localDate(value) {
  if (!value) return ''
  const time = new Date(value)
  return new Date(time.getTime() - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

export default function CareerHub({ navigate }) {
  const applications = useResource('/applications')
  const jobs = useResource('/job-descriptions')
  const checklist = useResource('/applications/checklist')
  const focus = useResource('/analytics/learning-focus')
  const [editing, setEditing] = useState(null)
  const [status, setStatus] = useState('')
  const [filter, setFilter] = useState('')
  const [query, setQuery] = useState('')
  const [confirmation, setConfirmation] = useState(null)
  const action = useAction()
  const draft = editing || newApplication
  const search = query.trim().toLowerCase()
  const filtered = applications.value?.filter((item) => (!filter || item.status === filter)
    && (item.role + ' ' + item.company).toLowerCase().includes(search)) || []

  function save(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const appointment = form.get('next_interview_at')
    const payload = {
      role: form.get('role'), company: form.get('company'), status: form.get('status'),
      job_description_id: Number(form.get('job_description_id')) || null,
      notes: form.get('notes'), next_interview_at: appointment ? new Date(appointment).toISOString() : null,
      checklist: form.getAll('checklist'),
    }
    action.run(async () => {
      if (draft.id) await put('/applications/' + draft.id, payload)
      else await post('/applications', payload)
      setStatus(draft.id ? 'Application updated.' : 'Application added.')
      setEditing(null)
      applications.refresh()
      formElement.reset()
    })
  }

  return (
    <PracticeLayout title="Career Hub" description="Organize job applications, interview dates, and role-specific preparation." resource={applications}>
      <div className="workspace-actions">
        <button className="secondary-btn" type="button" onClick={() => navigate('resume-builder')}>Build a resume</button>
        <button className="secondary-btn" type="button" onClick={() => navigate('resume')}>Manage resumes and job descriptions</button>
        <button className="secondary-btn" type="button" onClick={() => navigate('learning')}>Explore career paths</button>
      </div>
      {action.error && <ErrorMessage message={action.error} />}
      {jobs.error && <ErrorMessage message={jobs.error} />}
      {checklist.error && <ErrorMessage message={checklist.error} />}
      {status && <p role="status" className="status-message success">{status}</p>}
      <form id="career-application-form" key={draft.id || 'new'} className="practice-panel practice-form" onSubmit={save}>
        <h2 className="span-all">{draft.id ? 'Edit application' : 'Add application'}</h2>
        <label className="field-label">Role<input name="role" className="field-input" required maxLength={120} defaultValue={draft.role} /></label>
        <label className="field-label">Company<input name="company" className="field-input" required maxLength={120} defaultValue={draft.company} /></label>
        <label className="field-label">Status<select name="status" className="field-input" defaultValue={draft.status}>
          {statuses.map((item) => <option key={item} value={item}>{readable(item)}</option>)}
        </select></label>
        <label className="field-label">Next interview<input name="next_interview_at" className="field-input" type="datetime-local" defaultValue={localDate(draft.next_interview_at)} /></label>
        <label className="field-label">Saved job description<select name="job_description_id" className="field-input" defaultValue={draft.job_description_id || ''}>
          <option value="">None</option>
          {jobs.value?.map((item) => <option key={item.id} value={item.id}>{item.title}{item.company ? ' · ' + item.company : ''}</option>)}
        </select></label>
        <label className="field-label span-all">Notes<textarea name="notes" className="field-input" rows={3} maxLength={3000} defaultValue={draft.notes} /></label>
        <fieldset className="quiz-question span-all">
          <legend>Preparation checklist</legend>
          {checklist.value?.map((item) => <label key={item}><input type="checkbox" name="checklist" value={item} defaultChecked={draft.checklist.includes(item)} />{item}</label>)}
        </fieldset>
        <div className="workspace-actions span-all">
          <button className="primary-btn" disabled={action.busy || !checklist.value}>{draft.id ? 'Save changes' : 'Add application'}</button>
          {draft.id && <button type="button" className="secondary-btn" onClick={() => setEditing(null)}>Cancel editing</button>}
        </div>
      </form>
      <section className="practice-panel practice-stack">
        <h2>Applications</h2>
        {applications.value?.length === 0 && <p className="muted">Add your first application to start tracking preparation.</p>}
        {!!applications.value?.length && <>
          <div className="table-toolbar">
            <label className="field-label">Search applications<input className="field-input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Role or company" /></label>
            <label className="field-label">Filter by status<select className="field-input" value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="">All statuses</option>{statuses.map((item) => <option key={item} value={item}>{readable(item)}</option>)}
            </select></label>
          </div>
          {filtered.length ? <DataTable key={filter + query} label="Job applications" headings={['Role and company', 'Status', 'Next interview', 'Preparation', 'Actions']}>
            {filtered.map((item) => <tr key={item.id}>
              <td><strong>{item.role}</strong><small>{item.company}</small></td>
              <td><span className={'badge ' + ({ offer: 'success', interviewing: 'info', applied: 'info' }[item.status] || '')}>{readable(item.status)}</span></td>
              <td>{item.next_interview_at ? formatDate(item.next_interview_at) : '—'}</td>
              <td>{item.checklist.length} complete</td>
              <td><div className="workspace-actions">
                <button type="button" className="text-btn" disabled={action.busy} onClick={() => {
                  setEditing(item)
                  requestAnimationFrame(() => document.querySelector('#career-application-form input')?.focus())
                }}>Edit</button>
                <button type="button" className="text-btn" disabled={action.busy} onClick={() => setConfirmation(item)}>Remove</button>
              </div></td>
            </tr>)}
          </DataTable> : <p className="muted" role="status">No applications match those filters.</p>}
        </>}
        {confirmation && <div className="practice-inset" role="group" aria-label="Confirm removal">
          <p>Remove your application for {confirmation.role} at {confirmation.company}?</p>
          <div className="workspace-actions">
            <button type="button" className="secondary-btn" disabled={action.busy} onClick={() => setConfirmation(null)}>Keep application</button>
            <button type="button" className="primary-btn" disabled={action.busy} onClick={() => action.run(async () => {
              await api('/applications/' + confirmation.id, { method: 'DELETE' })
              if (editing?.id === confirmation.id) setEditing(null)
              setConfirmation(null)
              setStatus('Application removed.')
              applications.refresh()
            })}>Confirm removal</button>
          </div>
        </div>}
      </section>
      <section className="practice-panel practice-stack">
        <h2>Career guidance</h2>
        {focus.error && <ErrorMessage message={focus.error} />}
        {focus.value && <>
          {focus.value.target ? <p>Suggested preparation for {focus.value.target}.</p> : <p className="muted">Match a resume to a job description to get role-specific guidance.</p>}
          {focus.value.resume_gaps.length > 0 && <p><strong>Skills to document</strong> · {focus.value.resume_gaps.join(', ')}</p>}
          {focus.value.portfolio_projects?.map((item, index) => <p key={'project-' + index}>{item}</p>)}
          {focus.value.resume_improvements?.map((item, index) => <p key={'resume-' + index}>{item}</p>)}
          {focus.value.interview_suggestions.map((item, index) => <p key={'interview-' + index}>{item}</p>)}
        </>}
      </section>
    </PracticeLayout>
  )
}
