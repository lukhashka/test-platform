/** Placeholder while a lazily loaded page arrives: a heading and a few soft cards. */
export function PageSkeleton() {
  return (
    <div className="pg ui-skeleton" role="status" aria-live="polite">
      <span className="ui-visually-hidden">Завантаження…</span>
      <div className="ui-skel ui-skel-title" />
      <div className="ui-skel ui-skel-line" />
      <div className="ui-skel ui-skel-card" />
      <div className="ui-skel-grid">
        <div className="ui-skel ui-skel-tile" />
        <div className="ui-skel ui-skel-tile" />
        <div className="ui-skel ui-skel-tile" />
      </div>
    </div>
  )
}
