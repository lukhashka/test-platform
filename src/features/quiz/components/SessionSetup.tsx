import { useId, useState, type ReactNode } from 'react'
import { Switch } from '../../../components/Switch'
import { store } from '../../../lib/store'
import type { SourceFilter } from '../engine'
import {
  AUTO_ADVANCE_MS,
  COUNT_PRESETS,
  MINUTE_OPTIONS,
  PASS_OPTIONS,
  QUESTION_SECONDS,
  RETRY_OPTIONS,
  SOURCE_LABELS,
  settingsPatchFrom,
  type SessionConfig,
  type SessionKind,
} from '../session'
import { Segmented } from './Segmented'
import { SetupField } from './Setup'
import '../quiz.css'

interface Props {
  kind: SessionKind
  chip: string
  title: string
  intro?: ReactNode
  /** Fields shown before the common ones (sets, section, direction…). */
  top?: ReactNode
  config: SessionConfig
  onChange: (config: SessionConfig) => void
  /** Items matching the current source / range (before the count is applied). */
  available: number
  /** Items per source, for the "Питання" pills; omit to hide the counts. */
  sourceCounts?: Partial<Record<SourceFilter, number>>
  /** Show the "№ from–to" range (question sets have source numbers; terms don't). */
  hasNumbers: boolean
  /** Rules / explanation block above the start button. */
  rules?: ReactNode
  startLabel: string
  onStart: () => void
  /** Extra reason the start button is disabled (e.g. no set chosen). */
  blocked?: string
}

const withCurrent = (values: number[], current: number) =>
  values.includes(current) ? values : [...values, current].sort((a, b) => a - b)

const minutesLabel = (m: number) => (m ? `${m} хв` : 'Без обмеження')

/**
 * Start sheet shared by practice, exam, terms quiz and "Свій тест":
 * the 4–5 most used options, "Більше налаштувань" for the rest and
 * "Запам'ятати як типові" (writes them to Settings on start).
 */
