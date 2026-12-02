"use client";

import { useEffect, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DraggableAttributes,
  type DraggableSyntheticListeners
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Pencil, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useNavLayout } from "@/lib/hooks/use-nav-layout";
import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
import { navLayoutFromGroups } from "@/lib/nav-layout";
import type { NavGroup, NavItem } from "@/lib/nav";
import { useUi } from "@/lib/stores/ui-store";
import { cn } from "@/lib/utils";

/**
 * Режим редактирования бокового меню (раунд 3): перетаскивание пунктов внутри группы и между
 * группами, перенос групп целиком, переименование, сброс к значениям по умолчанию. Маршруты
 * (id) не меняются; переходы по ссылкам в режиме редактирования отключены. Схема dnd-kit
 * «несколько контейнеров»: один SortableContext для групп (id «group:<id>») и по одному на
 * группу для пунктов (id «item:<id>»); перенос между группами — через onDragOver и onDragEnd;
 * DragOverlay с копией элемента. Перетаскивание только за ручку; сенсоры — PointerSensor с
 * задержкой 150 мс (тач) и KeyboardSensor (стрелки и Пробел). Изменения применяются сразу
 * и сохраняются после каждого завершённого перетаскивания или переименования.
 */

/** Ручка перетаскивания (общая для групп и пунктов): listeners приходят от useSortable родителя. */
function Grip({ id, label, registerHandle, attributes, listeners, isDragging }: {
  id: string;
  label: string;
  registerHandle: (id: string, el: HTMLButtonElement | null) => void;
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners;
  isDragging: boolean;
}) {
  return (
    <button
      ref={(el) => registerHandle(id, el)}
      type="button"
      {...attributes}
      {...listeners}
      aria-label={`Перетащить: ${label}`}
      className={cn(
        "transition-ui inline-flex size-6 shrink-0 touch-none items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
        isDragging && "cursor-grabbing"
      )}
    >
      <GripVertical className="size-4" aria-hidden />
    </button>
  );
}

interface EditorProps {
  groups: readonly NavGroup[];
  collapsed: boolean;
}

interface RenameState {
  kind: "group" | "item";
  id: string;
  value: string;
}

