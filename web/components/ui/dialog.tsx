"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;

export const DialogOverlay = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>>(function DialogOverlay({ className, ...props }, ref) {
  return <DialogPrimitive.Overlay ref={ref} className={cn("fixed inset-0 z-[var(--z-dialog)] bg-scrim", className)} {...props} />;
});

/**
 * Единый flex-каркас модального окна (G7, G8, M5 — «Тёплой редакция»):
 *  — окно центрируется, никогда не выше экрана: max-height calc(100dvh − 32px) на мобильных
 *    и − 48px на десктопе; ширина calc(100vw − 32px) с max-w по размеру модалки;
 *  — display:flex; flex-direction:column; overflow:hidden — шапка и футер зафиксированы,
 *    скроллится только тело (DialogBody), кнопки сохранения не уходят за экран;
 *  — box-shadow и рамка допускаются ТОЛЬКО у [role="dialog"] (G7/G8);
 *  — размер «по контенту» задаётся классом вызывающего (max-w-sm/md/lg/2xl/3xl).
 */
export const DialogContent = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { showClose?: boolean }>(
  function DialogContent({ className, children, showClose = true, onOpenAutoFocus, onCloseAutoFocus, ...props }, ref) {
    const restoreFocusRef = React.useRef<HTMLElement | null>(null);
    return (
      <DialogPrimitive.Portal>
        <DialogOverlay />
        <DialogPrimitive.Content
          ref={ref}
          // Radix 1.3.1 выставляет role="dialog", но не объявляет окно модальным для
          // accessibility API: проп Root modal управляет только фокус-ловушкой и блокировкой
          // фона (FocusScope trapped + DismissableLayer pointer-events + RemoveScroll),
          // а aria-modal на содержимом не ставит. Все модалки приложения — модальные
          // (modal={false} в проекте не используется; фон недоступен: ловушка Tab,
          // клик-блокировка подложки, aria-hidden+inert корня), поэтому обёртка честно
          // объявляет aria-modal="true". Немодальное окно сможет переопределить атрибут
          // через собственный проп — он попадает в {...props} ниже и перекрывает дефолт.
          aria-modal="true"
          className={cn(
            "fixed left-1/2 top-1/2 z-[var(--z-dialog)] flex max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-card border border-border bg-popover text-foreground shadow-pop sm:max-h-[calc(100dvh-48px)]",
            className
          )}
          onOpenAutoFocus={(event) => {
            restoreFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            onOpenAutoFocus?.(event);
          }}
          onCloseAutoFocus={(event) => {
            onCloseAutoFocus?.(event);
            if (!event.defaultPrevented && restoreFocusRef.current?.isConnected) {
              event.preventDefault();
              restoreFocusRef.current.focus();
            }
          }}
          {...props}
        >
          {children}
          {showClose ? (
            <DialogPrimitive.Close
              className="transition-ui absolute right-2 top-2 z-10 inline-flex size-11 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Закрыть"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    );
  }
);

/**
 * Каркас модалки (использовать строго в этой структуре):
 *   <DialogContent><DialogHeader …/><DialogBody>…</DialogBody><DialogFooter>…</DialogFooter></DialogContent>
 * На ширине < 640px внутренние отступы уменьшаются (16px вместо 24px).
 */

/** Шапка модалки: shrink-0; поле справа — под кнопкой закрытия 40×40. */
export function DialogHeader({ title, description, className, children }: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn("shrink-0 px-4 pb-3 pr-16 pt-4 sm:px-6 sm:pt-5", className)}>
      {title ? <DialogTitle className="font-heading text-[22px] font-medium leading-tight">{title}</DialogTitle> : null}
      {description ? <DialogDescription className="mt-1 text-[13px] leading-snug text-muted-foreground">{description}</DialogDescription> : null}
      {children}
    </div>
  );
}

/** Тело формы: единственная скроллящаяся область (overscroll-behavior: contain — не протягивает фон). */
export const DialogBody = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<"div">>(function DialogBody({ className, ...props }, ref) {
  return <div ref={ref} className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-2 sm:px-6", className)} {...props} />;
});

/** Футер с кнопками: shrink-0, всегда виден; кнопки в одну строку без переноса. */
export const DialogFooter = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<"div">>(function DialogFooter({ className, ...props }, ref) {
  return <div ref={ref} className={cn("flex shrink-0 flex-wrap items-center justify-end gap-3 px-4 pb-4 pt-3 sm:px-6 sm:pb-5", className)} {...props} />;
});

/** Нейтральная кнопка «Отмена» для футера модалки (закрывает диалог). */
export function DialogCancel({ children = "Отмена" }: { children?: React.ReactNode }) {
  return (
    <DialogPrimitive.Close asChild>
      <Button type="button" variant="secondary" className="whitespace-nowrap">
        {children}
      </Button>
    </DialogPrimitive.Close>
  );
}
