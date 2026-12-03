import type { Metadata } from "next";
import { HelpView } from "@/components/system/help-view";

export const metadata: Metadata = { title: "Справка" };

/** Раздел «Справка» (блок 3.3: было «Помощь»): карточка поддержки и чат обучения с ответами по сценарию. */
export default function Page() {
  return <HelpView />;
}
