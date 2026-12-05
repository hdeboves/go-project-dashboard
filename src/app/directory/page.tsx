import type { Metadata } from "next";
import { Suspense } from "react";
import { DirectoryWorkspace } from "@/components/directory/DirectoryWorkspace";

export const metadata: Metadata = {
  title: "Annuaire & URSSAF",
};

export default function DirectoryPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[var(--go-muted)]">Chargement de l&apos;annuaire...</div>}>
      <DirectoryWorkspace />
    </Suspense>
  );
}
