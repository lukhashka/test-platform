import { useRouteItem } from '../lib/routes'
import { GlossaryView } from './GlossaryPage'
import { MissingContent } from './NotFoundPage'
import { SetView } from './SetPage'

/** /<subject>/<slug>: a test set or a glossary, whichever the slug names. */
export function ItemPage() {
  const item = useRouteItem()
  if (!item) {
    return <MissingContent title="Такого тесту не знайдено" text="Можливо, його перейменували. Оберіть тест зі списку." />
  }
  return item.kind === 'set' ? <SetView set={item.set} /> : <GlossaryView glossary={item.glossary} />
}
