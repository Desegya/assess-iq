interface Report {
  playing: boolean
  isLoaded: boolean
  isBuffering: boolean
  didJustFinish: boolean
}

/**
 * Tells a pause or play from outside the app (lock screen, headphones, a phone call) apart from the
 * app's own. The player must first do what the app asked; only a change after that is someone else's.
 */
export class RemoteWatch {
  private wanted = false
  private reached = false
  private last = false

  ask(playing: boolean) {
    this.wanted = playing
    // Already so, for example after a pause on the lock screen: no further report will come
    this.reached = this.last === playing
  }

  /** The track was changed, so it may stop for a moment without anyone having paused it. */
  unsettle() {
    this.last = !this.wanted
    this.reached = false
  }

  /** 'play' or 'pause' when it came from outside the app, otherwise null. */
  hear(report: Report): 'play' | 'pause' | null {
    this.last = report.playing
    if (report.playing === this.wanted) {
      this.reached = true
      return null
    }
    if (!this.reached || !report.isLoaded || report.isBuffering || report.didJustFinish) return null
    this.wanted = report.playing
    return report.playing ? 'play' : 'pause'
  }
}
