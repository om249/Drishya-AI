import { useEffect, useRef, useState } from 'react'
import { api, API_BASE_URL } from '../../services/api'
import { ErrorMessage } from '../common/Feedback'
import { PracticeLayout } from '../practice/PracticeLayout'
import { formatDate, post, put, useAction, useResource } from '../practice/practiceApi'
import ResumeBuilderPreview from './ResumeBuilderPreview'
import { usePlatform } from '../../services/platform'
import { printResume } from './resumeBuilderDocument'
import ResumeContentEditor from './ResumeContentEditor'
import './ResumeBuilder.css'

const base = '/resume-builder'
const modes = [
  ['standard', 'Standard builder'], ['job', 'JD-based builder'],
  ['import', 'Improve existing resume'], ['library', 'My resumes'],
]

async function downloadDocx(id, versionId) {
  const response = await fetch(API_BASE_URL + base + '/' + id + '/docx' + (versionId ? '?version_id=' + versionId : ''), {
    headers: { Authorization: 'Bearer ' + localStorage.getItem('drishya_token') },
  })
  if (response.status === 401) window.dispatchEvent(new Event('drishya:session-expired'))
  if (!response.ok) throw new Error('Could not download the Word document.')
  return response.blob()
}

function resumeFileName(title) {
  return Array.from(title, (character) => character < ' ' || '<>:"/\\|?*'.includes(character) ? '_' : character).join('') + '.docx'
}

function saveFile(blob, filename) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function CreationForm({ mode, open }) {
  const action = useAction()
  const jobs = useResource('/job-descriptions')
  const uploads = useResource('/resumes')
  const [source, setSource] = useState('')
  const [imported, setImported] = useState(null)
  const [reviewed, setReviewed] = useState(false)
  const [description, setDescription] = useState('')

  function loadImport(form) {
    setImported(null)
    setReviewed(false)
    action.run(async () => {
      const data = new FormData(form)
      if (source) setImported((await api(base + '/import/' + source)).content)
      else {
        const file = data.get('file')
        if (!file?.size) throw new Error('Choose a resume file first.')
        const body = new FormData()
        body.append('file', file)
        setImported((await api(base + '/import', { method: 'POST', body })).content)
      }
    })
  }

  function create(form) {
    const fields = new FormData(form)
    const selectedJob = Number(fields.get('job_id'))
    const payload = { title: fields.get('title'), seed_profile: fields.has('seed') }
    if (mode === 'job') {
      if (selectedJob) payload.job_id = selectedJob
      else payload.job = { title: fields.get('role'), company: fields.get('company'), description: fields.get('description') }
    }
    if (mode === 'import') payload.content = imported
    action.run(async () => open(await post(base, payload)))
  }

  return <form className="practice-panel practice-form" onSubmit={(event) => {
    event.preventDefault()
    create(event.currentTarget)
  }}>
    <h2 className="span-all">{modes.find(([id]) => id === mode)[1]}</h2>
    {action.error && <div className="span-all"><ErrorMessage message={action.error} /></div>}
    <label className="field-label span-all">Resume name<input name="title" className="field-input" maxLength={120} required /></label>
    {mode !== 'import' && <label className="builder-checkbox span-all"><input type="checkbox" name="seed" />Start with my account name and email</label>}
    {mode === 'job' && <>
      <label className="field-label span-all">Target source<select className="field-input" name="job_id" value={source} onChange={(event) => setSource(event.target.value)}>
        <option value="">Enter a job description</option>
        {jobs.value?.map((job) => <option key={job.id} value={job.id}>{job.title}{job.company && ' · ' + job.company}</option>)}
      </select></label>
      {jobs.error && <p className="muted span-all">Saved job descriptions are temporarily unavailable.</p>}
      {!source && <>
        <label className="field-label">Target role<input name="role" className="field-input" maxLength={240} /></label>
        <label className="field-label">Company<input name="company" className="field-input" maxLength={240} /></label>
        <label className="field-label">Import job description (optional)<input className="field-input" type="file" name="job_document" accept=".pdf,.docx,.txt" /></label>
        <div className="workspace-actions"><button className="secondary-btn" type="button" disabled={action.busy} onClick={(event) => {
          const file = new FormData(event.currentTarget.form).get('job_document')
          action.run(async () => {
            if (!file?.size) throw new Error('Choose a job description file first.')
            const body = new FormData()
            body.append('file', file)
            const result = await api(base + '/job-document', { method: 'POST', body })
            setDescription(result.description)
          })
        }}>Extract job description</button></div>
        <label className="field-label span-all">Job description<textarea name="description" className="field-input" minLength={30} maxLength={30000} rows={6} required
          value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      </>}
    </>}
    {mode === 'import' && <>
      <label className="field-label">Import source<select className="field-input" value={source} onChange={(event) => {
        setSource(event.target.value)
        setImported(null)
        setReviewed(false)
      }}>
        <option value="">Upload a file</option>
        {uploads.value?.map((item) => <option key={item.id} value={item.id}>{item.filename}</option>)}
      </select></label>
      {uploads.error && <p className="muted">Resume Analyzer files are temporarily unavailable.</p>}
      {!source && <label className="field-label">PDF, DOCX, or UTF-8 text (up to 5 MB)
        <input className="field-input" type="file" name="file" accept=".pdf,.docx,.txt" onChange={() => { setImported(null); setReviewed(false) }} />
      </label>}
      <button className="secondary-btn" type="button" disabled={action.busy} onClick={(event) => loadImport(event.currentTarget.form)}>Preview extraction</button>
      {imported && <div className="span-all builder-import">
        <h3>Review extracted sections</h3>
        <p className="muted">Check headings and text against your original. You can move details into the correct fields after creating the draft.</p>
        {imported.sections.map((section) => <details key={section.id} open>
          <summary>{section.title}</summary>
          {section.entries.map((entry, index) => <p key={index}>{entry.text}</p>)}
        </details>)}
        <label className="builder-checkbox"><input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} />I reviewed the extracted text</label>
      </div>}
    </>}
    <div className="workspace-actions span-all"><button className="primary-btn" disabled={action.busy || (mode === 'import' && !reviewed)}>Create resume</button></div>
  </form>
}

