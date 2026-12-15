import { ArrowUp, AudioLines, BarChart3, HandCoins, LoaderCircle, MessageCircle, Mic, PiggyBank, Plus, Receipt, Scale, Sparkles, Square, Wallet } from 'lucide-react'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'

export interface ComposerHandle { fill: (text: string) => void }

/** Everything the chat can do, as a menu for people who'd rather pick than guess. */
const QUICK_ACTIONS: { label: string; icon: typeof Plus; fill?: string; send?: string }[] = [
  { label: 'Log an expense', icon: Receipt, fill: 'Spent ' },
  { label: 'Lent or borrowed money', icon: HandCoins, fill: 'Lent ' },
  { label: 'Ask about my spending', icon: BarChart3, fill: 'How much did I spend on ' },
  { label: 'Make me a budget', icon: Wallet, send: 'Make me a budget based on my spending' },
  { label: 'Plan a savings goal', icon: PiggyBank, fill: 'Help me save ' },
  { label: 'Can I afford…?', icon: Scale, fill: 'Can I afford ' },
  { label: 'Remind someone who owes me', icon: MessageCircle, fill: 'Remind ' },
  { label: 'What can you do?', icon: Sparkles, send: 'What can you do?' },
]

interface ChatComposerProps {
  disabled?: boolean
  onSend: (message: string) => void
  onTranscribe: (audio: File) => Promise<string>
  onVoiceMode: () => void
  ref?: Ref<ComposerHandle>
}

const MAX_RECORDING_SECONDS = 120
const MAX_AUDIO_BYTES = 4 * 1024 * 1024

