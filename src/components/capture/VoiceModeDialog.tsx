import { useCallback, useEffect, useRef, useState } from 'react'
import { AudioLines, LoaderCircle, Mic, X } from 'lucide-react'
import type { CaptureLanguage, CaptureResponse } from '../../types/capture'

type VoicePhase = 'starting' | 'listening' | 'transcribing' | 'thinking' | 'speaking' | 'error'

interface VoiceModeDialogProps {
  isOpen: boolean
  onClose: () => void
  onTranscribe: (audio: File, language: CaptureLanguage) => Promise<string>
  onSend: (message: string, language: CaptureLanguage) => Promise<CaptureResponse | null>
}

const MAX_AUDIO_BYTES = 4 * 1024 * 1024
const MAX_TURN_MS = 120_000
const SILENCE_AFTER_SPEECH_MS = 1300
const VOICE_THRESHOLD = 0.025

function recordingType() {
  return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg']
    .find((type) => MediaRecorder.isTypeSupported(type))
}

function transcriptFile(blob: Blob) {
  const extension = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
  return new File([blob], `voice-turn.${extension}`, { type: blob.type || 'audio/webm' })
}

const SPEECH_LANGUAGES: Record<Exclude<CaptureLanguage, 'auto'>, string> = {
  hi: 'hi-IN',
  ta: 'ta-IN',
  ur: 'ur-PK',
}

function inferLanguage(text: string): CaptureLanguage {
  if (/[\u0900-\u097f]/.test(text)) return 'hi'
  if (/[\u0b80-\u0bff]/.test(text)) return 'ta'
  if (/[\u0600-\u06ff]/.test(text)) return 'ur'
  return 'auto'
}

function responseForSpeech(response: CaptureResponse | null, language: CaptureLanguage) {
  const selected = language === 'auto' ? inferLanguage(response?.assistant_message ?? '') : language
  if (!response) return selected === 'hi' ? 'मैं समझ नहीं पाया। कृपया फिर से कोशिश करें।' : selected === 'ta' ? 'என்னால் புரிந்துகொள்ள முடியவில்லை. மீண்டும் முயற்சிக்கவும்.' : selected === 'ur' ? 'میں سمجھ نہیں سکا۔ براہ کرم دوبارہ کوشش کریں۔' : "I couldn't finish that. Please try again."
  if (response.needs_clarification) return response.assistant_message
  if (response.awaiting_confirmation) {
    if (selected === 'hi') return 'लेन-देन समीक्षा के लिए तैयार है। कृपया चैट में प्रस्ताव देखें और पुष्टि करें।'
    if (selected === 'ta') return 'பரிவர்த்தனை மதிப்பாய்வுக்குத் தயாராக உள்ளது. அரட்டையில் உள்ள முன்மொழிவைப் பார்த்து உறுதிப்படுத்துங்கள்.'
    if (selected === 'ur') return 'لین دین جائزے کے لیے تیار ہے۔ براہ کرم چیٹ میں تجویز دیکھ کر تصدیق کریں۔'
    return "I've prepared that transaction for review. Please check the proposal in the chat and confirm it there."
  }
  if (response.status === 'completed' && selected !== 'auto') {
    if (selected === 'hi') return 'लेन-देन सफलतापूर्वक सेव हो गया।'
    if (selected === 'ta') return 'பரிவர்த்தனை வெற்றிகரமாகச் சேமிக்கப்பட்டது.'
    return 'لین دین کامیابی سے محفوظ ہو گیا ہے۔'
  }
  return response.assistant_message
}

