# KRIPTON LAB / административная панель — этап 1

Отдельный Worker. Публичный сайт и Firebase **не изменяются**. Запуск требует Cloudflare и Twitch Developer Console. Реальные бонусы НЕ выдаются: очередь D1 ожидает подключения Streamer.bot. Не подключайте прямую запись XP в Firebase, пока не проверен источник истины бота.

## Настройка (Windows, без Codex)
1. Создать бесплатный аккаунт Cloudflare, включить Workers & Pages, зарегистрировать workers.dev поддомен. Установить Node.js 22+.
2. Скачать репозиторий и перейти в папку `admin`. Выполнить `npx wrangler login`, затем `npx wrangler d1 create kripton-lab-admin`. Скопировать UUID в локальный `wrangler.toml` вместо REPLACE_WITH_D1_UUID. Если CLI уже добавил блок, оставить один DB binding.
3. Открыть https://dev.twitch.tv/console/apps и зарегистрировать приложение с точным OAuth Redirect URL: https://kripton-lab-admin.<ваш-поддомен>.workers.dev/auth/callback. Категория Website Integration, конфиденциальный клиент. Скопировать Client ID в локальный конфиг.
4. Установить ADMIN_ORIGIN равным точному HTTPS-адресу Worker, без завершающего слеша. TWITCH_OWNER_ID — числовой Twitch ID владельца. Проверить его через Helix Get Users с авторизованным приложением; не подставлять произвольный ID.
5. `npx wrangler d1 migrations apply kripton-lab-admin --remote`.
6. `npx wrangler deploy`, затем `npx wrangler secret put TWITCH_CLIENT_SECRET` (ввести секрет в приглашение CLI, не в GitHub, чат, конфиг или командную строку). Снова `npx wrangler deploy` при необходимости.
7. Открыть ADMIN_ORIGIN, войти через Twitch, проверить поиск профиля и очередь. Войти с чужого Twitch-аккаунта и убедиться, что он получает отказ.

Не коммитить заполненный конфиг и секреты. Секреты хранятся только в Worker. Сессии серверные, 1 час, отзыв при выходе, cookie Secure/HttpOnly/SameSite=Lax; POST защищён проверкой Origin. Записи в D1 через bind-параметры, повтор запроса не дублирует награду.

## Тест
Проверка реального Twitch OAuth, D1 и Firebase проводится после настройки. Прежде чем подключать бота, сохранить резервную копию его данных и определить точное место хранения XP/изотопов. Очередь намеренно не имеет endpoint выдачи или подтверждения до следующего этапа.
