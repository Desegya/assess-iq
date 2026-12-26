export interface AppConfig {
  minimumBuild?: { android?: number; ios?: number }
}

/** True only when both numbers are known. If in doubt, let the student in. */
export function isTooOld(config: AppConfig, os: string, build: string | null | undefined) {
  const oldest = os === 'ios' ? config.minimumBuild?.ios : config.minimumBuild?.android
  const mine = Number(build)
  return !!oldest && Number.isInteger(mine) && mine > 0 && mine < oldest
}