function DraftEditor({ initial, back, onUse }) {
  const platform = usePlatform()
  const canExport = platform?.features.resume_export !== false
  const path = base + '/' + initial.id
  const [draft, setDraft] = useState(initial)
  const saved = useRef(initial)
  const [savedSnapshot, setSavedSnapshot] = useState(initial)
  const pending = useRef(null)
  const paperRef = useRef(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [preview, setPreview] = useState(false)
  const [history, setHistory] = useState(null)
  const [report, setReport] = useState(null)
  const [confirm, setConfirm] = useState(false)
  const action = useAction()
  const dirty = draft.title !== savedSnapshot.title || draft.content !== savedSnapshot.content

  function persist(value, checkpoint = false) {
    if (pending.current) return pending.current.then(() => persist(value, checkpoint))
    if (value.archived_at || (!checkpoint && value.title === saved.current.title && value.content === saved.current.content)) {
      return Promise.resolve(saved.current)
    }
    setSaving(true)
    setSaveError('')
    const operation = put(path, { title: value.title, content: value.content, revision: saved.current.revision, checkpoint })
      .then((result) => {
        if (result.title !== value.title) {
          setDraft((current) => current.title === value.title ? { ...current, title: result.title } : current)
        }
        saved.current = { ...result, content: value.content }
        setSavedSnapshot(saved.current)
        return result
      }).catch((error) => {
        setSaveError(error.message)
        throw error
      }).finally(() => {
        pending.current = null
        setSaving(false)
      })
    pending.current = operation
    return operation
  }

  useEffect(() => {
    if (!dirty || draft.archived_at || saveError || saving) return
    // Each effect captures the edited snapshot paired with this timer.
    const timer = setTimeout(() => { persist(draft).catch(() => {}) }, 900)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, draft, saveError, saving])

  useEffect(() => {
    if (!dirty) return
    function leaving(event) { event.preventDefault(); event.returnValue = true }
    function navigating(event) {
      const current = saved.current
      if ((draft.title !== current.title || draft.content !== current.content) && !window.confirm('Leave with unsaved resume edits?')) event.preventDefault()
    }
    window.addEventListener('beforeunload', leaving)
    window.addEventListener('drishya:before-navigate', navigating)
    return () => {
      window.removeEventListener('beforeunload', leaving)
      window.removeEventListener('drishya:before-navigate', navigating)
    }
  }, [dirty, draft])

  async function saveAnd(task, checkpoint = false) {
    return action.run(async () => {
      const current = await persist(draft, checkpoint)
      await task(current)
    })
  }

  function replace(result) {
    saved.current = result
    setSavedSnapshot(result)
    setDraft(result)
    setSaveError('')
    setReport(null)
  }

  async function sendTo(module) {
    await saveAnd(async () => {
      const data = new FormData()
      data.append('file', await downloadDocx(draft.id), resumeFileName(draft.title))
      const result = await api('/resumes/upload', { method: 'POST', body: data })
      onUse(module, result.resume.id)
    })
  }

  return <>
    {action.error && <ErrorMessage message={action.error} />}
    {saveError && <ErrorMessage message={saveError} />}
    <div className="practice-panel builder-toolbar">
      <div className="workspace-actions">
        <button className="secondary-btn" type="button" disabled={action.busy} onClick={() => saveAnd(back)}>My resumes</button>
        {!draft.archived_at && <button className="primary-btn" type="button" disabled={saving || action.busy} onClick={() => saveAnd(async () => {
          if (history) setHistory(await api(path + '/versions'))
        }, true)}>Save version</button>}
        <span role="status" className="muted">{draft.archived_at ? 'Archived' : saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}</span>
      </div>
      <div className="workspace-actions">
        <button className="secondary-btn" type="button" disabled={action.busy} onClick={() => {
          if (history) setHistory(null)
          else action.run(async () => setHistory(await api(path + '/versions')))
        }}>Version history</button>
        <button className="secondary-btn" type="button" disabled={!canExport || action.busy} onClick={() => saveAnd(async () => {
          saveFile(await downloadDocx(draft.id), resumeFileName(draft.title))
        })}>Download DOCX</button>
        <button className="secondary-btn" type="button" disabled={!canExport} onClick={() => action.run(async () => {
          printResume(paperRef.current, draft.title, draft.content.formatting)
        })}>Print / Save PDF</button>
      </div>
    </div>
    {history && <section className="practice-panel">
      <h2>Version history</h2>
      {history.map((version) => <div className="builder-library-row" key={version.id}>
        <div><strong>{version.title}</strong><p className="muted">{version.reason} · {formatDate(version.created_at)}</p></div>
        <div className="workspace-actions"><button type="button" className="secondary-btn" disabled={!canExport || action.busy}
          onClick={() => action.run(async () => saveFile(await downloadDocx(draft.id, version.id),
            resumeFileName(version.title + ' v' + version.revision)))}>Download version {version.revision}</button>
        <button type="button" className="secondary-btn" disabled={action.busy || dirty || !!draft.archived_at}
          onClick={() => action.run(async () => {
            replace(await post(path + '/versions/' + version.id + '/restore', { revision: saved.current.revision }))
            setHistory(await api(path + '/versions'))
          })}>Restore version {version.revision}</button></div>
      </div>)}
    </section>}
    <div className="workspace-actions builder-mobile-toggle" role="group" aria-label="Resume view">
      <button className="secondary-btn" type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>Edit</button>
      <button className="secondary-btn" type="button" aria-pressed={preview} onClick={() => setPreview(true)}>Preview</button>
    </div>
    <div className="builder-grid" data-preview={preview}>
      <div className="builder-editor">
        <section className="practice-panel">
          <label className="field-label">Resume name<input className="field-input" maxLength={120} value={draft.title} readOnly={!!draft.archived_at}
            onChange={(event) => { setSaveError(''); setDraft({ ...draft, title: event.target.value }) }} /></label>
        </section>
        {draft.job && <section className="practice-panel">
          <h2>Target job</h2>
          <p>{[draft.job.title, draft.job.company].filter(Boolean).join(' · ') || 'Custom job description'}</p>
          <details><summary>Read job description</summary><p className="builder-job-description">{draft.job.description}</p></details>
          <p className="muted">Compatibility checks send resume excerpts and job requirements to the configured Nova provider.</p>
          <button className="secondary-btn" type="button" disabled={action.busy} onClick={() => saveAnd(async () => setReport(await post(path + '/compatibility')))}>Check compatibility</button>
          {report && <div className="builder-report">
            <h3>{report.match_score == null ? 'No match score available' : Math.round(report.match_score) + '% compatibility'}</h3>
            <p>Matched skills · {report.matched_skills.map((item) => item.skill).join(', ') || 'None identified'}</p>
            <p>Skills to learn or substantiate · {report.missing_skills.map((item) => item.skill).join(', ') || 'None identified'}</p>
            {!!report.recommendations?.length && <><h4>Recommendations to review</h4><ul>
              {report.recommendations.map((item, index) => <li key={index}>{item}</li>)}
            </ul></>}
          </div>}
        </section>}
        {!draft.archived_at && <ResumeContentEditor content={draft.content} path={path}
          change={(content) => { setSaveError(''); setDraft((current) => ({ ...current, content })) }} />}
      </div>
      <div className="builder-preview">
        <ResumeBuilderPreview content={draft.content} paperRef={paperRef} />
      </div>
    </div>
    <section className="practice-panel">
      <h2>Use this resume</h2>
      <p className="muted">These actions save a copy in your Resume Analyzer library for reports, matching, or interviews.</p>
      <div className="workspace-actions">
        <button className="secondary-btn" type="button" disabled={!canExport || action.busy} onClick={() => sendTo('resume')}>Open copy in Resume Analyzer</button>
        <button className="secondary-btn" type="button" disabled={!canExport || action.busy} onClick={() => sendTo('setup')}>Practice an interview with a copy</button>
        <button className="secondary-btn" type="button" disabled={action.busy} onClick={() => saveAnd(async () => {
          await put(path + '/archive?archived=' + !draft.archived_at, { revision: saved.current.revision })
          back()
        })}>{draft.archived_at ? 'Unarchive' : 'Archive'}</button>
        {draft.archived_at && <button className="secondary-btn" type="button" onClick={() => setConfirm(true)}>Delete permanently</button>}
      </div>
      {confirm && <div className="workspace-actions">
        <p>Delete this draft and its version history?</p>
        <button className="secondary-btn" type="button" onClick={() => setConfirm(false)}>Cancel</button>
        <button className="primary-btn" type="button" disabled={action.busy} onClick={() => action.run(async () => {
          await api(path + '?revision=' + saved.current.revision, { method: 'DELETE' })
          back()
        })}>Delete resume</button>
      </div>}
    </section>
  </>
}

export default function ResumeBuilder({ onUse }) {
  const [mode, setMode] = useState('library')
  const [draft, setDraft] = useState(null)
  const [archived, setArchived] = useState(false)
  const [page, setPage] = useState(0)
  const library = useResource(base + '?archived=' + archived + '&offset=' + page * 50)
  const action = useAction()

  function back() {
    setDraft(null)
    setMode('library')
    library.refresh()
  }

  return <PracticeLayout title="Resume Builder"
    description={draft ? undefined : 'Build, tailor, and export a private resume.'}
    resource={mode === 'library' && !draft ? library : undefined} className="resume-builder">
    {draft ? <DraftEditor key={draft.id} initial={draft} back={back} onUse={onUse} /> : <>
      <nav className="workspace-actions" aria-label="Resume Builder">
        {modes.map(([id, label]) => <button key={id} className={id === mode ? 'primary-btn' : 'secondary-btn'} type="button"
          aria-pressed={id === mode} onClick={() => setMode(id)}>{label}</button>)}
      </nav>
      {action.error && <ErrorMessage message={action.error} />}
      {mode !== 'library' ? <CreationForm key={mode} mode={mode} open={setDraft} /> : <section className="practice-panel">
        <div className="workspace-actions builder-toolbar">
          <h2>{archived ? 'Archived resumes' : 'My resumes'}</h2>
          <button className="secondary-btn" type="button" onClick={() => { setArchived(!archived); setPage(0) }}>{archived ? 'Show active' : 'Show archived'}</button>
        </div>
        {library.value?.items.length === 0 && <p className="muted">{archived ? 'No archived resumes.' : 'Create a resume or import an existing one.'}</p>}
        {library.value?.items.map((item) => <div className="builder-library-row" key={item.id}>
          <div><strong>{item.title}</strong><p className="muted">Updated {formatDate(item.updated_at)}</p></div>
          <div className="workspace-actions">
            <button className="secondary-btn" type="button" disabled={action.busy} onClick={() => action.run(async () => setDraft(await api(base + '/' + item.id)))}>Open {item.title}</button>
            <button className="secondary-btn" type="button" disabled={action.busy} onClick={() => action.run(async () => setDraft(await post(base + '/' + item.id + '/duplicate')))}>Duplicate</button>
          </div>
        </div>)}
        <div className="workspace-actions">
          {page > 0 && <button className="secondary-btn" type="button" onClick={() => setPage(page - 1)}>Previous</button>}
          {library.value?.has_more && <button className="secondary-btn" type="button" onClick={() => setPage(page + 1)}>Next</button>}
        </div>
      </section>}
    </>}
  </PracticeLayout>
}
