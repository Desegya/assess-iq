'use dom'

import type { DOMProps } from 'expo/dom'
import type { Colors } from '../../lib/theme'
import { Md, Page } from './base'

/** One passage with formulas or a table. */
export default function RichDom({
  text,
  colors,
  scale,
  width,
  center,
  open,
}: {
  text: string
  colors: Colors
  scale: number
  width: number
  center?: boolean
  open: (url: string) => Promise<void>
  dom?: DOMProps
}) {
  return (
    <Page colors={colors} scale={scale} width={width} css={center ? '.nk{text-align:center}' : ''}>
      <Md
        a={({ href, children }) => (
          <a
            href={href}
            onClick={(event) => {
              event.preventDefault()
              if (href) void open(href)
            }}
          >
            {children}
          </a>
        )}
      >
        {text}
      </Md>
    </Page>
  )
}