export function NavEditor({ groups, collapsed }: EditorProps) {
  const { update } = useNavLayout();
  const reducedMotion = useReducedMotion();
  const [draft, setDraft] = useState<NavGroup[]>(() => groups.map((g) => ({ ...g, items: [...g.items] })));
  const [renaming, setRenaming] = useState<RenameState | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overGroupId, setOverGroupId] = useState<string | null>(null);
  const [overItemId, setOverItemId] = useState<string | null>(null);
  const handleRefs = useRef(new Map<string, HTMLButtonElement>());
  const inputRef = useRef<HTMLInputElement>(null);

  // внешнее изменение раскладки (сброс, сервер, другой тик) — принять целиком
  useEffect(() => {
    setDraft(groups.map((g) => ({ ...g, items: [...g.items] })));
  }, [groups]);

  // автофокус и выделение текста при переименовании
  useEffect(() => {
    if (renaming) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [renaming]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const labelOf = (id: string): string => {
    if (id.startsWith("group:")) return draft.find((g) => `group:${g.id}` === id)?.label ?? id;
    const itemId = id.slice(5);
    for (const g of draft) {
      const item = g.items.find((i) => i.id === itemId);
      if (item) return item.label;
    }
    return id;
  };
  const groupOfItem = (itemId: string): NavGroup | undefined => draft.find((g) => g.items.some((i) => i.id === itemId));

  const announcements: Announcements = {
    onDragStart: ({ active }: DragStartEvent) => `Взят: ${labelOf(String(active.id))}`,
    onDragOver: ({ active, over }: DragOverEvent) => {
      if (!over) return "";
      const itemId = String(active.id).slice(5);
      const gid = String(over.id).startsWith("group:") ? String(over.id).slice(6) : (groupOfItem(String(over.id).slice(5))?.id ?? "");
      const group = draft.find((g) => g.id === gid);
      if (!group) return "";
      const idx = group.items.findIndex((i) => i.id === itemId);
      const pos = idx >= 0 ? idx + 1 : group.items.length + 1;
      return `${labelOf(String(active.id))} перемещён в группу ${group.label}, позиция ${pos} из ${group.items.length + 1}`;
    },
    onDragEnd: ({ active, over }: DragEndEvent) => {
      if (!over) return "Отменено, элемент возвращён на место";
      const id = String(active.id);
      if (id.startsWith("item:")) {
        const itemId = id.slice(5);
        const gid = String(over.id).startsWith("group:") ? String(over.id).slice(6) : (groupOfItem(String(over.id).slice(5))?.id ?? "");
        const group = draft.find((g) => g.id === gid);
        const idx = group ? group.items.findIndex((i) => i.id === itemId) : -1;
        if (group && idx >= 0) return `${labelOf(id)} перемещён в группу ${group.label}, позиция ${idx + 1} из ${group.items.length}`;
        return `${labelOf(id)} перемещён в группу ${group?.label ?? ""}, позиция 1 из 1`;
      }
      return "";
    },
    onDragCancel: () => "Отменено, элемент возвращён на место"
  };

  const commit = (next: readonly NavGroup[]): void => {
    setDraft(next.map((g) => ({ ...g, items: [...g.items] })));
    update(navLayoutFromGroups(next));
  };

  const findGroupOf = (itemId: string): NavGroup | undefined => draft.find((g) => g.items.some((i) => i.id === itemId));

  const onDragOver = ({ active, over }: DragOverEvent): void => {
    if (!over) {
      setOverGroupId(null);
      setOverItemId(null);
      return;
    }
    const overId = String(over.id);
    setOverGroupId(overId.startsWith("group:") ? overId.slice(6) : (findGroupOf(overId.slice(5))?.id ?? null));
    setOverItemId(overId.startsWith("item:") ? overId.slice(5) : null);
    if (!String(active.id).startsWith("item:")) return; // группы между контейнерами не переносятся
    const itemId = String(active.id).slice(5);
    const from = findGroupOf(itemId);
    if (!from) return;
    const toGroupId = overId.startsWith("group:") ? overId.slice(6) : (findGroupOf(overId.slice(5))?.id ?? null);
    if (!toGroupId || toGroupId === from.id) return;
    const item = from.items.find((i) => i.id === itemId);
    if (!item) return;
    setDraft((prev) =>
      prev.map((g) => {
        if (g.id === from.id) return { ...g, items: g.items.filter((i) => i.id !== itemId) };
        if (g.id === toGroupId) {
          const overItemId = overId.startsWith("item:") ? overId.slice(5) : null;
          const idx = overItemId ? g.items.findIndex((i) => i.id === overItemId) : -1;
          const items = [...g.items];
          if (idx >= 0) items.splice(idx, 0, item);
          else items.push(item);
          return { ...g, items };
        }
        return g;
      })
    );
  };

  const onDragEnd = ({ active, over }: DragEndEvent): void => {
    setOverGroupId(null);
    setOverItemId(null);
    setActiveId(null);
    if (!over) {
      setDraft(groups.map((g) => ({ ...g, items: [...g.items] }))); // отмена: вернуться к сохранённой раскладке
      requestAnimationFrame(() => handleRefs.current.get(String(active.id))?.focus());
      return;
    }
    const activeId = String(active.id);
    const overId = String(over.id);
    let next = draft;
    if (activeId.startsWith("item:")) {
      const itemId = activeId.slice(5);
      next = draft.map((g) => {
        if (!g.items.some((i) => i.id === itemId)) return g;
        if (!overId.startsWith("item:")) return g; // перенос между группами уже сделан onDragOver
        const oldIdx = g.items.findIndex((i) => i.id === itemId);
        const newIdx = g.items.findIndex((i) => i.id === overId.slice(5));
        if (oldIdx < 0 || newIdx < 0 || oldIdx === newIdx) return g;
        return { ...g, items: arrayMove([...g.items], oldIdx, newIdx) };
      });
    } else if (overId.startsWith("group:")) {
      const oldIdx = draft.findIndex((g) => `group:${g.id}` === activeId);
      const newIdx = draft.findIndex((g) => `group:${g.id}` === overId);
      if (oldIdx >= 0 && newIdx >= 0 && oldIdx !== newIdx) next = arrayMove(draft, oldIdx, newIdx);
    }
    commit(next);
    // после перемещения фокус остаётся на ручке перемещённого элемента
    requestAnimationFrame(() => handleRefs.current.get(activeId)?.focus());
  };

  const startRename = (kind: "group" | "item", id: string, current: string): void => setRenaming({ kind, id, value: current });

  const commitRename = (): void => {
    if (!renaming) return;
    const label = renaming.value.trim();
    const next = draft.map((g) => {
      if (renaming.kind === "group" && g.id === renaming.id) return { ...g, label: label || g.label };
      if (renaming.kind === "item") return { ...g, items: g.items.map((i) => (i.id === renaming.id ? { ...i, label: label || i.label } : i)) };
      return g;
    });
    setRenaming(null);
    if (next !== draft) commit(next);
  };

  const registerHandle = (id: string, el: HTMLButtonElement | null): void => {
    if (el) handleRefs.current.set(id, el);
    else handleRefs.current.delete(id);
  };

  const activeItem: NavItem | null = activeId?.startsWith("item:")
    ? (draft.flatMap((g) => g.items).find((i) => i.id === activeId.slice(5)) ?? null)
    : null;

  return (
    <nav aria-label="Редактирование меню" className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={({ active }: DragStartEvent) => setActiveId(String(active.id))}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setActiveId(null);
          setOverGroupId(null);
          setOverItemId(null);
          setDraft(groups.map((g) => ({ ...g, items: [...g.items] })));
        }}
        accessibility={{ announcements, screenReaderInstructions: { draggable: "Нажмите Пробел, чтобы взять элемент, стрелками переместите, Пробел для подтверждения, Escape для отмены" } }}
      >
        <SortableContext items={draft.map((g) => `group:${g.id}`)} strategy={verticalListSortingStrategy}>
          {draft.map((group) => (
            <SortableGroup
              key={group.id}
              group={group}
              collapsed={collapsed}
              renaming={renaming}
              inputRef={inputRef}
              overGroupId={overGroupId}
              dragging={activeId !== null}
              activeItemId={activeId?.startsWith("item:") ? activeId.slice(5) : null}
              overItemId={overItemId}
              registerHandle={registerHandle}
              onStartRename={startRename}
              onCommitRename={commitRename}
              onCancelRename={() => setRenaming(null)}
              onRenameValue={(value) => setRenaming((r) => (r ? { ...r, value } : r))}
            />
          ))}
        </SortableContext>
        <DragOverlay dropAnimation={reducedMotion ? null : undefined}>
          {activeItem ? (
            <div className="flex h-9 items-center gap-3 rounded-sm border border-primary bg-card px-3 text-[13.5px] text-foreground opacity-90">
              <GripVertical className="size-4 text-muted-foreground" aria-hidden />
              <span className="truncate">{activeItem.label}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </nav>
  );
}

/* ------------------------------------------------------------------ группа */

interface GroupProps {
  group: NavGroup;
  collapsed: boolean;
  renaming: RenameState | null;
  inputRef: React.RefObject<HTMLInputElement | null>;
  overGroupId: string | null;
  dragging: boolean;
  activeItemId: string | null;
  overItemId: string | null;
  registerHandle: (id: string, el: HTMLButtonElement | null) => void;
  onStartRename: (kind: "group" | "item", id: string, current: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onRenameValue: (value: string) => void;
}

function SortableGroup({ group, collapsed, renaming, inputRef, overGroupId, dragging, activeItemId, overItemId, registerHandle, onStartRename, onCommitRename, onCancelRename, onRenameValue }: GroupProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: `group:${group.id}`, data: { type: "group" } });
  const isRenaming = renaming?.kind === "group" && renaming.id === group.id;
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("nav-sortable mb-3 rounded-sm", dragging && overGroupId === group.id && "border border-primary bg-accent-soft", isDragging && "opacity-50")}
    >
      <div className={cn("flex items-center gap-1 px-3 pb-1.5 pt-2", collapsed && "sr-only")}>
        <Grip attributes={attributes} listeners={listeners} isDragging={isDragging} id={`group:${group.id}`} label={group.label} registerHandle={registerHandle} />
        {isRenaming ? (
          <RenameInput ref={inputRef} value={renaming.value} onChange={onRenameValue} onCommit={onCommitRename} onCancel={onCancelRename} ariaLabel="Название группы" />
        ) : (
          <>
            <span className="section-label min-w-0 flex-1 truncate !text-xs !font-normal" title={group.label} onDoubleClick={() => onStartRename("group", group.id, group.label)}>
              {group.label}
            </span>
            <button
              type="button"
              aria-label={`Переименовать: ${group.label}`}
              onClick={() => onStartRename("group", group.id, group.label)}
              className="transition-ui inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Pencil className="size-3.5" aria-hidden />
            </button>
          </>
        )}
      </div>
      <SortableContext items={group.items.map((i) => `item:${i.id}`)} strategy={verticalListSortingStrategy}>
        <ul className="space-y-0.5">
          {group.items.map((item) => (
            <SortableItemRow
              key={item.id}
              item={item}
              groupId={group.id}
              collapsed={collapsed}
              renaming={renaming}
              inputRef={inputRef}
              isDropLine={!!activeItemId && activeItemId !== item.id && overItemId === item.id}
              registerHandle={registerHandle}
              onStartRename={onStartRename}
              onCommitRename={onCommitRename}
              onCancelRename={onCancelRename}
              onRenameValue={onRenameValue}
            />
          ))}
        </ul>
      </SortableContext>
    </div>
  );
}

