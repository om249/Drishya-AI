import { useDeferredValue, useState } from 'react'
import { ErrorMessage } from '../common/Feedback'
import { PracticeLayout } from './PracticeLayout'
import { formatDate, post, readable, useAction, useResource } from './practiceApi'

const emptyCase = { input: '', expected_output: '' }

export default function CodingArena() {
  const catalog = useResource('/coding/problems')
  const history = useResource('/coding/submissions')
  const [search, setSearch] = useState('')
  const term = useDeferredValue(search.trim().toLowerCase())
  const [difficulty, setDifficulty] = useState('')
  const [topic, setTopic] = useState('')
  const [selected, setSelected] = useState('')
  const [language, setLanguage] = useState('Python')
  const [code, setCode] = useState('')
  const [cases, setCases] = useState([])
  const [record, setRecord] = useState(null)
  const action = useAction()
  const problems = catalog.value?.problems || []
  const filtered = problems.filter((item) => (!difficulty || item.difficulty === difficulty)
    && (!topic || item.topic === topic)
    && (item.title + ' ' + item.topic + ' ' + item.description).toLowerCase().includes(term))
  const problem = problems.find((item) => item.id === selected)

  function choose(problemId, submission = null) {
    setSelected(problemId)
    setCode(submission?.code || '')
    setCases(submission?.custom_cases || [])
    if (submission) setLanguage(submission.language)
    setRecord(submission)
  }

  function save(event) {
    event.preventDefault()
    action.run(async () => {
      const item = await post('/coding/submissions', { problem_id: selected, language, code, custom_cases: cases })
      setRecord(item)
      history.refresh()
    })
  }

  return (
    <PracticeLayout title="Coding Arena" description="Practice algorithms, save solutions, and review your reasoning." resource={catalog}>
      <p className="practice-notice">Server-side execution is unavailable. You can save code and test cases and ask Nova for a static review.</p>
      {action.error && <ErrorMessage message={action.error} />}
      {catalog.value && <div className="practice-columns">
        <aside className="practice-panel practice-stack">
          <h2>Problem library</h2>
          <label className="field-label">Search problems<input className="field-input" value={search} onChange={(event) => setSearch(event.target.value)} type="search" /></label>
          <label className="field-label">Difficulty<select className="field-input" value={difficulty} onChange={(event) => setDifficulty(event.target.value)}>
            <option value="">All difficulties</option>
            {['easy', 'medium', 'hard'].map((item) => <option value={item} key={item}>{readable(item)}</option>)}
          </select></label>
          <label className="field-label">Topic<select className="field-input" value={topic} onChange={(event) => setTopic(event.target.value)}>
            <option value="">All topics</option>
            {[...new Set(problems.map((item) => item.topic))].map((item) => <option key={item}>{item}</option>)}
          </select></label>
          {filtered.length === 0 && <p className="muted">No problems match these filters.</p>}
          {filtered.map((item) => <button className="practice-option" type="button" disabled={action.busy} key={item.id} aria-pressed={selected === item.id} onClick={() => choose(item.id)}>
            <strong>{item.title}</strong><span>{readable(item.difficulty)} · {item.topic}</span>
          </button>)}
        </aside>
        {problem ? (
          <form className="practice-panel practice-stack" onSubmit={save}>
            <div className="practice-row"><h2>{problem.title}</h2><span className={'badge ' + ({ easy: 'success', medium: 'warning', hard: 'danger' }[problem.difficulty] || '')}>{readable(problem.difficulty)} · {problem.topic}</span></div>
            <p>{problem.description}</p>
            <div className="practice-inset code-sample">
              <h3>Sample cases</h3>
              {problem.samples.map((item) => <p key={item.input}><code>{item.input}</code><br />Expected <code>{item.expected_output}</code></p>)}
            </div>
            <details><summary>Hint</summary><p>{problem.hint}</p></details>
            <details><summary>Approach and complexity</summary><p>{problem.explanation}</p><p>{problem.complexity}</p></details>
            <label className="field-label">Language<select className="field-input" value={language} onChange={(event) => setLanguage(event.target.value)}>
              {catalog.value.languages.map((item) => <option key={item}>{item}</option>)}
            </select></label>
            <label className="field-label">Solution editor<textarea className="field-input code-editor" spellCheck={false} rows={12} value={code} maxLength={16000} required onChange={(event) => setCode(event.target.value)} /></label>
            <h3>Custom test cases</h3>
            {cases.map((item, index) => <div className="practice-form" key={index}>
              {['input', 'expected_output'].map((field) => <label className="field-label" key={field}>
                {field === 'input' ? 'Input' : 'Expected output'}
                <textarea className="field-input" rows={2} maxLength={2000} value={item[field]} onChange={(event) =>
                  setCases((items) => items.map((value, position) => index === position ? { ...value, [field]: event.target.value } : value))} />
              </label>)}
              <button className="secondary-btn" type="button" onClick={() => setCases((items) => items.filter((_, position) => index !== position))}>Remove case</button>
            </div>)}
            <div className="workspace-actions">
              <button className="secondary-btn" type="button" disabled={cases.length >= 8} onClick={() => setCases([...cases, emptyCase])}>Add test case</button>
              <button className="primary-btn" disabled={!code.trim() || action.busy}>Save submission</button>
            </div>
            {record && <div className="practice-inset">
              <p role="status">Submission saved {formatDate(record.created_at)}</p>
              {record.review ? <>
                <h3>Nova static review</h3><p>{record.review.explanation}</p><p>{record.review.complexity}</p>
                <ul>{record.review.improvement_suggestions.map((item, index) => <li key={index}>{item}</li>)}</ul>
              </> : <button type="button" className="secondary-btn" disabled={action.busy} onClick={() => action.run(async () => {
                const review = await post('/coding/submissions/' + record.id + '/review')
                setRecord({ ...record, review })
                history.refresh()
              })}>Review saved submission with Nova</button>}
            </div>}
          </form>
        ) : <section className="practice-panel"><h2>Select a problem</h2><p className="muted">Pick a problem from the library to open its examples and editor.</p></section>}
      </div>}
      <section className="practice-panel practice-stack">
        <h2>Submission history</h2>
        {history.error && <ErrorMessage message={history.error} />}
        {history.value?.length === 0 && <p className="muted">Saved submissions will appear here.</p>}
        {history.value?.map((item) => <div key={item.id} className="practice-row">
          <div><strong>{problems.find((entry) => entry.id === item.problem_id)?.title || item.problem_id}</strong><p className="muted">{item.language} · {formatDate(item.created_at)}</p></div>
          <button className="secondary-btn" type="button" disabled={action.busy} onClick={() => choose(item.problem_id, item)}>Open solution</button>
        </div>)}
      </section>
    </PracticeLayout>
  )
}
