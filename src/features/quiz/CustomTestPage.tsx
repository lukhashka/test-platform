import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import type { TestSet } from '../../types'
import { content, getSet } from '../../content'
import { store, useProgress, useSettings } from '../../lib/store'
import { routes } from '../../lib/routes'
import type { SessionItem } from './engine'
import { plural } from './format'
import {
  attemptConfigOf,
  buildQuestionItems,
  questionPool,
  sessionConfigFrom,
  sourceCounts,
  type SessionConfig,
} from './session'
import { ExamRun } from './components/ExamRun'
import { ExamSetup } from './components/ExamSetup'
import { InstantRun } from './components/InstantRun'
import { Segmented } from './components/Segmented'
import { SessionSetup } from './components/SessionSetup'
import { SetupField } from './components/Setup'
import './quiz.css'

// "Свій тест": mix any test sets (all subjects, all levels), pick sources,
// count, time and feedback, then run it as practice or as an exam.
// The chosen sets are remembered on this device for next time.

type Format = 'practice' | 'exam'

const LAST_SETS_KEY = 'tp:custom-test:sets'

function loadLastSets(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LAST_SETS_KEY) ?? '[]') as unknown
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string' && !!getSet(id)) : []
  } catch {
    return []
  }
}

function saveLastSets(ids: string[]) {
  try {
    localStorage.setItem(LAST_SETS_KEY, JSON.stringify(ids))
  } catch {
    // storage unavailable: just don't remember
  }
}

export function CustomTestPage() {
  const location = useLocation()
  return <CustomTest key={location.key} />
}

interface Run {
  format: Format
  items: SessionItem[]
  config: SessionConfig
  setIds: string[]
}

function CustomTest() {
  const settings = useSettings()
  const { cards } = useProgress()
  const [selected, setSelected] = useState<string[]>(loadLastSets)
  const [format, setFormat] = useState<Format>('practice')
  const [configs, setConfigs] = useState<Record<Format, SessionConfig>>(() => ({
    practice: sessionConfigFrom(settings, 'practice'),
    exam: sessionConfigFrom(settings, 'exam'),
  }))
  const [run, setRun] = useState<Run | null>(null)

  const sets = selected.flatMap((id) => getSet(id) ?? [])
  // source numbers only make sense inside one document
  const config = sets.length > 1 ? { ...configs[format], rangeFrom: 0, rangeTo: 0 } : configs[format]
  const setConfig = (c: SessionConfig) => setConfigs({ ...configs, [format]: c })

  if (run) {
    const single = run.setIds.length === 1 ? run.setIds[0] : null
    const attemptConfig = attemptConfigOf(run.config, run.format, { custom: true, setIds: run.setIds })
    const badge = (
      <span className="chip">
        {run.setIds.length > 1 ? `${run.setIds.length} ${plural(run.setIds.length, ['тест', 'тести', 'тестів'])}` : 'Свій тест'}
      </span>
    )
    return run.format === 'exam' ? (
      <ExamRun
        title="Свій тест"
        setId={single}
        exitTo={routes.customTest()}
        items={run.items}
        config={run.config}
        attemptConfig={attemptConfig}
        badge={badge}
      />
    ) : (
      <InstantRun
        items={run.items}
        mode="practice"
        setId={single}
        title="Свій тест"
        badge={badge}
        exitTo={routes.customTest()}
        config={run.config}
        attemptConfig={attemptConfig}
      />
    )
  }

  function toggle(id: string) {
    setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
  }

  function start() {
    const items = buildQuestionItems(sets, store.getState().cards, config)
    if (items.length === 0) return
    saveLastSets(selected)
    setRun({ format, items, config, setIds: sets.map((s) => s.id) })
  }

  const subjects = content.subjects
    .map((subject) => ({ subject, sets: subject.setIds.flatMap((id) => getSet(id) ?? []) }))
    .filter((g) => g.sets.length > 0)

  const top = (
    <>
      <SetupField label="Тести">
        {subjects.map(({ subject, sets: subjectSets }) => (
          <div key={subject.id} className="qz-field">
            {subjects.length > 1 && (
              <h2 className="qz-subject-title">
                {subject.emoji} {subject.title}
              </h2>
            )}
            <ul className="qz-check-list">
              {subjectSets.map((s) => (
                <SetCheck key={s.id} set={s} checked={selected.includes(s.id)} onToggle={() => toggle(s.id)} />
              ))}
            </ul>
          </div>
        ))}
      </SetupField>
      <SetupField label="Формат">
        <Segmented
          label="Формат"
          options={[
            { value: 'practice', label: 'Тренування' },
            { value: 'exam', label: 'Іспит' },
          ]}
          value={format}
          onChange={setFormat}
        />
        <p className="muted small">
          {format === 'exam'
            ? 'Як на іспиті: відповіді й бали — лише після здачі.'
            : 'По одному питанню; правильні відповіді — одразу або в кінці.'}
        </p>
      </SetupField>
    </>
  )

  const common = {
    title: 'Свій тест',
    top,
    config,
    onChange: setConfig,
    available: questionPool(sets, cards, config).length,
    sourceCounts: sourceCounts(sets, cards, config),
    hasNumbers: sets.length === 1,
    onStart: start,
    blocked: sets.length === 0 ? 'Обери хоча б один тест.' : undefined,
  }

  return format === 'exam' ? (
    <ExamSetup chip="Свій тест" {...common} />
  ) : (
    <SessionSetup kind="practice" chip="Свій тест" startLabel="Почати" {...common} />
  )
}

function SetCheck({ set, checked, onToggle }: { set: TestSet; checked: boolean; onToggle: () => void }) {
  const n = set.questions.length
  return (
    <li>
      <label className="qz-check">
        <input type="checkbox" checked={checked} onChange={onToggle} />
        <span className="qz-check-text">
          <span>{set.title}</span>
          <span className="muted small">
            {n} {plural(n, ['питання', 'питання', 'питань'])}
          </span>
        </span>
      </label>
    </li>
  )
}