export function SessionSetup(props: Props) {
  const { kind, chip, title, intro, top, config: c, onChange, available, sourceCounts, hasNumbers, rules } = props
  const exam = kind === 'exam'
  const terms = kind === 'terms'
  const instant = !exam && c.feedback === 'instant'
  const [more, setMore] = useState(false)
  const [remember, setRemember] = useState(false)
  const moreId = useId()
  const set = <K extends keyof SessionConfig>(key: K, value: SessionConfig[K]) => onChange({ ...c, [key]: value })

  // ── count ──
  const presets = COUNT_PRESETS.filter((n) => n < available)
  const [customCount, setCustomCount] = useState(() => c.count > 0 && !COUNT_PRESETS.includes(c.count))
  const countValue = customCount ? -1 : c.count > 0 && c.count < available && presets.includes(c.count) ? c.count : 0
  const countOptions = [
    ...presets.map((n) => ({ value: n, label: String(n) })),
    ...(available > 1 ? [{ value: -1, label: 'Своя' }] : []),
    { value: 0, label: `Усі (${available})` },
  ]
  function pickCount(v: number) {
    if (v === -1) {
      setCustomCount(true)
      set('count', Math.min(Math.max(1, c.count || 15), Math.max(1, available)))
    } else {
      setCustomCount(false)
      set('count', v)
    }
  }

  const sourceOptions = (['all', 'wrong', 'new', 'starred'] as SourceFilter[]).map((value) => {
    const n = sourceCounts?.[value]
    return { value, label: n === undefined || value === 'all' ? SOURCE_LABELS[value] : `${SOURCE_LABELS[value]} (${n})` }
  })

  const minuteSelect = (
    <select
      className="input"
      aria-label="Загальний час"
      value={c.minutes}
      onChange={(e) => set('minutes', Number(e.target.value))}
    >
      {withCurrent(MINUTE_OPTIONS, c.minutes).map((m) => (
        <option key={m} value={m}>
          {minutesLabel(m)}
        </option>
      ))}
    </select>
  )

  function start() {
    if (remember) store.updateSettings(settingsPatchFrom(c, kind))
    props.onStart()
  }

  const blocked = props.blocked ?? (available === 0 ? 'За цими умовами питань немає — зміни фільтр.' : undefined)

  return (
    <div className="qz-page">
      <section className="card qz-setup">
        <span className="chip">{chip}</span>
        <h1 className="qz-title">{title}</h1>
        {intro}
        {top}

        {/* ── the most used options ── */}
        <SetupField label="Питання">
          <Segmented label="Які питання" options={sourceOptions} value={c.source} onChange={(v) => set('source', v)} />
        </SetupField>

        <SetupField label="Кількість">
          <Segmented label="Кількість питань" options={countOptions} value={countValue} onChange={pickCount} />
          {customCount && (
            <input
              className="input qz-num"
              type="number"
              inputMode="numeric"
              min={1}
              max={Math.max(1, available)}
              aria-label="Своя кількість питань"
              value={c.count || ''}
              onChange={(e) => set('count', Math.max(0, Math.floor(Number(e.target.value) || 0)))}
            />
          )}
        </SetupField>

        {exam ? (
          <>
            <SetupField label="Час">{minuteSelect}</SetupField>
            <SetupField label="Прохідний бал">
              <select
                className="input"
                aria-label="Прохідний бал"
                value={c.passPercent}
                onChange={(e) => set('passPercent', Number(e.target.value))}
              >
                {withCurrent(PASS_OPTIONS, c.passPercent).map((p) => (
                  <option key={p} value={p}>
                    {p ? `${p} зі 100 — покаже «Склала / Не склала»` : 'Без порогу'}
                  </option>
                ))}
              </select>
            </SetupField>
          </>
        ) : (
          <>
            <SetupField label="Порядок">
              <Segmented
                label="Порядок питань"
                options={[
                  { value: 1, label: 'Перемішати' },
                  { value: 0, label: terms ? 'Як у списку' : 'Як у документі' },
                ]}
                value={c.shuffleQuestions ? 1 : 0}
                onChange={(v) => set('shuffleQuestions', v === 1)}
              />
            </SetupField>
            <SetupField label="Правильні відповіді">
              <Segmented
                label="Коли показувати правильні відповіді"
                options={[
                  { value: 'instant', label: 'Після кожної' },
                  { value: 'end', label: 'Лише в кінці' },
                ]}
                value={c.feedback}
                onChange={(v) => set('feedback', v)}
              />
            </SetupField>
            <SetupField label="Час">{minuteSelect}</SetupField>
          </>
        )}

        {/* ── the rest ── */}
        <button
          type="button"
          className="btn btn-ghost qz-more-btn"
          aria-expanded={more}
          aria-controls={moreId}
          onClick={() => setMore(!more)}
        >
          {more ? 'Менше налаштувань ▴' : 'Більше налаштувань ▾'}
        </button>
        <div id={moreId} className="qz-more" hidden={!more}>
          {instant && (
            <SetupField label="Після помилки">
              <Segmented
                label="Після помилки"
                options={[
                  { value: 'reveal', label: 'Показати правильну' },
                  { value: 'retry', label: 'Ще спроба' },
                  { value: 'on-demand', label: 'На вимогу' },
                ]}
                value={c.onWrong}
                onChange={(v) => set('onWrong', v)}
              />
              <p className="muted small">
                {c.onWrong === 'reveal'
                  ? 'Одразу видно, які відповіді правильні.'
                  : c.onWrong === 'retry'
                    ? 'Лише позначка «неправильно» — можна змінити відповідь. Бал — за першу спробу.'
                    : 'Лише позначка «неправильно»; правильні — кнопкою «Показати відповідь».'}
              </p>
            </SetupField>
          )}
          {instant && c.onWrong === 'retry' && (
            <SetupField label="Спроб на питання">
              <Segmented
                label="Спроб на питання"
                options={withCurrent(RETRY_OPTIONS, c.retries).map((n) => ({ value: n, label: String(n) }))}
                value={c.retries}
                onChange={(v) => set('retries', v)}
              />
            </SetupField>
          )}

          <SetupField label="Час на одне питання">
            <Segmented
              label="Час на одне питання"
              options={withCurrent(QUESTION_SECONDS, c.questionSec).map((s) => ({ value: s, label: s ? `${s} с` : 'Вимк.' }))}
              value={c.questionSec}
              onChange={(v) => set('questionSec', v)}
            />
            {c.questionSec > 0 && (
              <p className="muted small">
                {exam
                  ? 'Коли час вийде — перехід далі; повернутися до питання не можна. Обране зараховується.'
                  : 'Коли час вийде — питання без відповіді, перехід далі.'}
              </p>
            )}
          </SetupField>

          <div className="qz-switches">
            {(c.minutes > 0 || c.questionSec > 0) && (
              <Switch
                label="Показувати таймер"
                description="Вимкнено — з’явиться лише наприкінці"
                checked={c.showTimer}
                onChange={(v) => set('showTimer', v)}
              />
            )}
            {exam && (
              <Switch
                label="Перемішувати питання"
                checked={c.shuffleQuestions}
                onChange={(v) => set('shuffleQuestions', v)}
              />
            )}
            {!terms && (
              <Switch
                label="Перемішувати варіанти відповідей"
                checked={c.shuffleChoices}
                onChange={(v) => set('shuffleChoices', v)}
              />
            )}
            {!terms && (
              <Switch
                label="Підказка «обери N»"
                description="Скільки відповідей правильні"
                checked={c.showHintCount}
                onChange={(v) => set('showHintCount', v)}
              />
            )}
            {!terms && (
              <Switch
                label="Часткові бали"
                description={c.partialCredit ? 'За частково правильну відповідь — частина бала' : 'Бал лише за повністю правильну відповідь'}
                checked={c.partialCredit}
                onChange={(v) => set('partialCredit', v)}
              />
            )}
            {!exam && (
              <Switch
                label="Повторити помилки в кінці"
                description="Неправильні питання ще раз, один раз"
                checked={c.repeatMistakes}
                onChange={(v) => set('repeatMistakes', v)}
              />
            )}
            {exam && (
              <Switch
                label="Можна повертатися до питань"
                description={c.questionSec > 0 ? 'Недоступно з таймером на питання' : undefined}
                checked={c.allowBack && c.questionSec === 0}
                onChange={(v) => set('allowBack', v)}
              />
            )}
            {exam && (
              <Switch
                label="Завжди питати перед здачею"
                description="Інакше — лише коли є питання без відповіді"
                checked={c.confirmSubmit}
                onChange={(v) => set('confirmSubmit', v)}
              />
            )}
            {!exam && (
              <Switch
                label="Вібрація"
                description="Відгук на телефоні (на iPhone недоступно)"
                checked={c.vibrate}
                onChange={(v) => set('vibrate', v)}
              />
            )}
          </div>

          {instant && (
            <SetupField label="Далі після правильної відповіді">
              <Segmented
                label="Автоперехід після правильної відповіді"
                options={withCurrent(AUTO_ADVANCE_MS, c.autoAdvanceMs).map((ms) => ({
                  value: ms,
                  label: ms ? `За ${ms / 1000} с` : 'Кнопкою',
                }))}
                value={c.autoAdvanceMs}
                onChange={(v) => set('autoAdvanceMs', v)}
              />
            </SetupField>
          )}

          {hasNumbers && (
            <SetupField label="Номери питань (як у документі)">
              <div className="qz-range">
                <span>з №</span>
                <input
                  className="input qz-num"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  aria-label="Від номера"
                  placeholder="1"
                  value={c.rangeFrom || ''}
                  onChange={(e) => set('rangeFrom', Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                />
                <span>по №</span>
                <input
                  className="input qz-num"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  aria-label="До номера"
                  placeholder="…"
                  value={c.rangeTo || ''}
                  onChange={(e) => set('rangeTo', Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                />
                {(c.rangeFrom > 0 || c.rangeTo > 0) && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ ...c, rangeFrom: 0, rangeTo: 0 })}>
                    Скинути
                  </button>
                )}
              </div>
            </SetupField>
          )}
        </div>

        {rules}

        <div className="qz-switches">
          <Switch
            label="Запам’ятати як типові"
            description="Ці налаштування будуть і наступного разу"
            checked={remember}
            onChange={setRemember}
          />
        </div>
        {blocked && <p className="muted small qz-center">{blocked}</p>}
        <button type="button" className="btn btn-primary btn-block" onClick={start} disabled={!!blocked}>
          {props.startLabel}
        </button>
      </section>
    </div>
  )
}
