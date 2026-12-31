# UI Review — реестр известных дефектов

Дата фиксации: 2026-12-31  
Источник: ревью разделов по скриншотам и коду `web/`.  
Рабочая ветка реализации: `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`.  
Этот документ хранится в ветке `Coordination`; кодовые изменения выполняются только в указанной design-ветке.

## Правила работы

- Исправлять только пункты текущего батча; не выполнять побочный рефакторинг.
- Не трогать раздел «Не проверено» без новых скриншотов/подтверждения.
- Каждый батч — отдельный PR. После каждого PR предоставить diff и список закрытых пунктов.
- Если пункт уже исправлен на актуальном HEAD — отметить `already fixed`, не менять код.
- Неясную продуктовую семантику, тексты и цвета согласовывать до реализации.
- Перед каждым батчем проверить актуальный HEAD и воспроизводимость пунктов.
- Визуальные дефекты закрывать повторными скриншотами на указанных viewport и темах; успешная сборка сама по себе не является визуальной приёмкой.
- Для role-based UI проверять не только видимость, но и серверную/API-авторизацию прямых действий.
- Не создавать дополнительные ветки. Не менять `main`, не выполнять merge без отдельного разрешения.

## Предлагаемое разбиение — 6 батчей

### Батч 1 — критические блокеры
- P0-1: корневой Next.js RootLayout должен возвращать `<html lang="ru" suppressHydrationWarning><body>{children}</body></html>`.
- P0-2: скрыть/заблокировать «+ Создать» и create-dropdown для viewer; отдельно проверить прямые маршруты и API на серверную авторизацию.
- Приёмка: запуск приложения без ошибок структуры документа/гидратации; viewer не может выполнить create ни через UI, ни прямым запросом.

### Батч 2 — мобильная навигация и таблицы
- P0-3: мобильное представление CRM Documents, Storage knowledge sources и Supply — идентификаторы + ключевой статус/данные и действия должны оставаться доступными; предпочтительно карточки строк либо осознанная первая sticky-колонка со скролл-индикатором.
- P1-S6: нижний tab-bar не перекрывает последний элемент; учесть высоту панели и safe-area.
- P1-S7: единое соответствие маршрутов вкладкам нижнего tab-bar; для разделов из «Ещё» — согласованное поведение «Меню» либо отсутствие активной вкладки.
- P1-S9 и P1-A1: табы не обрезаются; активный таб видим; горизонтальный скролл/селект на узких экранах, корректное scroll-into-view.
- P1-CRM3: таблица документов обрезана также на desktop 1440 — исправить в рамках данного батча только если это тот же дефект таблицы.
- Проверка: 360, 390, 430, 1024 и 1440 там, где это указано; light и dark.

### Батч 3 — визуальная доступность и дизайн-токены
- P1-S1: контраст вторичного текста в dark theme; обычный текст WCAG AA 4.5:1, крупный текст 3:1.
- P1-S2: видимые границы и различимый фон input/textarea/select в обеих темах; целевой non-text contrast 3:1 для значимых границ.
- P1-S3: единый различимый disabled-token для кнопок.
- P1-S4: карточки и popovers должны отделяться от фона.
- P1-S5: различимость switch track/thumb, progress track/fill и status pills; семантику цветов не менять без согласования продукта.
- P1-A2, P1-AN1, P1-CRM1, P1-D4, P1-H3, P1-O2 — связанные локальные проявления тех же dark-theme проблем; закрывать только если исправление общих токенов действительно устраняет их.
- P1-SUP1: унифицировать отображение статусов Supply после согласования единой семантики.
- P1-S12: селектор компании в sidebar — устранить неудачный перенос длинного названия; рассмотреть line-clamp, title/tooltip и более подходящую форму контейнера.
- P2: добавить `color-scheme: light dark` в `:root` только после проверки поведения браузерных controls.

