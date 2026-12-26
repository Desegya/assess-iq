import { createAudioPlaylist, setAudioModeAsync, type AudioPlaylist } from 'expo-audio'
import { Alarms } from './alarms'
import { RemoteWatch } from './remote-watch'

/** Use instead of setTimeout for anything a locked phone must not hold up. */
export const alarms = new Alarms()

let inBackground = false
/** Heard even when the phone's silent switch is on, like any video. */
export const prepareAudio = () =>
  setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: inBackground,
    // Lock-screen controls only work for an app that does not share the speaker
    interruptionMode: inBackground ? 'doNotMix' : 'mixWithOthers',
  }).catch(() => undefined)

const MIDDLE = 1
/** Seconds before the end at which the silence is wound back, so it never stops or moves on. */
const SPARE = 15

/**
 * Keeps a lesson going with the screen locked, with play and pause on the lock screen.
 *
 * A silent track plays for as long as the lesson does and owns the controls. The voice itself cannot:
 * the phone's own voice has no controls, and recorded parts have gaps between them in which the phone
 * would put the app to sleep.
 *
 * It is three copies of the same silence, resting on the middle one. The phone's next and previous
 * buttons move it off the middle, which is how the app learns that they were pressed.
 */
export class LockScreen {
  onPlay: (() => void) | null = null
  onPause: (() => void) | null = null
  onNext: (() => void) | null = null
  onPrevious: (() => void) | null = null
  private player: AudioPlaylist | null = null
  private readonly watch = new RemoteWatch()
  private wanted = false
  private title = ''

  async play(title: string) {
    this.wanted = true
    this.title = title
    inBackground = true
    await prepareAudio()
    if (!this.wanted) return
    if (!this.player) {
      const silence = require('../../assets/audio/silence.m4a')
      const player = createAudioPlaylist({ sources: [silence, silence, silence], loop: 'single' })
      player.skipTo(MIDDLE)
      player.addListener('trackChanged', ({ currentIndex }) => {
        if (this.player !== player || currentIndex === MIDDLE) return
        this.watch.unsettle()
        player.skipTo(MIDDLE)
        if (this.wanted) player.play()
        if (currentIndex > MIDDLE) this.onNext?.()
        else this.onPrevious?.()
      })
      player.addListener('playlistStatusUpdate', (status) => {
        alarms.tick()
        if (status.currentIndex !== MIDDLE) return
        if (status.duration > SPARE && status.currentTime > status.duration - SPARE)
          void player.seekTo(0)
        const told = this.player === player ? this.watch.hear(status) : null
        if (told === 'play') this.onPlay?.()
        if (told === 'pause') this.onPause?.()
      })
      // "Live" hides the progress bar, which would only show the silent track's
      player.setActiveForLockScreen(true, this.shown(), {
        isLiveStream: true,
        showNextTrack: true,
        showPreviousTrack: true,
      })
      this.player = player
    }
    this.watch.ask(true)
    this.player.play()
  }

  pause() {
    this.wanted = false
    this.watch.ask(false)
    this.player?.pause()
  }

  setTitle(title: string) {
    if (title === this.title) return
    this.title = title
    this.player?.updateLockScreenMetadata(this.shown())
  }

  close() {
    this.wanted = false
    inBackground = false
    const player = this.player
    this.player = null
    player?.clearLockScreenControls()
    player?.destroy()
  }

  private shown() {
    return { title: this.title, artist: 'NightKlass' }
  }
}
