import { useRouteItem } from '../lib/routes'
import { GlossaryView } from './GlossaryPage'
import { GuideView } from './GuidePage'
import { MissingContent } from './NotFoundPage'
import { SetView } from './SetPage'

/** /<subject>/<slug>: a test set, a glossary or a guide, whichever the slug names. */
export function ItemPage() {
  const item = useRouteItem()
  if (!item) {
    return <MissingContent title="Такого тесту не знайдено" text="Можливо, його перейменували. Оберіть тест зі списку." />
  }
  switch (item.kind) {
    case 'set':
      return <SetView set={item.set} />
    case 'glossary':
      return <GlossaryView glossary={item.glossary} />
    case 'guide':
      return <GuideView guide={item.guide} />
  }
}