### Батч 4 — общие UX-паттерны, фокус и состояния
- P1-S8: унифицировать `:focus-visible`, корректное управление фокусом при открытии/закрытии диалогов и возврат на trigger; не удалять focus outline и не ломать keyboard navigation.
- P1-S10: единая иерархия primary action / cancel / close в модалках.
- P1-S11: единый page-level error/empty state; не дублировать глобальную ошибку в каждом виджете.
- P1-H1: пустая колонка «В разработке» — скрыть или показать согласованный empty placeholder.
- P1-ST1: empty-state базы знаний в env B.
- P1-M1: мобильное меню как drawer/sheet с aria-modal, Esc, dismiss outside и правильным активным состоянием.
- P1-M2: command palette — разделители, тип элемента, обрезка текста, контраст, клавиатурные подсказки и очистка.
- P1-M3: проверить фактическую работоспособность collapsed sidebar, nav-edit и notifications panel; не считать визуальный пункт исправленным без проверки состояния/действия.

### Батч 5 — локальные дефекты разделов
- AI-сотрудники: P1-A1 (если не закрыт батчем 2), P1-A2.
- Аналитика: P1-AN2 — экспорт CSV/XLSX и переносы.
- CRM/Документы: P1-CRM2 (дублирование delete-confirm), P1-CRM4 (фильтр статусов на 360/390), P1-CRM5 (мобильный toolbar), P1-CRM6 (перенос sync-pill).
- Диалоги: P1-D1 (высота 3-колоночного layout), P1-D2 (счётчик диалогов), P1-D3 (текст пустого состояния), P1-D4 (если не закрыт батчем 3).
- Справка: P1-H2 (форма chat bubble на мобильном).
- Каналы/интеграции: P1-I1 (дублирование placeholder/helper), P1-I2 (filled amoCRM key modal state).
- Настройки: P1-SET1 (обрезанные события и тумблеры), P1-SET2 (обрезанные названия правил), P1-SET3 (удаление участника и защита текущей сессии).
- Обзор: P1-O1 (мастер первого запуска на 390).
- Оплата: P1-PAY1 (длинный URL в QR-модалке). P1-PAY2 — сначала согласовать тексты и реальные состояния оплаты, не менять обещания продукта наугад.
- База знаний: связанные локальные состояния, если не закрыты общими токенами/empty-state.
- Задачи: P1-T1 (локализованный формат даты), P1-T2 (согласованность label/placeholder, aria-invalid и error styling).
- Обучение: P1-TR1 (ошибка валидации рядом с полем), P1-TR2 (empty section курсов в env B).

### Батч 6 — P2 и финальная полировка
- Локализация/текст: `mm/dd/yyyy`, `план: free`, `4 уроков`, `dnd-kit`, `->` вместо `→`, «Ключи — Bitrix24» при одном поле, терминология «Мастер настройки»/«Мастер первого запуска».
- Serif-заголовки — подтвердить дизайнерское намерение и проверить `--font-display`.
- Унификация empty-state.
- Touch target кнопки × в задачах — 44×44 и aria-label.
- Проверить «Просрочено» с учётом TZ GMT+7.
- Пропорции таблиц на 1440 (Supply, Documents), `font-mono tabular-nums` для ID.
- Публичные страницы: единый бренд-хедер (404/оплата), CTA invalid-token, max-width/карточка на 1440.
- QR modal: статус счёта в заголовке, aria-label закрытия, Esc, focus trap.
- Мобильный header: серая точка, поиск.
- menu-create: min-width по ширине trigger, иконки.
- Настройки: primary для «+ Создать ключ», IANA timezone select/help, helper пароля под полем.
- База знаний: primary «Сохранить описание», единые status badges, убрать дубль «Описание компании».
- Обучение: placeholder «Урок 1», цвета прогресса, склонения, счётчик сертификатов, CTA empty state.
- Обзор: убрать автофокус «Проверить связь», max-height и скролл модалки мастера на 390.
- Аналитика: min-height чата на мобильном, отдельное отображение KPI «мало данных».
- Диалоги: фильтр/счётчик на 430, aria-label/aria-pressed у inspector toggle на 1024.

## Реестр дефектов

Формат статуса: `open` / `in progress` / `already fixed` / `blocked` / `verified`.  
На момент регистрации ниже все пункты имеют статус `open — not yet revalidated on current HEAD`, если не будет отдельно зафиксировано иное. Не считать исходное описание доказательством того, что дефект ещё существует.

