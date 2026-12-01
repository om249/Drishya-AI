import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import { ErrorMessage } from '../common/Feedback'
import { useLiveDevices } from './liveDevices'
import { useLiveSpeech } from './useLiveSpeech'
import LiveSettings, { CameraPreview } from './LiveSettings'
import './NovaLive.css'

export default function LiveDeviceCheck({ mode, preferences, change }) {
  const media = useLiveDevices()
  const speech = useLiveSpeech()
  const [meter, setMeter] = useState(0)
  const [connection, setConnection] = useState('')

  useEffect(() => {
    if (!media.streams.mic) return
    const timer = setInterval(() => setMeter(media.level.current), 120)
    return () => clearInterval(timer)
  }, [media.streams.mic, media.level])

  return <section className="practice-inset practice-stack">
    <h2>Check devices and preferences</h2>
    <p className="muted">Device tests stay in this screen. Dictation can use your browser’s speech service when you enable it in the interview.</p>
    <div className="workspace-actions">
      <button type="button" className="secondary-btn" disabled={!media.supported || media.pending}
        onClick={() => media.streams.mic ? media.stop('mic') : media.enable('mic', preferences)}>
        {media.streams.mic ? 'Stop microphone test' : 'Test microphone'}
      </button>
      {mode === 'video' && <button type="button" className="secondary-btn" disabled={!media.supported || media.pending}
        onClick={() => media.streams.camera ? media.stop('camera') : media.enable('camera', preferences)}>
        {media.streams.camera ? 'Stop camera test' : 'Test camera'}
      </button>}
      <button type="button" className="secondary-btn" disabled={!speech.canSpeak}
        onClick={() => speech.speak('Hello. This is how Nova will sound in your interview.', preferences)}>Test Nova voice</button>
      <button type="button" className="secondary-btn" onClick={async () => {
        setConnection('Checking connection…')
        try {
          await api('/users/me', { signal: AbortSignal.timeout(5000) })
          setConnection('Interview API is reachable.')
        } catch { setConnection('Could not reach the interview API. Check your connection.') }
      }}>Check connection</button>
    </div>
    {connection && <p role="status">{connection}</p>}
    {media.streams.mic && <meter min="0" max="1" value={meter} aria-label="Microphone input level" />}
    {mode === 'video' && media.streams.camera && <CameraPreview stream={media.streams.camera} />}
    {(!speech.canRecognize || !window.MediaRecorder) && <p className="muted">
      {!speech.canRecognize && 'Dictation is unavailable. You can type answers. '}
      {!window.MediaRecorder && 'Local recording is unavailable in this browser.'}
    </p>}
    {[media.error, speech.error].filter(Boolean).map((message) => <ErrorMessage key={message} message={message} />)}
    <LiveSettings mode={mode} preferences={preferences} change={change} media={media} speech={speech} />
  </section>
}
