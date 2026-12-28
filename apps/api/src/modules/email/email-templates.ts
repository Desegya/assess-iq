/**
 * One email layout for NightKlass and KwikEval: an HTML version (tables and inline styles so
 * Gmail, Outlook and phone mail apps agree) and a plain-text version. The action link is
 * always the first URL in the text version.
 */

export interface EmailBrand {
  name: string
  siteUrl: string
  tagline: string
}

export interface EmailContent {
  /** Shown in the inbox list next to the subject */
  preview: string
  heading: string
  greeting: string
  paragraphs: string[]
  /** Big numbers side by side, e.g. a week's topics and minutes. Three at most. */
  stats?: { value: string; label: string }[]
  /** Short list, e.g. what is due today */
  items?: { title: string; detail?: string }[]
  button?: { label: string; url: string }
  /** Small print under the button, e.g. when the link expires */
  note?: string
  /** Show the link in full, for emails where a dead button would lock someone out */
  showLink?: boolean
  /** Why the person received this, and what to do if it wasn't them */
  footer: string
  /** Required for anything that is not about the account itself */
  unsubscribe?: { url: string; label: string; settingsUrl: string }
}

/** The registered company behind both products, named in every email footer. */
export const COMPANY_NAME = 'Gemnol Technologies Ltd'

const PURPLE = '#7545cf'
const INK = '#1f1a29'
const BODY = '#4a4356'
const MUTED = '#756d80'
const LINE = '#ebe8f0'
const SOFT = '#f7f5fb'
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

export function renderEmail(brand: EmailBrand, c: EmailContent): { html: string; text: string } {
  const e = escapeHtml
  const url = c.button ? e(c.button.url) : ''
  const site = e(brand.siteUrl)
  const paragraph = (text: string) =>
    `<p class="body" style="margin:0 0 16px;font-size:16px;line-height:26px;color:${BODY};">${e(text)}</p>`

  const stats = c.stats?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr>${c.stats
        .map(
          (s, i) =>
            `${i ? '<td width="8" style="font-size:0;">&nbsp;</td>' : ''}<td class="soft" align="center" valign="top" width="${Math.floor(100 / c.stats!.length)}%" style="background:${SOFT};border-radius:14px;padding:18px 6px;">
              <div class="ink" style="font-size:26px;line-height:32px;font-weight:700;color:${INK};">${e(s.value)}</div>
              <div class="muted" style="font-size:13px;line-height:18px;color:${MUTED};">${e(s.label)}</div></td>`,
        )
        .join('')}</tr></table>`
    : ''

  const items = c.items?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">${c.items
        .map(
          (item) =>
            `<tr><td class="line" style="border-top:1px solid ${LINE};padding:14px 0;">
              <div class="ink" style="font-size:16px;line-height:22px;font-weight:600;color:${INK};">${e(item.title)}</div>${
                item.detail
                  ? `<div class="muted" style="margin-top:2px;font-size:14px;line-height:20px;color:${MUTED};">${e(item.detail)}</div>`
                  : ''
              }</td></tr>`,
        )
        .join('')}</table>`
    : ''

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${e(c.heading)}</title>
<style>
@media (prefers-color-scheme: dark) {
  .page { background:#16121d !important; }
  .soft { background:#241e30 !important; }
  .ink { color:#f5f2fa !important; }
  .body { color:#d3ccde !important; }
  .muted, .muted a { color:#a79eb5 !important; }
  .line { border-color:#352d44 !important; }
  .link { color:#b99af5 !important; }
}
</style>
</head>
<body class="page" style="margin:0;padding:0;background:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(c.preview)}</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;">
  <tr><td align="center" style="padding:36px 24px 40px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;font-family:${FONT};text-align:left;">
      <tr><td style="padding:0 0 36px;">
        <a href="${site}" style="text-decoration:none;"><img src="${site}/email/logo.png" width="32" height="32" alt="" style="display:inline-block;vertical-align:middle;border:0;"><span class="ink" style="display:inline-block;vertical-align:middle;padding-left:10px;font-size:18px;line-height:32px;font-weight:600;color:${INK};">${e(brand.name)}</span></a>
      </td></tr>
      <tr><td>
        <h1 class="ink" style="margin:0 0 20px;font-size:28px;line-height:35px;font-weight:700;letter-spacing:-0.4px;color:${INK};">${e(c.heading)}</h1>
        ${paragraph(c.greeting)}
        ${c.paragraphs.map(paragraph).join('')}
        ${stats}${items}
        ${
          c.button
            ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:12px 0 28px;">
          <tr><td style="border-radius:12px;background:${PURPLE};">
            <a href="${url}" style="display:inline-block;padding:15px 28px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:12px;">${e(c.button.label)}</a>
          </td></tr>
        </table>`
            : ''
        }
        ${c.note ? `<p class="muted" style="margin:0 0 12px;font-size:14px;line-height:22px;color:${MUTED};">${e(c.note)}</p>` : ''}
        ${
          c.showLink && c.button
            ? `<p class="muted" style="margin:0;font-size:14px;line-height:22px;color:${MUTED};">Button not working? Copy this link into your browser:<br><a class="link" href="${url}" style="color:${PURPLE};word-break:break-all;">${url}</a></p>`
            : ''
        }
      </td></tr>
      <tr><td style="padding-top:36px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="line muted" style="border-top:1px solid ${LINE};padding-top:24px;font-size:13px;line-height:20px;color:${MUTED};">
          ${e(c.footer)}${
            c.unsubscribe
              ? `<br><br><a href="${e(c.unsubscribe.url)}" style="color:${MUTED};font-weight:600;text-decoration:underline;">${e(c.unsubscribe.label)}</a> &nbsp;·&nbsp; <a href="${e(c.unsubscribe.settingsUrl)}" style="color:${MUTED};text-decoration:underline;">Choose which emails you get</a>`
              : ''
          }<br><br>
          <a href="${site}" style="color:${MUTED};text-decoration:none;">${e(brand.name)}</a> · ${e(brand.tagline)}<br>
          &copy; ${new Date().getFullYear()} ${COMPANY_NAME}
        </td></tr></table>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`

  const text = [
    c.greeting,
    '',
    ...c.paragraphs.flatMap((p) => [p, '']),
    ...(c.stats?.length ? [...c.stats.map((s) => `${s.value} ${s.label}`), ''] : []),
    ...(c.items?.length ? [...c.items.map((i) => `- ${i.title}${i.detail ? ` (${i.detail})` : ''}`), ''] : []),
    ...(c.button ? [`${c.button.label}: ${c.button.url}`, ''] : []),
    ...(c.note ? [c.note, ''] : []),
    c.footer,
    '',
    ...(c.unsubscribe
      ? [`${c.unsubscribe.label}: ${c.unsubscribe.url}`, `Choose which emails you get: ${c.unsubscribe.settingsUrl}`, '']
      : []),
    `${brand.name} · ${brand.siteUrl}`,
    `© ${new Date().getFullYear()} ${COMPANY_NAME}`,
  ].join('\n')

  return { html, text }
}
