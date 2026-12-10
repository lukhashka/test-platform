import { useState } from 'react'
import { addDays, dayKey, startOfDay } from '../lib/stats'
import { count, MONTHS_SHORT, shortDate } from './format'

interface HeatmapProps {
  /** Answers per local day, keyed "YYYY-MM-DD". */
  values: ReadonlyMap<string, number>
  /** Answers that count as a "full" day (darkest color). */
  goal: number
  weeks?: number
  now?: number
}

const CELL = 12
const GAP = 3
const STEP = CELL + GAP
const LEFT = 22
const TOP = 16
const WEEKDAYS = ['Пн', '', 'Ср', '', 'Пт', '', '']

function level(n: number, goal: number): number {
  if (n <= 0) return 0
  const r = n / Math.max(1, goal)
  return r < 1 / 3 ? 1 : r < 2 / 3 ? 2 : r < 1 ? 3 : 4
}

const answersLabel = (n: number) => count(n, 'відповідь', 'відповіді', 'відповідей')

/** GitHub-style activity calendar, Monday-first, last column = current week. */
export function Heatmap({ values, goal, weeks = 16, now = Date.now() }: HeatmapProps) {
  const [selected, setSelected] = useState<string | null>(null)
  const today = startOfDay(now)
  const mondayOffset = (new Date(today).getDay() + 6) % 7
  const start = addDays(today, -mondayOffset - (weeks - 1) * 7)

  const cells: { key: string; date: number; col: number; row: number; n: number }[] = []
  const months: { col: number; label: string }[] = []
  for (let col = 0; col < weeks; col++) {
    for (let row = 0; row < 7; row++) {
      const date = addDays(start, col * 7 + row)
      if (date > today) break
      const key = dayKey(date)
      cells.push({ key, date, col, row, n: values.get(key) ?? 0 })
      const d = new Date(date)
      const isMonthStart = (row === 0 && col === 0) || d.getDate() === 1
      if (isMonthStart && (months.length === 0 || col - months.at(-1)!.col >= 3)) {
        months.push({ col, label: MONTHS_SHORT[d.getMonth()] })
      }
    }
  }
  const activeDays = cells.filter((c) => c.n > 0).length
  const picked = cells.find((c) => c.key === selected)

  return (
    <div className="ui-heatmap">
      <svg
        viewBox={`0 0 ${LEFT + weeks * STEP} ${TOP + 7 * STEP}`}
        role="img"
        aria-label={`Активність за ${weeks} тижнів: днів із відповідями — ${activeDays}`}
      >
        {months.map((m) => (
          <text key={m.col} className="ui-heat-label" x={LEFT + m.col * STEP} y={TOP - 5}>
            {m.label}
          </text>
        ))}
        {WEEKDAYS.map((w, row) =>
          w ? (
            <text key={w} className="ui-heat-label" x={0} y={TOP + row * STEP + CELL - 2}>
              {w}
            </text>
          ) : null,
        )}
        {cells.map((c) => (
          <rect
            key={c.key}
            className={`ui-heat-${level(c.n, goal)}${c.key === selected ? ' is-selected' : ''}`}
            x={LEFT + c.col * STEP}
            y={TOP + c.row * STEP}
            width={CELL}
            height={CELL}
            rx={3}
            onClick={() => setSelected(c.key === selected ? null : c.key)}
          >
            <title>{`${shortDate(c.date)}: ${answersLabel(c.n)}`}</title>
          </rect>
        ))}
      </svg>
      <div className="ui-heat-footer small muted">
        {picked ? (
          <span>
            <b>{shortDate(picked.date)}</b> · {answersLabel(picked.n)}
          </span>
        ) : (
          <span>Торкнись дня, щоб побачити деталі</span>
        )}
        <span className="ui-heat-legend" aria-hidden="true">
          менше
          {[0, 1, 2, 3, 4].map((l) => (
            <i key={l} className={`ui-heat-${l}`} />
          ))}
          більше
        </span>
      </div>
    </div>
  )
}
