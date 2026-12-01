import { useEffect, useRef, useState } from 'react'
import { deleteClip, updateClip } from './liveArchive'
import { recordingQuality } from './liveDevices'

const MAX_BYTES = 250 * 1024 * 1024
const candidates = {
  voice: ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'],
  video: ['video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm'],
}

function clock(recording) {
  const time = recording.pausedAt ?? performance.now()
  return Math.max(0, (time - recording.started - recording.pausedMs) / 1000)
}

export function useLiveRecorder({ account, interview }) {
  const [state, setState] = useState('inactive')
  const [error, setError] = useState('')
  const [clip, setClip] = useState(null)
  const active = useRef(null)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    const stopOnExit = () => {
      const session = active.current
      if (session?.recorder.state === 'recording') {
        try { session.recorder.requestData() } catch { /* The last saved chunk is recoverable. */ }
      }
    }
    window.addEventListener('pagehide', stopOnExit)
    return () => {
      mounted.current = false
      window.removeEventListener('pagehide', stopOnExit)
      const session = active.current
      if (session?.recorder.state && session.recorder.state !== 'inactive') session.recorder.stop()
    }
  }, [])

  function stop() {
    const session = active.current
    if (!session) return Promise.resolve()
    if (session.recorder.state !== 'inactive') session.recorder.stop()
    if (mounted.current) setState('saving')
    return session.finished
  }

  function mark(question, type = 'question') {
    const session = active.current
    if (!session || session.recorder.state !== 'recording') return
    const markers = session.metadata.chapters
    if (type === 'question' && markers.some((item) => item.questionId === question.id && item.kind === type)) return
    markers.push({ questionId: question.id, label: question.question_text, number: question.sequence_number, time: clock(session), kind: type })
  }

  async function start({ mic, camera, quality, question }) {
    if (!account || active.current || !window.MediaRecorder || !mic) return
    if (interview.mode === 'video' && !camera) return
    setState('starting')
    setError('')
    setClip(null)
    try {
      const input = new MediaStream([...mic.getAudioTracks(), ...(camera?.getVideoTracks() || [])])
      const mimeType = candidates[interview.mode].find((type) => MediaRecorder.isTypeSupported(type))
      const { videoBitsPerSecond, audioBitsPerSecond } = recordingQuality[quality] || recordingQuality.standard
      const recorder = new MediaRecorder(input, { ...(mimeType && { mimeType }), videoBitsPerSecond, audioBitsPerSecond })
      const metadata = {
        id: crypto.randomUUID(), account, interviewId: interview.id, mode: interview.mode,
        title: interview.role + ' · ' + interview.subject, created: Date.now(), mime: recorder.mimeType || mimeType,
        bytes: 0, duration: 0, status: 'recording', chapters: [],
      }
      const session = { recorder, metadata, index: 0, started: 0, pausedAt: null, pausedMs: 0, writing: Promise.resolve(), failed: false }
      let finish
      session.finished = new Promise((resolve) => { finish = resolve })
      active.current = session
      try {
        await updateClip(metadata)
        if (!mounted.current || input.getTracks().some((track) => track.readyState !== 'live')) {
          await deleteClip(metadata)
          active.current = null
          finish()
          if (mounted.current) setState('inactive')
          return
        }
        const queueWrite = (data) => {
          const snapshot = structuredClone(metadata)
          session.writing = session.writing.then(() => updateClip(snapshot, data)).catch(() => {
            session.failed = true
            if (mounted.current) setError('Local storage is full or unavailable. Earlier saved chunks may still be playable.')
            if (recorder.state !== 'inactive') recorder.stop()
          })
        }
        recorder.ondataavailable = (event) => {
          if (!event.data.size || session.failed) return
          metadata.duration = clock(session)
          metadata.mime ||= event.data.type || 'application/octet-stream'
          if (metadata.bytes + event.data.size <= MAX_BYTES) {
            metadata.bytes += event.data.size
            queueWrite({ account, id: metadata.id, index: session.index++, data: event.data })
          } else {
            if (mounted.current) setError('This recording reached its 250 MB limit. Saved content remains available.')
            if (recorder.state !== 'inactive') recorder.stop()
          }
        }
        const trackEnded = () => {
          if (mounted.current) setError('A recording device disconnected. Saved footage was finalized.')
          if (recorder.state !== 'inactive') recorder.stop()
        }
        input.getTracks().forEach((track) => track.addEventListener('ended', trackEnded))
        recorder.onerror = () => {
          if (mounted.current) setError('The browser stopped recording. Saved footage may still be playable.')
          if (recorder.state !== 'inactive') recorder.stop()
        }
        recorder.onstop = async () => {
          input.getTracks().forEach((track) => track.removeEventListener('ended', trackEnded))
          await session.writing
          try {
            if (!session.failed && metadata.bytes) {
              metadata.status = 'saved'
              await updateClip(metadata)
            } else if (!session.failed) await deleteClip(metadata)
          } catch {
            if (mounted.current) setError('The recording ended before local storage finished saving it.')
          } finally {
            if (active.current === session) active.current = null
            if (mounted.current) {
              setClip(metadata.bytes ? metadata : null)
              setState('inactive')
            }
            finish()
          }
        }
        session.started = performance.now()
        recorder.start(2000)
        mark(question)
        setState('recording')
      } catch (failure) {
        active.current = null
        finish()
        await deleteClip(metadata).catch(() => {})
        throw failure
      }
    } catch {
      if (mounted.current) {
        setError('Could not start local recording. Check device access and local storage.')
        setState('inactive')
      }
    }
  }

  function togglePause(question) {
    const session = active.current
    if (!session) return
    if (session.recorder.state === 'recording') {
      session.pausedAt = performance.now()
      session.recorder.pause()
      setState('paused')
    } else if (session.recorder.state === 'paused') {
      session.pausedMs += performance.now() - session.pausedAt
      session.pausedAt = null
      session.recorder.resume()
      mark(question)
      setState('recording')
    }
  }

  async function discard() {
    if (!clip) return
    try {
      await deleteClip(clip)
      setClip(null)
    } catch {
      setError('Could not delete the local recording. Try again.')
    }
  }

  return { state, error, clip, start, stop, togglePause, mark, discard, supported: Boolean(window.MediaRecorder && window.indexedDB) }
}
