/** The phone's best English voice, preferring a Nigerian one. */
export function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'))
  const by = (lang: string) => english.find((v) => v.lang.replace('_', '-').toLowerCase() === lang)
  return by('en-ng') ?? by('en-gb') ?? english.find((v) => v.localService) ?? english[0] ?? null
}

const unlocked = new WeakSet<HTMLAudioElement>()
let silence = ''
/**
 * Call inside a tap. iPhones only let sound start from a tap, but a recording can take a while to
 * arrive. Playing a moment of silence now lets the same player, and the phone's voice, speak later.
 */
export function unlockSound(player: HTMLAudioElement) {
  if (unlocked.has(player)) return
  unlocked.add(player)
  if (!silence) {
    // A WAV file with 0.1 seconds of nothing: 8,000 samples a second, one byte each
    const samples = 800
    const wav = new DataView(new ArrayBuffer(44 + samples))
    const text = (at: number, s: string) => [...s].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)))
    text(0, 'RIFF')
    wav.setUint32(4, 36 + samples, true)
    text(8, 'WAVEfmt ')
    wav.setUint32(16, 16, true)
    wav.setUint16(20, 1, true)
    wav.setUint16(22, 1, true)
    wav.setUint32(24, 8000, true)
    wav.setUint32(28, 8000, true)
    wav.setUint16(32, 1, true)
    wav.setUint16(34, 8, true)
    text(36, 'data')
    wav.setUint32(40, samples, true)
    for (let i = 0; i < samples; i++) wav.setUint8(44 + i, 128)
    silence = URL.createObjectURL(new Blob([wav.buffer], { type: 'audio/wav' }))
  }
  player.src = silence
  void player.play().catch(() => undefined)
  if ('speechSynthesis' in window && !window.speechSynthesis.speaking) {
    const hush = new SpeechSynthesisUtterance(' ')
    hush.volume = 0
    window.speechSynthesis.speak(hush)
  }
}

/** Comfortable time to read a sentence, used when nothing can be heard. */
export const readingMs = (text: string) => Math.max(1800, text.length * 65)

/** Says one sentence and resolves when it ends. Resolves by itself if the phone stays silent. */
export function saySentence(text: string): Promise<void> {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis
    const utterance = new SpeechSynthesisUtterance(text)
    const voice = pickVoice()
    // Without a known voice, leave the language to the phone: asking for one it lacks is silent
    if (voice) {
      utterance.voice = voice
      utterance.lang = voice.lang
    }
    let started = false
    const quiet = setTimeout(() => !started && resolve(), readingMs(text))
    // Some phones never report the end of a sentence
    const stuck = setTimeout(resolve, readingMs(text) * 3)
    const done = () => {
      clearTimeout(quiet)
      clearTimeout(stuck)
      resolve()
    }
    utterance.onstart = () => (started = true)
    utterance.onend = done
    // A phone with no voice still gets time to read the words on screen
    utterance.onerror = (e) => {
      if (e.error === 'interrupted' || e.error === 'canceled') done()
    }
    synth.resume()
    synth.speak(utterance)
  })
}

// ─── One speaker at a time ──────────────────────────────────────────────────

const EVENT = 'nightklass:speaker'
export const claimSpeaker = (who: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: who }))
export function onSpeakerClaimed(me: string, stop: () => void) {
  const listener = (e: Event) => (e as CustomEvent<string>).detail !== me && stop()
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}
