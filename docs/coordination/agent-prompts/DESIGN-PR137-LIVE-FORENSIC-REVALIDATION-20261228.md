# DESIGN — PR137 UI AND CI LIVE FORENSIC REVALIDATION — 20261228

**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Ветка хранения задания:** `Coordination`  
**Режим:** строго read-only по продукту; разрешена публикация только собственного handoff в Coordination.  
**Цель:** повторно проверить PR #137, UI-002, Shell regressions, accessibility и CI orchestration на текущих SHA и выдать доказательный план следующих ограниченных работ без внесения изменений.

## Обязательные правила

- Разрешено: read-only GitHub/source/log inspection и создание handoff только в Coordination.
- Запрещено: product/UI source, tests, package scripts, workflows, branches, PR metadata, rulesets/settings, CI run/re-run, merge, close, deploy.
- Не считать предыдущие SHA актуальными без live fetch.
- Не смешивать workflow runs от разных commit SHA.
- Не объявлять Security suites успешными, если они skipped.
- Не считать UI-002 automated pass ручной keyboard или screen-reader acceptance.
- Все предложения по исправлениям должны быть только patch proposals для отдельного owner approval.

## Этапы выполнения

### A. Authority и fresh snapshot

1. Прочитай AGENT_MANDATORY_GATE.md.
2. Прочитай DESIGN-P1-12-CROSS-SYSTEM-UI-ACCESSIBILITY-CI-PROGRAM-20261227.md.
3. Прочитай DESIGN-PR137-EXECUTION-READY-PLAN-20261227.md.
4. Прочитай все доступные DESIGN handoffs после предыдущего плана.
5. Получить live main SHA.
6. Получить live Coordination SHA.
7. Получить live PR #137 metadata.
8. Получить live PR #137 head branch и SHA.
9. Получить live PR #137 base branch и SHA.
10. Получить live PR #137 changed-files list.
11. Получить live PR #137 commits list.
12. Получить live PR #137 review threads и review decisions.
13. Получить live compare main...PR #137.
14. Получить live PR #136 metadata только для пересечения scope и зависимостей.
15. Зафиксировать timestamp и источники каждого наблюдения.
### B. Diff и commit forensic

16. Сопоставь текущий PR diff с предыдущим snapshot.
17. Проверь, какие из четырёх ранее выявленных файлов всё ещё изменены.
18. Проверь, появились ли новые изменённые файлы.
19. Проверь, удалены ли CI workflow changes из UI-002 PR.
20. Проверь, вынесен ли UI-002 test в отдельный скрипт.
21. Проверь package script additions.
22. Проверь shell.check.mjs на сохранность legacy assertions.
23. Проверь globals.css skip-link changes.
24. Сопоставь каждый commit с UI-002 или unrelated scope.
25. Выяви mixed commits и опиши, почему их нельзя безопасно отделить без owner approval.
26. Проверь наличие force-push/rebase по истории refs.
27. Проверь base movement и пересчитай merge-base.
28. Проверь stale PR description.
29. Не редактируй PR metadata.
30. Не изменяй branch или commits.
### C. UI-002 acceptance evidence

31. Проверь exact-head Actions runs для текущего PR SHA.
32. Раздели pull_request и push runs.
33. Проверь UI Audit runs для exact SHA.
34. Проверь security CI runs для exact SHA.
35. Проверь migration PG16/PG17 runs отдельно от UI.
36. Сопоставь run SHA с текущим PR head, не смешивай разные SHA.
37. Прочитай job summaries и relevant logs.
38. Проверь keyboard acceptance assertion count.
39. Проверь themes matrix.
40. Проверь viewport matrix.
41. Проверь reduced-motion matrix.
42. Проверь skip-link initial visibility.
43. Проверь focus visibility.
44. Проверь keyboard activation and target focus.
45. Проверь browser coverage.
46. Отдели browser automation от ручной keyboard acceptance.
47. Отдели keyboard acceptance от screen-reader acceptance.
48. Не объявляй UI-002 принятой только по старому SHA.
49. Не запускай и не перезапускай Actions.
### D. Shell regressions и CI control flow

