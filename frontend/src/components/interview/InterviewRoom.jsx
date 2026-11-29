import { useEffect, useRef, useState } from 'react'
import InterviewMedia from './InterviewMedia'
import {
  CheckCircle2,
  Clock3,
  MessageSquare,
  Sparkles,
} from 'lucide-react'

import { api } from '../../services/api'
import { ErrorMessage } from '../common/Feedback'
import { NovaMark } from '../common/Brand'

export default function InterviewRoom({ session, onComplete, onCancel }) {
  const [question, setQuestion] = useState(session.question)
  const [answer, setAnswer] = useState('')
  const [evaluation, setEvaluation] = useState(session.evaluation || null)
  const [turns, setTurns] = useState(session.turns || [])
  const endDialog = useRef(null)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const hasAnswers = turns.some((item) => item.evaluation)
  const startedAt = Date.parse(session.interview.started_at)
  const elapsed = Math.max(0, Math.floor((now - (Number.isFinite(startedAt) ? startedAt : now)) / 1000))
  const timerLabel = Math.floor(elapsed / 60) + ':' + String(elapsed % 60).padStart(2, '0')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const questionNumber = question.sequence_number
  const totalQuestions = session.interview.question_count || 5
  const isLastQuestion = questionNumber >= totalQuestions
  const progress = Math.min(
    (questionNumber / totalQuestions) * 100,
    100
  )

  async function submitAnswer(e) {
    e.preventDefault()

    if (!answer.trim()) return

    setBusy(true)
    setError('')

    try {
      const result = await api(
        `/interviews/${session.interview.id}/answer`,
        {
          method: 'POST',
          body: JSON.stringify({
            question_id: question.id,
            answer_text: answer.trim(),
          }),
        }
      )

      setEvaluation(result)
      setTurns((items) => [...items.filter((item) => item.question.id !== question.id), { question, evaluation: result }])
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function nextQuestion() {
    setBusy(true)
    setError('')

    try {
      const next = await api(
        `/interviews/${session.interview.id}/next-question?after_question_id=${question.id}`,
        { method: 'POST' }
      )

      setQuestion(next)
      setAnswer('')
      setEvaluation(null)
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function finishInterview() {
    setBusy(true)
    setError('')

    try {
      const endpoint = hasAnswers ? 'complete' : 'cancel'
      const result = await api(
        '/interviews/' + session.interview.id + '/' + endpoint,
        { method: 'POST' }
      )

      if (hasAnswers) onComplete({ ...result, turns })
      else onCancel()
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-content interview-page" data-mode={session.interview.mode || "written"}>
      <div className="interview-topbar">
        <div>
          <span className="section-kicker">Live interview</span>
          <h1>Nova is interviewing you</h1>
        </div>

        <div className="interview-meta">
          <span>
            <MessageSquare size={16} />
            Question {questionNumber} of {totalQuestions}
          </span>

          <span>
            <Clock3 size={16} />
            <time aria-label="Elapsed interview time">{timerLabel}</time>
          </span>
        </div>
      </div>

      <div className="interview-layout">
        <aside className="interview-sidebar">
          <div className="nova-profile">
<NovaMark />

            <div>
              <strong>Nova</strong>
              <span>AI Interviewer</span>
            </div>
          </div>

          <div className="interview-info">
            <div>
              <span>Role</span>
              <strong>{session.interview.role}</strong>
            </div>

            <div>
              <span>Subject</span>
              <strong>{session.interview.subject}</strong>
            </div>

            <div>
              <span>Mode</span>
              <strong>{session.interview.mode || 'written'}</strong>
            </div>
          </div>

          {turns.some((item) => item.question.id !== question.id && item.evaluation) && (
            <details className="interview-tip">
              <summary>Previous questions</summary>
              {turns.filter((item) => item.question.id !== question.id && item.evaluation).map((item) => (
                <p key={item.question.id}><strong>{item.question.sequence_number}. {item.question.question_text}</strong><br />{item.evaluation.feedback}</p>
              ))}
            </details>
          )}

            {session.interview.mode === 'video' && (
              <InterviewMedia
                mode={session.interview.mode}
                busy={busy}
                question={question.question_text}
                onTranscript={(text) => setAnswer((value) => (value ? value + ' ' + text.trim() : text.trim()).slice(0, 10000))}
                canAnswer={!evaluation && !busy}
              />
            )}

          {(!session.interview.mode || session.interview.mode === 'written') && <p className="nova-status" data-active={busy} role="status">
            <i />{busy ? 'Nova is working on your response' : evaluation ? 'Feedback ready' : 'Ready for your answer'}
          </p>}
        </aside>

        <section className="question-area" aria-label="Interview question">
          <div className="question-card">
            <div className="question-progress">
              <div className="question-progress-info">
                <span>Interview progress</span>
                <strong>
                  {questionNumber}/{totalQuestions}
                </strong>
              </div>

              <progress value={progress} max="100" aria-label="Interview progress" />
            </div>
            <div className="question-label">
              <span>
                QUESTION {String(questionNumber).padStart(2, '0')}
              </span>
              <span>{question.difficulty}</span>
            </div>

            <h2>{question.question_text}</h2>

            {session.interview.mode === 'voice' && (
              <InterviewMedia
                mode={session.interview.mode}
                busy={busy}
                question={question.question_text}
                onTranscript={(text) => setAnswer((value) => (value ? value + ' ' + text.trim() : text.trim()).slice(0, 10000))}
                canAnswer={!evaluation && !busy}
              />
            )}

            {!evaluation ? (
              <form onSubmit={submitAnswer}>
                <textarea
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  aria-label="Interview answer"
                  maxLength={10000}
                  placeholder="Type or edit your answer"
                  className="answer-box"
                  rows={10}
                  disabled={busy}
                />

                <div className="answer-footer">
                  <span>{answer.length} characters</span>

                  <button
                    disabled={busy || !answer.trim()}
                    className="primary-btn"
                  >
                    {busy ? (
                      <>
                        <span className="spinner" />
                        Nova is evaluating…
                      </>
                    ) : (
                      <>
                        Submit answer
                      </>
                    )}
                  </button>
                </div>
              </form>
            ) : (
              <Evaluation
                evaluation={evaluation}
                busy={busy}
                onNext={nextQuestion}
                onComplete={() => endDialog.current?.showModal()}
                isLastQuestion={isLastQuestion}
              />
            )}
          </div>

          {!evaluation && (
            <button type="button" className="secondary-btn" disabled={busy} onClick={() => endDialog.current?.showModal()}>{hasAnswers ? 'Finish interview' : 'End interview'}</button>
          )}
          <dialog className="interview-confirm" ref={endDialog} aria-labelledby="end-title">
            <h2 id="end-title">Finish this interview?</h2>
            <p>{hasAnswers ? 'Your results will include the answers you’ve submitted.' : 'This ends the session before any answers are submitted.'}</p>
            <div className="workspace-actions">
              <button type="button" className="secondary-btn" onClick={() => endDialog.current.close()} autoFocus>Keep practicing</button>
              <button type="button" className="primary-btn" onClick={() => {
                endDialog.current.close()
                void finishInterview()
              }}>{hasAnswers ? 'Finish and view results' : 'End interview'}</button>
            </div>
          </dialog>
          {error && <ErrorMessage message={error} />}
        </section>
      </div>
    </div>
  )
}

function Evaluation({ evaluation, busy, onNext, onComplete, isLastQuestion, }) {
  const score = evaluation.score

  return (
    <div className="evaluation">
      <div className="evaluation-header">
        <div>
          <span className="section-kicker">Nova's evaluation</span>
          <h3>Here's how you did</h3>
        </div>

        <div className="score-ring">
          <strong>{score}</strong>
          <span>/10</span>
        </div>
      </div>

      <div className="evaluation-grid">
        <ScoreItem
          label="Technical accuracy"
          value={evaluation.technical_accuracy}
        />

        <ScoreItem
          label="Relevance"
          value={evaluation.relevance}
        />

        <ScoreItem
          label="Completeness"
          value={evaluation.completeness}
        />

        <ScoreItem
          label="Clarity"
          value={evaluation.clarity}
        />
      </div>

      <div className="feedback-block">
        <h4>Nova's feedback</h4>
        <p>{evaluation.feedback}</p>
      </div>

      <div className="feedback-columns">
        <FeedbackList
          title="Strengths"
          items={evaluation.strengths}
          positive
        />

        <FeedbackList
          title="Improve next"
          items={[
            ...(evaluation.weaknesses || []),
            ...(evaluation.missing_concepts || []),
          ]}
        />
      </div>

      {evaluation.improvement_suggestions?.length > 0 && (
        <div className="improvement-box">
          <Sparkles size={18} />

          <div>
            <strong>Recommended improvement</strong>

            {evaluation.improvement_suggestions.map((item) => (
              <p key={item}>{item}</p>
            ))}
          </div>
        </div>
      )}

      <div className="evaluation-actions">
        <button
          disabled={busy}
          onClick={onComplete}
          className="secondary-btn"
        >
          <CheckCircle2 size={18} />
          Finish interview
        </button>

        {!isLastQuestion && (
        <button
          disabled={busy}
          onClick={onNext}
          className="primary-btn"
        >
          Next question
        </button>
        )}
      </div>
    </div>
  )
}

function ScoreItem({ label, value }) {
  return (
    <div className="score-item">
      <div>
        <span>{label}</span>
        <strong>{value}/10</strong>
      </div>

      <div className="progress-track">
        <div
          className="progress-fill"
          style={{ width: `${value * 10}%` }}
        />
      </div>
    </div>
  )
}

function FeedbackList({ title, items, positive = false }) {
  return (
    <div className="feedback-list">
      <h4>{title}</h4>

      {items?.length ? (
        items.map((item) => (
          <div key={item}>
            <CheckCircle2
              size={16}
              className={positive ? 'icon-positive' : 'icon-neutral'}
            />
            <span>{item}</span>
          </div>
        ))
      ) : (
        <p className="muted">Nothing specific here.</p>
      )}
    </div>
  )
}