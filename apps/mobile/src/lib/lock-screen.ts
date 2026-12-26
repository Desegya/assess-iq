import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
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

/**
 * Keeps a lesson going with the screen locked, with play and pause on the lock screen.
 *
 * A silent track plays for as long as the lesson does and owns the controls. The voice itself cannot:
 * the phone's own voice has no controls, and recorded parts have gaps between them in which the phone
 * would put the app to sleep.
 */
export class LockScreen {
  onPlay: (() => void) | null = null
  onPause: (() => void) | null = null
  private player: AudioPlayer | null = null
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
      const player = createAudioPlayer(require('../../assets/audio/silence.m4a'), {
        keepAudioSessionActive: true,
      })
      player.loop = true
      player.addListener('playbackStatusUpdate', (status) => {
        alarms.tick()
        const told = this.player === player ? this.watch.hear(status) : null
        if (told === 'play') this.onPlay?.()
        if (told === 'pause') this.onPause?.()
      })
      // "Live" hides the progress bar, which would only show the silent track's
      player.setActiveForLockScreen(true, this.shown(), { isLiveStream: true })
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
    player?.remove()
  }

  private shown() {
    return { title: this.title, artist: 'NightKlass' }
  }
}