export function ChatComposer({ disabled = false, onSend, onTranscribe, onVoiceMode, ref }: ChatComposerProps) {
  const [value, setValue] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [voiceError, setVoiceError] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const timerRef = useRef<number | undefined>(undefined)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (timerRef.current) window.clearInterval(timerRef.current)
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  function releaseMicrophone() {
    if (timerRef.current) window.clearInterval(timerRef.current)
    timerRef.current = undefined
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

  function stopRecording() {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
  }

  async function startRecording() {
    setVoiceError('')
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setVoiceError('Voice recording is not supported in this browser.')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg']
        .find((candidate) => MediaRecorder.isTypeSupported(candidate))
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      recorderRef.current = recorder
      chunksRef.current = []
      recorder.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data) }
      recorder.onerror = () => {
        releaseMicrophone()
        if (mountedRef.current) {
          setIsRecording(false)
          setVoiceError('Recording stopped unexpectedly. Please try again.')
        }
      }
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        releaseMicrophone()
        if (!mountedRef.current) return
        setIsRecording(false)
        if (!blob.size) {
          setVoiceError('No audio was recorded. Please try again.')
          return
        }
        if (blob.size > MAX_AUDIO_BYTES) {
          setVoiceError('That recording is too large. Try a shorter recording (under 2 minutes).')
          return
        }
        const extension = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
        const file = new File([blob], `capture.${extension}`, { type: blob.type })
        setIsTranscribing(true)
        void onTranscribe(file)
          .then((transcript) => {
            if (!mountedRef.current) return
            setValue((current) => current.trim() ? `${current.trimEnd()}\n${transcript}` : transcript)
            requestAnimationFrame(() => {
              if (textareaRef.current) {
                textareaRef.current.style.height = 'auto'
                textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 132)}px`
              }
            })
          })
          .catch((error: unknown) => {
            if (mountedRef.current) setVoiceError(error instanceof Error ? error.message : 'Could not transcribe this recording.')
          })
          .finally(() => { if (mountedRef.current) setIsTranscribing(false) })
      }

      recorder.start(250)
      setRecordingSeconds(0)
      setIsRecording(true)
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((seconds) => {
          if (seconds + 1 >= MAX_RECORDING_SECONDS) stopRecording()
          return Math.min(seconds + 1, MAX_RECORDING_SECONDS)
        })
      }, 1000)
    } catch (error) {
      releaseMicrophone()
      const name = error instanceof DOMException ? error.name : ''
      setVoiceError(name === 'NotAllowedError' ? 'Allow microphone access in your browser to record a transaction.' : 'Could not access the microphone. Check your device settings and try again.')
    }
  }

  function resize() {
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto'
        textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 160)}px`
      }
    })
  }

  function fill(text: string) {
    setValue(text)
    resize()
    requestAnimationFrame(() => {
      const field = textareaRef.current
      if (!field) return
      field.focus()
      field.setSelectionRange(text.length, text.length)
    })
  }

  useImperativeHandle(ref, () => ({ fill }))

  function choose(action: (typeof QUICK_ACTIONS)[number]) {
    setMenuOpen(false)
    if (action.send) onSend(action.send)
    else fill(action.fill ?? '')
  }

  function submit() {
    if (!value.trim() || disabled) return
    const message = value
    onSend(message)
    setValue('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit() }
  }

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-sm transition focus-within:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 dark:focus-within:border-zinc-600">
      <textarea ref={textareaRef} value={value} rows={1} disabled={disabled} onChange={(event) => { setValue(event.target.value); event.currentTarget.style.height = 'auto'; event.currentTarget.style.height = String(Math.min(event.currentTarget.scrollHeight, 160)) + 'px' }} onKeyDown={handleKeyDown} placeholder="Add an expense or ask anything…" aria-label="Message" className="max-h-40 min-h-11 w-full resize-none bg-transparent px-3 py-2.5 text-[15px] leading-6 text-zinc-900 outline-none placeholder:text-zinc-400 disabled:opacity-50 dark:text-white dark:placeholder:text-zinc-500" />
      <div className="flex items-center justify-between gap-2 px-1 pb-0.5">
        <div className="flex min-w-0 items-center gap-0.5">
          <div className="relative">
            <button type="button" disabled={disabled} onClick={() => setMenuOpen((current) => !current)} aria-expanded={menuOpen} aria-label="What I can do" title="What I can do" className={menuOpen ? 'grid size-8 place-items-center rounded-lg bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-white' : 'icon-btn'}><Plus size={17} /></button>
            {menuOpen && <>
              <button type="button" aria-label="Close menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenuOpen(false)} />
              <div role="menu" className="absolute bottom-full left-0 z-20 mb-2 w-64 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg animate-message-in dark:border-zinc-700 dark:bg-zinc-900">
                {QUICK_ACTIONS.map((action) => (
                  <button key={action.label} type="button" role="menuitem" onClick={() => choose(action)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800">
                    <action.icon size={15} className="text-zinc-400" /> {action.label}
                  </button>
                ))}
              </div>
            </>}
          </div>
          <button type="button" disabled={disabled || isTranscribing} onClick={() => isRecording ? stopRecording() : void startRecording()} aria-label={isRecording ? 'Stop recording' : 'Dictate'} title={isRecording ? 'Stop recording' : 'Dictate'} className={isRecording ? 'grid size-8 place-items-center rounded-lg bg-red-500 text-white' : 'icon-btn'}>
            {isTranscribing ? <LoaderCircle size={16} className="animate-spin" /> : isRecording ? <Square size={12} fill="currentColor" /> : <Mic size={16} />}
          </button>
          <button type="button" disabled={disabled || isTranscribing || isRecording} onClick={onVoiceMode} aria-label="Voice conversation" title="Voice conversation" className="icon-btn"><AudioLines size={16} /></button>
          {(isRecording || isTranscribing) && <span aria-live="polite" className="truncate pl-1 text-xs text-zinc-500 dark:text-zinc-400">{isRecording ? `Recording ${Math.floor(recordingSeconds / 60)}:${String(recordingSeconds % 60).padStart(2, '0')}` : 'Transcribing…'}</span>}
        </div>
        <button type="button" onClick={submit} disabled={disabled || isRecording || isTranscribing || !value.trim()} aria-label="Send" className="grid size-8 place-items-center rounded-full bg-zinc-900 text-white transition hover:bg-zinc-700 disabled:bg-zinc-200 disabled:text-zinc-400 dark:bg-white dark:text-zinc-900 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600"><ArrowUp size={16} strokeWidth={2.4} /></button>
      </div>
      {voiceError && <p role="alert" className="px-3 pb-1.5 text-xs text-red-600 dark:text-red-400">{voiceError}</p>}
    </div>
  )
}
