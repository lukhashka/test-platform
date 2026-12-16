// Every static page of the site with its <title> and description, for
// scripts/prerender.mjs. Paths mirror src/lib/routes.ts and titles mirror
// src/components/routeMeta.ts (src/components/routeMeta.test.ts checks both).

export const SITE_NAME = 'Тренажер'
export const HOME_TITLE = 'Тренажер тестів'

/** URL words (KMU-2010 transliteration), same as SEG in src/lib/routes.ts. */
export const SEG = {
  library: 'predmety',
  review: 'povtorennia',
  stats: 'statystyka',
  settings: 'profil',
  login: 'vkhid',
  attempt: 'rezultat',
  customTest: 'svii-test',
  practice: 'trenuvannia',
  exam: 'ispyt',
  flashcards: 'kartky',
  termsQuiz: 'test',
}

const slugOf = (x) => x.slug ?? x.id

/** Ukrainian plural: count(5, 'питання', 'питання', 'питань') → "5 питань". */
export function count(n, one, few, many) {
  const m10 = n % 10
  const m100 = n % 100
  const word = m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many
  return `${n} ${word}`
}

/** Same rule as documentTitle() in routeMeta.ts: deepest first, " · " inside a part becomes a space. */
export function pageTitle(parts) {
  const clean = parts.map((p) => p.replace(/\s+·\s+/g, ' '))
  return clean.length ? `${clean.join(' · ')} — ${SITE_NAME}` : HOME_TITLE
}

const questions = (n) => count(n, 'питання', 'питання', 'питань')
const termsN = (n) => count(n, 'термін', 'терміни', 'термінів')

/**
 * @param {{ subjects: any[], sets: any[], glossaries: any[], guides?: any[] }} content
 * @returns {{ path: string, title: string, description: string | null }[]}  path without the site base;
 *   description null = keep the one in index.html
 */
export function listPages(content) {
  const pages = [
    { path: '/', title: HOME_TITLE, description: null },
    {
      path: `/${SEG.library}`,
      title: pageTitle(['Предмети']),
      description: `Предмети: ${content.subjects.map((s) => s.title).join(', ') || 'скоро тут з’являться'}. Тести й ключові терміни для тренування.`,
    },
    {
      path: `/${SEG.review}`,
      title: pageTitle(['Повторення']),
      description: 'Інтервальне повторення всіх тестів і термінів: питання повертаються саме тоді, коли їх час освіжити.',
    },
    {
      path: `/${SEG.stats}`,
      title: pageTitle(['Статистика']),
      description: 'Статистика навчання: серія днів, точність, прогрес за темами та найскладніші питання.',
    },
    {
      path: `/${SEG.settings}`,
      title: pageTitle(['Профіль']),
      description: 'Профіль: оформлення, налаштування тренувань, синхронізація й резервна копія прогресу.',
    },
    {
      path: `/${SEG.login}`,
      title: pageTitle(['Вхід']),
      description: 'Вхід або реєстрація, щоб зберігати прогрес у хмарі й бачити його на всіх пристроях.',
    },
    {
      path: `/${SEG.customTest}`,
      title: pageTitle(['Свій тест']),
      description: 'Свій тест: збери питання з кількох тестів, обери кількість, час і режим перевірки.',
    },
  ]

  for (const subject of content.subjects) {
    const sp = `/${slugOf(subject)}`
    const sets = subject.setIds.map((id) => content.sets.find((s) => s.id === id)).filter(Boolean)
    const glossaries = subject.glossaryIds.map((id) => content.glossaries.find((g) => g.id === id)).filter(Boolean)
    const guides = (subject.guideIds ?? []).map((id) => (content.guides ?? []).find((g) => g.id === id)).filter(Boolean)
    const what = [
      ...sets.map((s) => `${s.title} (${questions(s.questions.length)})`),
      ...glossaries.map((g) => `${g.title} (${termsN(g.terms.length)})`),
      ...guides.map((g) => g.title),
    ].join(', ')
    pages.push({
      path: sp,
      title: pageTitle([subject.title]),
      description: `${subject.title}: ${what || 'матеріали скоро з’являться'}. Тренування, іспит на час, повторення й картки термінів.`,
    })

    for (const set of sets) {
      const p = `${sp}/${slugOf(set)}`
      const n = questions(set.questions.length)
      const ctx = `${set.title}, ${subject.title}`
      pages.push(
        {
          path: p,
          title: pageTitle([set.title, subject.title]),
          description: `${subject.title} · ${set.title}: ${n}. Тренування з миттєвою перевіркою, іспит на час, повторення помилок.`,
        },
        {
          path: `${p}/${SEG.practice}`,
          title: pageTitle(['Тренування', set.title, subject.title]),
          description: `Тренування з миттєвою перевіркою: ${ctx} — ${n}.`,
        },
        {
          path: `${p}/${SEG.exam}`,
          title: pageTitle(['Іспит', set.title, subject.title]),
          description: `Іспит на час: ${ctx}. Результат і розбір помилок наприкінці.`,
        },
        {
          path: `${p}/${SEG.review}`,
          title: pageTitle(['Повторення', set.title, subject.title]),
          description: `Інтервальне повторення: ${ctx}. Питання повертаються саме тоді, коли їх час освіжити.`,
        },
      )
    }

    for (const g of glossaries) {
      const p = `${sp}/${slugOf(g)}`
      const ctx = `${g.title}, ${subject.title}`
      pages.push(
        {
          path: p,
          title: pageTitle([g.title, subject.title]),
          description: `${subject.title} · ${g.title}: ${termsN(g.terms.length)} у ${count(g.sections.length, 'розділі', 'розділах', 'розділах')}. Пошук, картки й тест на терміни.`,
        },
        {
          path: `${p}/${SEG.flashcards}`,
          title: pageTitle(['Картки', g.title, subject.title]),
          description: `Картки термінів: ${ctx}. Гортай і перевіряй себе.`,
        },
        {
          path: `${p}/${SEG.termsQuiz}`,
          title: pageTitle(['Тест', g.title, subject.title]),
          description: `Тест на терміни — вгадай термін за визначенням: ${ctx}.`,
        },
        {
          path: `${p}/${SEG.review}`,
          title: pageTitle(['Повторення', g.title, subject.title]),
          description: `Інтервальне повторення термінів: ${ctx}.`,
        },
      )
    }

    for (const g of guides) {
      pages.push({
        path: `${sp}/${slugOf(g)}`,
        title: pageTitle([g.title, subject.title]),
        description: `${subject.title} · ${g.title}${g.summary ? `: ${g.summary}` : ''}. Інструкція з прикладами та переходом до тренажера.`,
      })
    }
  }
  return pages
}
