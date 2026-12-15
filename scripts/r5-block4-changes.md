# R5 пункт 4 — правки консолидации интеграций (страховка от рецикла сайдбокса)

Состояние: код правок внесён в рабочий каталог /home/z/my-project/web (НЕ закоммичен,
HEAD = 47d31a9). Если сайдбокс откатит репозиторий — восстановить по этому файлу.

## 1. Новый файл web/lib/integrations/managed.ts
Карта MANAGED_IN_SETTINGS: { "int-tg": {tab:"telegram", label:"Telegram", hint про «Настройки → Telegram» (этап 22)}, "int-cal": {tab:"calendar", label:"Календари", hint про «Настройки → Календарь»} }; функция managedElsewhere(id): ManagedElsewhere | null. Импорт типа SettingsTab из "@/lib/selectors/system".

## 2. web/lib/selectors/system.ts — после DEFAULT_SETTINGS_TAB добавлено:
export function initialSettingsTab(tab?: string | null): SettingsTab | undefined {
  return SETTINGS_TABS.some((t) => t.id === tab) ? (tab as SettingsTab) : undefined;
}

## 3. web/app/(app)/settings/page.tsx
import { initialSettingsTab } from "@/lib/selectors/system";
const initialTab = initialSettingsTab(tab);
return <SettingsView key={initialTab ?? "profile"} initialTab={initialTab} />;

## 4. web/components/system/settings-view.tsx
export function SettingsView({ initialTab }: { initialTab?: SettingsTab }) {
  const [tab, setTab] = useState<SettingsTab>(initialTab ?? DEFAULT_SETTINGS_TAB);
В импорт из "@/lib/selectors/system" добавлен `type SettingsTab`.

## 5. web/components/system/integrations-view.tsx
- импорты: Link из "next/link"; ExternalLink в lucide-список; managedElsewhere из "@/lib/integrations/managed".
- в IntegrationCard: const managed = managedElsewhere(item.id);
- суффикс « · Скоро» только если (!available && !managed);
- бейдж: managed → «В настройках» (data-testid=integrations-managed, data-int), иначе !available → «В разработке»;
- тело: managed → подсказка managed.hint + Button asChild → Link href={`/settings?tab=${managed.tab}`} data-testid=integrations-managed-open «Настроить в «Настройках → {label}»» + ExternalLink;
- низ карточки: managed → бейдж «Управление в «Настройках»» (без тумблера и статуса Подключено), иначе прежний бейдж+тумблер.

## 6. web/lib/wip.ts — note пункта "adapters":
"...Telegram и Календари настраиваются в «Настройках» (этапы 21–22) — карточка ведёт туда («В настройках»). Остальные карточки без адаптера — пометка «В разработке · Скоро», включить их нельзя."

## 7. web/tests/r5-block4.test.ts (новый)
4 теста: ids MANAGED_IN_SETTINGS == [int-cal,int-tg] и в справочнике без адаптера; вкладки/подписи совпадают; managedElsewhere(null) для остальных; initialSettingsTab (telegram/calendar/hooks ok; integrations/nope/пустые → undefined).

## 8. web/e2e/system.check.mjs — три правки:
a) строка «статусов Подключено» 4 → 3, «Не подключено» 4 → 3; toggle-кнопок 8 → 6 (+«Настроить»-exact остаётся 0);
b) блок этапа 8: «Адаптер появится позже» 5 → 3; новые: integrations-managed == 2, int-tg без «Скоро» и без тумблера; клик integrations-managed-open[int-tg] → aria-pressed settings-tab-telegram=true и url содержит tab=telegram; затем await open("/integrations") перед диалогом ключей;
c) инвариант WhatsApp («В разработке»+«Скоро», тумблер disabled) не менялся.

## Осталось (bash был недоступен — spawn ENOENT):
npm run check; npm run build; полный e2e (npm run e2e, CHROMIUM_PATH=/home/z/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome); коммит+push origin main.
