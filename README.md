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
| Режими практики | `src/features/quiz/` |
| Дашборд, статистика, профіль | `src/pages/`, `src/components/`, `src/lib/stats.ts` |
| Деплой | `.github/workflows/deploy.yml` (GitHub Pages при push у `main`) |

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
