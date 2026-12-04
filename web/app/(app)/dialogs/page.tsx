import { Suspense } from "react";
import type { Metadata } from "next";
import { ConversationsView } from "@/components/dialogs/conversations-view";

export const metadata: Metadata = { title: "Диалоги" };

/** Раздел «Диалоги»: единый inbox — список чатов, переписка с режимами ИИ/менеджера, контекст клиента.
 *  R6, блок B: подпункты сайдбара ведут сюда с ?filter=need-human|unanswered — useSearchParams
 *  внутри ConversationsView требует Suspense-границу (страница prerenderится). */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <ConversationsView />
    </Suspense>
  );
}
