export type Scale = 'FIVE' | 'FOUR'
export const GRADES: Record<Scale, string[]> = {
  FIVE: ['A', 'B', 'C', 'D', 'E', 'F'],
  FOUR: ['A', 'B', 'C', 'D', 'F'],
}

/** Grade points weighted by credit units, as Nigerian universities work it out. */
export function average(entries: { creditUnits: number; gradePoint: number }[]) {
  const units = entries.reduce((sum, e) => sum + e.creditUnits, 0)
  return units ? entries.reduce((sum, e) => sum + e.creditUnits * e.gradePoint, 0) / units : 0
}
/** Classes on the 5.0 scale; the same limits as the website. */
export const degreeClass = (cgpa: number) =>
  cgpa >= 4.5
    ? 'First Class'
    : cgpa >= 3.5
      ? 'Second Class Upper'
      : cgpa >= 2.4
        ? 'Second Class Lower'
        : cgpa >= 1.5
          ? 'Third Class'
          : 'Pass'
