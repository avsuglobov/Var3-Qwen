"use client";

import { Download, FileText, Plus, Sparkles, Trash2 } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { CreateDocumentDialog } from "@/components/documents/create-document-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useDeleteDocument, useDocSummary, useDocuments, useLeads, useUpdateDocument } from "@/lib/api/hooks";
import { generateDocPdf, pdfFilename } from "@/lib/pdf/documents";
import { printDocument } from "@/lib/pdf/print";
import {
  DOC_FILTERS,
  DOC_TEMPLATES,
  STATUS_META,
  TYPE_META,
  filterDocs,
  type DocFilter
} from "@/lib/selectors/documents";
import { cn } from "@/lib/utils";
import type { Document } from "@/lib/schemas";

/**
 * Раздел «Документы и согласование» (этап 3, группа 5): шаблоны, очередь согласования,
 * создание/удаление документов, PDF и печать (поведение docs() прототипа). Цены не
 * выдумываются: у документов демо-сида суммы нет — в печатных формах «—» и пометка.
 */
export function DocumentsView() {
  const docsQ = useDocuments();
  const leadsQ = useLeads();
  const updateDoc = useUpdateDocument();
  const docSummary = useDocSummary();
  const [summaryBusyId, setSummaryBusyId] = useState<string | null>(null);
  const removeDoc = useDeleteDocument();

  const [filter, setFilter] = useState<DocFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [defaultClient, setDefaultClient] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });

  // R6, блок B: кнопка «Создать» сайдбара — /docs?create=document открывает «Создать документ».
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("create") === "document") setCreateOpen(true);
  }, []);

  const onFeedback = (text: string, kind: "status" | "alert" = "status"): void => setFeedback({ text, kind });
  const clearFeedback = (): void => setFeedback({ text: "", kind: "status" });

  const loading = docsQ.isPending || leadsQ.isPending;
  const error = docsQ.isError || leadsQ.isError ? docsQ.error ?? leadsQ.error : null;
  const docs = docsQ.data ?? [];
  const leads = leadsQ.data ?? [];
  const clients = leads.map((l) => l.name);
  const visible = filterDocs(docs, filter);

  const openCreate = (client?: string): void => {
    clearFeedback();
    setDefaultClient(client);
    setCreateOpen(true);
  };

  const onPdf = (doc: Document): void => {
    clearFeedback();
    void generateDocPdf(doc)
      .then((fname) => onFeedback("PDF сформирован: " + fname))
      .catch((e: Error) => onFeedback(e.message, "alert"));
  };

  const onPrint = (doc: Document): void => {
    clearFeedback();
    onFeedback("Открываю печать…");
    printDocument(doc, { onUnavailable: () => onFeedback("Печать недоступна в этом окружении", "alert") });
  };

  /** Этап 26: AI-саммари документа по вложению/реквизитам — честная пометка источника («демо-ответ»/модель). */
  const onSummary = (doc: Document): void => {
    setSummaryBusyId(doc.id);
    docSummary.mutate(doc.id, {
      onSuccess: (d) => onFeedback(d.ok ? `Саммари «${doc.number}» готово (${d.note})` : "Саммари не построено", d.ok ? "status" : "alert"),
      onError: (e) => onFeedback(e.message, "alert"),
      onSettled: () => setSummaryBusyId(null)
    });
  };

  const onApprove = (doc: Document): void => {
    clearFeedback();
    updateDoc.mutate(
      { id: doc.id, patch: { status: "approved" } },
      {
        onSuccess: () => onFeedback("Документ одобрен"),
        onError: (e) => onFeedback(e.message, "alert")
      }
    );
  };

  const onReject = (doc: Document): void => {
    clearFeedback();
    updateDoc.mutate(
      { id: doc.id, patch: { status: "rejected" } },
      {
        onSuccess: () => onFeedback("Документ отклонён"),
        onError: (e) => onFeedback(e.message, "alert")
      }
    );
  };

  const onDelete = (doc: Document): void => {
    clearFeedback();
    removeDoc.mutate(doc.id, {
      onSuccess: () => onFeedback("Документ удалён"),
      onError: (e) => onFeedback(e.message, "alert")
    });
  };

  if (loading) {
    return (
      <div className="min-w-0 space-y-6">
        <Header onCreate={() => undefined} />
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[1fr_1.6fr]" aria-busy="true" aria-label="Загрузка документов">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="min-w-0 space-y-6">
        <Header onCreate={() => undefined} />
        <ErrorState
          message={error.message}
          onRetry={() => { void docsQ.refetch(); void leadsQ.refetch(); }}
        />
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      <Header onCreate={() => openCreate()} />

      {feedback.text ? (
        <p role={feedback.kind} aria-live="polite" className="text-[13px]" data-testid="docs-feedback">
          {feedback.text}
        </p>
      ) : null}

      <section aria-label="Шаблоны документов">
        <div className="section-label mb-2">Шаблоны</div>
        <div className="flex flex-wrap gap-2" data-testid="docs-templates">
          {DOC_TEMPLATES.map((t) => (
            <Badge key={t.id} variant="outline">
              <FileText className="size-3.5" aria-hidden />
              {t.name}
            </Badge>
          ))}
        </div>
      </section>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[1fr_1.6fr]">
        <Card>
          <CardContent>
            <div className="section-label mb-3">Что ИИ делает сам</div>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">
                  <span className="size-1.5 rounded-full bg-status" aria-hidden />
                  Сам
                </Badge>
                <span className="text-xs text-muted-foreground">Формирует счёт по шаблону</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">
                  <span className="size-1.5 rounded-full bg-status" aria-hidden />
                  Сам
                </Badge>
                <span className="text-xs text-muted-foreground">Готовит КП по тарифам</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">
                  <span className="size-1.5 rounded-full bg-muted-foreground" aria-hidden />
                  Согласует
                </Badge>
                <span className="text-xs text-muted-foreground">Счёт свыше лимита</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
              <div className="section-label">Очередь согласования</div>
              <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-chip border border-border bg-card p-0.5" role="group" aria-label="Фильтр очереди">
                {DOC_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={filter === f.id}
                    onClick={() => { setFilter(f.id); clearFeedback(); }}
                    className={cn(
                      "inline-flex h-11 min-w-11 items-center rounded-chip px-2.5 text-xs font-medium sm:h-7 sm:min-w-0",
                      filter === f.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
                    )}
                    data-testid="docs-filter"
                    data-filter={f.id}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto" data-testid="docs-table-wrap">
              <p className="mb-2 text-xs text-muted-foreground sm:hidden">Прокрутите таблицу по горизонтали; номер документа закреплён.</p>
              <table className="w-full min-w-max border-collapse text-sm" data-testid="docs-table">
                <thead>
                  <tr className="border-b border-border text-left">
                    {["Документ", "Тип", "Клиент", "Согласующий", "Статус", "Действия"].map((h, i) => (
                      <th key={h + i} className={cn("section-label px-3 py-2 font-normal", i === 0 && "sticky left-0 z-10 bg-card")}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground" data-testid="docs-table-empty">
                        Пока пусто. Создайте документ кнопкой «Создать документ» или смените фильтр
                      </td>
                    </tr>
                  ) : (
                    visible.map((doc) => {
                      const meta = STATUS_META[doc.status];
                      return (
                        <Fragment key={doc.id}>
                        <tr className="border-b border-border last:border-b-0" data-testid="docs-row" data-doc={doc.id}>
                          <td className="sticky left-0 z-[1] bg-card font-data px-3 py-2.5">{doc.number}</td>
                          <td className="px-3 py-2.5">{TYPE_META[doc.type].label}</td>
                          <td className="px-3 py-2.5">{doc.client}</td>
                          <td className="px-3 py-2.5">{doc.approver}</td>
                          <td className="px-3 py-2.5">
                            <Badge variant="outline">
                              <span className={cn("size-1.5 rounded-full", meta.tone === "status" ? "bg-status" : meta.tone === "critical" ? "bg-critical" : "bg-muted-foreground")} aria-hidden />
                              {meta.label}
                            </Badge>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {doc.status === "pending" ? (
                                <>
                                  <Button variant="secondary" size="sm" onClick={() => onApprove(doc)} data-testid="docs-approve" data-doc={doc.id}>
                                    Одобрить
                                  </Button>
                                  <Button variant="destructive" size="sm" onClick={() => onReject(doc)} data-testid="docs-reject" data-doc={doc.id}>
                                    Отклонить
                                  </Button>
                                </>
                              ) : null}
                              <Button variant="secondary" size="sm" onClick={() => onPdf(doc)} title={"Скачать " + pdfFilename(doc)} data-testid="docs-pdf" data-doc={doc.id}>
                                <Download className="size-3.5" aria-hidden />
                                PDF
                              </Button>
                              <Button variant="secondary" size="sm" onClick={() => onPrint(doc)} data-testid="docs-print" data-doc={doc.id}>
                                <FileText className="size-3.5" aria-hidden />
                                Печать
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => onSummary(doc)}
                                disabled={summaryBusyId === doc.id}
                                title={doc.summary ? "Обновить AI-саммари" : "Сделать AI-саммари"}
                                data-testid="docs-summary"
                                data-doc={doc.id}
                              >
                                <Sparkles className="size-3.5" aria-hidden />
                                {summaryBusyId === doc.id ? "Саммари…" : "AI-саммари"}
                              </Button>
                              <Button variant="ghost" size="sm" className="min-w-11 sm:min-w-0" onClick={() => onDelete(doc)} aria-label={"Удалить " + doc.number} title="Удалить" data-testid="docs-delete" data-doc={doc.id}>
                                <Trash2 className="size-3.5" aria-hidden />
                              </Button>
                            </div>
                          </td>
                        </tr>
                        {doc.summary ? (
                          <tr key={doc.id + "-summary"} data-testid="docs-summary-row" data-doc={doc.id}>
                            <td colSpan={6} className="border-b border-border px-3 pb-3 pt-0 last:border-b-0">
                              <div className="rounded-sm border border-border bg-muted/30 px-3 py-2 text-[12.5px]">
                                <span className="mr-1.5 text-xs text-muted-foreground">AI-саммари{doc.summarySource === "scripted" ? " · демо-ответ" : doc.summarySource ? ` · ${doc.summarySource}` : ""}</span>
                                <span className="whitespace-pre-line">{doc.summary}</span>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      <CreateDocumentDialog
        open={createOpen}
        onOpenChange={(next) => { setCreateOpen(next); if (!next) setDefaultClient(undefined); }}
        docs={docs}
        clients={clients}
        defaultClient={defaultClient}
        onCreated={() => onFeedback("Документ создан")}
      />
    </div>
  );
}

/** Тулбар «Создать документ» (шапка раздела — на странице, правка приёмки п.2). */
function Header({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Button onClick={onCreate} data-testid="docs-create-btn">
        <Plus aria-hidden />
        Создать документ
      </Button>
    </div>
  );
}