### P0 — блокеры
- **P0-1** — RootLayout без html/body; `web/app/layout.tsx`; при запуске структура документа неполная; ожидаются html lang=ru и body вокруг children.
- **P0-2** — viewer видит «+ Создать»; `sidebar.tsx`, `app-shell.tsx`; скрыть/disable create UI и проверить route/API authorization.
- **P0-3** — мобильные таблицы скрывают ключевые данные; CRM Documents, Storage sources, Supply; на 360/390 показываются только хвосты/статусы/действия; сделать карточки либо доступную идентифицирующую колонку.

### P1 — системные
- **P1-S1** — слабый контраст вторичного текста в dark; `globals.css` и компоненты; проверить WCAG AA.
- **P1-S2** — поля форм в dark сливаются с фоном; формы/модалки; задать различимые фон и границы.
- **P1-S3** — disabled-кнопки малоконтрастны; тариф, профиль, SMTP, мастер, composer; единый disabled-token.
- **P1-S4** — карточки/popovers слабо отделяются от фона; CRM, обзор, storage, supply, tasks, training, menus; повысить различимость surface/border.
- **P1-S5** — тумблеры, progress и status pills нечитаемы; integrations, training, storage, dialogs, overview, tariff; отдельные токены track/thumb/status.
- **P1-S6** — mobile tab-bar перекрывает контент; tabbar и scroll containers; нижний padding с safe-area.
- **P1-S7** — рассинхрон активной вкладки mobile tab-bar; единый route-to-tab mapping.
- **P1-S8** — focus-ring залипает/разнороден; sidebar, avatar, modals, tabbar; focus-visible и корректный focus lifecycle.
- **P1-S9** — табы обрезаются/активная вкладка скрыта; CRM, Documents, Integrations, Settings, Agent instructions; scroll tabs или select на узких экранах.
- **P1-S10** — primary action в модалках оформлен непоследовательно; lead/document/key/wizard/course/task modals; primary для главного действия, ghost для cancel/close.
- **P1-S11** — глобальная error-state дублируется или не оформлена; overview/dialogs/integrations; один page-level alert и retry.
- **P1-S12** — company selector sidebar ломает перенос; sidebar; line-clamp/title или согласованное сокращение.

### P1 — по разделам
- **P1-A1** — tabs инструкции AI-сотрудника режутся при переносе на 390; scroll tabs или корректный внешний border.
- **P1-A2** — dark: описания, статусы и disabled pills AI-сотрудников недостаточно контрастны.
- **P1-AN1** — dark: чат и input «Вопрос руководителю» сливаются с фоном.
- **P1-AN2** — CSV/XLSX экспорт склеен/ломает перенос на 390; inline-flex, gap, разделитель.
- **P1-CRM1** — dark: CRM kanban cards сливаются с колонками.
- **P1-CRM2** — delete-confirm дублирует фразу в подзаголовке и теле.
- **P1-CRM3** — таблица документов обрезана на 1440 и мобильных.
- **P1-CRM4** — status filter ломается на 360/390, «Отклонено» переносится внутри pill.
- **P1-CRM5** — мобильный CRM toolbar занимает четыре строки.
- **P1-CRM6** — sync pill переносит «не настроено» неудачно.
- **P1-D1** — трёхколоночный Dialogs layout нестабилен по высоте на 1440; независимые scroll areas, composer shrink-0.
- **P1-D2** — счётчик «3 диалога» не соответствует пустой выборке Telegram/Почта.
- **P1-D3** — текст empty-state канала вводит в заблуждение при «Любой статус».
- **P1-D4** — dark: disabled composer, иконки и метаданные inspector малоконтрастны.
- **P1-H1** — пустая колонка «В разработке»; скрыть или placeholder.
- **P1-H2** — chat bubble в справке становится овалом на мобильном.
- **P1-H3** — dark: карточка, bubble и «Статус функций» недостаточно контрастны.
- **P1-I1** — placeholder/helper дублируются в amoCRM/Bitrix24 modal.
- **P1-I2** — filled amoCRM key modal визуально не отличается от пустой; проверить controlled value/defaultValue и masked secret state.
- **P1-SET1** — Automation event labels обрезаются и toggles невидимы на 390.
- **P1-SET2** — Automation rule names обрезаются на 1440.
- **P1-SET3** — Team & Roles delete control малозаметен; защитить текущую сессию, добавить aria-label и подтверждение.
- **P1-O1** — onboarding wizard step labels слипаются на 390.
- **P1-O2** — disabled «Назад» в wizard малозаметна в dark.
- **P1-PAY1** — QR modal URL и «Ссылка» переполняются на 360/390; min-w-0, break/truncate, отдельная строка URL.
- **P1-PAY2** — QR modal обещает кнопку «Я оплатил»/реквизиты, но в pay-sent/claimed её нет и реквизиты не настроены; требуется продуктовое решение.
- **P1-M1** — mobile menu открывается dropdown сверху вместо drawer/sheet.
- **P1-M2** — command palette склеивает/обрезает строки и имеет слабый dark contrast.
- **P1-M3** — collapsed sidebar, nav-edit и notifications-panel не отображаются; проверить реальное состояние/действие.
- **P1-ST1** — env B knowledge base показывает пустую таблицу без empty-state/CTA.
- **P1-SUP1** — статусы Supply отображаются непоследовательно (текст против pill).
- **P1-T1** — поле срока задачи показывает mm/dd/yyyy вместо локализованного формата.
- **P1-T2** — label «Что сделать» расходится с placeholder; нет error styling/aria-invalid.
- **P1-TR1** — validation error курса показана внизу секции теста, а не у input; добавить aria-invalid и border.
- **P1-TR2** — env B: отсутствует секция курсов; нужен empty-state и CTA.

