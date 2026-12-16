import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Markdown } from '../components/Markdown'
import { SubjectChip } from '../components/SubjectChip'
import { getSet, getSubject } from '../content'
import { routes } from '../lib/routes'
import type { Guide } from '../types'

/** /<subject>/<guide>: a long instruction page (Markdown) with buttons to the sets it trains for. */
export function GuideView({ guide }: { guide: Guide }) {
  const subject = getSubject(guide.subjectId)
  const practice = (guide.practiceSetIds ?? []).map(getSet).filter((s) => s !== undefined)

  // Opened with #section (shared link): scroll there once the text is rendered.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1))
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'start' })
  }, [guide.id])

  return (
    <div className="pg pg-guide">
      <header className="pg-head">
        {subject && <SubjectChip subject={subject} />}
        <span className="pg-eyebrow">📘 Інструкція</span>
        <h1>{guide.title}</h1>
        {guide.summary && <p>{guide.summary}</p>}
      </header>

      <article className="card pg-guide-body">
        <Markdown source={guide.markdown} toc skipTitle />
      </article>

      {practice.length > 0 && (
        <section className="pg-section" aria-label="Тренажер">
          <div className="pg-guide-practice">
            {practice.map((s) => (
              <Link key={s.id} to={routes.practice(s.id)} className="btn btn-primary btn-block pg-guide-btn">
                <Icon name="play" size={18} />
                <span>Перейти до тренажера: {s.title}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
