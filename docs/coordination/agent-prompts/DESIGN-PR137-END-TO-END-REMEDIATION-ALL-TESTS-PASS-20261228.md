# DESIGN — End-to-End PR #137, Shell E2E, Accessibility и CI Green

Дата задания: 2026-12-28
Репозиторий: `avsuglobov/Var3-Qwen`
PR: #137 — `fix(ui-002): make skip link keyboard-visible and verify focus`
Известный PR head SHA: `400b05fc196badbc473d77c95d5341b6069433db` — обязательно перепроверь live.
Известный main SHA: `bf9391cc7f2c772fd0f2587098a0793fb3f18394` — перепроверь live.
Прочитай перед работой:
- `docs/coordination/agent-prompts/DESIGN-PR137-PATCH-PROPOSAL-ACCEPTANCE-GATES-20261228.md`
- `docs/coordination/handoffs/inbox/DESIGN-PR137-PATCH-PROPOSAL-ACCEPTANCE-GATES-HANDOFF-20261228.md`
- `docs/coordination/handoffs/inbox/DESIGN-PR137-LIVE-FORENSIC-REVALIDATION-HANDOFF-20261228.md`
- полный diff, CI logs и предыдущие Shell/keyboard acceptance handoffs.

## Цель
Не ограничиваться patch proposal или повторным forensic review. Довести PR #137 до полностью проверенного состояния: устранить три известные причины Shell E2E failures, обеспечить независимое выполнение Security R4/R4b/R5, завершить автоматическую и доступную ручную accessibility acceptance, привести все обязательные CI checks к PASS на exact итоговом head SHA. Не менять семантику продукта ради тестов.

# ОБЯЗАТЕЛЬНЫЙ РЕЖИМ ВЫПОЛНЕНИЯ — БЕЗ ПРОМЕЖУТОЧНЫХ ОТЧЁТОВ

Это законченная задача с ответственностью за результат. Не превращай её в серию мелких поручений и не останавливайся после диагностики.

**Запрет на промежуточную коммуникацию:** не отправляй владельцу промежуточные отчёты, проценты готовности, перечни выполненных этапов, вопросы «продолжать ли?» или handoff с незавершённой работой. Выполняй все этапы последовательно самостоятельно. После каждого сбоя анализируй первопричину, исправляй её и продолжай. Отчёт владельцу — только один, финальный, после завершения всего объёма.

**Обязательное условие качества:** все применимые обязательные тесты и проверки должны завершиться PASS на exact итоговом commit SHA. Запрещено объявлять завершение при красных, skipped, cancelled, neutral или не запущенных обязательных проверках. Запрещено отключать тесты, удалять assertions, снижать coverage/порог, подменять интеграционные проверки unit mocks, использовать continue-on-error для сокрытия ошибок, маркировать недоступную проверку как PASS или менять продуктовую семантику ради зелёного CI.

**Цикл до результата:** полный запуск → сбор всех логов → root-cause analysis → исправление → повтор проблемного теста → повтор всего затронутого набора → повтор полного набора. Повторять цикл без ограничения числа итераций, пока всё не станет PASS. Если причина внешняя (недоступный runner, DNS, credentials, права, зависимость вне контроля), исчерпай безопасные альтернативы и диагностику; только тогда остановись с BLOCKED, приложив конкретное доказательство. Не выдавай такой результат за завершённый.

**Изменения и границы полномочий:** работай только в отдельной рабочей ветке, не изменяй main напрямую. В рамках этой задачи разрешены необходимые изменения исходного кода, тестов и CI в пределах своей роли, а также создание/обновление рабочих веток и draft PR для проверки. Запрещены merge, deploy, production actions, изменение GitHub repository/org settings, secrets, branch protection/rulesets и необратимые операции с данными. Изменения схемы БД допускаются только если необходимы для подтверждённого дефекта; сначала подготовь migration и тесты в отдельной ветке, не применяй к production. Не расширяй scope без технической необходимости.

**Финальная сдача:** один доказательный Markdown handoff в `docs/coordination/handoffs/inbox/`; обнови/создай необходимые audit artifacts в своей зоне. Укажи baseline и итоговый SHA, ветку/PR, полный список изменённых файлов, причины каждого изменения, все команды/версии, ссылки на каждый workflow run и artifact, результаты каждого обязательного теста, подтверждение отсутствия skipped checks, known limitations и точный BLOCKED перечень (если он есть). Приложи логи или ссылки на них. В handoff не называй работу завершённой, если хотя бы один обязательный gate не PASS.


