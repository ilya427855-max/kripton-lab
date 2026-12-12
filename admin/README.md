# KRIPTON LAB V4 — административная панель

Отдельный Worker для владельца Twitch. Рабочие балансы и журнал новых начислений находятся в существующей D1 `kripton-lab-admin`. Архив импорта `kr36_import_*` и прежние таблицы `sessions`, `rewards` сохраняются. Новые заявки в старую очередь закрыты; старые можно просматривать и отменять. Они не начисляются автоматически.

## Действующий проект
- Не создавать повторно D1 и не менять её binding `DB` в `wrangler.toml`.
- Не включать режим live до сверки данных и окончания интеграции сайта и бота.
- Рабочая структура V4 установлена отдельно, из приватных SQL-файлов миграции; не публиковать их содержимое, экспорт Firebase и резервные копии D1 в репозитории.
- `sql/v4-rewards.sql` содержит только схему триггеров начисления; при восстановлении сначала должны существовать рабочие таблицы V4.
- Для текущего проекта используется автоматическая сборка Cloudflare из main. Для ручного развёртывания: из папки admin выполнить `npx wrangler login` и `npx wrangler deploy`.

## Авторизация
Используется зарегистрированное приложение Twitch с callback `ADMIN_ORIGIN/auth/callback`.
Переменные Worker: `ADMIN_ORIGIN`, `TWITCH_CLIENT_ID`, `TWITCH_OWNER_ID` (числовой ID владельца); `TWITCH_CLIENT_SECRET` — Secret в Cloudflare, не в исходниках.
Сессии серверные, 1 час, отзыв при выходе, cookie Secure/HttpOnly/SameSite=Lax. POST защищён проверкой Origin.

## Проверки после развёртывания
- Войти через Twitch владельца; с постороннего аккаунта доступ запрещён.
- GET `/api/v4/status` — неизменяемый архив, `verified: true`.
- GET `/api/v4/economy` — состояние экономики, `rewards_ready: true`; в maintenance `can_grant: false`.
- GET `/api/v4/balance?login=...` — рабочий баланс D1.
- GET `/api/v4/history` — журнал начислений.
- POST `/api/v4/grant` — только после разрешения live, с уникальным ID; повтор отправляет тот же ID и те же параметры.
- GET `/api/rewards` и POST `/api/rewards/cancel` — архив прежней очереди; новые записи запрещены.

## Firebase
После развёртывания обновления админка и обе версии публичного сайта читают D1. Старое ядро Streamer.bot ещё использует Firebase; удалять проект, данные и ключи до переключения бота и окончательной сверки последних изменений нельзя. Режим maintenance остаётся включён. Капсулы сохранены в архиве импорта; браузер больше не создаёт их напрямую.

## Публичный сайт V4
- GET `/public/v4/status` — режим обслуживания и доступность функций.
- GET `/public/v4/profile?login=...` — публичные поля досье из рабочего баланса D1; неизвестный ник возвращает null.
- GET `/public/v4/leaderboard` — максимум 10 строк, без владельца, гостевых и некорректных/неоднозначных аккаунтов.
- Запросы публичного API только на чтение; CORS для `https://ilya427855-max.github.io`, без передачи cookie. Публичные досье не требуют OAuth (как на старом сайте); CORS не является аутентификацией.
- Не выдаются сырые JSON экспорта, токены капсул, сессии, Twitch ID или служебный журнал.
- После слияния PR проверить готовность обеих публикаций: Cloudflare Worker и GitHub Pages. Сайт временно может показывать ошибку связи, пока одна из публикаций ещё не завершена. Автоматического возврата к Firebase нет.
- Перед включением экономики: реализовать серверные операции бота, подтверждение Twitch ID, восстановление игровых команд и капсул, сверить актуальный экспорт Firebase и D1. Не запускать старый и новый обработчики одновременно.

## Streamer.bot V4.2 — private experiment bridge
Install `sql/v4-experiments.sql` once (repeat is safe; it does not activate the economy or change existing balances). Set `KR36_BOT_TOKEN` to a cryptographically random 64-character hexadecimal Secret in Cloudflare. Configure the identical value as a local persisted string global variable `kr36_bot_token` in Streamer.bot. Never publish the token, paste it into chat, or include it in a bot export. Rotate it if exposed. Use a single Twitch Chat Message action.
- GET `/bot/v4/status` — Bearer authentication, no cookies or browser Origin.
- POST `/bot/v4/experiment` — event_id (Twitch message UUID), twitch_id (numeric string), login, action (experiment/catalyst). No reward parameters accepted. A repeated event returns the original receipt.
- Global maintenance and experiments_enabled=0 are independent write gates. Leave both disabled until identity linking, reconciliation of the final Firebase export, legacy cooldown handling and production tests are complete. No automatic claims of old login-based profiles. Unverified users cannot spend or earn.
- Standard and catalyst experiments have separate UTC-day limits and shared 15-minute accident lock. Rank protection and all balance/stat/cooldown changes are atomic in the ledger insert. The public status still indicates bot integration incomplete until cutover.
- Next: verified identity binding/registration, passive chat XP, cat, market, cosmetics, capsule issuance, achievement logic and final cutover. The V4.2 install is not the full game restoration.

