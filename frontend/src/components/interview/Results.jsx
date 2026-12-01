import { CheckCircle2, RotateCcw } from 'lucide-react'
import ScoreChart from '../common/ScoreChart'
import InterviewArchive from './InterviewArchive'

const metrics = [
  ['technical_accuracy', 'Technical accuracy', 'blue'],
  ['relevance', 'Relevance', 'rust'],
  ['completeness', 'Completeness', 'green'],
  ['clarity', 'Clarity', 'plum'],
]

function FeedbackList({ title, items }) {
  if (!items?.length) return null
  return <div className="result-feedback-group"><h3>{title}</h3><ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
}

export default function Results({ result, onDashboard, onRetry }) {
  const turns = result.turns?.filter((item) => item.evaluation) || []
  const points = turns.map(({ question, evaluation }, index) => ({
    id: question.id, label: question.question_text, shortLabel: 'Q' + (index + 1), value: evaluation.score,
  }))
  const averages = metrics.map(([key, label, series]) => {
    const scores = turns.map(({ evaluation }) => evaluation[key]).filter(Number.isFinite)
    return { label, series, value: scores.length ? (scores.reduce((sum, value) => sum + value, 0) / scores.length).toFixed(1) : null }
  })

  return <div className="page-content practice-page results-page">
    <header className="results-heading">
      <span className="badge success"><CheckCircle2 size={14} aria-hidden="true" />Interview completed</span>
      <h1>Interview results</h1>
      <p>{result.role} · {result.subject} · <span className="capitalize">{result.difficulty}</span> · <span className="capitalize">{result.mode || 'written'}</span></p>
    </header>
    <section className="result-score-card" aria-labelledby="result-summary">
      <div className="result-score"><h2 id="result-summary">Overall score</h2><strong>{result.overall_score ?? '—'}<small>/10</small></strong><span>{turns.length} {turns.length === 1 ? 'answer' : 'answers'} evaluated</span></div>
      <div className="result-breakdown">
        {averages.map(({ label, value, series }) => <div className={'metric-row chart-' + series} key={label}>
          <div className="practice-row"><span>{label}</span><strong>{value == null ? '—' : value + '/10'}</strong></div>
          {value != null && <progress aria-label={label} max="10" value={value} />}
        </div>)}
      </div>
    </section>
    <section className="practice-panel practice-stack">
      <h2>Scores by question</h2>
      <ScoreChart points={points} label="Individual question scores out of ten" empty="Question scores are unavailable for this interview." />
    </section>
    {turns.length > 0 && <section className="practice-panel practice-stack">
      <h2>Question feedback</h2>
      {turns.map(({ question, evaluation }, index) => <details className="result-feedback" key={question.id} open={index === 0 ? true : undefined}>
        <summary><span>{question.question_text}</span><span className="badge">{evaluation.score}/10</span></summary>
        <div className="result-feedback-body">
          <p>{evaluation.feedback}</p>
          <FeedbackList title="Strengths" items={evaluation.strengths} />
          <FeedbackList title="Areas to improve" items={evaluation.weaknesses} />
          <FeedbackList title="Missing concepts" items={evaluation.missing_concepts} />
          <FeedbackList title="What to practice next" items={evaluation.improvement_suggestions} />
        </div>
      </details>)}
    </section>}
    <InterviewArchive current={result} turns={result.turns} />
    <div className="workspace-actions">
      <button type="button" onClick={onRetry} className="primary-btn"><RotateCcw size={16} aria-hidden="true" />Practice again</button>
      <button type="button" onClick={onDashboard} className="secondary-btn">Back to overview</button>
    </div>
  </div>
}
