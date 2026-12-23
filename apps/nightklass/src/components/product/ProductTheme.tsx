import { Geist, Instrument_Serif, Noto_Sans } from 'next/font/google'
import './product.css'

const geist = Geist({ subsets: ['latin'], variable: '--product-sans', display: 'swap' })
// Phonetic symbols (/ʃ/, /ə/, ˈ, ː) and Nigerian letters (ẹ, ọ, ṣ) that Geist lacks.
// Only the extended-Latin file is listed, and it is not preloaded, so browsers fetch it
// just on pages that contain those characters.
const symbols = Noto_Sans({
  subsets: ['latin-ext'],
  weight: ['400', '600'],
  variable: '--product-symbols',
  display: 'swap',
  preload: false,
})
const serif = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  variable: '--product-serif',
  display: 'swap',
})

/** Scoped to auth and protected routes; the marketing page keeps its own styles. */
export function ProductTheme({
  children,
  themed = true,
}: {
  children: React.ReactNode
  /** Follow the learner's light or dark choice. */
  themed?: boolean
}) {
  return (
    <div
      className={`nk-product ${themed ? 'nk-themed' : ''} ${geist.variable} ${serif.variable} ${symbols.variable}`}
    >
      {children}
    </div>
  )
}
