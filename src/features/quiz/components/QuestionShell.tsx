import type { ReactNode } from 'react'
import '../quiz.css'

interface Props {
  /** Changes per question; replays the enter animation. */
  itemKey: string
  label: string // "Питання 3 з 20"
  progress: number // 0..1
  aside?: ReactNode // timer, flag, …
  prompt: ReactNode
  hint?: string
  /** Prompt is just an instruction (gap): small and muted, the body carries the question. */
  promptSmall?: boolean
  children: ReactNode
  /** Sticky bottom bar: feedback + primary actions. */
  footer: ReactNode
}

export function QuestionShell({ itemKey, label, progress, aside, prompt, hint, promptSmall, children, footer }: Props) {
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100)
  return (
    <article className="qz-shell">
      <header className="qz-shell-head">
        <div className="qz-shell-meta">
          <span className="qz-shell-label">{label}</span>
          {aside && <div className="qz-shell-aside">{aside}</div>}
        </div>
        <div className="progress" role="progressbar" aria-label="Прогрес" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <span style={{ width: `${pct}%` }} />
        </div>
      </header>
      <section key={itemKey} className="card qz-question qz-enter">
        <h2 className={promptSmall ? 'qz-prompt is-small' : 'qz-prompt'}>{prompt}</h2>
        {hint && <p className="qz-hint chip">{hint}</p>}
        {children}
      </section>
      <div className="qz-actions">{footer}</div>
    </article>
  )
}
