# История аудитов

## Аудит SaaS AI — исходная запись
**Дата фиксации в базе:** 21.12.2026  
**Тип:** статический анализ выбранных файлов исходного кода.  
**Ограничение:** не penetration test и не runtime-проверка production.

Проверялись AI Gateway, провайдеры, reply route, конфигурация и status routes, STT, workspace context, auth/secrets, prompt-defense tests, web search, knowledge, evaluation, production tests и billing usage.

Основные темы замечаний перечислены в [реестре рисков](12-known-risks-and-issues.md).

## Контрольная точка GitHub
Ранее сообщалось, что commit `21fa8378b85b70593cf24cef5025c9e8a008834c` имел успешные CI и W-2.1.1b PG16/PG17 workflow runs. Перед использованием как актуального статуса проверить историю Actions и HEAD main.

## Формат будущих записей
Дата; ветка и SHA; область аудита; метод; проверенные сценарии; находки; серьёзность; ограничения; исправления; результаты повторной проверки; решение владельца.
