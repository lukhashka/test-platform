# Тренажер тестів

Сайт для практики тестів (зараз: господарське право): тренування з миттєвою перевіркою, іспит на час, інтервальне повторення помилок, картки термінів і детальна статистика. Працює офлайн, а з акаунтом синхронізує прогрес між пристроями.

**Сайт:** https://lukhashka.github.io/test-platform/

## Як це влаштовано

| Частина | Де |
|---|---|
| Вихідні docx від викладача | `sources/<предмет>/`, перелік у `sources/manifest.json` |
| Імпорт docx → JSON | `scripts/import-docx.mjs` → `src/content/generated/` |
| Контракти даних | `src/types.ts` |
| Прогрес (local-first) | `src/lib/store.ts`, інтервали повторення в `src/lib/srs.ts` |
| Акаунти й синхронізація | `src/lib/auth.tsx`, `src/lib/sync.ts`, схема БД `supabase/schema.sql` |
| Адреси сторінок (URL), хлібні крихти | `src/lib/routes.ts`, `src/components/routeMeta.ts`, `scripts/prerender.mjs` |
| Режими практики | `src/features/quiz/` |
| Дашборд, статистика, профіль | `src/pages/`, `src/components/`, `src/lib/stats.ts` |
| Деплой | `.github/workflows/deploy.yml` (GitHub Pages при push у `main`) |

## Адреси сторінок

Звичайні адреси без `#` (BrowserRouter під `/test-platform/`), українські слова латиницею за таблицею КМУ 2010. Усі посилання будуються лише в `src/lib/routes.ts`; частини адреси предмета, набору й словника беруться з поля `slug` у `sources/manifest.json` (id лишаються внутрішніми, прогрес прив’язаний до них).

| Сторінка | Адреса |
|---|---|
| Головна | `/` |
| Предмети (усі матеріали) | `/predmety` |
| Предмет | `/hospodarske-pravo` |
| Набір тестів | `/hospodarske-pravo/testy-2-riven` |
| Тренування | `…/testy-2-riven/trenuvannia`, фільтри `?tilky=pomylky` · `novi` · `poznacheni`, вибрані питання `?pytannia=q_a,q_b` |
| Іспит | `…/testy-2-riven/ispyt` |
| Повторення одного набору / словника | `…/testy-2-riven/povtorennia`, `…/terminy/povtorennia` |
| Терміни (словник) | `/hospodarske-pravo/terminy` |
| Картки / тест на терміни | `…/terminy/kartky`, `…/terminy/test`, розділ `?rozdil=<назва>` |
| Повторення всього | `/povtorennia` |
| Результат спроби | `/rezultat/<id>` |
| Свій тест | `/svii-test` |
| Статистика · Профіль · Вхід | `/statystyka` · `/profil` · `/vkhid` |

- **Старі посилання** на кшталт `…/test-platform/#/practice/hp-level-2?ids=…` до завантаження застосунку замінюються на нові адреси (`legacyHashToPath` у `routes.ts`). Хеші з токенами Supabase (`#access_token=…`) обробляє `src/lib/supabase.ts`.
- **Пряме відкриття будь-якої сторінки** на GitHub Pages повертає 200: після `vite build` скрипт `scripts/prerender.mjs` пише `dist/<адреса>/index.html` і `dist/<адреса>.html` з власними `<title>`, description та og:-тегами для кожної сторінки. Динамічні сторінки (`/rezultat/<id>`) відкриваються через `404.html` (копія `index.html`).
- Сторінки, крім головної, вантажаться окремими шматками (React.lazy) і підтягуються у фоні.

## Команди

```powershell
npm install          # один раз
npm run dev          # локально: http://localhost:5173/test-platform/
npm run import       # перечитати всі docx із sources/
npm test             # тести (парсер, оцінювання, синхронізація, статистика)
npm run build        # продакшн-збірка
```

## Додати новий тест

Див. [docs/ADDING_TESTS.md](docs/ADDING_TESTS.md): поклади docx у `sources/…`, додай запис у `manifest.json`, запусти `npm run import`, перевір звіт, закоміть — сайт оновиться сам.

## Акаунти (Supabase)

Див. [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md). URL і publishable key беруться з GitHub-змінних `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (локально — `.env.local`). Без них сайт працює в гостьовому режимі.