/* ------------------------------------------------------------------ пункт */

interface ItemProps {
  item: NavItem;
  groupId: string;
  collapsed: boolean;
  renaming: RenameState | null;
  inputRef: React.RefObject<HTMLInputElement | null>;
  isDropLine: boolean;
  registerHandle: (id: string, el: HTMLButtonElement | null) => void;
  onStartRename: (kind: "group" | "item", id: string, current: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onRenameValue: (value: string) => void;
}

function SortableItemRow({ item, groupId, collapsed, renaming, inputRef, isDropLine, registerHandle, onStartRename, onCommitRename, onCancelRename, onRenameValue }: ItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: `item:${item.id}`, data: { type: "item", groupId } });
  const Icon = item.icon;
  const isRenaming = renaming?.kind === "item" && renaming.id === item.id;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "nav-sortable relative rounded-sm",
        isDragging && "opacity-50",
        // линия вставки: над элементом-приёмником во время перетаскивания пункта
        isDropLine && "before:absolute before:inset-x-0 before:-top-0.5 before:h-0.5 before:bg-primary"
      )}
    >
      <div className={cn("flex h-9 items-center gap-1 rounded-sm px-2 text-[13.5px] text-muted-foreground", collapsed && "justify-center px-0")}>
        <Grip attributes={attributes} listeners={listeners} isDragging={isDragging} id={`item:${item.id}`} label={item.label} registerHandle={registerHandle} />
        {isRenaming ? (
          <RenameInput ref={inputRef} value={renaming.value} onChange={onRenameValue} onCommit={onCommitRename} onCancel={onCancelRename} ariaLabel="Название пункта" />
        ) : (
          <>
            <Icon className="size-[18px] shrink-0" aria-hidden />
            <span className={cn("min-w-0 flex-1 truncate", collapsed && "sr-only")} title={item.label} onDoubleClick={() => onStartRename("item", item.id, item.label)}>
              {item.label}
            </span>
            <button
              type="button"
              aria-label={`Переименовать: ${item.label}`}
              onClick={() => onStartRename("item", item.id, item.label)}
              className={cn("transition-ui inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground", collapsed && "sr-only")}
            >
              <Pencil className="size-3.5" aria-hidden />
            </button>
          </>
        )}
      </div>
    </li>
  );
}

