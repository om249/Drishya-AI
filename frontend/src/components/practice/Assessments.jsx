import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import { ErrorMessage } from '../common/Feedback'
import { PracticeLayout } from './PracticeLayout'
import { formatDate, post, readable, useAction, useResource } from './practiceApi'

export default function Assessments({ initialTopic }) {
  const catalog = useResource('/assessments/catalog')
  const history = useResource('/assessments/attempts')
  const [attempt, setAttempt] = useState(null)
  const [answers, setAnswers] = useState([])
  const answered = answers.filter((answer) => answer != null).length
  const [now, setNow] = useState(Date.now)
  const action = useAction()
  const seconds = attempt ? Math.max(0, Math.ceil((Date.parse(attempt.deadline) - now) / 1000)) : 0

  useEffect(() => {
    if (!attempt || attempt.submitted_at) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [attempt])

  function show(value) {
    setNow(Date.now())
    setAttempt(value)
    setAnswers(value.selected_answers || Array(value.questions.length).fill(null))
  }

  function start(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    action.run(async () => {
      show(await post('/assessments/attempts', {
        topic: form.get('topic'), difficulty: form.get('difficulty'),
        source: form.get('source'), duration_seconds: Number(form.get('minutes')) * 60,
      }))
      history.refresh()
    })
  }

  function choose(index, choice) {
    action.run(async () => {
      await api('/assessments/attempts/' + attempt.id + '/draft', {
        method: 'PATCH', body: JSON.stringify({ index, choice }),
      })
      setAnswers((items) => items.map((item, position) => position === index ? choice : item))
    })
  }

  function submit(event) {
    event.preventDefault()
    action.run(async () => {
      show(await post('/assessments/attempts/' + attempt.id + '/submit', { answers }))
      history.refresh()
    })
  }

  return (
    <PracticeLayout title="Assessments" description="Practice timed questions and review the reasoning behind each answer." resource={catalog}>
      {action.error && <ErrorMessage message={action.error} />}
      {!attempt && catalog.value && (
        <form className="practice-panel practice-form" onSubmit={start}>
          <label className="field-label">Topic<select name="topic" className="field-input" defaultValue={initialTopic || undefined}>
            {catalog.value.topics.map((item) => <option value={item} key={item}>{readable(item)}</option>)}
          </select></label>
          <label className="field-label">Difficulty<select name="difficulty" className="field-input">
            {catalog.value.difficulties.map((item) => <option value={item} key={item}>{readable(item)}</option>)}
          </select></label>
          <label className="field-label">Question source<select name="source" className="field-input">
            <option value="curated">Curated questions</option><option value="nova">Generate with Nova</option>
          </select></label>
          <label className="field-label">Time limit (minutes)<input name="minutes" className="field-input" type="number" min={1} max={30} defaultValue={5} required /></label>
          <p className="field-hint span-all">The timer starts when you begin. Your choices are saved as you answer.</p>
          <button className="primary-btn" disabled={action.busy}>{action.busy ? 'Preparing…' : 'Start assessment'}</button>
        </form>
      )}
      {attempt && (
        <form className="practice-panel practice-stack" onSubmit={submit}>
          <div className="practice-row">
            <h2>{readable(attempt.topic)} · {readable(attempt.difficulty)}</h2>
            {attempt.submitted_at
              ? <strong>{attempt.score}% scored</strong>
              : <time className="quiz-timer">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} remaining</time>}
          </div>
          {!attempt.submitted_at && <>
            <p className="muted">{answered} of {attempt.questions.length} questions answered</p>
            <progress value={answered} max={attempt.questions.length} aria-label="Questions answered" />
            <nav className="assessment-steps" aria-label="Questions">
              {attempt.questions.map((question, index) => <button type="button" key={question.text}
                className={answers[index] == null ? undefined : 'answered'}
                aria-label={'Go to question ' + (index + 1) + (answers[index] == null ? ', unanswered' : ', answered')}
                onClick={() => document.getElementById('quiz-question-' + index)?.focus()}>{index + 1}</button>)}
            </nav>
          </>}
          {attempt.questions.map((question, index) => (
            <fieldset className="quiz-question" id={'quiz-question-' + index} tabIndex={-1} key={question.text} disabled={Boolean(attempt.submitted_at) || !seconds || action.busy}>
              <legend>{index + 1}. {question.text}</legend>
              {question.options.map((option, choice) => (
                <label key={option}>
                  <input type="radio" name={'question-' + index} value={choice} checked={answers[index] === choice}
                    onChange={() => choose(index, choice)} />
                  {option}
                </label>
              ))}
              {attempt.results && <p><strong>Correct answer · {question.options[attempt.results[index].correct_index]}</strong><br />{attempt.results[index].explanation}</p>}
            </fieldset>
          ))}
          {!seconds && !attempt.submitted_at && <p role="status">Time expired. Your saved choices count toward the result.</p>}
          {attempt.next_step && <p>{attempt.next_step}</p>}
          <div className="workspace-actions">
            {!attempt.submitted_at && <button className="primary-btn" disabled={action.busy}>{seconds ? 'Submit answers' : 'View expired result'}</button>}
            <button className="secondary-btn" type="button" disabled={action.busy} onClick={() => setAttempt(null)}>Back to assessments</button>
          </div>
        </form>
      )}
      <section className="practice-panel practice-stack">
        <h2>Attempt history</h2>
        {history.error && <ErrorMessage message={history.error} />}
        {history.value?.length === 0 && <p className="muted">Your attempts will appear here.</p>}
        {history.value?.map((record) => (
          <div className="practice-row" key={record.id}>
            <div><strong>{readable(record.topic)}</strong><p className="muted">{readable(record.difficulty)} · {formatDate(record.started_at)}{record.score == null ? '' : ' · ' + record.score + '%'}</p></div>
            <button type="button" className="secondary-btn" disabled={action.busy} onClick={() => action.run(async () => show(await api('/assessments/attempts/' + record.id)))}>
              {record.submitted_at ? 'Review' : 'Open attempt'}
            </button>
          </div>
        ))}
      </section>
    </PracticeLayout>
  )
}
