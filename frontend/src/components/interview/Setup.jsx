
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Play,
  Sparkles,
  Building2,
  Target,
  BriefcaseBusiness,
  ListChecks,
} from 'lucide-react'

import { usePlatform } from '../../services/platform'
import { api } from '../../services/api'
import { Field } from '../common/FormFields'
import { NovaMark } from '../common/Brand'
import { ErrorMessage } from '../common/Feedback'
import LiveDeviceCheck from './LiveDeviceCheck'
import { liveDefaults, loadSessionPreferences } from './liveDevices'
import InterviewArchive from './InterviewArchive'

export default function Setup({ onStarted, onBack, source }) {
  const [error, setError] = useState('')
  const platform = usePlatform()
  const [mode, setMode] = useState('written')
  const [preferences, setPreferences] = useState(liveDefaults)
  const [busy, setBusy] = useState(false)

  const pending = useRef(null)
  const [resumes, setResumes] = useState([])
  const [jobs, setJobs] = useState([])
  const [resumeId, setResumeId] = useState(() => source?.resume_id ?? '')
  const [jobId, setJobId] = useState(() => source?.job_description_id ?? '')
  const [interviews, setInterviews] = useState([])
  const [libraryError, setLibraryError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    Promise.allSettled([
      api('/resumes', { signal: controller.signal }).then(setResumes),
      api('/job-descriptions', { signal: controller.signal }).then(setJobs),
      api('/interviews?limit=50', { signal: controller.signal }).then(setInterviews),
    ]).then((results) => {
      if (!controller.signal.aborted && results.some((item) => item.status === 'rejected')) {
        setLibraryError('Some saved documents or interviews could not be loaded.')
      }
    })
    return () => controller.abort()
  }, [])

  async function enter(interview, resuming = false) {
    if (interview.status === 'created') {
      await api('/interviews/' + interview.id + '/start', { method: 'POST' })
    }
    const state = await api('/interviews/' + interview.id + '/state')
    onStarted({ interview: state.interview, ...state.turns.at(-1), turns: state.turns, livePreferences: resuming ? loadSessionPreferences(interview.id) : preferences })
  }

  async function resume(interview) {
    setBusy(true)
    setError('')
    try {
      await enter(interview, true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')

    const form = new FormData(e.currentTarget)

    try {
      const body = JSON.stringify({
          type: form.get('type'),
          mode: form.get('mode'),
          personality: form.get('personality') || 'professional',
          resume_id: Number(form.get('resume_id')) || null,
          job_description_id: Number(form.get('job_description_id')) || null,
          role: form.get('role'),
          subject: form.get('subject'),
          difficulty: form.get('difficulty'),
          experience_level: form.get('experience_level'),
          target_company: form.get('target_company'),
          focus_areas: form.get('focus_areas'),
          question_count: Number(form.get('question_count')),
      })
      if (pending.current?.body !== body) {
        pending.current = { body, requestId: globalThis.crypto?.randomUUID?.() }
      }
      if (!pending.current.interview) {
        const request = pending.current
        const interview = await api('/interviews', {
          method: 'POST',
          body: JSON.stringify({ ...JSON.parse(body), client_request_id: request.requestId }),
        })
        request.interview = interview
        setInterviews((items) => [interview, ...items.filter((item) => item.id !== interview.id)])
      }
      await enter(pending.current.interview)
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-content setup-page">
      <div className="setup-header">
        <button
          type="button"
          className="back-link"
          onClick={onBack}
        >
          ← Back
        </button>

        <div className="hero-badge">
          <Sparkles size={15} />
          Nova Interview
        </div>

        <h1>
          Set up a Nova interview
        </h1>

        <p>
          Customize your experience and let Nova create an interview
          around your career goals.
        </p>
      </div>

      {libraryError && <ErrorMessage message={libraryError} />}
      {interviews.some((item) => ['created', 'in_progress'].includes(item.status)) && (
        <section className="setup-card saved-interviews">
          <h2>Continue a saved interview</h2>
          {interviews.filter((item) => ['created', 'in_progress'].includes(item.status)).map((item) => (
            <button key={item.id} type="button" className="secondary-btn" disabled={busy} onClick={() => resume(item)}>
              {item.role} · {item.subject} · {item.mode}
            </button>
          ))}
        </section>
      )}
      <form onSubmit={submit} className="setup-card">
        <div className="setup-grid">
          <label className="field-label">
            Interview mode
            <select name="mode" className="field-input" value={mode} onChange={(event) => setMode(event.target.value)}>
              <option value="written">Nova Written</option>
              <option value="voice" disabled={platform?.features.nova_voice === false}>Nova Voice</option>
              <option value="video" disabled={platform?.features.nova_video === false}>Nova Video</option>
            </select>
          </label>
          {mode !== 'written' && <label className="field-label">Interviewer personality
            <select name="personality" className="field-input">
              <option value="professional">Professional</option><option value="technical">Technical Expert</option>
              <option value="hr">HR Interviewer</option><option value="mentor">Friendly Mentor</option>
              <option value="challenging">Challenging Interviewer</option>
            </select>
          </label>}
          <div>
            <label className="field-label">
              Interview type
              <select name="type" className="field-input">
                <option value="technical">Technical</option>
                <option value="hr">HR and behavioral</option>
                <option value="aptitude">Aptitude</option>
                <option value="coding">Coding</option>
              </select>
            </label>
          </div>

          <Field
            label="Target role"
            name="role"
            defaultValue={source?.job_title?.slice(0, 100) || "Software Developer"}
            required
          />

          <Field
            label="Subject"
            name="subject"
            defaultValue={source?.subject || "Python"}
            required
          />

          <label className="field-label">
            Difficulty
            <select name="difficulty" className="field-input">
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </label>

          <label className="field-label">
            <span className="setup-field-heading">
              <BriefcaseBusiness size={16} />
              Experience level
            </span>

            <select
              name="experience_level"
              className="field-input"
              defaultValue="fresher"
            >
              <option value="fresher">Fresher / Student</option>
              <option value="0-1 years">0–1 year</option>
              <option value="1-3 years">1–3 years</option>
              <option value="3+ years">3+ years</option>
            </select>
          </label>

          <label className="field-label">
            <span className="setup-field-heading">
              <Building2 size={16} />
              Target company
              <span className="optional-label">Optional</span>
            </span>

            <input
              type="text"
              name="target_company"
              className="field-input"
              defaultValue={source?.company || ""}
              placeholder="Target company"
              maxLength={120}
            />
          </label>

          <label className="field-label setup-full-width">
            <span className="setup-field-heading">
              <Target size={16} />
              Focus areas
              <span className="optional-label">Optional</span>
            </span>

            <textarea
              name="focus_areas"
              className="field-input setup-textarea"
              placeholder="e.g. Python OOP, SQL joins, REST APIs, data structures"
              rows={3}
              maxLength={500}
            />

            <span className="field-hint">
              Separate topics with commas. Nova will prioritize these areas.
            </span>
          </label>

          <label className="field-label">
            <span className="setup-field-heading">
              <ListChecks size={16} />
              Number of questions
            </span>

            <select
              name="question_count"
              className="field-input"
              defaultValue="5"
            >
              <option value="3">3 Questions — Quick practice</option>
              <option value="5">5 Questions — Standard</option>
              <option value="7">7 Questions — Detailed</option>
              <option value="10">10 Questions — Extended</option>
              <option value="15">15 Questions — Full practice</option>
            </select>
          </label>
          <label className="field-label">
            Resume
            <select name="resume_id" className="field-input" value={resumeId} onChange={(event) => setResumeId(event.target.value)}>
              <option value="">None</option>
              {source?.resume_id && !resumes.some((item) => item.id === source.resume_id) && <option value={source.resume_id}>{source.resume_filename}</option>}
              {resumes.map((item) => <option key={item.id} value={item.id}>{item.filename}</option>)}
            </select>
          </label>
          <label className="field-label">
            Job description
            <select name="job_description_id" className="field-input" value={jobId} onChange={(event) => setJobId(event.target.value)}>
              <option value="">None</option>
              {source?.job_description_id && !jobs.some((item) => item.id === source.job_description_id) && <option value={source.job_description_id}>{source.job_title}</option>}
              {jobs.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>
        </div>

        {mode !== 'written' && <LiveDeviceCheck mode={mode} preferences={preferences} change={setPreferences} />}

        <div className="interview-preview">
          <div className="preview-icon">
            <NovaMark />
          </div>

          <div>
            <strong>Nova will personalize your interview</strong>
            <p>
              Questions adapt to your experience, target role, focus
              areas, and performance. Every answer receives structured
              evaluation and improvement feedback. Nova sends relevant text from selected documents and submitted answers to the configured AI provider.
            </p>
          </div>
        </div>

        {error && <ErrorMessage message={error} />}

        <button disabled={busy} className="primary-btn full-btn">
          {busy ? (
            <>
              <span className="spinner" />
              Nova is preparing…
            </>
          ) : (
            <>
              <Play size={18} fill="currentColor" />
              Begin with Nova
              <ArrowRight size={18} />
            </>
          )}
        </button>
      </form>
      <InterviewArchive interviews={interviews} />
    </div>
  )
}
