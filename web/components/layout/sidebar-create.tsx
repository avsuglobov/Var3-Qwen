"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuthStatus } from "@/lib/api/hooks";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";

/**
 * Кнопка «Создать» сайдбара (R6, блок B): primary на всю ширину, иконка Plus, выпадающий список
 * существующих форм и диалогов — Лид (/crm?create=lead), Задача (/tasks?create=task),
 * Документ (/docs?create=document), Счёт клиенту (/settings?tab=billing — форма «Выставить счёт»
 * живёт на вкладке). Рядом kbd «Ctrl K» (⌘K на Mac) — отдельная кнопка открытия командной
 * палитры (тот же setPalette, что у поиска в шапке). Роль «наблюдатель» — запись на сервере
 * запрещена (guardApi): кнопка не рендерится вовсе.
 */
export function SidebarCreate({ collapsed = false }: { collapsed?: boolean }) {
  const router = useRouter();
  const setPalette = useUi((s) => s.setPalette);
  const auth = useAuthStatus();
  const [shortcut, setShortcut] = useState("⌘K");
  useEffect(() => {
    if (!/mac|iphone|ipad/i.test(navigator.platform)) setShortcut("Ctrl K");
  }, []);

  const viewer = auth.data?.user?.role === "viewer";
  if (viewer) return null;

  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-1 px-2 pt-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" aria-label={ru.sidebar.create} data-testid="nav-create" className="w-full">
              <Plus aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <CreateItems onPick={(href) => router.push(href)} />
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon" className="w-full" aria-label={`${ru.sidebar.paletteHint} ${shortcut}`} data-testid="nav-palette" onClick={() => setPalette(true)}>
          <kbd className="font-data text-[11px]" aria-hidden>{shortcut}</kbd>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 px-3 pt-3" data-testid="nav-create-row">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button className="h-9 min-w-0 flex-1" data-testid="nav-create">
            <Plus aria-hidden />
            {ru.sidebar.create}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-48">
          <CreateItems onPick={(href) => router.push(href)} />
        </DropdownMenuContent>
      </DropdownMenu>
      <Button variant="secondary" size="icon" className="size-9 shrink-0" aria-label={`${ru.sidebar.paletteHint} ${shortcut}`} data-testid="nav-palette" onClick={() => setPalette(true)}>
        <kbd className="font-data text-[11px]" aria-hidden>{shortcut}</kbd>
      </Button>
    </div>
  );
}

/** Пункты создания: переходы по существующим разделам с ?create= — диалог открывает сама страница. */
function CreateItems({ onPick }: { onPick: (href: string) => void }) {
  return (
    <>
      <DropdownMenuItem data-testid="nav-create-lead" onSelect={() => onPick("/crm?create=lead")}>
        {ru.sidebar.createLead}
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="nav-create-task" onSelect={() => onPick("/tasks?create=task")}>
        {ru.sidebar.createTask}
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="nav-create-document" onSelect={() => onPick("/docs?create=document")}>
        {ru.sidebar.createDocument}
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="nav-create-invoice" onSelect={() => onPick("/settings?tab=billing")}>
        {ru.sidebar.createInvoice}
      </DropdownMenuItem>
    </>
  );
}
