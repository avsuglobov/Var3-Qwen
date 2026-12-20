"use client";

import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuthStatus } from "@/lib/api/hooks";
import { ru } from "@/lib/i18n/ru";

/**
 * Кнопка «Создать» сайдбара (R6, блок B; правка приёмки 2.5): одна, основная, акцентная
 * (variant default, как в макете — не белая с рамкой), иконка Plus, выпадающий список
 * существующих форм и диалогов — Лид (/crm?create=lead), Задача (/tasks?create=task),
 * Документ (/docs?create=document), Счёт клиенту (/settings?tab=billing — форма «Выставить счёт»
 * живёт на вкладке). Кнопки «Ctrl K» рядом больше нет (правка приёмки 2.5): командная палитра
 * открывается поиском в шапке. Роль «наблюдатель» — запись на сервере запрещена (guardApi):
 * кнопка не рендерится вовсе.
 */
export function SidebarCreate({ collapsed = false }: { collapsed?: boolean }) {
  const router = useRouter();
  const auth = useAuthStatus();

  const viewer = auth.isPending || auth.data?.user?.role === "viewer";
  if (viewer) return null;

  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-1 px-2 pt-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="default" size="icon" aria-label={ru.sidebar.create} data-testid="nav-create" className="w-full">
              <Plus aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <CreateItems onPick={(href) => router.push(href)} />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }

  return (
    <div className="flex items-center px-3 pt-3" data-testid="nav-create-row">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="default" className="h-9 min-w-0 flex-1" data-testid="nav-create">
            <Plus aria-hidden />
            {ru.sidebar.create}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-48">
          <CreateItems onPick={(href) => router.push(href)} />
        </DropdownMenuContent>
      </DropdownMenu>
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
