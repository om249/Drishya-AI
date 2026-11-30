import { lazy, Suspense, useState } from 'react'
import WorkspaceErrorBoundary from '../common/WorkspaceErrorBoundary'
import { ErrorMessage, LoadingState } from '../common/Feedback'
import { api } from '../../services/api'
const Dashboard = lazy(() => import('../dashboard/Dashboard'))
const ModulePreview = lazy(() => import('./ModulePreview'))

const Setup = lazy(() => import('../interview/Setup'))
const InterviewRoom = lazy(() => import('../interview/InterviewRoom'))
const Results = lazy(() => import('../interview/Results'))
const CodingArena = lazy(() => import('../practice/CodingArena'))
const Assessments = lazy(() => import('../practice/Assessments'))
const LearningRoadmaps = lazy(() => import('../practice/LearningRoadmaps'))
const CareerHub = lazy(() => import('../practice/CareerHub'))
const Account = lazy(() => import('../practice/Account'))
const CollegeWorkspace = lazy(() => import('../practice/CollegeWorkspace'))
const Performance = lazy(() => import('../practice/Performance'))
const pages = { coding: CodingArena, assessments: Assessments, learning: LearningRoadmaps, career: CareerHub, analytics: Performance, institutions: CollegeWorkspace, settings: Account }

const ResumeBuilder = lazy(() => import('../resume/ResumeBuilder'))
const ResumeAnalyzer = lazy(() => import('../resume/ResumeAnalyzer'))

function WorkspaceContent({
  page,
  navigate,
  session,
  setSession,
  result,
  setResult,
  setPage,
  theme,
  setTheme,
  logout,
}) {
  const [interviewSource, setInterviewSource] = useState(null)
  const [analyzerSource, setAnalyzerSource] = useState(null)
  const [assessmentTopic, setAssessmentTopic] = useState('')
  const [resultError, setResultError] = useState('')
  const [viewingResult, setViewingResult] = useState(false)
  const Page = pages[page]

  async function viewResult(id) {
    if (viewingResult) return
    setViewingResult(true)
    setResultError('')
    try {
      const state = await api('/interviews/' + id + '/state')
      setResult({ ...state.interview, turns: state.turns })
      setPage('results')
    } catch (error) {
      setResultError(error.message)
    } finally {
      setViewingResult(false)
    }
  }

  function startAssignment(item) {
    if (item.kind === 'assessment') {
      setAssessmentTopic(item.topic || '')
      navigate('assessments')
    } else {
      setInterviewSource({ subject: item.topic, assignment: true })
      navigate('setup')
    }
  }
  return (
    <main id="workspace-content" tabIndex={-1} className="workspace-content">
      <WorkspaceErrorBoundary key={page}>
        <Suspense fallback={<LoadingState />}>

      {page === 'dashboard' && (
        <>
          {resultError && <ErrorMessage message={resultError} />}
          <Dashboard start={() => navigate('setup')} navigate={navigate} viewResult={viewResult} viewingResult={viewingResult} />
        </>
      )}

      {page === 'setup' && (
        <Setup
          key={interviewSource?.resume_id || 'setup'}
          source={interviewSource}
          onBack={() => navigate(interviewSource?.assignment ? 'institutions' : interviewSource ? 'resume' : 'dashboard')}
          onStarted={(newSession) => {
            setInterviewSource(null)
            setSession(newSession)
            setPage('interview')
          }}
        />
      )}

      {page === 'interview' && session && (
        <InterviewRoom
          session={session}
          onCancel={() => navigate('setup')}
          onComplete={(completed) => {
            setResult(completed)
            setSession(null)
            setPage('results')
          }}
        />
      )}

      {page === 'results' && result && (
        <Results
          result={result}
          onDashboard={() => navigate('dashboard')}
          onRetry={() => navigate('setup')}
        />
      )}

      {Page && <Page navigate={navigate} startAssignment={startAssignment} initialTopic={assessmentTopic} theme={theme} setTheme={setTheme} logout={logout} />}

      {page === 'nova' && <ModulePreview onAction={() => navigate('setup')} />}

      {page === 'resume-builder' && <ResumeBuilder onUse={(module, id) => {
        if (module === 'setup') setInterviewSource({ resume_id: id })
        else setAnalyzerSource(id)
        navigate(module)
      }} />}
      {page === 'resume' && <ResumeAnalyzer sourceId={analyzerSource} onPractice={(report) => {
        setInterviewSource(report)
        navigate('setup')
      }} />}
        </Suspense>
      </WorkspaceErrorBoundary>

    </main>
  )
}

export default WorkspaceContent
