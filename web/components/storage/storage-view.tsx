"use client";

import { BarChart3, Code, FileText, Globe } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { MaterialTestDialog } from "@/components/storage/material-test-dialog";
import { useCompanyProfile, useCourses, useKnowledgeSources, useSaveCompanyProfile } from "@/lib/api/hooks";
import { SOURCE_TYPE_LABEL, sourceStatusTone, sourceTypeOf, type SourceType } from "@/lib/selectors/storage";
import { cn } from "@/lib/utils";
import type { Course } from "@/lib/schemas";

const SOURCE_ICON: Record<SourceType, typeof FileText> = {
  pdf: FileText,
  docx: FileText,
  xlsx: BarChart3,
  web: Globe,
  api: Code
};

/**
 * Раздел «Хранилище и база знаний» (этап 3, группа 7) — поведение storage() прототипа:
 * описание компании (редактируется и сохраняется), таблица источников знаний с типами и
 * статусами. Этап 7 добавил «Сделать тест» — генерацию теста курса из тезисов материала
 * источника (material-test-dialog).
 * Волна 1 (Шаг 4): веб-поиск реализован — прежняя заглушка-тумблер заменена честной подсказкой:
 * тумблер «Искать в интернете» у сотрудника (вкладка «Знания»), провайдер — Настройки → API.
 */
