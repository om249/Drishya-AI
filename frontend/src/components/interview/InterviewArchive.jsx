import { useEffect, useRef, useState } from 'react'
import { api } from '../../services/api'
import { ErrorMessage } from '../common/Feedback'
import { formatDate, useResource } from '../practice/practiceApi'
import { deleteClip, downloadBlob, listClips, listSpeechMetrics, loadClip, recordFilename, updateClip } from './liveArchive'
import './NovaLive.css'

function timestamp(seconds) {
  const total = Math.max(0, Math.floor(seconds))
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0')
}

function transcript(turns) {
  return turns.flatMap(({ question, answer_text: answer, evaluation }) => [
    { id: question.id + '-question', question, speaker: 'Nova', text: question.question_text, type: 'question' },
    ...(question.clarification ? [{ id: question.id + '-clarification', question, speaker: 'Nova', text: question.clarification, type: 'clarification' }] : []),
    ...(answer ? [{ id: question.id + '-answer', question, speaker: 'You', text: answer, type: 'answer', score: evaluation?.score }] : []),
  ])
}

function metricsSummary(items) {
  const duration = items.reduce((sum, item) => sum + item.seconds, 0)
  const words = items.reduce((sum, item) => sum + item.words, 0)
  return {
    duration, words, rate: duration >= 5 ? Math.round(words * 60 / duration) : null,
    fillers: items.reduce((sum, item) => sum + item.fillerCount, 0), pauses: items.reduce((sum, item) => sum + item.pauses, 0),
  }
}

