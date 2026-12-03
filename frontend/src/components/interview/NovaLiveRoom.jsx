import { useEffect, useRef, useState } from 'react'
import {
  Camera, CameraOff, ChevronRight, Clock3, Maximize, Mic, MicOff, Minimize,
  Pause, Play, Radio, Settings2, Square, Volume2,
} from 'lucide-react'
import { ErrorMessage } from '../common/Feedback'
import { usePlatform } from '../../services/platform'
import { api } from '../../services/api'
import { useResource } from '../practice/practiceApi'
import { loadClip, recordFilename, saveSpeechMetric } from './liveArchive'
import { loadSessionPreferences, saveSessionPreferences, useLiveDevices } from './liveDevices'
import LiveSettings, { CameraPreview } from './LiveSettings'
import NovaCore from './NovaCore'
import { useLiveRecorder } from './useLiveRecorder'
import { useLiveSpeech } from './useLiveSpeech'
import './NovaLive.css'

const stateLabels = {
  ready: 'Ready', connecting: 'Starting audio', speaking: 'Nova is speaking',
  listening: 'Listening to your answer', thinking: 'Nova is working', interrupted: 'Nova interrupted',
  paused: 'Interview paused', reconnecting: 'Connection lost', error: 'Action needs attention',
  completed: 'Interview completed',
}

function Action({ label, icon: Icon, children, ...props }) {
  return <button className="live-control" type="button" {...props}>
    {Icon && <Icon size={19} aria-hidden="true" />}<span>{children || label}</span>
  </button>
}

function timingMetric(parts) {
  const tokens = parts.map((part) => part.text.toLowerCase()).join(' ').match(/[\p{L}\p{N}]+/gu) || []
  const fillerCount = parts.map((part) => part.text).join(' ').match(/\b(?:um+|uh+|erm|you know|i mean)\b/gi)?.length || 0
  const seconds = parts.reduce((sum, part) => sum + part.speechSeconds, 0)
  const pauses = parts.reduce((sum, part) => sum + part.pauses, 0)
  return { words: tokens.length, seconds: Math.round(seconds * 10) / 10, fillerCount, pauses }
}