50. Проверь текущий статус Cyrillic font assertion.
51. Установи, какой текст реально используется в font subset test.
52. Проверь, соответствует ли fixture выбранному subset.
53. Проверь `/team` Beta assertion against current product registry.
54. Проверь, является ли team route beta-gated в текущем source.
55. Проверь, почему test ожидает Beta badge при отсутствии beta IDs.
56. Проверь search test fixture setup.
57. Проверь, создаётся ли ожидаемый search record в clean CI.
58. Проверь deterministic cleanup/isolation для search fixture.
59. Проверь security job step ordering.
60. Проверь `if:` conditions after Shell failure.
61. Проверь, будут ли R4/R4b/R5 пропущены при падении Shell.
62. Проверь cleanup execution semantics.
63. Проверь, разделены ли UI Shell и Security suites.
64. Проверь workflow triggers для ci.yml.
65. Проверь workflow triggers для ui-audit.yml.
66. Проверь push-only steps against actual workflow events.
67. Проверь duplicate push + pull_request execution risk.
68. Проверь whether required checks remain stable and uniquely named.
69. Не изменяй workflows и не запускай workflow_dispatch.
### E. Accessibility и browser coverage

70. Проверь skip-link semantics and target id.
71. Проверь focus order around page shell.
72. Проверь keyboard-only navigation path.
73. Проверь focus indicator contrast against themes.
74. Проверь reduced-motion behavior.
75. Проверь responsive layouts at supported breakpoints.
76. Проверь light and dark themes.
77. Проверь high zoom or narrow viewport behavior where existing evidence allows.
78. Проверь accessible name and role of skip link.
79. Проверь target focusability and scroll behavior.
80. Проверь whether CSS hides link only visually rather than from assistive technology.
81. Проверь no duplicate skip links in shell composition.
82. Проверь nested layout/shell variants.
83. Проверь existing accessibility test conventions.
84. Отдели verified facts from proposed tests.
### F. Branch governance и release readiness

85. Проверь live branch protection endpoint availability.
86. Проверь rulesets read endpoints.
87. Отличай отсутствие доступных данных от отсутствия защиты.
88. Проверь required check names, если доступны.
89. Проверь mergeability state.
90. Проверь stale approvals and review requirements.
91. Проверь whether main moved since prior handoff.
92. Составь exact required-check proposal без изменения settings.
93. Определи UI-002 acceptance gate.
94. Определи independent Security acceptance gate.
95. Определи migration checks relevance.
96. Не включай unrelated migration checks в UI-only acceptance без причины.
97. Не объявляй PR merge-ready без всех required evidence.
98. Не merge/close PR.
### G. План следующих действий и risk disposition

99. Сравни новые результаты с предыдущим DESIGN handoff.
100. Раздели закрытые, открытые и вновь появившиеся вопросы.
101. Сохрани все три legacy Shell issues отдельно.
102. Сохрани CI skip-on-failure risk отдельно.
103. Сохрани UI-002 acceptance status отдельно.
104. Сохрани manual keyboard status отдельно.
105. Сохрани screen-reader status отдельно.
106. Определи, какие задачи требуют owner approval.
107. Не предлагай менять продуктовые шрифты без доказанного дефекта.
108. Не предлагай менять Beta registry ради теста.
109. Не предлагай добавлять демо-данные в production fixtures без обоснования.
110. Сформируй безопасную последовательность patch packages как proposal only.
111. Для каждого patch package укажи scope, acceptance и rollback.
112. Сформируй единый no-go/go verdict для UI-002 PR.
113. Не смешивай UI release readiness с SaaS tenant isolation.
### H. Handoff quality and publication

114. Каждое утверждение снабди SHA, run URL, file path или evidence pointer.
115. Каждый run привяжи к точному commit SHA.
116. Все неизвестные значения обозначь UNKNOWN / NOT MEASURED.
117. Каждый этап пометь PASS/PARTIAL/BLOCKED/NOT APPLICABLE.
118. PASS допускается только при проверяемом доказательстве.
119. Не редактируй исходный PR, branches, tests, workflows или settings.
120. Не меняй shared coordination registers.
121. Сохрани новый handoff в docs/coordination/handoffs/inbox/.
122. Не перезаписывай предыдущие handoffs.
123. Fetch созданный handoff после публикации.
124. Проверь полный текст и число этапов.
125. Укажи live SHA snapshot и дату.
126. Укажи commit SHA и URL handoff.
127. В конце перечисли только решения, действительно требуемые от владельца.

## Обязательный handoff

Создай `docs/coordination/handoffs/inbox/DESIGN-PR137-LIVE-FORENSIC-REVALIDATION-HANDOFF-20261228.md`. Включи fresh snapshot, exact-SHA evidence, diff/commit map, acceptance matrix, CI control-flow findings, открытые риски и patch sequence proposal. Не изменяй PR или код.

**Итого:** 127 обязательных этапов. Каждый этап должен иметь статус PASS / PARTIAL / BLOCKED / NOT APPLICABLE и ссылку на доказательство; PASS без проверяемого артефакта запрещён.
