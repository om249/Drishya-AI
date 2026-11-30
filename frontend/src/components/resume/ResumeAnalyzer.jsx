
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, API_BASE_URL } from '../../services/api'
import {
  UploadCloud,
  FileText,
  Trash2,
  Eye,
  X,
  RefreshCw,
  RotateCw,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  FileSearch,
  Brain,
  GraduationCap,
  BriefcaseBusiness,
  Code2,
  Award,
  Lightbulb,
  Plus,
  Pencil,
  Save,
  Building2,
} from 'lucide-react'

import './ResumeAnalyzer.css'



const MAX_FILE_SIZE = 5 * 1024 * 1024

const ACCEPTED_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]

function formatDate(value) {
  if (!value) return 'Recently uploaded'

  return new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function formatSize(characters) {
  return `${Number(characters || 0).toLocaleString()} characters`
}

function ResumeAnalyzer({ onPractice, sourceId }) {
  const [section, setSection] = useState('documents')
  const fileInputRef = useRef(null)

  const [resumes, setResumes] = useState([])
  const [selectedResume, setSelectedResume] = useState(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [previewUrl, setPreviewUrl] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [docxPreview, setDocxPreview] = useState(null)
  const previewDialog = useRef(null)

  const [analysis, setAnalysis] = useState(null)
  const [analyzingId, setAnalyzingId] = useState(null)
  const [analysisError, setAnalysisError] = useState('')
  const [analysisResume, setAnalysisResume] = useState(null)

  const [jobDescriptions, setJobDescriptions] = useState([])
  const [jobFormOpen, setJobFormOpen] = useState(false)
  const [editingJobId, setEditingJobId] = useState(null)
  const [savingJob, setSavingJob] = useState(false)

  const [matchingJobId, setMatchingJobId] = useState(null)
  const [matchResumeIds, setMatchResumeIds] = useState({})
  const [matchReport, setMatchReport] = useState(null)
  const [planState, setPlanState] = useState(null)
  const careerPlan = planState?.source === matchReport ? planState?.plan : null

  async function loadCareerPlan() {
    const source = matchReport
    setPlanState({ source, busy: true })
    try {
      const plan = await api('/job-descriptions/' + source.job_description_id + '/recommendations', {
        method: 'POST',
        body: JSON.stringify({ resume_id: source.resume_id }),
      })
      setPlanState((current) => current?.source === source ? { source, plan } : current)
    } catch (error) {
      setPlanState((current) => current?.source === source ? { source, error: error.message } : current)
    }
  }
  const [matchError, setMatchError] = useState('')

  const [jobForm, setJobForm] = useState({
    title: '',
    company: '',
    description: '',
    resume_id: '',
  })


  const loadResumes = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const data = await api('/resumes')
      setResumes(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err.message || 'Could not load your resumes.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadResumes()
  }, [loadResumes])

  const validateFile = (file) => {
    if (!file) return 'Please select a file.'

    const extension = file.name.split('.').pop()?.toLowerCase()

    if (!['pdf', 'docx'].includes(extension)) {
      return 'Only PDF and DOCX files are supported.'
    }

    if (file.type && !ACCEPTED_TYPES.includes(file.type)) {
      return 'The selected file type is not supported.'
    }

    if (file.size > MAX_FILE_SIZE) {
      return 'File size must not exceed 5 MB.'
    }

    if (file.size === 0) {
      return 'The selected file is empty.'
    }

    return ''
  }

  const handleUpload = async (file) => {
    setError('')
    setSuccess('')

    const validationError = validateFile(file)

    if (validationError) {
      setError(validationError)
      return
    }

    setUploading(true)

    try {
      const formData = new FormData()
      formData.append('file', file)

      const result = await api('/resumes/upload', {
        method: 'POST',
        body: formData,
      })

      setSuccess(
        result?.message || 'Resume uploaded successfully.'
      )

      await loadResumes()

      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    } catch (err) {
      setError(err.message || 'Resume upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const handleFileChange = (event) => {
    const file = event.target.files?.[0]
    if (file) handleUpload(file)
  }

  const handleDrop = (event) => {
    event.preventDefault()
    setDragging(false)

    const file = event.dataTransfer.files?.[0]
    if (file) handleUpload(file)
  }

  const openResume = async (resume) => {
    setError('')
    setSuccess('')
    setPreviewLoading(true)

    try {
      const token = localStorage.getItem('drishya_token')

      const response = await fetch(
        `${API_BASE_URL}/resumes/${resume.id}/file`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      )

      if (!response.ok) {
        throw new Error('Could not load the original resume.')
      }

      const blob = await response.blob()
      const url = URL.createObjectURL(blob)

      setPreviewUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous)
        return url
      })

      setSelectedResume(resume)
    } catch (err) {
      setError(err.message || 'Could not open this resume.')
    } finally {
      setPreviewLoading(false)
    }
  }


  const handleAnalyze = async (resume, forceRefresh = false) => {
    setSection('reports')
    setAnalyzingId(resume.id)
    setAnalysisError('')
    if (!forceRefresh || analysisResume?.id !== resume.id) {
      setAnalysis(null)
    }
    setAnalysisResume(resume)

    try {
      const result = await api(`/resumes/${resume.id}/analyze`, {
        method: 'POST',
        body: JSON.stringify({
          force_refresh: forceRefresh,
        }),
      })

      setAnalysis(result.analysis)
      setSuccess(
        forceRefresh
          ? 'Resume analysis refreshed successfully.'
          : 'Resume analysis completed successfully.'
      )
    } catch (err) {
      setAnalysisError(
        err.message || 'Could not analyze this resume. Please try again.'
      )
    } finally {
      setAnalyzingId(null)
    }
  }

  const renderAnalysisList = (items, emptyText = 'No information found.') => {
    if (!items?.length) {
      return <p className="analysis-empty-text">{emptyText}</p>
    }

    return (
      <ul className="analysis-list">
        {items.map((item, index) => (
          <li key={`${index}-${typeof item === 'string' ? item : item.name || item.degree || ''}`}>
            {typeof item === 'string' ? item : item.name || item.degree || ''}
          </li>
        ))}
      </ul>
    )
  }


  useEffect(() => {
    if (selectedResume?.file_type !== 'docx' || !previewUrl) return
    const controller = new AbortController()
    async function renderDocument() {
      try {
        const [response, renderer] = await Promise.all([
          fetch(previewUrl, { signal: controller.signal }),
          import('docx-preview'),
        ])
        const blob = await response.blob()
        const body = document.createElement('div')
        await renderer.renderAsync(blob, body, null, {
          className: 'docx-preview-document',
          renderAltChunks: false,
          useBase64URL: true,
        })
        for (const link of body.querySelectorAll('a')) link.removeAttribute('href')
        if (controller.signal.aborted) return
        const policy = "<meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:\">"
        setDocxPreview({ source: previewUrl, document: policy + body.innerHTML })
      } catch {
        if (!controller.signal.aborted) setDocxPreview({ source: previewUrl, error: 'Could not render this Word document.' })
      }
    }
    void renderDocument()
    return () => controller.abort()
  }, [selectedResume, previewUrl])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const deleteResume = async (resume) => {
    const confirmed = window.confirm(
      `Delete "${resume.filename}"? This action cannot be undone.`
    )

    if (!confirmed) return

    setError('')
    setSuccess('')

    try {
      await api(`/resumes/${resume.id}`, {
        method: 'DELETE',
      })

      setResumes((current) =>
        current.filter((item) => item.id !== resume.id)
      )

      if (selectedResume?.id === resume.id) {
        setSelectedResume(null)
      }

      setSuccess('Resume deleted successfully.')
    } catch (err) {
      setError(err.message || 'Could not delete this resume.')
    }
  }

  const loadJobDescriptions = useCallback(async () => {
    try {
      const data = await api('/job-descriptions')
      setJobDescriptions(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err.message || 'Could not load job descriptions.')
    }
  }, [])

  useEffect(() => {
    loadJobDescriptions()
  }, [loadJobDescriptions])

  const resetJobForm = () => {
    setJobForm({
      title: '',
      company: '',
      description: '',
      resume_id: '',
    })
    setEditingJobId(null)
    setJobFormOpen(false)
  }

  const saveJobDescription = async (event) => {
    event.preventDefault()
    setError('')
    setSuccess('')

    if (jobForm.description.trim().length < 50) {
      setError('Job description must contain at least 50 characters.')
      return
    }

    setSavingJob(true)

    const payload = {
      title: jobForm.title.trim(),
      company: jobForm.company.trim() || null,
      description: jobForm.description.trim(),
      resume_id: jobForm.resume_id
        ? Number(jobForm.resume_id)
        : null,
    }

    try {
      if (editingJobId) {
        await api(`/job-descriptions/${editingJobId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
        setSuccess('Job description updated successfully.')
      } else {
        await api('/job-descriptions', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        setSuccess('Job description saved successfully.')
      }

      resetJobForm()
      await loadJobDescriptions()
    } catch (err) {
      setError(err.message || 'Could not save job description.')
    } finally {
      setSavingJob(false)
    }
  }

  const editJobDescription = (job) => {
    setJobForm({
      title: job.title,
      company: job.company || '',
      description: job.description,
      resume_id: job.resume_id ? String(job.resume_id) : '',
    })
    setEditingJobId(job.id)
    setJobFormOpen(true)
  }

  const deleteJobDescription = async (job) => {
    if (!window.confirm(`Delete "${job.title}"? This action cannot be undone.`)) {
      return
    }

    try {
      await api(`/job-descriptions/${job.id}`, {
        method: 'DELETE',
      })

      setJobDescriptions((current) =>
        current.filter((item) => item.id !== job.id)
      )

      if (editingJobId === job.id) {
        resetJobForm()
      }

      setSuccess('Job description deleted successfully.')
    } catch (err) {
      setError(err.message || 'Could not delete job description.')
    }
  }

  useEffect(() => {
    if (selectedResume && !previewDialog.current?.open) previewDialog.current?.showModal()
  }, [selectedResume])

  function closePreview() {
    setSelectedResume(null)
    setPreviewUrl('')
    setDocxPreview(null)
  }

  const handleResumeMatch = async (job, forceRefresh = false, selectedResumeId = null) => {
    if (matchingJobId !== null) return
    const resumeId = selectedResumeId || matchResumeIds[job.id] || job.resume_id

    if (!resumeId) {
      setError('Please select a resume before matching.')
      return
    }

    setSection('reports')
    setMatchingJobId(job.id)
    setMatchError('')
    setMatchReport(null)
    setError('')

    try {
      const result = await api(
        `/job-descriptions/${job.id}/match`,
        {
          method: 'POST',
          body: JSON.stringify({
            resume_id: Number(resumeId),
            force_refresh: forceRefresh,
          }),
        }
      )

      setMatchReport(result)
      setSuccess('Resume and job description matched successfully.')
    } catch (err) {
      setMatchError(
        err.message || 'Could not match this resume with the job description.'
      )
    } finally {
      setMatchingJobId(null)
    }
  }

  return (
    <div className="resume-page page-content">
      <div className="resume-heading">
        <div>
          <span className="section-kicker">
            RESUME INTELLIGENCE
          </span>

          <h1>Resume Analyzer</h1>

          <p>
            Upload a resume, check it against a saved job description, and prepare for a role with Nova. Analysis and matching send relevant document text to the configured AI provider.
          </p>
        </div>

        <div className="resume-heading-icon">
          <Sparkles size={25} />
        </div>
      </div>

      <div className="resume-tabs" role="group" aria-label="Resume workspace">
        {[['documents', 'Documents'], ['jobs', 'Job descriptions'], ['reports', 'Reports']].map(([id, label]) => (
          <button type="button" key={id} aria-pressed={section === id} onClick={() => setSection(id)}>{label}</button>
        ))}
      </div>
      {section === 'reports' && !matchReport && !analysis && matchingJobId === null && !analyzingId && !matchError && !analysisError && (
        <section className="practice-panel practice-stack">
          <h2>Nova reports</h2><p className="muted">Open a resume analysis or match a resume with a saved job description to see its report here.</p>
          <div className="workspace-actions">
            <button type="button" className="secondary-btn" onClick={() => setSection('documents')}>Open documents</button>
            <button type="button" className="secondary-btn" onClick={() => setSection('jobs')}>Open job descriptions</button>
          </div>
        </section>
      )}
      {section === 'reports' && matchingJobId !== null && <div className="resume-analysis-loading" role="status"><RefreshCw className="resume-spin" size={20} />Comparing your resume with this role…</div>}
      {error && (
        <div className="resume-alert error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss error">
            <X size={16} />
          </button>
        </div>
      )}

      {success && (
        <div className="resume-alert success" role="status">
          <CheckCircle2 size={18} />
          <span>{success}</span>
          <button onClick={() => setSuccess('')} aria-label="Dismiss message">
            <X size={16} />
          </button>
        </div>
      )}

      <section
        hidden={section !== 'documents'}
        className={`resume-upload-zone ${dragging ? 'dragging' : ''} ${uploading ? 'uploading' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setDragging(false)
          }
        }}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={handleFileChange}
          hidden
          disabled={uploading}
        />

        <div className="resume-upload-icon">
          {uploading ? (
            <RefreshCw className="resume-spin" size={30} />
          ) : (
            <UploadCloud size={32} />
          )}
        </div>

        <h2>
          {uploading ? 'Uploading your resume...' : 'Upload your resume'}
        </h2>

        <p>
          Drag and drop your file here, or select it from your device.
        </p>

        <button
          className="resume-primary-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
        >
          <UploadCloud size={17} />
          {uploading ? 'Please wait...' : 'Choose Resume'}
        </button>

        <span className="resume-upload-hint">
          PDF or DOCX · Maximum file size 5 MB
        </span>
      </section>

      <section className="job-manager" hidden={section !== 'jobs'}>
        <div className="resume-section-heading">
          <div>
            <span className="section-kicker">CAREER TARGETING</span>
            <h2>Job Descriptions</h2>
            <p>Save job requirements and connect them with your resumes.</p>
          </div>

          <button
            className="resume-primary-btn"
            onClick={() => {
              if (jobFormOpen) {
                resetJobForm()
              } else {
                setJobFormOpen(true)
              }
            }}
          >
            {jobFormOpen ? <X size={17} /> : <Plus size={17} />}
            {jobFormOpen ? 'Close Form' : 'Add Job'}
          </button>
        </div>

        {jobFormOpen && (
          <form className="job-form" onSubmit={saveJobDescription}>
            <div className="job-form-heading">
              <Building2 size={21} />
              <h3>{editingJobId ? 'Edit Job Description' : 'Add Job Description'}</h3>
            </div>

            <div className="job-form-grid">
              <label>
                Job Title *
                <input
                  type="text"
                  value={jobForm.title}
                  onChange={(e) =>
                    setJobForm({ ...jobForm, title: e.target.value })
                  }
                  placeholder="e.g. Java Developer"
                  maxLength={150}
                  required
                />
              </label>

              <label>
                Company Name
                <input
                  type="text"
                  value={jobForm.company}
                  onChange={(e) =>
                    setJobForm({ ...jobForm, company: e.target.value })
                  }
                  placeholder="e.g. Google"
                  maxLength={150}
                />
              </label>
            </div>

            <label>
              Job Description *
              <textarea
                value={jobForm.description}
                onChange={(e) =>
                  setJobForm({ ...jobForm, description: e.target.value })
                }
                placeholder="Paste the complete job description, responsibilities, required skills, qualifications..."
                rows={8}
                maxLength={30000}
                required
              />
              <span className="job-character-count">
                {jobForm.description.length.toLocaleString()} / 30,000 characters
                · Minimum 50
              </span>
            </label>

            <label>
              Associate Resume (Optional)
              <select
                value={jobForm.resume_id}
                onChange={(e) =>
                  setJobForm({ ...jobForm, resume_id: e.target.value })
                }
              >
                <option value="">No resume selected</option>
                {resumes.map((resume) => (
                  <option key={resume.id} value={resume.id}>
                    {resume.filename}
                  </option>
                ))}
              </select>
            </label>

            <div className="job-form-actions">
              <button
                type="button"
                className="job-secondary-btn"
                onClick={resetJobForm}
                disabled={savingJob}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="resume-primary-btn"
                disabled={savingJob}
              >
                {savingJob ? (
                  <RefreshCw size={17} className="resume-spin" />
                ) : (
                  <Save size={17} />
                )}
                {savingJob ? 'Saving...' : editingJobId ? 'Update Job' : 'Save Job'}
              </button>
            </div>
          </form>
        )}

        <div className="job-description-list">
          {jobDescriptions.length === 0 ? (
            <div className="resume-empty-state">
              <Building2 size={32} />
              <h3>No job descriptions saved</h3>
              <p>Add a job description to prepare for job-specific resume matching.</p>
            </div>
          ) : (
            jobDescriptions.map((job) => (
              <article className="job-description-card" key={job.id}>
                <div className="job-description-icon">
                  <Building2 size={22} />
                </div>

                <div className="job-description-info">
                  <h3>{job.title}</h3>
                  <p>{job.company || 'Company not specified'}</p>

                  <div className="resume-card-meta">
                    <span>
                      {formatDate(job.created_at)}
                    </span>
                    <span>
                      {job.resume_id
                        ? `Resume #${job.resume_id}`
                        : 'No resume associated'}
                    </span>
                    <span>
                      {job.description.length.toLocaleString()} characters
                    </span>
                  </div>
                </div>

                <div className="job-match-controls">
                  <select
                    value={matchResumeIds[job.id] || job.resume_id || ''}
                    onChange={(event) =>
                      setMatchResumeIds((current) => ({
                        ...current,
                        [job.id]: event.target.value,
                      }))
                    }
                    aria-label={`Select resume for ${job.title}`}
                  >
                    <option value="">Select resume to match</option>

                    {resumes.map((resume) => (
                      <option key={resume.id} value={resume.id}>
                        {resume.filename}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="resume-primary-btn"
                    onClick={() => handleResumeMatch(job)}
                    disabled={matchingJobId === job.id || resumes.length === 0}
                  >
                    {matchingJobId === job.id ? (
                      <>
                        <RefreshCw size={16} className="resume-spin" />
                        Matching...
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} />
                        Match Resume
                      </>
                    )}
                  </button>
                </div>

                <div className="job-description-actions">
                  <button
                    type="button"
                    onClick={() => editJobDescription(job)}
                    title="Edit job description"
                    aria-label={`Edit ${job.title}`}
                  >
                    <Pencil size={17} />
                  </button>

                  <button
                    type="button"
                    className="delete"
                    onClick={() => deleteJobDescription(job)}
                    title="Delete job description"
                    aria-label={`Delete ${job.title}`}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      </section>

      {matchError && (
  <div className="resume-alert error" role="alert">
    <AlertCircle size={18} />
    <span>{matchError}</span>
    <button
      onClick={() => setMatchError('')}
      aria-label="Dismiss matching error"
    >
      <X size={16} />
    </button>
  </div>
)}

{section === 'reports' && matchReport && (
  <section className="resume-analysis-section match-report">
    <div className="resume-section-heading">
      <div>
        <span className="section-kicker">NOVA AI · JOB COMPATIBILITY</span>
        <h2>Resume compatibility estimate</h2>
        <p>
          {matchReport.resume_filename} · {matchReport.job_title}
          {matchReport.company ? ` at ${matchReport.company}` : ''}
        </p>
      </div>
    </div>

    <p className="muted">Scores estimate how closely the resume evidence aligns with the job requirements.</p>
    <div className="workspace-actions">
      <button type="button" className="secondary-btn" disabled={matchingJobId !== null} onClick={() =>
        handleResumeMatch({ id: matchReport.job_description_id }, true, matchReport.resume_id)
      }>Refresh match</button>
      <button type="button" className="primary-btn" onClick={() => onPractice(matchReport)}>Practice with Nova</button>
      <button type="button" className="secondary-btn" disabled={planState?.source === matchReport && planState.busy} onClick={loadCareerPlan}>
        {planState?.source === matchReport && planState.busy ? 'Preparing career plan…' : 'Generate career plan'}
      </button>
    </div>
    {planState?.source === matchReport && planState.error && <p role="alert">{planState.error}</p>}
    {careerPlan && (
      <section className="analysis-card">
        <h3>Personalized career plan</h3>
        <ul>
          {careerPlan.learning_plan.map((item) => (
            <li key={item.skill}><strong>{item.skill}</strong> · {item.priority} priority · about {item.estimated_hours} hours
              <p>{item.exercise}</p>
            </li>
          ))}
        </ul>
        {[
          ['Resume improvements', careerPlan.resume_improvements],
          ['Portfolio projects', careerPlan.portfolio_projects],
          ['Interview topics', careerPlan.interview_topics],
          ['Immediate actions', careerPlan.immediate_actions],
        ].map(([label, items]) => <div key={label}><h4>{label}</h4>{renderAnalysisList(items)}</div>)}
      </section>
    )}
    <div className="match-score-grid">
      {[
        ['Overall Match', matchReport.report.match_score],
        ['Skills', matchReport.report.skill_score],
        ['Experience', matchReport.report.experience_score],
        ['Education', matchReport.report.education_score],
      ].map(([label, score]) => (
        <article className="analysis-card match-score-card" key={label}>
          <span>{label}</span>
          <strong>{score == null ? 'N/A' : Math.round(score) + '%'}</strong>
          {score != null && <progress className="match-score-track" max={100} value={score} aria-label={label} />}
        </article>
      ))}
    </div>

    <div className="analysis-grid">
      <article className="analysis-card status-match">
        <div className="analysis-card-heading">
          <CheckCircle2 size={19} />
          <h3>Matched Skills</h3>
        </div>

        {matchReport.report.matched_skills?.length ? (
          matchReport.report.matched_skills.map((item, index) => (
            <div className="match-skill-item" key={`${item.skill}-${index}`}>
              <strong>{item.skill}</strong>
              <span>{item.category}</span>
              {item.evidence && <p>{item.evidence}</p>}
            </div>
          ))
        ) : (
          <p className="analysis-empty-text">No matched skills identified.</p>
        )}
      </article>

      <article className="analysis-card status-partial">
        <div className="analysis-card-heading">
          <AlertCircle size={19} />
          <h3>Partially Matched Skills</h3>
        </div>

        {matchReport.report.partial_skills?.length ? (
          matchReport.report.partial_skills.map((item, index) => (
            <div className="match-skill-item" key={`${item.skill}-${index}`}>
              <strong>{item.skill}</strong>
              <span>{item.category}</span>
              {item.evidence && <p>{item.evidence}</p>}
            </div>
          ))
        ) : (
          <p className="analysis-empty-text">No partially matched skills.</p>
        )}
      </article>

      <article className="analysis-card status-missing">
        <div className="analysis-card-heading">
          <X size={19} />
          <h3>Skills without resume evidence</h3>
        </div>

        {matchReport.report.missing_skills?.length ? (
          matchReport.report.missing_skills.map((item, index) => (
            <div className="match-skill-item" key={`${item.skill}-${index}`}>
              <strong>{item.skill}</strong>
              <span>{item.category}</span>
              {item.evidence && <p>{item.evidence}</p>}
            </div>
          ))
        ) : (
          <p className="analysis-empty-text">Every listed skill has some resume evidence.</p>
        )}
      </article>

      <article className="analysis-card">
        <div className="analysis-card-heading">
          <BriefcaseBusiness size={19} />
          <h3>Experience Alignment</h3>
        </div>
        <p>{matchReport.report.experience_analysis || 'No experience analysis available.'}</p>
      </article>

      <article className="analysis-card">
        <div className="analysis-card-heading">
          <GraduationCap size={19} />
          <h3>Education Alignment</h3>
        </div>
        <p>{matchReport.report.education_analysis || 'No education analysis available.'}</p>
      </article>

      <article className="analysis-card">
        <div className="analysis-card-heading">
          <CheckCircle2 size={19} />
          <h3>Candidate Strengths</h3>
        </div>
        {renderAnalysisList(matchReport.report.strengths)}
      </article>

      <article className="analysis-card">
        <div className="analysis-card-heading">
          <Lightbulb size={19} />
          <h3>Recommendations</h3>
        </div>
        {renderAnalysisList(matchReport.report.recommendations)}
      </article>
    </div>
  </section>
)}


      <section className="resume-library" hidden={section !== 'documents'}>
        <div className="resume-section-heading">
          <div>
            <span className="section-kicker">YOUR DOCUMENTS</span>
            <h2>My Resumes</h2>
            <p>Manage your uploaded resumes.</p>
          </div>

          <button
            className="resume-refresh-btn"
            onClick={loadResumes}
            disabled={loading}
            title="Refresh resumes"
          >
            <RefreshCw
              size={17}
              className={loading ? 'resume-spin' : ''}
            />
          </button>
        </div>

        {loading ? (
          <div className="resume-empty-state">
            <RefreshCw className="resume-spin" size={25} />
            <p>Loading your resumes...</p>
          </div>
        ) : resumes.length === 0 ? (
          <div className="resume-empty-state">
            <FileSearch size={34} />
            <h3>No resumes uploaded yet</h3>
            <p>
              Upload your first resume to get started with Drishya.
            </p>
          </div>
        ) : (
          <div className="resume-list">
            {resumes.map((resume) => (
              <article className="resume-card" key={resume.id}>
                <div className="resume-file-icon">
                  <FileText size={23} />
                </div>

                <div className="resume-card-info">
                  <h3 title={resume.filename}>
                    {resume.filename}
                  </h3>
                  {sourceId === resume.id && <p className="muted">Copy from Resume Builder</p>}

                  <div className="resume-card-meta">
                    <span>{resume.file_type?.toUpperCase()}</span>
                    <span>{formatSize(resume.character_count)}</span>
                    <span>{formatDate(resume.created_at)}</span>
                  </div>
                </div>

                <div className="resume-card-actions">
                  <button
                    onClick={() => openResume(resume)}
                    title="View original document"
                    aria-label={`View ${resume.filename}`}
                  >
                    <Eye size={18} />
                  </button>


                  <button
                    className="resume-analyze-btn"
                    onClick={() => handleAnalyze(resume)}
                    disabled={analyzingId === resume.id}
                    title="Analyze resume with AI"
                  >
                    {analyzingId === resume.id ? (
                      <RefreshCw size={17} className="resume-spin" />
                    ) : (
                      <Sparkles size={17} />
                    )}
                    <span>
                      {analyzingId === resume.id ? 'Analyzing...' : 'Analyze'}
                    </span>
                  </button>


                  <button
                    className="delete"
                    onClick={() => deleteResume(resume)}
                    title="Delete resume"
                    aria-label={`Delete ${resume.filename}`}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>


      {section === 'reports' && analysisError && (
        <div className="resume-alert error" role="alert">
          <AlertCircle size={18} />
          <span>{analysisError}</span>
          <button
            onClick={() => setAnalysisError('')}
            aria-label="Dismiss analysis error"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {analyzingId !== null && !analysis && (
        <div className="resume-analysis-loading">
          <RefreshCw size={22} className="resume-spin" />
          <span>Nova is analyzing your resume. This may take a moment...</span>
        </div>
      )}

      {section === 'reports' && analysis && (
        <section className="resume-analysis-section">
          <div className="resume-section-heading">
            <div>
              <span className="section-kicker">NOVA AI INSIGHTS</span>
              <h2>Resume Analysis</h2>
              <p>
                AI-powered insights from {analysisResume?.filename}.
              </p>
            </div>

            <button
              className="resume-refresh-btn"
              onClick={() => handleAnalyze(analysisResume, true)}
              disabled={analyzingId !== null}
              title="Generate a fresh analysis"
            >
              <RotateCw
                size={17}
                className={analyzingId ? 'resume-spin' : ''}
              />
              Re-analyze
            </button>
          </div>

          <div className="analysis-profile-card">
            <div className="analysis-profile-icon">
              <Brain size={25} />
            </div>

            <div>
              <h3>
                {analysis.contact?.name || 'Candidate Profile'}
              </h3>
              <p>{analysis.professional_summary || 'No professional summary found in the resume.'}</p>

              <div className="analysis-contact-details">
                {analysis.contact?.email && (
                  <span>{analysis.contact.email}</span>
                )}
                {analysis.contact?.phone && (
                  <span>{analysis.contact.phone}</span>
                )}
                {analysis.contact?.location && (
                  <span>{analysis.contact.location}</span>
                )}
              </div>
            </div>
          </div>

          <div className="analysis-grid">
            <article className="analysis-card">
              <div className="analysis-card-heading">
                <Code2 size={19} />
                <h3>Technical Skills</h3>
              </div>
              <div className="analysis-tags">
                {analysis.technical_skills?.length ? (
                  analysis.technical_skills.map((skill, index) => (
                    <span key={`${skill}-${index}`}>{skill}</span>
                  ))
                ) : (
                  <p className="analysis-empty-text">No technical skills found.</p>
                )}
              </div>
            </article>

            <article className="analysis-card">
              <div className="analysis-card-heading">
                <Brain size={19} />
                <h3>Soft Skills</h3>
              </div>
              <div className="analysis-tags">
                {analysis.soft_skills?.length ? (
                  analysis.soft_skills.map((skill, index) => (
                    <span key={`${skill}-${index}`}>{skill}</span>
                  ))
                ) : (
                  <p className="analysis-empty-text">No soft skills found.</p>
                )}
              </div>
            </article>

            <article className="analysis-card">
              <div className="analysis-card-heading">
                <GraduationCap size={19} />
                <h3>Education</h3>
              </div>
              {analysis.education?.length ? (
                analysis.education.map((item, index) => (
                  <div className="analysis-entry" key={index}>
                    <h4>{item.degree || 'Degree not specified'}</h4>
                    <p>{item.institution || 'Institution not specified'}</p>
                    {item.graduation_year && <span>{item.graduation_year}</span>}
                    {item.details && <p>{item.details}</p>}
                  </div>
                ))
              ) : (
                <p className="analysis-empty-text">No education details found.</p>
              )}
            </article>

            <article className="analysis-card">
              <div className="analysis-card-heading">
                <BriefcaseBusiness size={19} />
                <h3>Experience</h3>
              </div>
              {analysis.experience?.length ? (
                analysis.experience.map((item, index) => (
                  <div className="analysis-entry" key={index}>
                    <h4>{item.role || 'Role not specified'}</h4>
                    <p>{item.company || 'Company not specified'}</p>
                    {item.duration && <span>{item.duration}</span>}
                    {renderAnalysisList(item.responsibilities)}
                  </div>
                ))
              ) : (
                <p className="analysis-empty-text">No experience details found.</p>
              )}
            </article>

            <article className="analysis-card">
              <div className="analysis-card-heading"><BriefcaseBusiness size={19} /><h3>Internships</h3></div>
              {analysis.internships?.length ? analysis.internships.map((item, index) => (
                <div className="analysis-entry" key={index}>
                  {item.role && <h4>{item.role}</h4>}
                  {[item.company, item.duration].filter(Boolean).length > 0 && <p>{[item.company, item.duration].filter(Boolean).join(' · ')}</p>}
                  {renderAnalysisList(item.responsibilities)}
                </div>
              )) : <p className="analysis-empty-text">No internships documented.</p>}
            </article>
            <article className="analysis-card">
              <div className="analysis-card-heading"><Award size={19} /><h3>Achievements</h3></div>
              {renderAnalysisList(analysis.achievements)}
            </article>
            <article className="analysis-card">
              <div className="analysis-card-heading">
                <Code2 size={19} />
                <h3>Projects</h3>
              </div>
              {analysis.projects?.length ? (
                analysis.projects.map((item, index) => (
                  <div className="analysis-entry" key={index}>
                    <h4>{item.name || 'Project'}</h4>
                    {item.description && <p>{item.description}</p>}
                    <div className="analysis-tags">
                      {item.technologies?.map((tech, techIndex) => (
                        <span key={`${tech}-${techIndex}`}>{tech}</span>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <p className="analysis-empty-text">No projects found.</p>
              )}
            </article>

            <article className="analysis-card">
              <div className="analysis-card-heading">
                <Award size={19} />
                <h3>Certifications</h3>
              </div>
              {analysis.certifications?.length ? (
                analysis.certifications.map((item, index) => (
                  <div className="analysis-entry" key={index}>
                    <h4>{item.name || 'Certification'}</h4>
                    {item.issuer && <p>{item.issuer}</p>}
                    {item.year && <span>{item.year}</span>}
                  </div>
                ))
              ) : (
                <p className="analysis-empty-text">No certifications found.</p>
              )}
            </article>

            <article className="analysis-card">
              <div className="analysis-card-heading">
                <CheckCircle2 size={19} />
                <h3>Strengths</h3>
              </div>
              {renderAnalysisList(analysis.strengths)}
            </article>

            <article className="analysis-card">
              <div className="analysis-card-heading">
                <Lightbulb size={19} />
                <h3>Improvement Suggestions</h3>
              </div>
              {renderAnalysisList(analysis.improvement_suggestions)}
            </article>
          </div>
        </section>
      )}


      {selectedResume && (
        <dialog
          ref={previewDialog}
          className="resume-modal resume-document-modal"
          aria-labelledby="original-resume-title"
          onClose={closePreview}
        >
            <div className="resume-modal-header">
              <div>
                <span className="section-kicker">
                  RESUME PREVIEW
                </span>
                <h2 id="original-resume-title">{selectedResume.filename}</h2>
              </div>

              <button
                onClick={() => previewDialog.current?.close()}
                type="button"
                autoFocus
                aria-label="Close preview"
              >
                <X size={20} />
              </button>
            </div>

            <div className="resume-document-container">
              {previewLoading ? (
                <div className="resume-empty-state">
                  <RefreshCw className="resume-spin" size={25} />
                  <p>Loading original document...</p>
                </div>
              ) : selectedResume.file_type === 'pdf' ? (
                <iframe
                  src={previewUrl}
                  title={selectedResume.filename}
                  className="resume-pdf-frame"
                />
              ) : (
                docxPreview?.source === previewUrl && docxPreview.error
                  ? <p role="alert">{docxPreview.error}</p>
                  : docxPreview?.source === previewUrl
                    ? <iframe sandbox="" title={selectedResume.filename} srcDoc={docxPreview.document} className="resume-pdf-frame" />
                  : <p role="status">Preparing the Word preview…</p>
              )}
            </div>

            <div className="resume-modal-footer">
              <span>
                Original document · {selectedResume.file_type.toUpperCase()}
              </span>

              <button
                className="resume-primary-btn"
                onClick={() => previewDialog.current?.close()}
              >
                Close Preview
              </button>
            </div>
        </dialog>
      )}
    </div>
  )
}

export default ResumeAnalyzer