export default function NovaLiveRoom({
  session, question, evaluation, busy, error, elapsed, hasAnswers, onSubmit, onNext, onFinish,
}) {
  const { interview } = session
  const platform = usePlatform()
  const [preferences, setPreferences] = useState(() => session.livePreferences || loadSessionPreferences(interview.id))
  const [answer, setAnswer] = useState('')
  const [consent, setConsent] = useState(false)
  const [recordConsent, setRecordConsent] = useState(false)
  const [savedPreview, setSavedPreview] = useState(null)
  const [micMuted, setMicMuted] = useState(false)
  const [cameraHidden, setCameraHidden] = useState(false)
  const [paused, setPaused] = useState(false)
  const [focused, setFocused] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [settings, setSettings] = useState(false)
  const [questionShown, setQuestionShown] = useState(true)
  const [clarification, setClarification] = useState(null)
  const [clarifying, setClarifying] = useState(false)
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [completed, setCompleted] = useState(false)
  const account = useResource('/users/me')
  const owner = account.value?.id
  const stage = useRef(null)
  const end = useRef(null)
  const levelMeter = useRef(null)
  const answerRef = useRef('')
  const metrics = useRef([])
  const operation = useRef(false)
  const submitLatest = useRef(null)
  const introduced = useRef(question.sequence_number > 1)
  const media = useLiveDevices()
  const speech = useLiveSpeech()
  const recorder = useLiveRecorder({ account: owner, interview })
  const video = interview.mode === 'video'
  const recordingActive = recorder.state !== 'inactive'
  const last = question.sequence_number >= interview.question_count
  const state = completed ? 'completed' : !online ? 'reconnecting' : paused ? 'paused'
    : busy || submitting || clarifying ? 'thinking' : (error || media.error || speech.error) && speech.state === 'ready' ? 'error' : speech.state

  useEffect(() => { saveSessionPreferences(interview.id, preferences) }, [interview.id, preferences])

  useEffect(() => {
    const check = () => setOnline(navigator.onLine)
    const display = () => setFullscreen(document.fullscreenElement === stage.current)
    window.addEventListener('online', check)
    window.addEventListener('offline', check)
    document.addEventListener('fullscreenchange', display)
    return () => {
      window.removeEventListener('online', check)
      window.removeEventListener('offline', check)
      document.removeEventListener('fullscreenchange', display)
    }
  }, [])

  useEffect(() => { recorder.mark(question) }, [question, recorder])

  useEffect(() => {
    const clip = recorder.clip
    if (!clip) return
    let alive = true
    let url
    loadClip(clip).then((blob) => {
      if (!alive || !blob.size) return
      url = URL.createObjectURL(blob)
      setSavedPreview({ id: clip.id, url })
    }).catch(() => { if (alive) setNotice('The browser could not preview the saved clip.') })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [recorder.clip])

  useEffect(() => {
    if (!media.streams.mic) speech.stopRecognition(true)
  }, [media.streams.mic, speech])

  function changeAnswer(text) {
    answerRef.current = text.slice(0, 10000)
    setAnswer(answerRef.current)
  }

  async function listen({ interrupt = false, fresh = false } = {}) {
    if (!consent || !speech.canRecognize || (busy && !fresh) || paused || (evaluation && !fresh) || micMuted || operation.current) return
    if (interrupt) speech.stopSpeech(true)
    const stream = media.streams.mic || await media.enable('mic', preferences)
    if (!stream?.getAudioTracks()[0]?.enabled) return
    speech.listen({
      preferences, track: stream.getAudioTracks()[0], level: media.level,
      onText: (text) => changeAnswer([answerRef.current, text].filter(Boolean).join(' ')),
      onAuto: () => void submitLatest.current?.(answerRef.current),
      onMetrics: (measurement) => metrics.current.push(measurement),
    })
  }

  function read(questionToRead = question, autoListen = false, fresh = false) {
    if (paused || (busy && !fresh)) return
    setClarification(null)
    const intro = introduced.current ? '' : 'Hello, I’m Nova. Let’s begin with the first question. '
    introduced.current = true
    speech.speak(intro + questionToRead.question_text, preferences, autoListen ? () => void listen({ fresh }) : undefined)
  }

  async function clarify() {
    if (clarifying || busy) return
    if (clarification) { setClarification(null); return }
    speech.stopSpeech(true)
    speech.stopRecognition()
    setClarifying(true)
    setQuestionShown(true)
    setNotice('')
    try {
      const result = await api('/interviews/' + interview.id + '/questions/' + question.id + '/clarification', { method: 'POST' })
      setClarification(result.text)
      recorder.mark(question, 'clarification')
    } catch (failure) {
      setNotice(failure.message)
    } finally {
      setClarifying(false)
    }
  }

  async function advance() {
    speech.stopSpeech()
    speech.stopRecognition(true)
    const next = await onNext()
    if (next) {
      changeAnswer('')
      metrics.current = []
      setClarification(null)
      if (preferences.autoAdvance) read(next, consent, true)
    }
    return next
  }

  async function submit(text) {
    if (!text.trim() || paused || busy || operation.current || evaluation) return
    operation.current = true
    setSubmitting(true)
    speech.stopRecognition(true)
    speech.stopSpeech()
    const local = metrics.current.length ? timingMetric(metrics.current) : null
    try {
      const success = await onSubmit(text)
      if (!success) return
      recorder.mark(question, 'answer')
      if (owner && local) await saveSpeechMetric({
        ...local, account: owner, interviewId: interview.id, questionId: question.id, date: Date.now(),
      }).catch(() => setNotice('The answer was submitted. The browser could not save local speech measurements.'))
      if (preferences.autoAdvance && !last) await advance()
    } finally {
      operation.current = false
      setSubmitting(false)
    }
  }

  useEffect(() => { submitLatest.current = submit })

  function submitFromForm(event) {
    event.preventDefault()
    if (!operation.current) speech.stopRecognition(false, () => void submit(answerRef.current))
  }

  function togglePause() {
    if (!paused) {
      speech.stopSpeech()
      speech.stopRecognition()
    }
    setPaused(!paused)
  }

  async function toggleFullScreen() {
    if (document.fullscreenElement === stage.current) {
      await document.exitFullscreen()
      return
    }
    try { await stage.current.requestFullscreen() } catch { setFocused(!focused) }
  }

  async function toggleDevice(kind) {
    const stream = media.streams[kind]
    if (!stream) {
      if (kind === 'mic') setMicMuted(false)
      else setCameraHidden(false)
      await media.enable(kind, preferences)
      return
    }
    if (kind === 'mic') {
      if (!micMuted) speech.stopRecognition(true)
      if (recordingActive) {
        stream.getAudioTracks().forEach((track) => { track.enabled = micMuted })
        setMicMuted(!micMuted)
      } else media.stop(kind)
    } else if (recordingActive) {
      stream.getVideoTracks().forEach((track) => { track.enabled = cameraHidden })
      setCameraHidden(!cameraHidden)
    } else media.stop(kind)
  }

  useEffect(() => {
    function shortcut(event) {
      if (event.key === 'Escape' && focused && !end.current?.open) setFocused(false)
      if (!event.altKey || event.ctrlKey || event.metaKey || event.repeat || end.current?.open
        || event.target.closest?.('input,textarea,select,[contenteditable]')) return
      const shortcuts = {
        m: () => toggleDevice('mic'),
        ...(video && { c: () => toggleDevice('camera') }),
        r: () => read(),
        l: () => setPreferences((previous) => ({ ...previous, captions: !previous.captions })),
        p: () => { if (!busy) togglePause() },
        f: () => toggleFullScreen(),
      }
      const action = shortcuts[event.key.toLowerCase()]
      if (action) { event.preventDefault(); void action() }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  async function finish() {
    if (operation.current) return
    speech.stopSpeech()
    speech.stopRecognition(true)
    await recorder.stop()
    const success = await onFinish(() => {
      setCompleted(true)
      return new Promise((resolve) => setTimeout(resolve, 280))
    })
    if (!success) setCompleted(false)
  }

  return <div className="nova-live" data-focus={focused} ref={stage}>
    <header className="live-top">
      <div><span className="live-brand"><Radio size={16} aria-hidden="true" /> NOVA LIVE</span>
        <h1>{interview.mode === 'video' ? 'Video interview' : 'Voice interview'}</h1>
        <p>{interview.role} · {interview.subject}</p></div>
      <div className="live-session-status">
        <span><Clock3 size={15} aria-hidden="true" /> <time aria-label="Elapsed interview time">{elapsed}</time></span>
        <span><i data-online={online} />{online ? 'Network available' : 'Offline'}</span>
        {recordingActive && <span className="live-record-status" role="status"><i />{recorder.state === 'paused' ? 'Recording paused' : recorder.state === 'saving' ? 'Saving clip' : 'Local recording'}</span>}
        <strong>Question {question.sequence_number} of {interview.question_count}</strong>
      </div>
    </header>
    <progress className="live-progress" max={interview.question_count} value={question.sequence_number} aria-label="Interview progress" />
    <div className="live-stage" data-video={video} data-layout={preferences.layout}>
      <div className="live-nova-pane" data-state={state}>
        <div className="live-stage-label">Nova</div>
        <NovaCore state={state} level={media.level} meter={levelMeter} />
        <div className="live-state">
          <p role="status"><i />{stateLabels[state]}</p>
          {state === 'listening' && <span className="live-meter" ref={levelMeter} aria-hidden="true"><i /></span>}
        </div>
      </div>
      {video && <div className="live-candidate-pane">
        <CameraPreview stream={cameraHidden ? null : media.streams.camera} />
        <span className="live-stage-label">You {media.streams.camera && !cameraHidden ? '· Camera on' : ''}</span>
      </div>}
    </div>
    {preferences.captions && speech.interim && <p className="live-caption" aria-live="off"><strong>You · dictation</strong> {speech.interim}</p>}
    <section className="live-console practice-stack" aria-label="Interview controls">
      <div className="live-actions">
        <Action aria-keyshortcuts="Alt+M" label={media.streams.mic && !micMuted ? 'Mute mic' : 'Enable mic'} icon={media.streams.mic && !micMuted ? Mic : MicOff}
          disabled={media.pending} aria-pressed={!!media.streams.mic && !micMuted} onClick={() => toggleDevice('mic')} />
        {video && <Action aria-keyshortcuts="Alt+C" label={media.streams.camera && !cameraHidden ? 'Camera off' : 'Camera on'} icon={media.streams.camera && !cameraHidden ? Camera : CameraOff}
          disabled={media.pending} aria-pressed={!!media.streams.camera && !cameraHidden} onClick={() => toggleDevice('camera')} />}
        <Action label={speech.state === 'speaking' || speech.state === 'connecting' ? 'Interrupt' : 'Read question'} icon={Volume2}
          disabled={!speech.canSpeak || busy || paused} aria-keyshortcuts="Alt+R"
          onClick={() => {
            if (['speaking', 'connecting'].includes(speech.state)) { speech.stopSpeech(true); speech.stopRecognition(true) }
            else read()
          }} />
        <Action aria-keyshortcuts="Alt+P" label={paused ? 'Resume' : 'Pause'} icon={paused ? Play : Pause} aria-pressed={paused} disabled={busy} onClick={togglePause} />
        <Action label="Settings" icon={Settings2} aria-expanded={settings} onClick={() => setSettings(!settings)} />
        <Action label={focused ? 'Exit focus' : 'Focus'} icon={focused ? Minimize : Maximize} aria-pressed={focused} onClick={() => setFocused(!focused)} />
        <Action aria-keyshortcuts="Alt+F" label={fullscreen ? 'Exit full screen' : 'Full screen'} icon={fullscreen ? Minimize : Maximize} aria-pressed={fullscreen} onClick={toggleFullScreen} />
        <Action label="End interview" icon={Square} className="live-control live-end" disabled={busy || submitting} onClick={() => end.current?.showModal()} />
      </div>
      {settings && <section className="practice-inset practice-stack">
        <h2>Interview preferences</h2>
        <LiveSettings mode={interview.mode} preferences={preferences} change={setPreferences} media={media} speech={speech} recordingActive={recordingActive} />
        <p className="muted">Shortcuts outside text fields · Alt+M microphone · Alt+C camera · Alt+R repeat · Alt+L captions · Alt+P pause · Alt+F full screen.</p>
      </section>}
      {[error, media.error, speech.error, recorder.error].filter(Boolean).map((message) => <ErrorMessage key={message} message={message} />)}
      {notice && <p role="status">{notice}</p>}
      <section className="live-question practice-stack">
        <div className="practice-row">
          <h2>Current question</h2>
          <button className="secondary-btn" type="button" aria-expanded={questionShown} onClick={() => setQuestionShown(!questionShown)}>{questionShown ? 'Hide question' : 'Show question'}</button>
        </div>
        {(questionShown || (preferences.captions && speech.state === 'speaking')) && <p className="live-prompt">{question.question_text}</p>}
        <div className="workspace-actions">
          <button className="secondary-btn" type="button" aria-expanded={Boolean(clarification)}
            disabled={clarifying || paused || busy || !online} onClick={clarify}>
            {clarifying ? 'Asking Nova…' : clarification ? 'Hide clarification' : 'Clarify question'}
          </button>
          {!evaluation && <button className="secondary-btn" type="button" disabled={!consent || !speech.canRecognize || busy || paused || micMuted}
            onClick={() => speech.state === 'listening' ? speech.stopRecognition() : listen({ interrupt: true })}>
            {speech.state === 'listening' ? 'Stop dictation' : speech.state === 'speaking' ? 'Interrupt and dictate' : 'Start dictation'}
          </button>}
          {!evaluation && <button className="secondary-btn" type="button" disabled={!consent || !speech.canRecognize || !speech.canSpeak || busy || paused}
            onClick={() => read(question, true)}>Read then listen</button>}
        </div>
        {clarification && <div className="practice-inset practice-stack"><h3>Nova’s clarification</h3><p>{clarification}</p>
          {speech.canSpeak && <button className="secondary-btn" type="button" disabled={paused || busy}
            onClick={() => speech.speak(clarification, preferences)}>Read clarification</button>}
        </div>}
        {!evaluation && <label className="live-checkbox">
          <input type="checkbox" checked={consent} disabled={!speech.canRecognize} onChange={(event) => {
            setConsent(event.target.checked)
            if (!event.target.checked) speech.stopRecognition(true)
          }} />Enable browser dictation. Your browser’s speech service may process microphone audio.
        </label>}
        {!speech.canRecognize && <p className="muted">Dictation is unavailable in this browser. Type your answer below.</p>}
        {evaluation ? <section className="practice-inset practice-stack">
          <h3>Feedback · {evaluation.score}/10</h3><p>{evaluation.feedback}</p>
          <div className="workspace-actions"><button className="primary-btn" type="button" disabled={busy || submitting || paused || !online}
            onClick={() => last ? end.current?.showModal() : void advance()}>{last ? 'Finish and view results' : 'Next question'}<ChevronRight size={16} aria-hidden="true" /></button></div>
        </section> : <form onSubmit={submitFromForm} className="practice-stack">
          <label className="field-label">Your answer
            <textarea className="field-input" rows={4} maxLength={10000} value={answer} disabled={busy || submitting}
              onChange={(event) => changeAnswer(event.target.value)} placeholder="Type, dictate, or edit your answer" />
          </label>
          <div className="workspace-actions"><button className="primary-btn" disabled={!answer.trim() || paused || busy || submitting || !online}>Submit answer</button></div>
        </form>}
      </section>
      <details className="live-recording" open={recordingActive || undefined}>
        <summary>Local recording {recorder.state === 'recording' && '· Recording'}{recorder.state === 'paused' && '· Paused'}</summary>
        <p>Record {video ? 'your camera and microphone' : 'your microphone'} in this browser. Nova’s synthesized voice is excluded from the recording feed. Microphone audio may pick up nearby speaker playback. Download or delete your clip from Interview Replay.</p>
        {platform?.features.nova_recording === false && <p className="muted">New recordings are temporarily unavailable.</p>}
        {!recorder.supported && <p className="muted">Local recording is unavailable in this browser.</p>}
        {account.error && <p className="muted">Recording is unavailable until your account can be verified.</p>}
        <label className="live-checkbox"><input type="checkbox" checked={recordConsent} disabled={recordingActive}
          onChange={(event) => setRecordConsent(event.target.checked)} />I agree to save this recording in this browser.</label>
        <div className="workspace-actions">
          {recorder.state === 'inactive' ? <button type="button" className="secondary-btn"
            disabled={!platform?.features.nova_recording || !owner || !recordConsent || !recorder.supported || !media.streams.mic || micMuted || (video && (!media.streams.camera || cameraHidden))}
            onClick={() => recorder.start({ mic: media.streams.mic, camera: media.streams.camera, quality: preferences.quality, question })}>Start recording</button>
            : <>
              <button type="button" className="secondary-btn" disabled={!['paused', 'recording'].includes(recorder.state)}
                onClick={() => recorder.togglePause(question)}>{recorder.state === 'paused' ? 'Resume recording' : 'Pause recording'}</button>
              <button type="button" className="secondary-btn" disabled={!['paused', 'recording'].includes(recorder.state)}
                onClick={() => recorder.stop()}>Stop and save recording</button>
            </>}
          {recorder.clip && <>
            {savedPreview?.id === recorder.clip.id && <a className="secondary-btn" href={savedPreview.url}
              download={recordFilename(recorder.clip)}>Download recording</a>}
            <button type="button" className="secondary-btn" onClick={recorder.discard}>Discard recording</button>
          </>}
        </div>
        {recorder.clip && savedPreview?.id === recorder.clip.id && (video
          ? <video className="live-player" aria-label="Saved video preview" controls playsInline src={savedPreview.url} />
          : <audio className="live-player" aria-label="Saved audio preview" controls src={savedPreview.url} />)}
      </details>
    </section>
    <dialog ref={end} className="interview-confirm" aria-labelledby="live-end-title">
      <h2 id="live-end-title">End this interview?</h2>
      <p>{hasAnswers ? 'Your results include submitted answers.' : 'The interview ends without any evaluated answers.'}</p>
      {recordingActive && <p>Your recording will be saved in this browser.</p>}
      <div className="workspace-actions">
        <button type="button" className="secondary-btn" onClick={() => end.current.close()} autoFocus>Keep practicing</button>
        <button type="button" className="primary-btn" onClick={() => { end.current.close(); void finish() }}>
          {hasAnswers ? 'Finish and view results' : 'End session'}
        </button>
      </div>
    </dialog>
  </div>
}
