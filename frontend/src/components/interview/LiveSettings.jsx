import { useEffect, useRef } from 'react'

const layouts = [['nova', 'Nova Focus'], ['side', 'Side by Side'], ['candidate', 'Candidate Focus']]
const languages = [['en-IN', 'English (India)'], ['en-US', 'English (United States)'], ['en-GB', 'English (United Kingdom)'], ['hi-IN', 'Hindi']]

export function CameraPreview({ stream, mirrored = true }) {
  const element = useRef(null)
  useEffect(() => {
    if (element.current) element.current.srcObject = stream
  }, [stream])
  return <div className="live-camera-preview">
    {stream ? <video ref={element} playsInline autoPlay muted data-mirrored={mirrored} aria-label="Your camera preview" />
      : <span>Camera is off</span>}
  </div>
}

export default function LiveSettings({ mode, preferences, change, media, speech, recordingActive = false }) {
  const value = (key, input) => change({ ...preferences, [key]: input })

  return <div className="live-settings-form">
    <label className="field-label">Microphone device
      <select className="field-input" value={preferences.micId} disabled={!!media.streams.mic || recordingActive}
        onChange={(event) => value('micId', event.target.value)}>
        <option value="">Browser default</option>
        {media.devices.filter((device) => device.kind === 'audioinput' && device.deviceId).map((device, index) =>
          <option key={device.deviceId} value={device.deviceId}>{device.label || 'Microphone ' + (index + 1)}</option>)}
      </select>
    </label>
    {mode === 'video' && <>
      <label className="field-label">Camera device
        <select className="field-input" value={preferences.cameraId} disabled={!!media.streams.camera || recordingActive}
          onChange={(event) => value('cameraId', event.target.value)}>
          <option value="">Browser default</option>
          {media.devices.filter((device) => device.kind === 'videoinput' && device.deviceId).map((device, index) =>
            <option key={device.deviceId} value={device.deviceId}>{device.label || 'Camera ' + (index + 1)}</option>)}
        </select>
      </label>
      <label className="field-label">Video layout
        <select className="field-input" value={preferences.layout} onChange={(event) => value('layout', event.target.value)}>
          {layouts.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
    </>}
    <label className="field-label">Speech language
      <select className="field-input" value={preferences.language} onChange={(event) => change({ ...preferences, language: event.target.value, voice: '' })}>
        {languages.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    <label className="field-label">Nova voice
      <select className="field-input" value={preferences.voice} disabled={!speech.canSpeak} onChange={(event) => value('voice', event.target.value)}>
        <option value="">Browser default</option>
        {speech.voices.filter((voice) => voice.lang.slice(0, 2) === preferences.language.slice(0, 2)).map((voice) =>
          <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} ({voice.lang})</option>)}
      </select>
    </label>
    <label className="field-label">Speaking rate · {preferences.rate.toFixed(1)}×
      <input type="range" min=".7" max="1.4" step=".1" value={preferences.rate} onChange={(event) => value('rate', Number(event.target.value))} />
    </label>
    <label className="field-label">Nova volume · {Math.round(preferences.volume * 100)}%
      <input type="range" min="0" max="1" step=".1" value={preferences.volume} onChange={(event) => value('volume', Number(event.target.value))} />
    </label>
    <label className="field-label">Recording quality
      <select className="field-input" disabled={recordingActive} value={preferences.quality} onChange={(event) => value('quality', event.target.value)}>
        <option value="economy">Economy</option><option value="standard">Standard</option><option value="high">High quality</option>
      </select>
    </label>
    <label className="live-checkbox"><input type="checkbox" checked={preferences.captions}
      onChange={(event) => value('captions', event.target.checked)} />Live captions</label>
    <label className="live-checkbox"><input type="checkbox" checked={preferences.automatic} disabled={!speech.canRecognize}
      onChange={(event) => value('automatic', event.target.checked)} />Submit finalized dictation after a pause</label>
    {preferences.automatic && <label className="field-label">End-of-answer pause · {preferences.silence}s
      <input type="range" min="2" max="7" step="1" value={preferences.silence} onChange={(event) => value('silence', Number(event.target.value))} />
    </label>}
    <label className="live-checkbox"><input type="checkbox" checked={preferences.autoAdvance}
      onChange={(event) => value('autoAdvance', event.target.checked)} />Read the next question after submission</label>
  </div>
}
