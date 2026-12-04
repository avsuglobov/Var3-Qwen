# Аудит-съёмка AI Workspace

Повтор: cd web && npm run audit:screens (build + фазы p1..p5 + post). Пост-обработка отдельно: python3 scripts/audit-post.py.
Детерминизм: page.clock.install 2026-12-04 (Asia/Tomsk), locale ru-RU, reduced-motion + анти-анимационный CSS, document.fonts.ready.
Темы — штатной кнопкой «Переключить тему». Среды: A демо (admin/manager1/viewer1, Password123), B пусто, C моки API (500/403/пустой/медленный 5с), D первый запуск/гейт/2FA/блокировка.
Тестовые значения: PIN 1555, ключ sk-TEST-0000, карта 4111 1111 1111 1111 (стендовые, поле принимает тестовые данные). secrets.json/master.key/.env/db.sqlite3 в архивы не включаются.
