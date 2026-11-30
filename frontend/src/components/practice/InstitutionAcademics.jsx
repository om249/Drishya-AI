import { useState } from 'react'
import { ErrorMessage } from '../common/Feedback'
import { post, put, useAction, useResource } from './practiceApi'

const kinds = {
  department: ['Department', []],
  program: ['Program', ['department']],
  course: ['Course', ['department', 'program']],
  year: ['Academic year', []],
  semester: ['Semester', ['year', 'program', 'course']],
  batch: ['Batch', ['year', 'program', 'course']],
  division: ['Division', ['semester', 'batch', 'cohort']],
  cohort: ['Training cohort', ['year', 'program', 'course']],
}

export default function InstitutionAcademics({ institutionId }) {
  const path = '/college/' + institutionId + '/academic-groups'
  const resource = useResource(path)
  const action = useAction()
  const [kind, setKind] = useState('department')
  const [editing, setEditing] = useState(null)
  const [status, setStatus] = useState('')
  const groups = resource.value || []
  const groupNames = new Map(groups.map((group) => [group.id, group.name]))
  const allowedParents = groups.filter((group) => !group.archived_at && kinds[kind][1].includes(group.kind))

  function persist(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const fields = { name: values.get('name'), graduation_year: Number(values.get('graduation_year')) || null }
    action.run(async () => {
      if (editing) await put(path + '/' + editing.id, { ...fields, archived: Boolean(editing.archived_at) })
      else await post(path, { ...fields, kind, parent_id: Number(values.get('parent_id')) || null })
      setStatus(editing ? 'Academic group updated.' : 'Academic group added.')
      setEditing(null)
      form.reset()
      resource.refresh()
    })
  }

  return <section className="practice-panel practice-stack" id="college-academics">
    <h2>Academic groups</h2>
    {resource.error && <ErrorMessage message={resource.error} />}
    {action.error && <ErrorMessage message={action.error} />}
    {status && <p role="status" className="status-message success">{status}</p>}
    <form key={editing?.id || 'create'} className="practice-form" onSubmit={persist}>
      <h3 className="span-all">{editing ? 'Edit academic group' : 'Add academic group'}</h3>
      {!editing && <label className="field-label">Group type<select className="field-input" value={kind} onChange={(event) => setKind(event.target.value)}>
        {Object.entries(kinds).map(([id, [label]]) => <option key={id} value={id}>{label}</option>)}
      </select></label>}
      <label className="field-label">Group name<input name="name" className="field-input" maxLength={120} required defaultValue={editing?.name} /></label>
      {allowedParents.length > 0 && !editing && <label className="field-label">Parent group<select className="field-input" name="parent_id" key={kind}>
        <option value="">None</option>
        {allowedParents.map((group) => <option key={group.id} value={group.id}>{kinds[group.kind][0]} · {group.name}</option>)}
      </select></label>}
      <label className="field-label">Graduation year (optional)<input className="field-input" name="graduation_year" type="number"
        min={1900} max={2200} defaultValue={editing?.graduation_year ?? ''} /></label>
      <div className="workspace-actions span-all">
        <button className="primary-btn" disabled={action.busy}>{editing ? 'Save changes' : 'Add group'}</button>
        {editing && <button className="secondary-btn" type="button" onClick={() => setEditing(null)}>Cancel</button>}
      </div>
    </form>
    {resource.value && groups.length === 0 && <p className="muted">No academic groups yet.</p>}
    {groups.map((group) => <article className="practice-inset practice-row" key={group.id}>
      <div>
        <h3>{group.name}</h3>
        <p className="muted">{[kinds[group.kind][0], groupNames.get(group.parent_id),
          group.graduation_year, group.archived_at && 'Archived'].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="workspace-actions">
        <button className="secondary-btn" type="button" onClick={() => setEditing(group)}>Edit {group.name}</button>
        <button className="secondary-btn" type="button" disabled={action.busy} onClick={() => action.run(async () => {
          await put(path + '/' + group.id, {
            name: group.name, graduation_year: group.graduation_year, archived: !group.archived_at,
          })
          setEditing(null)
          setStatus(group.archived_at ? 'Academic group restored.' : 'Academic group archived.')
          resource.refresh()
        })}>{group.archived_at ? 'Restore' : 'Archive'} {group.name}</button>
      </div>
    </article>)}
  </section>
}
