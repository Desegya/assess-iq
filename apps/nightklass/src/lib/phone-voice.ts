/** The phone's best English voice, preferring a Nigerian one. */
export function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'))
  const by = (lang: string) => english.find((v) => v.lang.replace('_', '-').toLowerCase() === lang)
  return by('en-ng') ?? by('en-gb') ?? english.find((v) => v.localService) ?? english[0] ?? null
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
