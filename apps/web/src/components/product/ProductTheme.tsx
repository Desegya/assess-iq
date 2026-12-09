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

/** The Nightklass product look (typography, purple, soft borders), shared by every KwikEval page. */
export function ProductTheme({ children }: { children: React.ReactNode }) {
  return <div className={`kwik-product ${geist.variable} ${serif.variable} ${symbols.variable}`}>{children}</div>
}