export function VoiceModeDialog({ isOpen, onClose, onTranscribe, onSend }: VoiceModeDialogProps) {
  const [phase, setPhase] = useState<VoicePhase>('starting')
  const [heardText, setHeardText] = useState('')
  const [replyText, setReplyText] = useState('')
  const [error, setError] = useState('')
  const [language, setLanguage] = useState<CaptureLanguage>('auto')
  const phaseRef = useRef<VoicePhase>('starting')
  const activeRef = useRef(false)
  const startingRef = useRef(false)
  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const contextRef = useRef<AudioContext | null>(null)
  const timerRef = useRef<number | undefined>(undefined)
  const callbacksRef = useRef({ onTranscribe, onSend })
  const startListeningRef = useRef<() => void>(() => undefined)
  const processTurnRef = useRef<(blob: Blob) => void>(() => undefined)

  useEffect(() => {
    callbacksRef.current = { onTranscribe, onSend }
  }, [onTranscribe, onSend])

  const updatePhase = useCallback((next: VoicePhase) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  const releaseAudio = useCallback((recorderAlreadyStopped = false) => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = undefined
    const recorder = recorderRef.current
    recorderRef.current = null
    if (recorder && !recorderAlreadyStopped && recorder.state !== 'inactive') {
      recorder.onstop = null
      recorder.stop()
    }
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    const context = contextRef.current
    contextRef.current = null
    if (context && context.state !== 'closed') void context.close()
  }, [])

  const startListening = useCallback(async () => {
    if (!activeRef.current || startingRef.current) return
    startingRef.current = true
    updatePhase('starting')
    setError('')

    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.AudioContext) {
        throw new Error('Voice mode needs a browser with microphone and audio support.')
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      streamRef.current = stream
      if (!activeRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        streamRef.current = null
        startingRef.current = false
        return
      }

      const audioContext = new AudioContext()
      contextRef.current = audioContext
      await audioContext.resume()
      if (!activeRef.current) {
        releaseAudio()
        startingRef.current = false
        return
      }
      const analyser = audioContext.createAnalyser()
      analyser.fftSize = 2048
      audioContext.createMediaStreamSource(stream).connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      const mimeType = recordingType()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      const chunks: BlobPart[] = []
      let speechBeganAt = 0
      let lastVoiceAt = 0
      const recordingStartedAt = Date.now()

      recorderRef.current = recorder
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
        releaseAudio(true)
        if (activeRef.current) processTurnRef.current(blob)
      }
      recorder.start(250)
      updatePhase('listening')
      startingRef.current = false

      const detectSpeech = () => {
        if (!activeRef.current || phaseRef.current !== 'listening' || recorder.state !== 'recording') return
        analyser.getFloatTimeDomainData(samples)
        let energy = 0
        for (const sample of samples) energy += sample * sample
        const level = Math.sqrt(energy / samples.length)
        const now = Date.now()

        if (now - recordingStartedAt >= MAX_TURN_MS) {
          recorder.stop()
          return
        }

        if (level >= VOICE_THRESHOLD) {
          if (!speechBeganAt) speechBeganAt = now
          if (now - speechBeganAt >= 160) lastVoiceAt = now
        } else {
          speechBeganAt = 0
          if (lastVoiceAt && now - lastVoiceAt >= SILENCE_AFTER_SPEECH_MS) {
            recorder.stop()
            return
          }
        }
        timerRef.current = window.setTimeout(detectSpeech, 60)
      }
      timerRef.current = window.setTimeout(detectSpeech, 100)
    } catch (startError) {
      releaseAudio()
      startingRef.current = false
      if (!activeRef.current) return
      const message = startError instanceof DOMException && startError.name === 'NotAllowedError'
        ? 'Allow microphone access in your browser to start voice mode.'
        : startError instanceof Error ? startError.message : 'Could not start voice mode.'
      setError(message)
      updatePhase('error')
    }
  }, [releaseAudio, updatePhase])

  function speak(text: string) {
    setReplyText(text)
    if (!('speechSynthesis' in window)) {
      void startListening()
      return
    }

    updatePhase('speaking')
    const utterance = new SpeechSynthesisUtterance(text)
    const selected = language === 'auto' ? inferLanguage(text) : language
    utterance.lang = selected === 'auto' ? 'en-IN' : SPEECH_LANGUAGES[selected]
    utterance.rate = 1
    utterance.onend = () => { if (activeRef.current) void startListening() }
    utterance.onerror = () => { if (activeRef.current) void startListening() }
    window.speechSynthesis.speak(utterance)
  }

  async function processTurn(blob: Blob) {
    if (!activeRef.current) return
    if (!blob.size) {
      speak("I didn't catch that. Please say it again.")
      return
    }
    if (blob.size > MAX_AUDIO_BYTES) {
      speak('That was a long recording. Please try a shorter turn.')
      return
    }

    try {
      updatePhase('transcribing')
      const transcript = (await callbacksRef.current.onTranscribe(transcriptFile(blob), language)).trim()
      if (!activeRef.current) return
      if (!transcript) {
        speak("I didn't catch that. Please say it again.")
        return
      }

      setHeardText(transcript)
      updatePhase('thinking')
      const responseLanguage = language === 'auto' ? inferLanguage(transcript) : language
      const response = await callbacksRef.current.onSend(transcript, responseLanguage)
      if (!activeRef.current) return
      speak(responseForSpeech(response, responseLanguage))
    } catch (turnError) {
      if (!activeRef.current) return
      const message = turnError instanceof Error ? turnError.message : 'Voice capture failed. Please try again.'
      setError(message)
      speak(language === 'hi' ? 'रिकॉर्डिंग समझ नहीं आई। कृपया फिर से बोलें।' : language === 'ta' ? 'பதிவைப் புரிந்துகொள்ள முடியவில்லை. மீண்டும் பேசவும்.' : language === 'ur' ? 'ریکارڈنگ سمجھ نہیں آئی۔ براہ کرم دوبارہ بولیں۔' : "I couldn't understand that recording. Please try again.")
    }
  }

  useEffect(() => {
    processTurnRef.current = (blob) => { void processTurn(blob) }
  })

  useEffect(() => {
    startListeningRef.current = () => { void startListening() }
  }, [startListening])

  useEffect(() => {
    if (!isOpen) return
    activeRef.current = true
    const startTimer = window.setTimeout(() => startListeningRef.current(), 0)

    return () => {
      activeRef.current = false
      startingRef.current = false
      window.clearTimeout(startTimer)
      releaseAudio()
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    }
  }, [isOpen, releaseAudio])

  if (!isOpen) return null

  const status = {
    starting: 'Connecting to your microphone',
    listening: "Listening - pause naturally when you're done",
    transcribing: 'Transcribing your voice',
    thinking: 'Working on your transaction',
    speaking: 'Fincorder is responding',
    error: 'Voice mode needs attention',
  }[phase]

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="voice-mode-title">
      <section className="relative flex min-h-[min(640px,88dvh)] w-full max-w-xl flex-col items-center overflow-hidden rounded-[2rem] border border-slate-200 bg-[#fffdfa] px-6 py-7 text-center shadow-2xl shadow-slate-950/30 dark:border-slate-700 dark:bg-[#0d1a2c] sm:px-10 sm:py-9">
        <button type="button" onClick={onClose} aria-label="Close voice mode" className="absolute right-5 top-5 grid size-10 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"><X size={19} /></button>
        <div className="mt-8 grid size-28 place-items-center rounded-full bg-orange-500/10 ring-1 ring-orange-500/20 dark:bg-orange-500/15">
          <div className={`grid size-20 place-items-center rounded-full bg-orange-500 text-white shadow-xl shadow-orange-500/25 ${phase === 'listening' ? 'animate-pulse-soft' : ''}`}>
            {phase === 'starting' || phase === 'transcribing' || phase === 'thinking' ? <LoaderCircle size={32} className="animate-spin" /> : phase === 'speaking' ? <AudioLines size={34} /> : <Mic size={32} />}
          </div>
        </div>
        <p className="mt-7 text-[10px] font-bold uppercase tracking-[0.22em] text-orange-500">hands-free capture</p>
        <h2 id="voice-mode-title" className="mt-2 text-3xl font-bold tracking-[-0.06em] text-slate-950 dark:text-white">Voice mode</h2>
        <p aria-live="polite" className="mt-3 text-sm font-medium text-slate-500 dark:text-slate-400">{status}</p>

        <label className="mt-5 flex items-center gap-3 rounded-xl border border-slate-200 bg-white/80 px-4 py-2.5 text-left dark:border-slate-700 dark:bg-slate-900/50">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Language</span>
          <select value={language} onChange={(event) => setLanguage(event.target.value as CaptureLanguage)} disabled={phase !== 'listening' && phase !== 'error'} className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-slate-800 outline-none dark:text-slate-100">
            <option value="auto">Auto detect</option>
            <option value="hi">हिन्दी · Hindi</option>
            <option value="ta">தமிழ் · Tamil</option>
            <option value="ur">اردو · Urdu</option>
          </select>
        </label>

        <div className="my-8 flex h-10 items-center justify-center gap-1.5" aria-hidden="true">
          {Array.from({ length: 9 }, (_, index) => <span key={index} className={`w-1 rounded-full bg-orange-500 transition-all ${phase === 'listening' || phase === 'speaking' ? 'animate-pulse-soft' : ''}`} style={{ height: `${12 + ((index * 13) % 25)}px`, animationDelay: `${index * 90}ms` }} />)}
        </div>

        <div className="w-full flex-1 space-y-4 text-left">
          {heardText && <div className="rounded-2xl border border-slate-200 bg-white/80 p-4 dark:border-slate-700 dark:bg-slate-900/50"><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-slate-400">you said</p><p className="mt-2 text-sm leading-6 text-slate-700 dark:text-slate-200">{heardText}</p></div>}
          {replyText && <div className="rounded-2xl border border-orange-200/70 bg-orange-50/70 p-4 dark:border-orange-500/20 dark:bg-orange-500/5"><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-orange-500">fincorder</p><p className="mt-2 text-sm leading-6 text-slate-700 dark:text-slate-200">{replyText}</p></div>}
        </div>

        {error && <p role="alert" className="mt-4 w-full rounded-xl bg-red-50 px-4 py-3 text-left text-xs font-medium text-red-600 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
        <div className="mt-6 flex w-full flex-col gap-3 sm:flex-row">
          {phase === 'speaking' && <button type="button" onClick={() => { window.speechSynthesis.cancel(); void startListening() }} className="flex-1 rounded-xl border border-orange-200 px-4 py-3 text-sm font-bold text-orange-600 transition hover:bg-orange-50 dark:border-orange-500/30 dark:text-orange-300 dark:hover:bg-orange-500/10">Interrupt & listen</button>}
          <button type="button" onClick={onClose} className="flex-1 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200">End voice mode</button>
        </div>
        <p className="mt-4 max-w-sm text-[10px] leading-5 text-slate-400">Voice is transcribed for capture. The transaction still follows your review setting, and you can end the session at any time.</p>
      </section>
    </div>
  )
}
