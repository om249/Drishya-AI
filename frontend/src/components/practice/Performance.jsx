import ScoreChart from '../common/ScoreChart'
import { PracticeLayout } from './PracticeLayout'
import { formatDate, readable, useResource } from './practiceApi'

function ScoreRows({ rows, empty, max = 100, unit = '%', series = 'rust' }) {
  if (!rows.length) return <p className="muted">{empty}</p>
  return <div className="practice-stack">
    {rows.map(({ label, value, key }, index) => <div className={'metric-row chart-' + series} key={key || index}>
      <div className="practice-row"><span>{label}</span><strong>{value == null ? 'N/A' : value + unit}</strong></div>
      {value != null && <progress aria-label={label} max={max} value={value} />}
    </div>)}
  </div>
}

export default function Performance() {
  const resource = useResource('/analytics')
  const data = resource.value
  return (
    <PracticeLayout title="My Performance" description="Track your progress across interviews, assessments, resumes, coding, and learning." resource={resource}>
      {data && <>
        <div className="practice-stat-grid">
          {[
            ['Interviews completed', data.completed_interviews],
            ['Average interview score', data.average_interview_score == null ? '—' : data.average_interview_score + '/10'],
            ['Coding problems practiced', data.coding.problems_practiced],
            ['Roadmap stages completed', data.roadmaps.reduce((sum, item) => sum + item.completed_stages, 0)],
          ].map(([label, value]) => <article className="practice-panel practice-stat" key={label}><strong>{value}</strong><span>{label}</span></article>)}
        </div>
        <div className="practice-stat-grid wide">
          <section className="practice-panel practice-stack">
            <h2>Recent interview scores</h2>
            <ScoreChart label="Interview scores over time" empty="Complete a Nova interview to see your scores." points={[...data.interview_history].reverse().map((item) => ({
              id: item.id, label: item.subject + ' · ' + formatDate(item.completed_at), shortLabel: item.completed_at ? new Date(item.completed_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : item.subject, value: item.overall_score,
            }))} />
            <h3>Interview difficulty</h3>
            <ScoreRows max={Math.max(1, ...Object.values(data.difficulty_distribution))} unit="" empty="Your completed interviews will appear here." rows={Object.entries(data.difficulty_distribution).map(([label, value]) => ({ label: readable(label), value }))} />
          </section>
          <section className="practice-panel practice-stack">
            <h2>Interview performance by topic</h2>
            <ScoreRows series="blue" empty="Topic scores appear after you complete an interview." rows={data.topic_performance.map((item) => ({
              label: item.topic + ' · ' + item.attempts + ' answers', value: item.score,
            }))} />
            {data.strengths.length > 0 && <p><strong>Strengths</strong> · {data.strengths.join(', ')}</p>}
            {data.weaknesses.length > 0 && <p><strong>Areas to improve</strong> · {data.weaknesses.join(', ')}</p>}
          </section>
          <section className="practice-panel practice-stack">
            <h2>Assessment performance</h2>
            <ScoreRows series="green" empty="Take an assessment to establish a topic score." rows={data.assessments.map((item) => ({
              label: readable(item.topic) + ' · ' + item.attempts + ' attempts', value: item.average,
            }))} />
          </section>
          <section className="practice-panel practice-stack">
            <h2>Resume compatibility</h2>
            <ScoreRows series="plum" empty="Run a resume match to compare your documents with a role." rows={data.matches.map((item) => ({
              label: item.job + ' · ' + formatDate(item.at), value: item.score,
            }))} />
          </section>
          <section className="practice-panel practice-stack">
            <h2>Learning and coding</h2>
            <p>{data.coding.submissions} saved coding submissions</p>
            <ScoreRows max={3} unit="/3" empty="Mark roadmap stages complete to see progress." rows={data.roadmaps.map((item) => ({
              label: item.path, value: item.completed_stages,
            }))} />
          </section>
          <section className="practice-panel practice-stack">
            <h2>Next steps</h2>
            {data.next_steps.length ? <ul>{data.next_steps.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p className="muted">Keep practicing to build your activity history.</p>}
            <h3>Recent activity</h3>
            {data.recent_activity.length ? <ul>{data.recent_activity.map((item, index) => <li key={index}>{item.label} · {formatDate(item.at)}</li>)}</ul> : <p className="muted">Your activity will appear here.</p>}
          </section>
        </div>
      </>}
    </PracticeLayout>
  )
}
