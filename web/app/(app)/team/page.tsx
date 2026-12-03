import type { Metadata } from "next";
import { TeamView } from "@/components/team/team-view";

export const metadata: Metadata = { title: "Цепочки" };

/** Раздел «Цепочки» (блок 3.3: было «Команда»): шаблоны и визуализация цепочек AI-сотрудников. */
export default function Page() {
  return <TeamView />;
}