function RenameInput({ ref, value, onChange, onCommit, onCancel, ariaLabel }: {
  ref: React.RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  ariaLabel: string;
}) {
  return (
    <input
      ref={ref}
      value={value}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onCommit}
      onKeyDown={(e) => {
        if (e.key === "Enter") onCommit();
        if (e.key === "Escape") onCancel();
      }}
      className="min-w-0 flex-1 rounded-sm border border-primary bg-card px-2 py-0.5 text-[13px] text-foreground focus:outline-none"
    />
  );
}

/* ------------------------------------------------------------------ кнопки внизу сайдбара */

/** Кнопки редактирования меню: «Настроить меню» → «Готово» и «Сбросить» (с подтверждением). */
export function NavEditControls({ collapsed = false }: { collapsed?: boolean }) {
  const navEditing = useUi((s) => s.navEditing);
  const setNavEditing = useUi((s) => s.setNavEditing);
  const { flush, reset, syncError } = useNavLayout();
  const [confirm, setConfirm] = useState(false);

  if (collapsed) return null;

  if (!navEditing) {
    return (
      <div className="border-t border-border px-3 py-2">
        <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => setNavEditing(true)}>
          <SlidersHorizontal aria-hidden />
          Настроить меню
        </Button>
      </div>
    );
  }

  return (
    <div className="border-t border-border px-3 py-2">
      {syncError ? <p className="mb-2 text-xs text-muted-foreground">Не удалось сохранить на сервере, раскладка сохранена на этом устройстве</p> : null}
      <div className="flex gap-2">
        <Button
          variant="default"
          size="sm"
          className="flex-1"
          onClick={() => {
            flush();
            setNavEditing(false);
          }}
        >
          Готово
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirm(true)}>
          Сбросить
        </Button>
      </div>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogTitle>Вернуть меню по умолчанию?</DialogTitle>
          <DialogDescription>Порядок групп и пунктов и их названия будут сброшены на этом устройстве и на сервере.</DialogDescription>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
              Отмена
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                setConfirm(false);
                void reset();
              }}
            >
              Сбросить
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
