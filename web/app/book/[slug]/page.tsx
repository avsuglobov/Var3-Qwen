import type { Metadata } from "next";
import { BookingView } from "@/components/booking/booking-view";
import { resolveMappedTenantWorkspace, workspaceBySlug } from "@/lib/server/workspaces";

/**
 * Публичная страница онлайн-записи /book/<workspaceSlug> (Волна 2, Шаг 7): клиент выбирает
 * дату и свободный слот (окно 10:00–19:00, занятые события «Календаря» вычтены) и оставляет
 * имя и контакт; бронь создаёт событие в «Календаре» воркспейса и лид в CRM. Слаг
 * «default» не обслуживается как публичный Tenant Workspace.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Онлайн-запись на встречу"
};

type Props = { params: Promise<{ slug: string }> };

export default async function BookPage({ params }: Props) {
  const { slug } = await params;
  const workspace = await workspaceBySlug(slug);
  const mappedWorkspaceId = workspace ? await resolveMappedTenantWorkspace(workspace.id) : null;
  if (!workspace || slug === "default" || !mappedWorkspaceId) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background p-6">
        <div className="max-w-sm rounded-card border border-border bg-card p-4 text-sm text-muted-foreground" role="status">
          Страница онлайн-записи с таким адресом не найдена — проверьте ссылку у компании.
        </div>
      </main>
    );
  }
  return <BookingView slug={slug} workspaceName={workspace?.name ?? "Компания"} />;
}
