"use client";

import { AlertTriangle, FileUp, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useCreateDocument } from "@/lib/api/hooks";
import { APPROVERS, TYPE_META, buildDocument, type DocType } from "@/lib/selectors/documents";
import type { Document } from "@/lib/schemas";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Модалка «Создать документ» (как openDocModal прототипа): тип (Счёт/Коммерческое предложение/Акт),
 * клиент (из лидов), согласующий. Сумма не запрашивается (демо) — документ уходит в очередь согласования.
 * Этап 26: необязательное вложение (файл ≤1 МБ — лимит attachmentSchema) — источник AI-саммари
 * и индексации полнотекстового поиска (имя файла и текст в индексе поиска).
 */
export function CreateDocumentDialog({
  open,
  onOpenChange,
  docs,
  clients,
  defaultClient,
  onCreated
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  docs: readonly Document[];
  clients: readonly string[];
  defaultClient?: string;
  onCreated: (doc: Document) => void;
}) {
  const create = useCreateDocument();
  const [type, setType] = useState<DocType>("invoice");
  const [client, setClient] = useState("");
  const [approver, setApprover] = useState<string>(APPROVERS[0]);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<{ name: string; size: number; mime: string | undefined; data: string } | null>(null);
  const [fileHint, setFileHint] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const options = clients.length ? clients : ["—"];

  // При открытии — дефолты прототипа (invoice, первый клиент, «Менеджер продаж»);
  // из CRM клиент подставляется по лида (openDocModal(client)).
  useEffect(() => {
    if (!open) return;
    setType("invoice");
    setApprover(APPROVERS[0]);
    setError(null);
    setClient(defaultClient && options.includes(defaultClient) ? defaultClient : options[0]);
    setFile(null);
    setFileHint(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultClient]);

  const close = (): void => onOpenChange(false);

  /** Чтение файла в base64 (≤1 МБ — лимит attachmentSchema; больше — честный отказ). */
  const pickFile = (f: File | null): void => {
    setFileHint(null);
    if (!f) return;
    if (f.size > 1_048_576) {
      setFileHint(`Файл «${f.name}» больше 1 МБ — вложение не прикреплено`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFile({ name: f.name, size: f.size, mime: f.type || undefined, data: String(reader.result).split(",")[1] ?? "" });
    };
    reader.onerror = () => setFileHint(`Файл «${f.name}» не прочитан`);
    reader.readAsDataURL(f);
  };

  const submit = (): void => {
    const doc = buildDocument({ type, client, approver }, docs);
    if (file) doc.attachment = file;
    create.mutate(doc, {
      onSuccess: (created) => {
        close();
        onCreated(created);
      },
      onError: (e) => setError(e.message)
    });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!create.isPending) onOpenChange(next); }}>
      <DialogContent>
        <DialogTitle className="pr-8 text-[15px] font-medium">Создать документ</DialogTitle>
        <DialogDescription className="sr-only">Тип документа, клиент и согласующий</DialogDescription>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="doc-type" className="text-[13px] font-medium text-muted-foreground">
              Тип документа
            </label>
            <select id="doc-type" value={type} onChange={(e) => setType(e.target.value as DocType)} className={FIELD} data-testid="docs-new-type">
              {(Object.keys(TYPE_META) as DocType[]).map((t) => (
                <option key={t} value={t}>
                  {TYPE_META[t].option}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="doc-client" className="text-[13px] font-medium text-muted-foreground">
              Клиент
            </label>
            <select id="doc-client" value={client} onChange={(e) => setClient(e.target.value)} className={FIELD} data-testid="docs-new-client">
              {options.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="doc-approver" className="text-[13px] font-medium text-muted-foreground">
              Согласующий
            </label>
            <select id="doc-approver" value={approver} onChange={(e) => setApprover(e.target.value)} className={FIELD} data-testid="docs-new-approver">
              {APPROVERS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="doc-file" className="text-[13px] font-medium text-muted-foreground">
              Вложение (необязательно, ≤1 МБ)
            </label>
            <div className="flex items-center gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-sm border border-input bg-card px-2.5 text-sm hover:bg-muted/40">
                <FileUp className="size-4" aria-hidden />
                {file ? "Заменить" : "Выбрать файл"}
                <input ref={fileInputRef} id="doc-file" type="file" className="sr-only" data-testid="docs-new-file" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
              </label>
              {file ? (
                <span className="inline-flex min-w-0 items-center gap-1 text-[12.5px]" data-testid="docs-new-file-name">
                  <span className="min-w-0 truncate">{file.name}</span>
                  <span className="text-muted-foreground">({Math.ceil(file.size / 1024)} КБ)</span>
                  <button
                    type="button"
                    aria-label="Убрать вложение"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    data-testid="docs-new-file-clear"
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </span>
              ) : (
                <span className="text-[12px] text-muted-foreground">текстовые файлы — источник AI-саммари</span>
              )}
            </div>
            {fileHint ? (
              <p role="alert" aria-live="polite" className="text-[12px] text-muted-foreground" data-testid="docs-new-file-hint">
                {fileHint}
              </p>
            ) : null}
          </div>
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Сумма не запрашивается (демо). Документ уйдёт в очередь согласования.
          </p>
          {error ? (
            <p role="alert" aria-live="polite" className="text-[13px] text-destructive" data-testid="docs-new-error">
              {error}
            </p>
          ) : null}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={close} disabled={create.isPending} data-testid="docs-new-cancel">
            Отмена
          </Button>
          <Button onClick={submit} disabled={create.isPending} data-testid="docs-new-save">
            Создать
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
