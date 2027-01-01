# МАК Ольги Шишкиной (`prav.im`)

Стартовый релиз сервиса метафорических ассоциативных карт на связке **GitHub + Cloudflare Pages**.

## Структура проекта
- `public/index.html` — текущая утверждённая версия интерфейса (светлая мятно-лесная тема, оригинальный логотип ОШ, 10 демо-карт, расклады, локальный дневник с экспортом/импортом `.json` и `.md`).
- `public/_headers` — заголовки безопасности Cloudflare Pages.
- `functions/api/reflect.js` — серверный эндпоинт Cloudflare Pages Functions для подключения **Gemini API** (без хранения ключа в клиентском коде).
- `wrangler.toml` — базовая конфигурация Cloudflare Pages.

## Пошаговый запуск
1. **GitHub:** создайте новый репозиторий (например, `prav-im-mak`) и загрузите содержимое этой папки в ветку `main`.
2. **Cloudflare Pages:** откройте **Workers & Pages → Create → Pages → Connect to Git**, выберите репозиторий `prav-im-mak`.
   - Framework preset: `None`
   - Build command: оставить пустым
   - Build output directory: `public`
   - Нажмите **Save and Deploy**.
3. **Домен `prav.im`:** в проекте Pages перейдите в **Custom domains → Set up a custom domain**, введите `prav.im` (и при желании `www.prav.im`). Если DNS домена уже в Cloudflare, записи добавятся автоматически.
4. **Секрет для Gemini (когда подключим живой ИИ):** в **Settings → Environment variables → Production** добавьте секрет `GEMINI_API_KEY`.
