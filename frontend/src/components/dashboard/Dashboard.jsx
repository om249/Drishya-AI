import { Activity, BookOpen, Braces, CalendarClock, FileText, MessageSquare, Target } from 'lucide-react'
import { NovaMark } from '../common/Brand'
import ScoreChart from '../common/ScoreChart'
import { PracticeLayout } from '../practice/PracticeLayout'
import { formatDate, useResource } from '../practice/practiceApi'

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const links = [
  { id: 'resume', title: 'Review a resume', text: 'Compare your experience with a role', Icon: FileText },
  { id: 'assessments', title: 'Take an assessment', text: 'Practice with timed questions', Icon: Target },
  { id: 'coding', title: 'Open Coding Arena', text: 'Work through a technical problem', Icon: Braces },
  { id: 'learning', title: 'Continue learning', text: 'Follow a career roadmap', Icon: BookOpen },
]

export default function Dashboard({ start, navigate, viewResult, viewingResult }) {
  const resource = useResource('/analytics')
  const data = resource.value
  const name = data?.display_name?.trim().split(/\s+/)[0]
  const match = data?.matches?.[0]
  const roadmaps = data?.roadmaps?.reduce((total, item) => total + item.completed_stages, 0)
  const points = [...(data?.interview_history || [])].reverse().map((item) => ({
    id: item.id, label: item.subject, value: item.overall_score,
    shortLabel: item.completed_at ? dateFormat.format(new Date(item.completed_at)) : item.subject,
  }))
  const metrics = [
    { title: 'Interviews completed', value: data?.completed_interviews, detail: data?.average_interview_score == null ? 'Start with a Nova interview' : data.average_interview_score + '/10 average score', Icon: MessageSquare, page: 'analytics' },
    { title: 'Latest resume match', value: match?.score != null ? match.score + '%' : null, detail: match?.job || 'Match a resume to a saved role', Icon: FileText, page: 'resume' },
    { title: 'Coding problems practiced', value: data?.coding?.problems_practiced, detail: data?.coding?.submissions ? data.coding.submissions + ' saved submissions' : 'Open the problem library', Icon: Braces, page: 'coding' },
    { title: 'Learning stages completed', value: roadmaps, detail: 'Track your career roadmap', Icon: BookOpen, page: 'learning' },
  ]

  return <PracticeLayout title={name ? 'Welcome, ' + name : 'Your overview'} description="See what you’ve practiced and decide what to work on next." resource={resource} className="dashboard-page">
    {data && <>
      <section className="dashboard-nova" aria-labelledby="meet-nova">
        <div className="dashboard-nova-copy">
          <div className="eyebrow nova-overline"><NovaMark /> Nova AI</div>
          <h2 id="meet-nova">Get ready for your next interview</h2>
          <p>Pick a role and practice with questions that adapt to your answers.</p>
          <div className="workspace-actions">
            <button type="button" className="primary-btn" onClick={start}>Start mock interview</button>
            <button type="button" className="ghost-btn" onClick={() => navigate('nova')}>Meet Nova</button>
          </div>
        </div>
        <div className="dashboard-nova-art" aria-hidden="true"><div className="visual-grid" /><NovaMark size="large" /></div>
      </section>

      <section className="dashboard-metrics" aria-label="Preparation at a glance">
        {metrics.map(({ title, value, detail, Icon, page }) => <button type="button" className="dashboard-metric" onClick={() => navigate(page)} key={title}>
          <span className="metric-heading"><Icon size={17} aria-hidden="true" />{title}</span>
          <strong>{value ?? '—'}</strong><small>{detail}</small>
        </button>)}
      </section>

      <div className="dashboard-columns">
        <section className="practice-panel practice-stack dashboard-performance">
          <div className="practice-row"><div><h2>Interview performance</h2><p className="muted">Scores from your recent completed interviews</p></div><button type="button" className="secondary-btn" onClick={() => navigate('analytics')}>View performance</button></div>
          <ScoreChart points={points} label="Recent interview scores out of ten" empty="Complete an interview with Nova to see how your scores change over time." />
          {data.interview_history?.slice(0, 3).map((item) => <div key={item.id} className="practice-row history-row">
            <div><strong>{item.role}</strong><p className="muted">{item.subject} · {formatDate(item.completed_at)}</p></div>
            <button type="button" className="text-btn" disabled={viewingResult} onClick={() => viewResult(item.id)}>View result</button>
          </div>)}
        </section>

        <aside className="practice-panel practice-stack next-panel">
          <h2>Your next step</h2>
          {data.next_steps?.[0] && <p className="next-suggestion">{data.next_steps[0]}</p>}
          <div className="next-links">
            {links.map(({ id, title, text, Icon }) => <button type="button" onClick={() => navigate(id)} key={id}>
              <Icon size={19} aria-hidden="true" /><span><strong>{title}</strong><small>{text}</small></span>
            </button>)}
          </div>
        </aside>
      </div>

      <section className="practice-panel practice-stack dashboard-activity">
        <div className="practice-row"><h2>Recent activity</h2><Activity size={18} aria-hidden="true" /></div>
        {data.recent_activity?.length ? <ul className="activity-rows">
          {data.recent_activity.slice(0, 5).map((item, index) => <li key={index}><CalendarClock size={16} aria-hidden="true" /><span>{item.label}</span><time dateTime={item.at}>{formatDate(item.at)}</time></li>)}
        </ul> : <p className="muted">Your activity will appear here as you practice, learn, and compare resumes.</p>}
      </section>
    </>}
  </PracticeLayout>
}
