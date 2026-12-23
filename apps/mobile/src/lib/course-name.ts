/** Reads "BIO 223 Biostatistics", "BIO223 - Biostatistics", "Biostatistics" or just "BIO 223". */
export function parseCourse(raw: string): { courseCode?: string; title: string } {
  const value = raw.trim().replace(/\s+/g, ' ')
  const match = /^([A-Za-z]{2,4})\s?(\d{3}[A-Za-z]?)\b\s*[-–—:]?\s*(.*)$/.exec(value)
  if (!match) return { title: value }
  const courseCode = `${match[1]!.toUpperCase()} ${match[2]!.toUpperCase()}`
  return { courseCode, title: match[3] || courseCode }
}
