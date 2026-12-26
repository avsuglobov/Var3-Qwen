# GitHub Governance Plan — Var3-Qwen

Дата: 2026-12-26

## Текущее подтверждённое состояние
- Ветки: main, Coordination, четыре archive/2026-12-26/* и две дублирующие integration/*-check-20261226.
- integration/core-main-check-20261226 = archive/2026-12-26/core-main-audit-source = 0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3.
- integration/ui-core-main-check-20261226 = archive/2026-12-26/ui-core-main-audit-source = 19a36be19eea41dc69907a88a489a5eed1ef8906.
- На момент проверки refs не защищены (protected=false).
- API rulesets collection вернул пустой список [].
- Текущее GitHub-подключение позволяет читать rulesets, но не предоставляет операции их создания/обновления или удаления branch refs. Эти операции не заявляются как выполненные.

## Целевая политика main
- Require pull request before merging.
- Require CI status checks: точные имена существующих checks, проверенные на актуальном main.
- Require at least one approval, если доступен независимый reviewer.
- Dismiss stale approvals when new commits are pushed.
- Require conversation resolution.
- Block force pushes and branch deletion.
- Restrict direct pushes; emergency bypass только владельцу и с audit trail.

## Целевая политика Coordination
- Защитить от удаления и force push.
- Изменения координационных реестров — через review/ответственного координатора.
- Не требовать продуктовый CI для docs-only changes без необходимости; определить подходящий docs validation check отдельно.

## Task branches
- Короткоживущие, один Task ID — одна ветка — один PR.
- Не защищать каждую task branch ruleset-ом.
- Автоматическое удаление после merge допустимо, если PR и история сохранены и нет незавершённых handoffs.

## Порядок включения
1. Проверить точные имена required status checks.
2. Включить ruleset для main в режиме Evaluate, если доступен; иначе согласовать риск блокировки.
3. Проверить PR/CI на небольшом тестовом PR.
4. Включить enforcement для main.
5. Отдельно защитить Coordination от deletion/force-push.
6. Проверить обходные права администратора и кто может менять rulesets.

Rulesets защищают операции GitHub, но не гарантируют чтение Coordination внешним агентом. Для этого AGENTS.md и каждый task prompt требуют preflight; PR template/CI check может дополнительно требовать Task ID, handoff URL, base SHA и evidence.