## Legacy identity review
The owner-only panel lists pending legacy profiles and queries Twitch Helix using the existing confidential app credentials. Current login ownership is not historical proof: approve only when the owner knows the profile belongs to that account. The same candidate ID is rechecked at confirmation. One guarded UPDATE binds the existing profile_id in maintenance; no XP, Kr-36, achievement or ledger row changes. Duplicate IDs and conflicting current logins are rejected. Guests/invalid keys remain archived. No schema migration or new secrets are required. Registration of new accounts and automatic rename reconciliation remain future work; do not activate economy yet.

## V4.4 — explicit registration and nickname refresh
Authenticated POST /bot/v4/register accepts only a Twitch message UUID, numeric Twitch user ID and normalized login from the chat action. The existing bot secret is reused. An already linked account with matching ID/login can confirm its identity in maintenance. New profiles and login changes require global live mode. For these writes the server independently checks the current login by ID through Twitch Helix. A legacy login awaiting owner review is reserved; a different account cannot claim it. New accounts start at zero and the profile, balance and opening ledger entry are committed in an atomic D1 batch. No transfer or merge occurs. Existing profile IDs and progress are retained on rename. Known service login wizebot is excluded. No new SQL or secret is required. A previously unlinked viewer who changed their nickname must contact the owner before registering; historical ownership cannot be inferred. Registration is explicit via !регистрация / !register, not passive chat accrual. Leave maintenance active until final reconciliation and game readiness.

## V4.5 — passive chat XP
Install `sql/v4-chat.sql` once on the existing D1. Repeated installation is safe and the feature defaults to disabled. The private POST /bot/v4/chat route receives only an actual Twitch message UUID, numeric user ID and login, not chat text. It only accepts previously linked profiles, excludes the owner and known service bots, and credits up to 5 XP per 600 seconds. A new UTC active day is recorded independently of XP cooldown, with existing unknown historical day totals kept unknown. Applied event IDs cannot be credited twice. The single guarded insert and triggers commit XP, active days, and cooldowns together. Server mode and chat feature flag must both permit writes. /bot/v4/status reports chat_ready, chat_triggers, can_chat. The installed V4.5 C# action skips commands and throttles requests locally without writing balances. Keep global maintenance and both game flags disabled until final Firebase reconciliation and safe cutover. No new secret required. Manual bonuses remain blocked by maintenance; after reconciliation they can be released independently from experiments/chat by leaving their feature flags disabled, but global live mode also enables explicit new account registration and nickname updates. Do not remove Firebase or legacy backups before final data verification.

## V4.6 — independent manual owner credits
Install sql/v4-manual-credit.sql in the existing D1. The separate admin gate defaults to disabled; the old live-only guard is replaced by the new guard, while the original atomic apply trigger remains. The owner API fails closed if the gate or expected triggers are missing, or the obsolete guard is present. Deployment and schema install do not activate credits. After stopping all legacy writers, locking down the old Firebase rules, exporting and verifying the final snapshot and backing up D1, the owner may enable the admin gate using the separately prepared baseline-checked activation SQL. Global mode remains maintenance, so identity review stays available and registration, chat XP and experiments remain blocked. Manual credits are owner-only and use the existing unique receipt. For an emergency stop, UPDATE kr36_v4_admin_state SET enabled=0 WHERE id=1; do not restore an old snapshot over new credits. Do not rerun original reward schema as it would restore the obsolete guard. Keep Firebase data as an archive until final review. The previous section's global-live activation suggestion is superseded by this independent gate.

## V4.9 — control center
Responsive KRIPTON LAB dashboard, owner-only paginated viewer directory, explicit credit/debit modes, projected balances, signed audit history. Install sql/v4-adjustments.sql after backing up D1. The existing admin gate retains its value; old V4.6 positive credits remain supported until the new trigger is installed, debits require v3. Existing pending receipt IDs remain compatible. Debits can lower the level but never produce a negative balance; historical achievements are preserved. Do not reinstall the older reward guard SQL. If the owner gate is still disabled, use the matching V4.9 baseline activation script only after a fresh frozen Firebase export and D1 backup. Global gameplay remains unchanged. Batch identity review reuses the authenticated preview and link routes, skips known service bots, lists failures and lets the owner select verified current nick matches. Current nickname match is NOT proof of historical ownership; owner confirmation is required. No bulk links have been executed in production. 

## V4.10 — daily capsules (includes pending V4.8 cat)
This branch supersedes PR #14; do not merge #14 separately after this update. Install sql/v4-cat.sql and sql/v4-capsules.sql. Both features default to disabled. The site issues one 8-hex code per linked profile per UTC day using a bounded public POST and reuses the same code on repeat requests. The site is a public dossier, not an authenticated user portal: a code is not a secret or proof of ownership and does not credit any resources. Only the authenticated Streamer.bot bridge with the matching Twitch user ID and actual message UUID may redeem it. Legacy expired codes are archived; old claims are not reissued on their original day. SQL triggers atomically credit the reward and mark the daily capsule claimed. Legacy balance: 35–65 XP and 50% chance of one Kr-36; 10% overdrive yields 100 XP and one Kr-36. UTC reset, one per day. Replays return the original receipt; different events cannot redeem again. Cat SQL and API are included unchanged from PR #14, with profile counters restored. Keep game mode maintenance until cutover. No new secrets. C# V4.10 includes the existing cat, chat and experiment features and capsule redemption; actual Streamer.bot compilation and OBS must be verified by owner.