## Обязательный объём — 110 этапов
### Контроль PR и baseline
1. Зафиксировать exact main SHA.
2. Зафиксировать exact PR #137 head SHA.
3. Получить полный PR diff.
4. Проверить актуальные CI runs и job logs.
5. Проверить UI Audit runs.
6. Проверить PG16/PG17 workflow runs.
7. Сверить предыдущие DESIGN handoffs.
8. Сверить 120-stage patch proposal.
9. Проверить актуальные workflow triggers.
10. Зафиксировать immutable baseline.
### Разбор трёх Shell дефектов
11. Проверить загрузку Cyrillic font subset.
12. Проверить document.fonts.load для кириллицы.
13. Проверить unicodeRange и loaded status.
14. Проверить реальные WOFF2 responses.
15. Исправить тестовый sample без подмены продукта.
16. Проверить фактическую семантику /team route.
17. Согласовать assertion с реальным route и active tab.
18. Не менять Beta product semantics ради теста.
19. Проверить Search test на чистом CI.
20. Подготовить детерминированный изолированный synthetic Lead fixture.
### Shell E2E исправление
21. Изолировать fixture от пользовательских данных.
22. Обеспечить cleanup в finally.
23. Проверить polling без нестабильных sleep.
24. Проверить empty state отдельно.
25. Проверить positive search result.
26. Проверить ошибки и timeout диагностику.
27. Сохранить screenshots и traces.
28. Запустить e2e:shell локально в доступном runner.
29. Повторить Shell suite на чистом окружении.
30. Подтвердить стабильный PASS несколькими прогонами.
### CI orchestration
31. Проверить структуру security-e2e jobs.
32. Разделить Shell acceptance и security suites.
33. Обеспечить независимый запуск R4.
34. Обеспечить независимый запуск R4b.
35. Обеспечить независимый запуск R5.
36. Ввести явный readiness gate.
37. Не использовать continue-on-error для сокрытия failures.
38. Использовать always только для cleanup.
39. Проверить правильность needs и job conditions.
40. Проверить итоговый workflow conclusion.
### CI trigger и безопасность
41. Проверить push и pull_request triggers.
42. Устранить ненужные дубли запусков.
43. Проверить ui-audit UI-002 trigger reachability.
44. Согласовать path filters с изменяемыми файлами.
45. Добавить минимальные explicit permissions.
46. Проверить concurrency groups.
47. Оценить pinning actions по full SHA.
48. Не менять секреты и repository settings.
49. Проверить fork/PR безопасное поведение.
50. Проверить workflow lint и syntax.
### UI-002 browser acceptance
51. Сохранить 48/48 существующих assertions.
52. Проверить первый Tab и видимость skip link.
53. Проверить Shift+Tab поведение.
54. Проверить Enter navigation.
55. Проверить фокус на main#main.
56. Проверить light и dark themes.
57. Проверить viewport matrix.
58. Проверить reduced motion.
59. Проверить реальные bounds и opacity.
60. Сохранить screenshots и trace artifacts.
### Доступность вручную и автоматически
61. Провести keyboard-only acceptance.
62. Проверить порядок фокуса.
63. Проверить видимость focus indicator.
64. Проверить screen reader landmarks.
65. Проверить accessible names.
66. Проверить forced-colors mode.
67. Проверить contrast без ложных PASS.
68. Проверить zoom и responsive layouts.
69. Зафиксировать ручные сценарии и результаты.
70. Открытые ручные проверки не маркировать PASS.
### Исправления и регрессии
71. Сформировать минимальный patch plan.
72. Внести изменения только в выделенной рабочей ветке.
73. Не расширять scope PR без необходимости.
74. Не менять продуктовую семантику ради тестов.
75. Не удалять assertions.
76. Не отключать flaky tests.
77. Не маскировать ошибки retry loops.
78. Добавить regression tests на каждый дефект.
79. Проверить diff и unintended changes.
80. Сохранить доказательства до/после.
### Полная матрица проверок
81. Запустить typecheck.
82. Запустить lint.
83. Запустить полный Vitest suite.
84. Запустить color checks.
85. Запустить AI eval dry-run.
86. Запустить production build.
87. Запустить dedicated e2e:shell.
88. Запустить security R4/R4b/R5.
89. Запустить PG16/PG17 workflows.
90. Запустить все CI workflows PR #137.
### Итеративное устранение failures
91. Собрать полный список failing jobs.
92. Получить полные логи каждого failing job.
93. Определить первопричину каждого failure.
94. Исправить первопричину, не симптом.
95. Повторить упавший тест отдельно.
96. Повторить связанный suite полностью.
97. Проверить что ранее зелёные suites не регрессировали.
98. Повторить весь обязательный набор.
99. Не отправлять промежуточные статусы владельцу.
100. Продолжать до полного PASS либо доказанного внешнего блокера.
### PR readiness и handoff
101. Проверить итоговый PR diff.
102. Проверить branch divergence с main.
103. Проверить актуальные checks на exact head SHA.
104. Проверить отсутствие skipped security suites.
105. Проверить отсутствие скрытых ручных gates.
106. Подготовить merge-readiness checklist.
107. Не выполнять merge.
108. Не выполнять deploy.
109. Сохранить подробный handoff и artifacts.
110. Провести финальную независимую проверку.

## Дополнительные критерии приёмки
1. Три известных Shell проблемы должны быть исправлены по первопричине: Cyrillic font subset; фактический /team route вместо ложного Beta expectation; Search test с детерминированным изолированным fixture и гарантированным cleanup.
2. Shell UI failure не должен блокировать запуск независимых security suites. R4, R4b и R5 должны реально выполниться, а не быть skipped.
3. Сохранить исходные UI-002 assertions 48/48 или эквивалентное полное покрытие; новые проверки не должны ослаблять acceptance.
4. Проверить trigger/path filters, least-privilege permissions, concurrency и pinning actions; изменения ограничить необходимым.
5. Ручные keyboard/screen-reader/forced-colors проверки должны иметь конкретные сценарии и evidence. Если runner или человеко-ориентированная проверка физически недоступны, явно оставить gate BLOCKED, не подменяя его автоматическим PASS.
6. Все применимые проверки на PG16/PG17 и все workflow PR должны завершиться PASS на итоговом SHA.
7. PR не сливать и не деплоить; подготовить merge-readiness verdict с точным перечнем оставшихся owner gates.

## Финальный handoff
Имя: `DESIGN-PR137-END-TO-END-REMEDIATION-AND-ALL-TESTS-PASS-HANDOFF-20261228.md`
Путь: `docs/coordination/handoffs/inbox/DESIGN-PR137-END-TO-END-REMEDIATION-AND-ALL-TESTS-PASS-HANDOFF-20261228.md`
Промежуточные отчёты владельцу запрещены. Единственная допустимая сдача — финальный handoff после полного цикла либо доказанного внешнего BLOCKED.