### P2 — полировка
- **P2-01** — проверить `color-scheme: light dark` в `:root`.
- **P2-02** — локализация и терминология: даты, free plan, склонения, dnd-kit, стрелки, названия ключей и мастера.
- **P2-03** — подтвердить намерение serif-заголовков и `--font-display`.
- **P2-04** — единый empty-state с иконкой/CTA.
- **P2-05** — touch target × в задачах 44×44 и aria-label.
- **P2-06** — проверить overdue logic с TZ GMT+7.
- **P2-07** — пропорции таблиц Supply/Documents на 1440; tabular nums для ID.
- **P2-08** — унифицировать бренд-хедер публичных страниц, invalid-token CTA, max-width на 1440.
- **P2-09** — QR modal: статус счёта, close aria-label, Esc, focus trap.
- **P2-10** — mobile header: скрыть серую точку; поиск как иконка/раскрывающийся control.
- **P2-11** — menu-create: min-width по trigger, добавить иконки.
- **P2-12** — Settings: primary для создания ключа; IANA timezone select/help; helper пароля под полем.
- **P2-13** — Storage: primary для сохранения описания; единые status badges; убрать дублирующее описание компании.
- **P2-14** — Training: placeholder урока, семантика прогресса, склонения, счётчик сертификатов, CTA empty-state.
- **P2-15** — Overview: убрать нежелательный autofocus; wizard modal max-height/scroll на 390.
- **P2-16** — Analytics: mobile chat min-height 140px; отдельная строка/бейдж для KPI «мало данных».
- **P2-17** — Dialogs: filter/count block на 430; aria-label/aria-pressed inspector toggle на 1024.

## Не проверено — не менять без скриншотов/подтверждения

- Dialogs open chat на 390/360: header, feed, composer, back, inspector sheet, «ИИ ведёт диалог».
- Модалки на 390/360: CRM create lead, amoCRM keys, QR payment, create course, create AI employee, new task.
- Верхняя часть 390: Analytics KPI/table; Overview header/buttons/banner/KPI; Knowledge Base header/first card; Help header/master button.
- Settings: верх Automation/Channels на 390; app protection mobile; monthly tariff column on 390; audit log filters on 390.
- Реальные состояния: reset-confirm modal; notifications panel; menu editor after rename; actually collapsed 64px sidebar.
- Supply/Training/Tasks at d1024/d430/d360 (including Training modal, Tasks board/empty state).

## Процесс статусов и приёмки

Для каждого пункта фиксировать: статус, проверенный HEAD, PR, затронутые файлы, viewport/theme, доказательство (скриншот или тест), итог.  
Статус `verified` ставить только после проверки ожидаемого поведения. Пункты из «Не проверено» не включать в батчи без нового подтверждения.