export function StorageView() {
  const profileQ = useCompanyProfile();
  const sourcesQ = useKnowledgeSources();
  const coursesQ = useCourses();
  const save = useSaveCompanyProfile();
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [audience, setAudience] = useState("");
  const [feedback, setFeedback] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });
  /** Источник, для которого открыт «Сделать тест» (этап 7). */
  const [testSource, setTestSource] = useState<{ id: string; name: string } | null>(null);

  const onFeedback = (text: string, kind: "status" | "alert" = "status"): void => setFeedback({ text, kind });

  // Демо-профиль заполняет форму после загрузки; правки пользователя не перетираются повторной загрузкой
  useEffect(() => {
    if (profileQ.data && !name && !about && !audience) {
      setName(profileQ.data.name);
      setAbout(profileQ.data.about);
      setAudience(profileQ.data.audience);
    }
  }, [profileQ.data, name, about, audience]);

  const loading = profileQ.isPending || sourcesQ.isPending || coursesQ.isPending;
  const error = profileQ.isError ? profileQ.error : sourcesQ.isError ? sourcesQ.error : coursesQ.isError ? coursesQ.error : null;

  const saveProfile = (): void => {
    save.mutate(
      { name, about, audience },
      {
        onSuccess: () => onFeedback("Описание сохранено"),
        onError: (e) => onFeedback(e.message, "alert")
      }
    );
  };

  if (loading) {
    return (
      <div className="min-w-0 space-y-6" aria-busy="true" aria-label="Загрузка хранилища">
        <Header />
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="min-w-0 space-y-6">
        <Header />
        <ErrorState message={error.message} onRetry={() => { void profileQ.refetch(); void sourcesQ.refetch(); void coursesQ.refetch(); }} />
      </div>
    );
  }

  const sources = sourcesQ.data ?? [];

  return (
    <div className="min-w-0 space-y-6">
      <Header />

      {feedback.text ? (
        <p role={feedback.kind} aria-live="polite" className="text-[13px]" data-testid="storage-feedback">
          {feedback.text}
        </p>
      ) : null}

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <Card soft>
          <CardContent>
            <div className="section-label mb-3">Описание компании</div>
            <div className="space-y-3">
              <Field label="Название компании" value={name} onChange={setName} id="profile-name" testId="storage-name" />
              <Field label="Чем занимаетесь" value={about} onChange={setAbout} id="profile-about" rows={3} testId="storage-about" />
              <Field label="Аудитория и предложения" value={audience} onChange={setAudience} id="profile-audience" rows={2} testId="storage-audience" />
            </div>
            <Button variant="secondary" size="sm" className="mt-4" onClick={saveProfile} disabled={save.isPending} data-testid="storage-save">
              Сохранить описание
            </Button>
          </CardContent>
        </Card>

        <Card soft>
          <CardContent>
            <div className="section-label mb-3">Дополнительно</div>
            {/* Волна 1 (Шаг 4): веб-поиск реализован — тумблер у сотрудника (вкладка «Знания»),
                поисковый провайдер настраивается в Настройках → API. Раздел «Хранилища»
                показывает честную подсказку, куда идти, вместо прежней заглушки. */}
            <div className="flex items-start gap-2">
              <Globe className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <p className="text-[13px] text-muted-foreground" data-testid="storage-websearch-note">
                <span className="font-medium text-foreground">Искать в интернете</span> — включается у сотрудника на вкладке «Знания»; поисковый провайдер (Serper, Tavily или DuckDuckGo) настраивается в Настройках → API. Запрос перед поиском обезличивается, результаты — как внешний контент с обязательной ссылкой на источник.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <section className="min-w-0" aria-label="Источники знаний">
        <h2 className="section-label mb-2">Источники знаний</h2>
        <Card soft>
          <CardContent>
            <div tabIndex={0} role="region" aria-label="Источники знаний: горизонтальная таблица" className="min-w-0 overflow-x-auto">
              <p className="mb-2 text-xs text-muted-foreground sm:hidden">Прокрутите таблицу по горизонтали; название источника закреплено.</p>
              <table className="w-full min-w-[620px] text-left text-sm" data-testid="storage-table">
                <thead>
                  <tr className="border-b border-border text-[13px] text-muted-foreground">
                    <th className="sticky left-0 z-10 bg-card py-2 pr-3 font-medium">Источник</th>
                    <th className="py-2 pr-3 font-medium">Тип</th>
                    <th className="py-2 pr-3 font-medium">Статус</th>
                    <th className="py-2 text-right font-medium">Тест</th>
                  </tr>
                </thead>
                <tbody>
                  {sources.length === 0 ? (
                    <tr><td colSpan={4} className="py-6 text-center" data-testid="storage-sources-empty">
                      <div className="mx-auto max-w-sm space-y-2">
                        <p className="text-sm font-medium text-foreground">Источники знаний пока не подключены</p>
                        <p className="text-xs text-muted-foreground">Добавьте знания AI-сотруднику, чтобы он мог использовать материалы компании в ответах.</p>
                        <Button asChild variant="default" size="sm"><Link href="/agents">Перейти к AI-сотрудникам</Link></Button>
                      </div>
                    </td></tr>
                  ) : sources.map((s) => {
                    const st = sourceTypeOf(s.type);
                    const Icon = SOURCE_ICON[st];
                    const tone = sourceStatusTone(s.status);
                    return (
                      <tr key={s.id} className="border-b border-border last:border-b-0" data-testid="storage-row" data-source={s.id}>
                        <td className="py-2.5 pr-3">
                          <span className="inline-flex items-center gap-2">
                            <Icon className="size-3.5 text-muted-foreground" aria-hidden />
                            {s.name}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-[13px] text-muted-foreground">{SOURCE_TYPE_LABEL[st]}</td>
                        <td className="py-2.5 pr-3">
                          <Badge variant="outline" className="text-xs">
                            {tone === "status" ? <span className="size-1.5 rounded-full bg-status" aria-hidden /> : null}
                            {s.status}
                          </Badge>
                        </td>
                        <td className="py-2.5 text-right">
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Сделать тест из «${s.name}»`}
                            data-testid="storage-quiz-btn"
                            data-source={s.id}
                            onClick={() => setTestSource({ id: s.id, name: s.name })}
                          >
                            Сделать тест
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </section>

      <MaterialTestDialog
        key={testSource?.id ?? "closed"}
        open={testSource !== null}
        onOpenChange={(next) => { if (!next) setTestSource(null); }}
        source={testSource}
        courses={coursesQ.data ?? []}
        onCreated={(course: Course) => setFeedback({ text: `Тест создан: ${course.title}`, kind: "status" })}
      />
    </div>
  );
}

function Header() {
  return (
    <PageHeader title="База знаний" description="Описание компании и источники знаний" />
  );
}

function Field({ label, value, onChange, id, rows, testId }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  id: string;
  rows?: number;
  testId: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-muted-foreground">
        {label}
      </label>
      {rows ? (
        <textarea
          id={id}
          value={value}
          rows={rows}
          maxLength={2000}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-sm border border-input bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          data-testid={testId}
        />
      ) : (
        <input
          id={id}
          value={value}
          maxLength={300}
          onChange={(e) => onChange(e.target.value)}
          className={cn("h-9 w-full rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring")}
          data-testid={testId}
        />
      )}
    </div>
  );
}
