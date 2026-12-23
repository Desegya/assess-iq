import { useWindowDimensions, View } from 'react-native'
import { openBrowserAsync } from 'expo-web-browser'
import { font, useColors } from '@/lib/theme'
import { hasMath, spans } from '@/lib/text'
import RichDom from './dom/RichDom'
import { FullWidth } from './FullWidth'
import { T } from './ui'

const needsPage = (text: string) =>
  hasMath(text) || /^\s*\|.+\|\s*$/m.test(text) || /^```/m.test(text)

/** Only web links written by the AI may be opened. */
export async function openLink(url: string) {
  if (/^https?:\/\//i.test(url)) await openBrowserAsync(url)
}

/** AI-written text. Ordinary words are native text; formulas and tables use the web renderer. */
export function Rich({
  children,
  center,
  kind = 'body',
}: {
  children: string
  center?: boolean
  kind?: 'body' | 'strong' | 'small'
}) {
  const colors = useColors()
  const { fontScale } = useWindowDimensions()
  const scale = Math.min(2, fontScale) * (kind === 'small' ? 0.85 : 0.95)
  if (needsPage(children))
    return (
      <FullWidth>
        {(width) => (
          <RichDom
            width={width}
            text={
              kind === 'strong' && !children.includes('\n')
                ? `**${children.replace(/\*\*/g, '')}**`
                : children
            }
            colors={colors}
            scale={scale}
            center={center}
            open={openLink}
            dom={{
              matchContents: true,
              scrollEnabled: false,
              style: { backgroundColor: 'transparent' },
            }}
          />
        )}
      </FullWidth>
    )
  return (
    <View style={{ gap: 6 }}>
      {children
        .split('\n')
        .filter((line) => line.trim())
        .map((line, i) => {
          const heading = /^#{1,6}\s+(.*)/.exec(line)
          const item = /^\s*(?:[-*•]|(\d+[.)]))\s+(.*)/.exec(line)
          const body = heading?.[1] ?? item?.[2] ?? line
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
              {item && (
                <T kind={kind} tone="accent">
                  {item[1] ?? '•'}
                </T>
              )}
              <T kind={heading ? 'strong' : kind} center={center} style={{ flex: 1 }} selectable>
                {spans(body).map((span, k) => (
                  <T
                    key={k}
                    kind={kind}
                    accessibilityRole="text"
                    style={[
                      span.bold && { fontFamily: font.bold },
                      span.code && { backgroundColor: colors.soft },
                    ]}
                  >
                    {span.text}
                  </T>
                ))}
              </T>
            </View>
          )
        })}
    </View>
  )
}
