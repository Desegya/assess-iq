import colors from 'tailwindcss/colors'

/**
 * Colour utilities (text-slate-500, bg-violet-50, border-nk-line…) read CSS variables, so signed-in
 * screens turn dark without per-element `dark:` classes. Text, background and border shades are kept
 * apart because they move in opposite directions: violet-600 text must get lighter in the dark while
 * a violet-600 button must not.
 */
const FAMILIES = {
  slate: colors.slate,
  violet: colors.violet,
  red: colors.red,
  amber: colors.amber,
  emerald: colors.emerald,
  green: colors.green,
  blue: colors.blue,
  orange: colors.orange,
  lime: colors.lime,
  cyan: colors.cyan,
  teal: colors.teal,
} as const
type Family = keyof typeof FAMILIES
type Shade = keyof typeof colors.slate
const SHADES = Object.keys(colors.slate) as unknown as Shade[]

type Rgb = [number, number, number]
const rgb = (hex: string): Rgb => {
  const value = parseInt(hex.slice(1), 16)
  return [value >> 16, (value >> 8) & 255, value & 255]
}
const triplet = (hex: string) => rgb(hex).join(' ')
const mix = (over: string, under: string, amount: number) => {
  const base = rgb(under)
  return rgb(over)
    .map((channel, i) => Math.round(channel * amount + base[i]! * (1 - amount)))
    .join(' ')
}

const DARK_SURFACE = '#1d1928'

/** Dark text: dark shades become light ones. Slate leans violet to sit with the brand. */
const DARK_TEXT_SHADE: Partial<Record<Shade, Shade>> = {
  100: '800',
  200: '700',
  500: '400',
  600: '300',
  700: '300',
  800: '200',
  900: '100',
  950: '50',
}
const DARK_SLATE = {
  text: {
    100: '#3a3249',
    200: '#4a415c',
    300: '#857b97',
    400: '#a097b1',
    500: '#aba2bb',
    600: '#beb6cc',
    700: '#d2cbde',
    800: '#e2dcec',
    900: '#f0ecf7',
    950: '#f7f4fb',
  },
  bg: { 50: '#241f31', 100: '#2e283d', 200: '#3a3249' },
  bd: { 100: '#2e283d', 200: '#3a3249', 300: '#4f4563' },
} as Record<string, Partial<Record<Shade, string>>>
/** Pale panels and borders become a wash of the same hue over the dark surface. */
const DARK_WASH: Record<'bg' | 'bd', Partial<Record<Shade, number>>> = {
  bg: { 50: 0.13, 100: 0.24, 200: 0.36 },
  bd: { 100: 0.26, 200: 0.36, 300: 0.55 },
}

/** Brand tokens: [light, dark]. */
const TOKENS = {
  text: {
    'nk-ink': ['#241f2e', '#f0ecf7'],
    'nk-muted': ['#716778', '#aba2bb'],
    'nk-accent': ['#7545cf', '#c4a8ff'],
  },
  bg: {
    white: ['#ffffff', DARK_SURFACE],
    'nk-page': ['#fcfbfe', '#13101b'],
    'nk-soft': ['#faf8fd', '#231e30'],
    'nk-tint': ['#f7f2ff', '#2a2240'],
    'nk-tint-strong': ['#f0e7ff', '#382b57'],
    'nk-accent': ['#7545cf', '#7545cf'],
  },
  bd: {
    'nk-line': ['#eae6ef', '#322b42'],
    'nk-line-strong': ['#ded7e8', '#453b59'],
    'nk-line-tint': ['#e6d8fb', '#43356a'],
    'nk-line-accent': ['#b69adf', '#8062bd'],
    'nk-accent': ['#7545cf', '#9a73e8'],
  },
} as const

type Kind = keyof typeof TOKENS
const KINDS = Object.keys(TOKENS) as Kind[]

function utilityColors(kind: Kind) {
  const value = (name: string) => `rgb(var(--${kind}-${name}) / <alpha-value>)`
  return {
    ...Object.fromEntries(
      Object.keys(FAMILIES).map((family) => [
        family,
        Object.fromEntries(SHADES.map((shade) => [shade, value(`${family}-${shade}`)])),
      ]),
    ),
    ...Object.fromEntries(Object.keys(TOKENS[kind]).map((name) => [name, value(name)])),
  }
}

export const textColor = utilityColors('text')
export const backgroundColor = utilityColors('bg')
export const borderColor = utilityColors('bd')

function darkValue(kind: Kind, family: Family, shade: Shade) {
  const slate = family === 'slate' ? DARK_SLATE[kind]?.[shade] : undefined
  if (slate) return triplet(slate)
  if (kind === 'text') {
    const target = DARK_TEXT_SHADE[shade]
    return target ? triplet(FAMILIES[family][target]) : undefined
  }
  const wash = DARK_WASH[kind][shade]
  return wash ? mix(FAMILIES[family][500], DARK_SURFACE, wash) : undefined
}

export function colorVariables() {
  const light: Record<string, string> = {}
  const dark: Record<string, string> = {}
  for (const kind of KINDS) {
    for (const family of Object.keys(FAMILIES) as Family[])
      for (const shade of SHADES) {
        const name = `--${kind}-${family}-${shade}`
        light[name] = triplet(FAMILIES[family][shade])
        dark[name] = darkValue(kind, family, shade) ?? light[name]!
      }
    for (const [name, [lightHex, darkHex]] of Object.entries(TOKENS[kind])) {
      light[`--${kind}-${name}`] = triplet(lightHex)
      dark[`--${kind}-${name}`] = triplet(darkHex)
    }
  }
  return { light, dark }
}
