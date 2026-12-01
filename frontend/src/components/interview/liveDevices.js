import { useEffect, useRef, useState } from 'react'

export const liveDefaults = {
  micId: '', cameraId: '', voice: '', language: 'en-IN', rate: 1, volume: 1,
  automatic: false, silence: 3, captions: true, layout: 'nova', quality: 'standard',
  autoAdvance: false,
}

const preferenceKey = 'drishya_nova_live_preferences'

export function loadSessionPreferences(interviewId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(preferenceKey))
    return saved?.interviewId === interviewId ? { ...liveDefaults, ...saved.preferences } : liveDefaults
  } catch { return liveDefaults }
}

export function saveSessionPreferences(interviewId, preferences) {
  try { sessionStorage.setItem(preferenceKey, JSON.stringify({ interviewId, preferences })) }
  catch { /* The live session still holds its current preferences. */ }
}

export const recordingQuality = {
  economy: { width: 640, height: 360, videoBitsPerSecond: 650000, audioBitsPerSecond: 64000 },
  standard: { width: 1280, height: 720, videoBitsPerSecond: 1600000, audioBitsPerSecond: 96000 },
  high: { width: 1920, height: 1080, videoBitsPerSecond: 3600000, audioBitsPerSecond: 128000 },
}

export function useLiveDevices() {
  const [devices, setDevices] = useState([])
  const [streams, setStreams] = useState({ mic: null, camera: null })
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const tracks = useRef({ mic: null, camera: null })
  const operations = useRef(new Set())
  const mounted = useRef(false)
  const level = useRef(0)
  const media = navigator.mediaDevices

  useEffect(() => {
    mounted.current = true
    const refresh = () => media?.enumerateDevices?.().then((found) => {
      if (mounted.current) setDevices(found)
    }).catch(() => {})
    refresh()
    media?.addEventListener?.('devicechange', refresh)
    return () => {
      mounted.current = false
      media?.removeEventListener?.('devicechange', refresh)
      Object.values(tracks.current).forEach((stream) => stream?.getTracks().forEach((track) => track.stop()))
      tracks.current = { mic: null, camera: null }
    }
  }, [media])

  useEffect(() => {
    const mic = streams.mic
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!mic || !Audio) return
    let context
    let frame
    try {
      context = new Audio()
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      const source = context.createMediaStreamSource(mic)
      source.connect(analyser)
      const bins = new Float32Array(analyser.fftSize)
      function read() {
        analyser.getFloatTimeDomainData(bins)
        let sum = 0
        for (const sample of bins) sum += sample * sample
        const rms = Math.sqrt(sum / bins.length)
        level.current += (Math.min(1, Math.max(0, (rms - .012) * 8)) - level.current) * .24
        frame = requestAnimationFrame(read)
      }
      void context.resume().catch(() => {})
      read()
    } catch {
      level.current = 0
    }
    return () => {
      cancelAnimationFrame(frame)
      level.current = 0
      if (context && context.state !== 'closed') void context.close().catch(() => {})
    }
  }, [streams.mic])

  function stop(kind) {
    tracks.current[kind]?.getTracks().forEach((track) => track.stop())
    tracks.current[kind] = null
    if (mounted.current) setStreams((previous) => ({ ...previous, [kind]: null }))
  }

  async function enable(kind, preferences) {
    if (tracks.current[kind]) return tracks.current[kind]
    if (operations.current.has(kind)) return null
    if (!media?.getUserMedia) {
      setError('Camera and microphone require a supported browser and a secure connection.')
      return null
    }
    setError('')
    operations.current.add(kind)
    setPending(true)
    try {
      const deviceId = kind === 'mic' ? preferences.micId : preferences.cameraId
      const device = deviceId ? { deviceId: { exact: deviceId } } : {}
      const quality = recordingQuality[preferences.quality] || recordingQuality.standard
      const stream = await media.getUserMedia(kind === 'mic' ? {
        audio: { ...device, echoCancellation: true, noiseSuppression: true }, video: false,
      } : {
        video: { ...device, width: { ideal: quality.width }, height: { ideal: quality.height } }, audio: false,
      })
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop())
        return null
      }
      tracks.current[kind] = stream
      setStreams((previous) => ({ ...previous, [kind]: stream }))
      stream.getTracks().forEach((track) => track.addEventListener('ended', () => {
        if (tracks.current[kind] !== stream) return
        stop(kind)
        setError(kind === 'mic' ? 'Microphone disconnected. Reconnect it or type your answer.' : 'Camera disconnected. You can continue without video.')
      }, { once: true }))
      try { setDevices(await media.enumerateDevices()) } catch { /* Preview still works. */ }
      return stream
    } catch (failure) {
      if (mounted.current) setError(failure.name === 'NotAllowedError'
        ? 'Device permission was denied. Check browser settings or continue with text.'
        : 'Could not open the selected device. Check the connection or use the browser default.')
      return null
    } finally {
      operations.current.delete(kind)
      if (mounted.current) setPending(operations.current.size > 0)
    }
  }

  return { devices, streams, level, pending, error, enable, stop, supported: Boolean(media?.getUserMedia) }
}
