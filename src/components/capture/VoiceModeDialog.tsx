import { useCallback, useEffect, useRef, useState } from 'react'
import { AudioLines, LoaderCircle, Mic, X } from 'lucide-react'
import type { CaptureLanguage, CaptureResponse } from '../../types/capture'
import { REPLY_LANGUAGES, type ReplyLanguage } from '../../types/auth'
import { useAuth } from '../../context/AuthContext'

type VoicePhase = 'starting' | 'listening' | 'transcribing' | 'thinking' | 'speaking' | 'error'

interface VoiceModeDialogProps {
  isOpen: boolean
  onClose: () => void
  onTranscribe: (audio: File, language: CaptureLanguage) => Promise<string>
  onSend: (message: string) => Promise<CaptureResponse | null>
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

// The voice speaks the user's chosen reply language. Hinglish is Latin script, so an
// English (India) voice reads it more naturally than a Hindi one.
const SPEECH_LANGUAGES: Record<ReplyLanguage, string> = { en: 'en-IN', hi: 'hi-IN', 'hi-Latn': 'en-IN', ar: 'ar-AE' }

const PHRASES: Record<ReplyLanguage, { failed: string; review: string; saved: string; retry: string; missed: string }> = {
  en: { failed: "I couldn't finish that. Please try again.", review: "I've prepared that for review. Check it in the chat and confirm it there.", saved: 'Saved.', retry: "I couldn't understand that recording. Please try again.", missed: "I didn't catch that. Please say it again." },
  hi: { failed: 'मैं समझ नहीं पाया। कृपया फिर से कोशिश करें।', review: 'लेन-देन समीक्षा के लिए तैयार है। कृपया चैट में देखकर पुष्टि करें।', saved: 'सेव हो गया।', retry: 'रिकॉर्डिंग समझ नहीं आई। कृपया फिर से बोलें।', missed: 'मैंने सुना नहीं। कृपया फिर से बोलें।' },
  'hi-Latn': { failed: 'Main samajh nahi paaya. Please dobara try kijiye.', review: 'Transaction review ke liye ready hai. Chat mein dekh kar confirm kijiye.', saved: 'Save ho gaya.', retry: 'Recording samajh nahi aayi. Please dobara boliye.', missed: 'Maine suna nahi. Please dobara boliye.' },
  ar: { failed: 'لم أتمكن من الفهم. يرجى المحاولة مرة أخرى.', review: 'المعاملة جاهزة للمراجعة. يرجى تأكيدها في المحادثة.', saved: 'تم الحفظ.', retry: 'لم أفهم التسجيل. يرجى التحدث مرة أخرى.', missed: 'لم أسمع ذلك. يرجى الإعادة.' },
}

function responseForSpeech(response: CaptureResponse | null, language: ReplyLanguage) {
  if (!response) return PHRASES[language].failed
  if (response.needs_clarification) return response.assistant_message
  if (response.awaiting_confirmation) return PHRASES[language].review
  if (response.kind !== 'answer' && response.status === 'completed') return PHRASES[language].saved
  return response.assistant_message
}

export function VoiceModeDialog({ isOpen, onClose, onTranscribe, onSend }: VoiceModeDialogProps) {
  const [phase, setPhase] = useState<VoicePhase>('starting')
  const [heardText, setHeardText] = useState('')
  const [replyText, setReplyText] = useState('')
  const [error, setError] = useState('')
  const { user } = useAuth()
  const language: ReplyLanguage = user?.reply_language ?? 'en'
  // Recordings in Hindi or Arabic transcribe best with a hint; otherwise let it detect.
  const hearing: CaptureLanguage = language === 'hi' || language === 'ar' ? language : 'auto'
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
    utterance.lang = SPEECH_LANGUAGES[language]
    utterance.rate = 1
    utterance.onend = () => { if (activeRef.current) void startListening() }
    utterance.onerror = () => { if (activeRef.current) void startListening() }
    window.speechSynthesis.speak(utterance)
  }