function Replay({ selected, turns, clip, clipChanged, measurements, close }) {
  const dialog = useRef(null)
  const player = useRef(null)
  const [stream, setStream] = useState(null)
  const [failure, setFailure] = useState('')
  const [query, setQuery] = useState('')
  const [current, setCurrent] = useState(0)
  const [rename, setRename] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [rate, setRate] = useState(1)
  const entries = transcript(turns)
  const filtered = entries.filter((entry) => (entry.speaker + ' ' + entry.text).toLowerCase().includes(query.trim().toLowerCase()))
  const activeChapter = clip?.chapters.filter((chapter) => chapter.time <= current).at(-1)
  const measurementsHere = measurements.filter((item) => item.interviewId === selected.id)
  const previous = measurements.filter((item) => item.interviewId !== selected.id && item.date < (measurementsHere.at(-1)?.date ?? 0))
    .sort((first, second) => second.date - first.date)[0]?.interviewId
  const report = metricsSummary(measurementsHere)
  const older = previous ? metricsSummary(measurements.filter((item) => item.interviewId === previous)) : null

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  useEffect(() => {
    if (!clip) return
    let open = true
    let url
    loadClip(clip).then((blob) => {
      if (!open) return
      if (!blob.size) throw new Error('This recording contains no recovered browser media.')
      url = URL.createObjectURL(blob)
      setStream({ id: clip.id, url })
    }).catch(() => { if (open) setFailure('This browser could not open the saved recording.') })
    return () => {
      open = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [clip])

  function seek(time) {
    if (player.current?.readyState >= 1) player.current.currentTime = Math.max(0, time)
  }

  const source = stream?.id === clip?.id ? stream?.url : null
  const Element = clip?.mode === 'video' ? 'video' : 'audio'
  return <dialog className="interview-confirm live-replay practice-stack" ref={dialog} onClose={close} aria-labelledby="replay-title">
    <div className="practice-row"><h2 id="replay-title">Interview Replay</h2><button className="secondary-btn" type="button"
      onClick={() => dialog.current.close()} autoFocus>Close replay</button></div>
    <p>{selected.role} · {selected.subject} · {formatDate(selected.started_at || selected.created_at)}</p>
    {failure && <ErrorMessage message={failure} />}
    {clip && <section className="practice-stack">
      <h3>{clip.title}</h3>
      <p className="muted">{timestamp(clip.duration)} · Saved in this browser{clip.status === 'recording' ? ' · Recovered partial recording' : ''}</p>
      {source && <Element className="live-player" src={source} ref={player} controls playsInline
        onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => { event.currentTarget.playbackRate = rate }}
        onError={() => setFailure('This browser could not decode the recording. You can download the saved file.')} />}
      <div className="workspace-actions">
        <label className="field-label">Playback speed<select className="field-input" value={rate} onChange={(event) => {
          const speed = Number(event.target.value)
          setRate(speed)
          if (player.current) player.current.playbackRate = speed
        }}>
          {[.75, 1, 1.25, 1.5, 2].map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
        </select></label>
        {source && <a className="secondary-btn" href={source} download={recordFilename(clip)}>Download clip</a>}
        <button className="secondary-btn" type="button" onClick={() => setConfirmDelete(!confirmDelete)}>Delete recording</button>
      </div>
      {confirmDelete && <div className="workspace-actions"><p>Delete this browser’s copy?</p>
        <button className="secondary-btn" type="button" onClick={() => setConfirmDelete(false)}>Keep recording</button>
        <button className="primary-btn" type="button" onClick={async () => {
          try { await deleteClip(clip); clipChanged(null) } catch { setFailure('Could not delete the local recording.') }
        }}>Delete local copy</button>
      </div>}
      <form className="workspace-actions" onSubmit={async (event) => {
        event.preventDefault()
        if (!rename.trim()) return
        try {
          const next = { ...clip, title: rename.trim() }
          await updateClip(next)
          clipChanged(next)
          setRename('')
        } catch { setFailure('Could not rename the local recording.') }
      }}>
        <label className="field-label">Recording name<input className="field-input" maxLength={120} value={rename} onChange={(event) => setRename(event.target.value)} /></label>
        <button className="secondary-btn" disabled={!rename.trim()}>Rename recording</button>
      </form>
      {clip.chapters.length > 0 && <div className="practice-stack"><h3>Recording chapters</h3>
        <div className="workspace-actions">
          {clip.chapters.map((chapter, index) => <button key={index} className="secondary-btn" type="button"
            aria-current={activeChapter === chapter} onClick={() => seek(chapter.time)}>
            {timestamp(chapter.time)} · {chapter.kind === 'answer' ? 'Answer submitted' : chapter.kind === 'clarification' ? 'Clarification' : 'Question'} {chapter.number}
          </button>)}
        </div>
      </div>}
    </section>}
    {entries.length > 0 && <section className="practice-stack">
      <h3>Interview transcript</h3>
      <label className="field-label">Search transcript<input value={query} className="field-input" onChange={(event) => setQuery(event.target.value)} /></label>
      <div className="workspace-actions">
        <button className="secondary-btn" type="button" onClick={() => downloadBlob(new Blob(
          [entries.map((entry) => entry.speaker + ' · Q' + entry.question.sequence_number + '\n' + entry.text).join('\n\n')],
          { type: 'text/plain;charset=utf-8' },
        ), 'nova-interview-' + selected.id + '.txt')}>Download transcript TXT</button>
        {navigator.clipboard && <button className="secondary-btn" type="button" onClick={() => {
          void navigator.clipboard.writeText(entries.map((entry) => entry.speaker + ': ' + entry.text).join('\n\n'))
            .catch(() => setFailure('Clipboard access is unavailable. Download the transcript instead.'))
        }}>Copy transcript</button>}
      </div>
      <div className="live-transcript" tabIndex={0}>
        {filtered.length === 0 && <p>No matching transcript entries.</p>}
        {filtered.map((entry) => {
          const marker = clip?.chapters.find((chapter) => chapter.questionId === entry.question.id && chapter.kind === 'question')
          return <article key={entry.id} className="practice-inset" aria-current={activeChapter?.questionId === entry.question.id}>
            <div className="practice-row"><strong>{entry.speaker} · Question {entry.question.sequence_number}</strong>
              {entry.score != null && <span>{entry.score}/10</span>}
              {marker && entry.type === 'question' && <button className="secondary-btn" type="button"
                onClick={() => seek(marker.time)}>Seek to {timestamp(marker.time)}</button>}
            </div>
            <p>{entry.text}</p>
          </article>
        })}
      </div>
    </section>}
    {measurementsHere.length > 0 && <section className="practice-stack">
      <h3>Communication practice</h3>
      <p>Estimated from browser dictation for {measurementsHere.length} submitted {measurementsHere.length === 1 ? 'answer' : 'answers'}.</p>
      <p>{report.words} recognized words · {report.fillers} detected fillers · {report.pauses} detected pauses within answers
        {report.rate != null ? ' · About ' + report.rate + ' words/min' : ''}</p>
      {older?.rate != null && report.rate != null && <p>Previous measured session · {older.rate} words/min · {older.fillers} detected fillers.</p>}
    </section>}
  </dialog>
}

const filters = [
  ['all', 'All modes'], ['written', 'Written'], ['voice', 'Voice'], ['video', 'Video'],
  ['recorded', 'Recorded on this device'], ['resume', 'Resume-based'], ['job', 'Job-based'],
]

export default function InterviewArchive({ interviews, current, turns: currentTurns }) {
  const owner = useResource('/users/me')
  const account = owner.value?.id
  const [clips, setClips] = useState([])
  const [measurements, setMeasurements] = useState([])
  const [filter, setFilter] = useState('all')
  const [older, setOlder] = useState([])
  const [hasMore, setHasMore] = useState(true)
  const [state, setState] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!account || !window.indexedDB) return
    let open = true
    Promise.all([listClips(account), listSpeechMetrics(account)]).then(([recordings, metrics]) => {
      if (!open) return
      setClips(recordings.filter((clip) => clip.bytes > 0))
      setMeasurements(metrics)
    }).catch(() => { if (open) setError('This browser could not access local recordings.') })
    return () => { open = false }
  }, [account])

  function recordings(id) { return clips.filter((clip) => clip.interviewId === id).sort((a, b) => b.created - a.created) }

  async function open(selected, clip = null) {
    if (loading) return
    setLoading(true)
    setError('')
    try {
      const snapshot = await api('/interviews/' + selected.id + '/state').catch((failure) => {
        if (current?.id !== selected.id) throw failure
        return { interview: current, turns: currentTurns || [] }
      })
      setState({ selected: snapshot.interview, turns: snapshot.turns, clip })
    } catch (failure) {
      setError(failure.message)
    } finally { setLoading(false) }
  }

  function clipChanged(value) {
    const id = state.clip?.id
    setClips((items) => value ? items.map((item) => item.id === id ? value : item) : items.filter((item) => item.id !== id))
    setState({ ...state, clip: value })
  }

  const history = [...new Map([...(interviews || []), ...older].map((item) => [item.id, item])).values()]
  const items = current ? [current] : history.filter((interview) => {
    if (filter === 'recorded') return recordings(interview.id).length > 0
    if (filter === 'resume') return interview.resume_id
    if (filter === 'job') return interview.job_description_id
    return filter === 'all' || filter === interview.mode
  })

  return <section className="practice-panel practice-stack">
    <h2>Interview Replay</h2>
    <p className="muted">Review questions, submitted answers, and any recordings saved in this browser.</p>
    {error && <ErrorMessage message={error} />}
    {!current && <label className="field-label">Filter interview history<select className="field-input" value={filter} onChange={(event) => setFilter(event.target.value)}>
      {filters.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
    </select></label>}
    {!items.length && <p className="muted">No matching interviews.</p>}
    {items.map((item) => <article className="practice-inset practice-stack" key={item.id}>
      {!current && <div><h3>{item.role} · {item.subject}</h3><p className="muted">{formatDate(item.started_at || item.created_at)} · {item.mode} · {item.status.replaceAll('_', ' ')}
        {item.overall_score !== null && ' · ' + item.overall_score + '/10'}</p></div>}
      <div className="workspace-actions">
        <button className="secondary-btn" type="button" disabled={loading} onClick={() => open(item)}>View transcript</button>
        {recordings(item.id).map((clip, index) => <button key={clip.id} className="secondary-btn" type="button" disabled={loading} onClick={() => open(item, clip)}>
          Replay {clip.mode === 'video' ? 'video' : 'audio'} {index + 1}
        </button>)}
      </div>
    </article>)}
    {!current && hasMore && (interviews?.length || 0) >= 50 && <div className="workspace-actions">
      <button className="secondary-btn" type="button" disabled={loading} onClick={async () => {
        setLoading(true)
        setError('')
        try {
          const page = await api('/interviews?limit=50&offset=' + (interviews.length + older.length))
          setOlder((stored) => [...stored, ...page])
          setHasMore(page.length === 50)
        } catch (failure) {
          setError(failure.message)
        } finally { setLoading(false) }
      }}>Load older interviews</button>
    </div>}
    {state && <Replay key={state.clip?.id || 'transcript'} {...state} clipChanged={clipChanged}
      measurements={measurements} close={() => setState(null)} />}
  </section>
}
