import { CameraOff } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

export default function InterviewMedia({ mode, question, onTranscript, canAnswer, busy }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
  const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
  const media = navigator.mediaDevices
  const [consent, setConsent] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [autoRead, setAutoRead] = useState(false)
  const [interim, setInterim] = useState('')
  const [listening, setListening] = useState(false)
  const [camera, setCamera] = useState(false)
  const [pending, setPending] = useState(false)
  const [devices, setDevices] = useState([])
  const [cameraId, setCameraId] = useState('')
  const [micId, setMicId] = useState('')
  const [muted, setMuted] = useState(false)
  const [recording, setRecording] = useState('inactive')
  const [audioUrl, setAudioUrl] = useState('')
  const [error, setError] = useState('')
  const preview = useRef(null)
  const cameraStream = useRef(null)
  const microphone = useRef(null)
  const levelMeter = useRef(null)
  const recognition = useRef(null)
  const recorder = useRef(null)
  const recordingTimeout = useRef(null)
  const live = useRef(false)
  const lastQuestion = useRef(question)

  const startSpeaking = useCallback(() => {
    const message = new SpeechSynthesisUtterance(question)
    message.onend = () => setSpeaking(false)
    message.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(message)
  }, [question])

  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
      if (canSpeak) window.speechSynthesis.cancel()
      recognition.current?.abort()
      window.clearTimeout(recordingTimeout.current)
      for (const stream of [cameraStream.current, microphone.current]) {
        stream?.getTracks().forEach((track) => track.stop())
      }
    }
  }, [canSpeak])

  useEffect(() => () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl)
  }, [audioUrl])

  useEffect(() => {
    if (preview.current) preview.current.srcObject = cameraStream.current
  }, [camera])

  useEffect(() => {
    const stream = microphone.current
    const meter = levelMeter.current
    if (recording !== 'recording' || !stream || !meter || !window.AudioContext) return

    let context
    let source
    let analyser
    try {
      context = new AudioContext()
      source = context.createMediaStreamSource(stream)
      analyser = context.createAnalyser()
      analyser.fftSize = 256
      source.connect(analyser)
    } catch {
      void context?.close().catch(() => {})
      return
    }

    const samples = new Uint8Array(analyser.fftSize)
    const updateLevel = () => {
      analyser.getByteTimeDomainData(samples)
      const peak = samples.reduce((highest, sample) => Math.max(highest, Math.abs(sample - 128)), 0)
      meter.style.setProperty('--audio-level', String(Math.min(1, peak / 68)))
    }
    void context.resume().catch(() => {})
    const timer = window.setInterval(updateLevel, 80)

    return () => {
      window.clearInterval(timer)
      source.disconnect()
      void context.close().catch(() => {})
    }
  }, [recording])

  async function updateDevices() {
    try {
      const list = await media.enumerateDevices()
      if (live.current) setDevices(list)
    } catch {
      // The browser default device remains available.
    }
  }

  useEffect(() => {
    if (lastQuestion.current === question) return
    lastQuestion.current = question
    recognition.current?.abort()
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop()
    setAudioUrl('')
    if (canSpeak) {
      window.speechSynthesis.cancel()
      setSpeaking(false)
      if (autoRead) startSpeaking()
    }
  }, [question, canSpeak, autoRead, startSpeaking])

  useEffect(() => {
    if (canAnswer) return
    recognition.current?.abort()
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop()
  }, [canAnswer])

  function speak() {
    if (speaking) {
      window.speechSynthesis.cancel()
      setSpeaking(false)
      return
    }
    startSpeaking()
  }

  function toggleDictation() {
    if (recognition.current) {
      recognition.current.stop()
      setListening(false)
      return
    }
    const instance = new Recognition()
    instance.lang = navigator.language || 'en'
    instance.continuous = true
    instance.interimResults = true
    instance.onresult = (event) => {
      setInterim(Array.from(event.results).filter((result) => !result.isFinal).map((result) => result[0].transcript).join(' '))
      const parts = Array.from(event.results).slice(event.resultIndex)
      for (const part of parts) if (part.isFinal) onTranscript(part[0].transcript)
    }
    instance.onend = () => {
      if (recognition.current === instance) recognition.current = null
      if (live.current) { setListening(false); setInterim('') }
    }
    instance.onerror = (event) => {
      if (live.current && event.error !== 'aborted') setError('Dictation stopped. Check microphone access or type your answer.')
    }
    try {
      setError('')
      instance.start()
      recognition.current = instance
      setListening(true)
    } catch {
      setError('Dictation could not start. You can type your answer.')
    }
  }

  async function toggleCamera() {
    if (cameraStream.current) {
      cameraStream.current.getTracks().forEach((track) => track.stop())
      cameraStream.current = null
      setCamera(false)
      return
    }
    setPending(true)
    setError('')
    try {
      const stream = await media.getUserMedia({ video: cameraId ? { deviceId: { exact: cameraId } } : true })
      if (!live.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      cameraStream.current = stream
      setCamera(true)
      void updateDevices()
    } catch {
      if (live.current) setError('Camera access failed. Check permissions and device settings.')
    } finally {
      if (live.current) setPending(false)
    }
  }

  async function record() {
    setPending(true)
    setError('')
    let stream
    try {
      stream = await media.getUserMedia({ audio: micId ? { deviceId: { exact: micId } } : true })
      if (!live.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      microphone.current = stream
      const instance = new MediaRecorder(stream)
      recorder.current = instance
      const chunks = []
      instance.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }
      instance.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        microphone.current = null
        recorder.current = null
        window.clearTimeout(recordingTimeout.current)
        if (!live.current) return
        setRecording('inactive')
        setMuted(false)
        if (chunks.length && lastQuestion.current === question) setAudioUrl(URL.createObjectURL(new Blob(chunks, { type: instance.mimeType })))
      }
      instance.onerror = () => {
        if (live.current) setError('Audio recording stopped because the device reported an error.')
      }
      instance.start(1000)
      recordingTimeout.current = window.setTimeout(() => {
        if (instance.state !== 'inactive') instance.stop()
      }, 180000)
      setRecording('recording')
      setAudioUrl('')
      void updateDevices()
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      if (live.current) setError('Audio recording could not start. Check microphone permissions.')
    } finally {
      if (live.current) setPending(false)
    }
  }

  function changePause() {
    const instance = recorder.current
    if (instance?.state === 'recording') instance.pause()
    else if (instance?.state === 'paused') instance.resume()
    setRecording(instance?.state || 'inactive')
  }

  function toggleMute() {
    for (const track of microphone.current?.getAudioTracks() || []) track.enabled = muted
    setMuted(!muted)
  }

  return (
    <section className="interview-media" aria-label="Interview media">
      <p className="nova-status" data-active={busy || speaking || listening} role="status"><i />
        {busy ? 'Nova is processing' : speaking ? 'Nova is speaking' : listening ? 'Microphone is listening' : 'Media controls ready'}
      </p>
      <p>Camera preview and audio recordings stay in this tab. Browser dictation may use your browser provider’s speech service. Nova evaluates the text you submit.</p>
      {canSpeak && <label className="media-consent">
        <input type="checkbox" className="toggle-switch" role="switch" checked={autoRead} onChange={(event) => {
          setAutoRead(event.target.checked)
          if (event.target.checked && !listening && recording === 'inactive' && !speaking) startSpeaking()
        }} />
        Read questions aloud automatically
      </label>}
      {canSpeak && <button type="button" className="secondary-btn" disabled={listening || recording !== 'inactive'} onClick={speak}>
        {speaking ? 'Stop reading' : 'Read question aloud'}
      </button>}
      {!canSpeak && <p>Read-aloud is unavailable in this browser. The question is shown on screen.</p>}
      <label className="media-consent">
        <input type="checkbox" checked={consent} onChange={(event) => {
          setConsent(event.target.checked)
          if (!event.target.checked) {
            recognition.current?.abort()
            if (recorder.current?.state && recorder.current.state !== 'inactive') recorder.current.stop()
            cameraStream.current?.getTracks().forEach((track) => track.stop())
            cameraStream.current = null
            setCamera(false)
          } else if (media?.enumerateDevices) void updateDevices()
        }} disabled={pending} />
        Allow me to enable camera or microphone features for this interview
      </label>
      {mode === 'video' && <>
        <div className="camera-stage">
          {camera ? <video ref={preview} autoPlay playsInline muted aria-label="Your camera preview" />
            : <div className="camera-placeholder"><CameraOff size={22} aria-hidden="true" /><span>Camera off</span></div>}
        </div>
        <label className="field-label">Camera device
          <select className="field-input" value={cameraId} disabled={camera || pending} onChange={(event) => setCameraId(event.target.value)}>
            <option value="">Browser default</option>
            {devices.filter((device) => device.kind === 'videoinput' && device.deviceId).map((device, index) =>
              <option key={device.deviceId} value={device.deviceId}>{device.label || 'Camera ' + (index + 1)}</option>)}
          </select>
        </label>
        {media?.getUserMedia
          ? <button type="button" className="secondary-btn" onClick={toggleCamera} disabled={!consent || pending}>{camera ? 'Turn camera off' : 'Turn camera on'}</button>
          : <p>Camera preview requires a supported browser and a secure connection.</p>}
      </>}
      {canAnswer && <>
        <div className="workspace-actions">
          {Recognition
            ? <button type="button" className="secondary-btn" onClick={toggleDictation} disabled={!consent || speaking || muted || pending}>{listening ? 'Stop dictation' : 'Start dictation'}</button>
            : <p>Dictation is unavailable in this browser. Type your answer below.</p>}

        </div>
        {media?.getUserMedia && 'MediaRecorder' in window && <>
          <label className="field-label">Recording microphone
            <select className="field-input" value={micId} disabled={pending || recording !== 'inactive'} onChange={(event) => setMicId(event.target.value)}>
              <option value="">Browser default</option>
              {devices.filter((device) => device.kind === 'audioinput' && device.deviceId).map((device, index) =>
                <option key={device.deviceId} value={device.deviceId}>{device.label || 'Microphone ' + (index + 1)}</option>)}
            </select>
          </label>
          <div className="workspace-actions">
            {recording === 'inactive'
              ? <button type="button" className="secondary-btn" onClick={record} disabled={!consent || pending || speaking}>Record audio for playback</button>
              : <>
                <button type="button" className="secondary-btn" onClick={changePause}>{recording === 'paused' ? 'Resume recording' : 'Pause recording'}</button>
                <button type="button" className="secondary-btn" onClick={toggleMute}>{muted ? 'Unmute recording mic' : 'Mute recording mic'}</button>
                <button type="button" className="secondary-btn" onClick={() => recorder.current?.stop()}>Stop recording</button>
                <span role="status">{recording === 'paused' ? 'Recording paused' : 'Recording audio'}</span>
                {recording === 'recording' && Boolean(window.AudioContext) && <span ref={levelMeter} className="audio-level" aria-hidden="true"><i /></span>}
              </>}
          </div>
          {audioUrl && <audio controls src={audioUrl} aria-label="Your audio recording" />}
        </>}
      </>}
      {listening && interim && <p><strong>Transcribing</strong> · {interim}</p>}
      {error && <p role="alert" className="error-message">{error}</p>}
    </section>
  )
}

