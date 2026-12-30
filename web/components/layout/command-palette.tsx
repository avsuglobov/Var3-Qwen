"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { PanelLeft, SunMoon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useNavLayout } from "@/lib/hooks/use-nav-layout";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";

/** Результат серверного поиска (этап 26): /api/search. */
interface SearchHit {
  type: string;
  refId: string;
  title: string;
  snippet: string;
  section: string;
  typeLabel: string;
}

/** Поиск по подстроке (без «нечёткого» совпадения): название важнее описания, начало названия важнее середины. */
function rankItem(value: string, search: string, keywords?: string[]): number {
  const q = search.trim().toLowerCase();
  if (!q) return 1;
  const label = value.toLowerCase();
  if (label.startsWith(q)) return 3;
  if (label.includes(q)) return 2;
  return keywords?.some((k) => k.toLowerCase().includes(q)) ? 1 : 0;
}

/** Подсветка сниппета поиска: маркеры «[[…]]» → <mark> (экраш не рисуем — текст из индекса уже HTML-безопасный). */
function Highlighted({ text }: { text: string }) {
  const parts = text.split(/(\[\[[^\]]*\]\])/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("[[") && p.endsWith("]]") ? (
          <mark key={i} className="bg-transparent font-medium text-accent">
            {p.slice(2, -2)}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}

/** Командная палитра ⌘K / Ctrl+K: переход по разделам, быстрые действия и поиск по данным (этап 26). */
export function CommandPalette() {
  const { groups: navGroups } = useNavLayout();
  const open = useUi((s) => s.paletteOpen);
  const setOpen = useUi((s) => s.setPalette);
  const toggleSidebar = useUi((s) => s.toggleSidebar);
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Сброс поиска при закрытии — следующий вызов палитры начинается с чистого листа.
  useEffect(() => {
    if (!open) {
      setQuery("");
      setHits([]);
    }
  }, [open]);

  // Debounced серверный поиск (этап 26): запрос ≥2 символов → GET /api/search (гонки гасятся AbortController).
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}&limit=8`, { signal: controller.signal })
        .then((r) => r.json() as Promise<{ results: SearchHit[] }>)
        .then((d) => {
          setHits(Array.isArray(d.results) ? d.results : []);
          setSearching(false);
        })
        .catch((e) => {
          if ((e as Error).name === "AbortError") return;
          setHits([]);
          setSearching(false);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!open);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const run = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent showClose={false} className="top-[18%] w-[calc(100vw-24px)] max-w-[640px] translate-y-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">{ru.search.dialogTitle}</DialogTitle>
        <DialogDescription className="sr-only">{ru.search.placeholder}</DialogDescription>
        <Command filter={rankItem} shouldFilter={true}>
          <CommandInput
            placeholder={ru.search.placeholder}
            aria-label={ru.search.dialogTitle}
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            <CommandEmpty>{ru.search.empty}</CommandEmpty>
            {hits.length > 0 ? (
              <CommandGroup heading="Найдено в данных">
                {hits.map((h) => (
                  <CommandItem
                    key={`${h.type}:${h.refId}`}
                    value={h.title}
                    keywords={[h.typeLabel, h.snippet.replace(/\[\[|\]\]/g, ""), query.trim()]}
                    onSelect={() => run(() => router.push(h.section))}
                    data-testid={`search-result-${h.type}`}
                  >
                    <span className="inline-flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="min-w-0 truncate">
                        <span className="mr-1.5 text-xs text-muted-foreground">{h.typeLabel}</span>
                        {h.title}
                      </span>
                      <span className="min-w-0 truncate text-xs text-muted-foreground">
                        <Highlighted text={h.snippet} />
                      </span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {query.trim().length >= 2 && searching ? (
              <p className="px-3 py-1.5 text-[12px] text-muted-foreground" data-testid="search-status">
                Поиск…
              </p>
            ) : null}
            <CommandGroup heading={ru.search.groupSections}>
              {/* названия пунктов — из раскладки пользователя (раунд 3); по умолчанию — lib/nav */}
              {navGroups.flatMap((g) => g.items).map((item) => (
                <CommandItem key={item.id} value={item.label} keywords={[item.description]} onSelect={() => run(() => router.push(`/${item.id}`))}>
                  <item.icon aria-hidden />
                  <span>{item.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup heading={ru.search.groupActions}>
              <CommandItem value="Переключить тему" keywords={["светлая", "тёмная", "оформление"]} onSelect={() => run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))}>
                <SunMoon aria-hidden />
                <span>{ru.theme.toggle}</span>
              </CommandItem>
              <CommandItem value={collapsed ? ru.topbar.expand : ru.topbar.collapse} keywords={["сайдбар", "навигация"]} onSelect={() => run(toggleSidebar)}>
                <PanelLeft aria-hidden />
                <span>{collapsed ? ru.topbar.expand : ru.topbar.collapse}</span>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