  async function processTurn(blob: Blob) {
    if (!activeRef.current) return
    if (!blob.size) {
      speak(PHRASES[language].missed)
      return
    }
    if (blob.size > MAX_AUDIO_BYTES) {
      speak('That was a long recording. Please try a shorter turn.')
      return
    }

    try {
      updatePhase('transcribing')
      const transcript = (await callbacksRef.current.onTranscribe(transcriptFile(blob), hearing)).trim()
      if (!activeRef.current) return
      if (!transcript) {
        speak(PHRASES[language].missed)
        return
      }

      setHeardText(transcript)
      updatePhase('thinking')
      const response = await callbacksRef.current.onSend(transcript)
      if (!activeRef.current) return
      speak(responseForSpeech(response, language))
    } catch (turnError) {
      if (!activeRef.current) return
      const message = turnError instanceof Error ? turnError.message : 'Voice capture failed. Please try again.'
      setError(message)
      speak(PHRASES[language].retry)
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
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="voice-mode-title">
      <section className="relative flex min-h-[min(600px,88dvh)] w-full max-w-md flex-col items-center overflow-hidden rounded-3xl bg-white px-6 py-7 text-center shadow-2xl dark:bg-zinc-900 sm:px-8">
        <button type="button" onClick={onClose} aria-label="Close voice mode" className="icon-btn absolute right-4 top-4 size-9 rounded-full"><X size={19} /></button>
        <div className="mt-10 grid size-28 place-items-center rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div className={`grid size-20 place-items-center rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 ${phase === 'listening' ? 'animate-pulse-soft' : ''}`}>
            {phase === 'starting' || phase === 'transcribing' || phase === 'thinking' ? <LoaderCircle size={32} className="animate-spin" /> : phase === 'speaking' ? <AudioLines size={34} /> : <Mic size={32} />}
          </div>
        </div>
                <h2 id="voice-mode-title" className="mt-7 text-xl font-semibold tracking-tight">Voice mode</h2>
        <p aria-live="polite" className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">{status}</p>

        <p className="mt-5 text-xs text-zinc-500 dark:text-zinc-400">Replies in {REPLY_LANGUAGES.find((item) => item.id === language)?.label}. Change it in Settings.</p>

        <div className="my-8 flex h-10 items-center justify-center gap-1.5" aria-hidden="true">
          {Array.from({ length: 9 }, (_, index) => <span key={index} className={`w-1 rounded-full bg-zinc-300 transition-all dark:bg-zinc-600 ${phase === 'listening' || phase === 'speaking' ? 'animate-pulse-soft' : ''}`} style={{ height: `${12 + ((index * 13) % 25)}px`, animationDelay: `${index * 90}ms` }} />)}
        </div>

        <div className="w-full flex-1 space-y-4 text-left">
          {heardText && <div className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-md bg-zinc-100 px-4 py-2.5 dark:bg-zinc-800"><p className="sr-only">You said</p><p className="text-sm leading-6">{heardText}</p></div>}
          {replyText && <div className="max-w-[90%]"><p className="sr-only">Fincorder</p><p className="text-sm leading-6 text-zinc-700 dark:text-zinc-200">{replyText}</p></div>}
        </div>

        {error && <p role="alert" className="alert-error mt-4 w-full text-left">{error}</p>}
        <div className="mt-6 flex w-full flex-col gap-3 sm:flex-row">
          {phase === 'speaking' && <button type="button" onClick={() => { window.speechSynthesis.cancel(); void startListening() }} className="btn btn-secondary h-10 flex-1">Interrupt</button>}
          <button type="button" onClick={onClose} className="btn btn-primary h-10 flex-1">End</button>
        </div>
        <p className="mt-4 max-w-sm text-xs leading-5 text-zinc-400">Transactions still follow your review setting.</p>
      </section>
    </div>
  )
}
