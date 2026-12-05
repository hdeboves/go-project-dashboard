import type { Metadata } from "next";
import { Suspense } from "react";
import { TalentsPipelineWorkspace } from "@/components/talents/TalentsPipelineWorkspace";

export const metadata: Metadata = {
  title: "Talents & Prod",
};

export default function TalentsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[var(--go-muted)]">Chargement de la pipeline...</div>}>
      <TalentsPipelineWorkspace />
    </Suspense>
  );
}
