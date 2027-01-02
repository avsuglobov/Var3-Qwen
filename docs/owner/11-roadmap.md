

## Актуализация последовательности работ — 2027-01-02 11:29 UTC+07

1. **CORE / Tenant lifecycle:** продолжить DB-backed resolver и schema evolution, secret/account binding и TC projections; затем poller → webhook → UI/API именно в этом порядке, но только после закрытия acceptance gates и явного безопасного cutover scope. Текущий CORE HEAD `204f1f8`, W-4 #53248390898 queued.
2. **SECURITY / OX-0004:** завершить точную PG16/PG17 и full-CI приёмку на текущем HEAD; сохранить AUDIT-008/009 открытыми до полного доказательства.
3. **DESIGN:** восстановить зелёный полный UI audit на актуальном HEAD; закрыть touch target, responsive clipping, system E2E и ручные accessibility gates.
4. **OPS / AI PLATFORM / COMMERCIAL:** эти потоки не стартовали доказуемо; первым результатом должен стать содержательный commit на собственной ветке и report в Coordination.
5. **Main integration:** только после проверки branch-specific evidence и разрешённого merge. Main сейчас `ef17be03`, CI #53157980508 SUCCESS; новых feature merges в этот срез не включено.

Storage durability, cross-instance sessions, legal/residency, owner-approved Tenant mapping, customer-data admission, payment activation и production rehearsal остаются внешними/owner gates. Общий SaaS launch — NO-GO.
