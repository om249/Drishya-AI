import { useEffect, useRef, useState } from 'react'

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
const synthesis = window.speechSynthesis

export function useLiveSpeech() {
  const [voices, setVoices] = useState(() => synthesis?.getVoices() || [])
  const [state, setState] = useState('ready')
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const utterance = useRef(null)
  const recognition = useRef(null)
  const silence = useRef(null)
  const speechStart = useRef(0)
  const fallback = useRef(null)
  const speechTimeout = useRef(null)

  function clearTimers() {
    clearTimeout(silence.current)
    clearTimeout(fallback.current)
  }

  useEffect(() => {
    const update = () => setVoices(synthesis?.getVoices() || [])
    synthesis?.addEventListener('voiceschanged', update)
    return () => {
      synthesis?.removeEventListener('voiceschanged', update)
      if (utterance.current) {
        utterance.current = null
        synthesis?.cancel()
      }
      const session = recognition.current
      recognition.current = null
      session?.instance.abort()
      clearTimers()
      clearTimeout(speechTimeout.current)
    }
  }, [])

  function stopSpeech(interrupted = false) {
    if (!utterance.current) return
    utterance.current = null
    clearTimeout(speechTimeout.current)
    synthesis.cancel()
    setState(interrupted ? 'interrupted' : 'ready')
  }

  function stopRecognition(cancel = false, afterStop) {
    const session = recognition.current
    if (!session) { afterStop?.(); return }
    session.afterStop = afterStop
    // A manual stop retains finalized words without activating automatic submission.
    session.autoPending = false
    clearTimers()
    if (cancel) {
      recognition.current = null
      session.instance.abort()
      setInterim('')
      setState('ready')
      return
    }
    session.instance.stop()
    fallback.current = setTimeout(() => {
      if (recognition.current !== session) return
      session.instance.abort()
      session.end()
    }, 2200)
  }

  function speak(text, preferences, done) {
    if (!synthesis || !window.SpeechSynthesisUtterance) {
      setError('Read aloud is unavailable. The question is shown on screen.')
      return
    }
    stopRecognition(true)
    stopSpeech()
    setError('')
    const item = new SpeechSynthesisUtterance(text)
    item.lang = preferences.language
    item.rate = preferences.rate
    item.volume = preferences.volume
    item.voice = voices.find((voice) => voice.voiceURI === preferences.voice) || null
    utterance.current = item
    setState('connecting')
    speechTimeout.current = setTimeout(() => {
      if (utterance.current !== item) return
      stopSpeech()
      setError('The browser could not start Nova’s voice. You can still read the question.')
    }, 5000)
    item.onstart = () => {
      if (utterance.current !== item) return
      clearTimeout(speechTimeout.current)
      setState('speaking')
    }
    item.onend = () => {
      if (utterance.current !== item) return
      utterance.current = null
      clearTimeout(speechTimeout.current)
      setState('ready')
      done?.()
    }
    item.onerror = () => {
      if (utterance.current !== item) return
      utterance.current = null
      clearTimeout(speechTimeout.current)
      setError('Nova’s voice was unavailable. Read the question on screen.')
      setState('ready')
    }
    synthesis.speak(item)
  }

  function listen({ preferences, track, level, onText, onAuto, onMetrics }) {
    if (!Recognition || recognition.current) return
    stopSpeech(true)
    setError('')
    setInterim('')
    setState('connecting')
    const instance = new Recognition()
    const session = { instance, started: 0, lastVoice: 0, pauseStart: 0, pauses: 0, final: '', autoPending: false, speechSeconds: 0 }
    const finalized = new Set()
    recognition.current = session
    instance.lang = preferences.language
    instance.interimResults = true
    instance.continuous = true
    const active = () => recognition.current === session

    function end() {
      if (!active()) return
      recognition.current = null
      clearTimers()
      setInterim('')
      setState('ready')
      if (speechStart.current) session.speechSeconds += (performance.now() - speechStart.current) / 1000
      speechStart.current = 0
      if (session.final.trim()) {
        onMetrics({ speechSeconds: session.speechSeconds, pauses: session.pauses, text: session.final })
        if (session.autoPending) onAuto()
      }
      session.afterStop?.()
    }
    session.end = end

    function maybeFinish() {
      if (!active() || !preferences.automatic || session.final.trim().split(/\s+/).length < 3) return
      if (speechStart.current && level?.current > .08 && performance.now() - session.lastVoice < 11000) {
        silence.current = setTimeout(maybeFinish, 450)
        return
      }
      if (performance.now() - session.started < 1100) return
      session.autoPending = true
      setState('thinking')
      instance.stop()
      fallback.current = setTimeout(() => {
        if (!active()) return
        instance.abort()
        end()
      }, 2300)
    }

    function schedule() {
      clearTimeout(silence.current)
      if (preferences.automatic) silence.current = setTimeout(maybeFinish, preferences.silence * 1000)
    }

    speechStart.current = 0
    instance.onstart = () => {
      if (!active()) return
      session.started = performance.now()
      setState('listening')
    }
    instance.onspeechstart = () => {
      if (!active()) return
      const now = performance.now()
      if (session.pauseStart && now - session.pauseStart >= 1250) session.pauses += 1
      clearTimeout(silence.current)
      speechStart.current = now
      session.lastVoice = now
    }
    instance.onspeechend = () => {
      if (!active()) return
      const now = performance.now()
      if (speechStart.current) session.speechSeconds += (now - speechStart.current) / 1000
      speechStart.current = 0
      session.pauseStart = now
      schedule()
    }
    instance.onresult = (event) => {
      if (!active()) return
      let draft = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const value = event.results[i][0].transcript.trim()
        if (event.results[i].isFinal) {
          if (finalized.has(i)) continue
          finalized.add(i)
          session.final += ' ' + value
          onText(value)
        } else draft += ' ' + value
      }
      setInterim(draft.trim())
      schedule()
    }
    instance.onerror = (event) => {
      if (!active()) return
      session.autoPending = false
      if (event.error !== 'aborted') setError('Dictation stopped. Check microphone permissions or continue typing.')
      end()
    }
    instance.onend = end
    try {
      if (track) instance.start(track)
      else instance.start()
    } catch {
      recognition.current = null
      setError('Could not start dictation with this microphone. Use the browser default device or type your answer.')
      setState('ready')
    }
  }

  return { state, voices, interim, error, speak, stopSpeech, listen, stopRecognition,
    canSpeak: Boolean(synthesis), canRecognize: Boolean(Recognition) }
}
