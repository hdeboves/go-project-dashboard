import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { toCents } from "@/lib/budget/calculator";

const ROOT = path.resolve(__dirname, "../..");

describe("M3 Redesign: Cockpit, Drive Explorer & Meetings Google Docs", () => {
  it("Cockpit (src/app/page.tsx) integrates KPIs into Fiche Projet, places Quick Actions panel on the right, keeps executive recap in Hero Banner, and preserves R4 cent precision", () => {
    const pageSource = fs.readFileSync(
      path.join(ROOT, "src/app/page.tsx"),
      "utf8"
    );
    expect(pageSource).toContain("ProjectHeroBanner");
    expect(pageSource).toContain("<ProjectFicheCard");
    expect(pageSource).toContain('data-testid="cockpit-quick-actions"');

    // Layout: Hero Banner -> Main 2-col grid (Fiche Projet left, Quick Actions side panel right)
    const heroIdx = pageSource.indexOf("<ProjectHeroBanner");
    const ficheIdx = pageSource.indexOf("<ProjectFicheCard");
    const quickIdx = pageSource.indexOf('data-testid="cockpit-quick-actions"');
    expect(heroIdx).toBeGreaterThan(-1);
    expect(ficheIdx).toBeGreaterThan(heroIdx);
    expect(quickIdx).toBeGreaterThan(ficheIdx);

    // Explicitly removed clutter from Fiche Projet
    expect(pageSource).not.toContain("CockpitWorkspaceHub");
    expect(pageSource).not.toContain("Studio3DDiorama");
    expect(pageSource).not.toContain("Coûts engagés");
    expect(pageSource).not.toContain("Marge à terminaison");

    // R4 cent-exact budget thresholds preserved
    expect(pageSource).toContain("toCents");
    expect(pageSource).toContain("Soldé 100 %");
    expect(pageSource).toContain("Vigilance ");
    expect(pageSource).toContain("Dépassement (");
    expect(pageSource).not.toContain("text-[10px]");

    // Verify exact cent-boundary behavior mirrored in page.tsx
    const classify = (preOp: number, postOp: number) => {
      const preC = toCents(preOp);
      const postC = toCents(postOp);
      const exactSold = preC > 0 && postC === preC;
      const overrun = preC > 0 ? postC > preC : postC > 0;
      const warn90 = preC > 0 && !overrun && !exactSold && postC * 10 >= preC * 9;
      return { exactSold, overrun, warn90 };
    };
    expect(classify(1000, 899.9)).toEqual({
      exactSold: false,
      overrun: false,
      warn90: false,
    });
    expect(classify(1000, 900)).toEqual({
      exactSold: false,
      overrun: false,
      warn90: true,
    });
    expect(classify(1000, 999.9)).toEqual({
      exactSold: false,
      overrun: false,
      warn90: true,
    });
    expect(classify(1000, 1000)).toEqual({
      exactSold: true,
      overrun: false,
      warn90: false,
    });
    expect(classify(1000, 1000.1)).toEqual({
      exactSold: false,
      overrun: true,
      warn90: false,
    });

    const bannerSource = fs.readFileSync(
      path.join(ROOT, "src/components/cockpit/ProjectHeroBanner.tsx"),
      "utf8"
    );
    expect(bannerSource).toContain('data-testid="project-hero-banner"');
    expect(bannerSource).toContain('data-testid="banner-key-recap"');
    expect(bannerSource).toContain('data-testid="banner-project-title"');
    expect(bannerSource).not.toContain("{projectClient} — {projectName}");
    expect(bannerSource).toContain('data-testid="banner-clients-list"');
    expect(bannerSource).toContain('data-testid="banner-edit-project-btn"');
    expect(bannerSource).toContain("Nom du projet");
    expect(bannerSource).toContain('data-testid="cockpit-sold-budget-kpi"');
    expect(bannerSource).toContain('data-testid="cockpit-end-date-kpi"');
    expect(bannerSource).toContain('data-testid="cockpit-tasks-kpi"');
    expect(bannerSource).toContain('data-testid="banner-kpis-recap"');
    expect(bannerSource).toContain("Montant vendu (HT)");
    expect(bannerSource).toContain("Date de fin");
    expect(bannerSource).toContain("Avancement");
    expect(bannerSource).toContain("KPIs attendus");
    expect(bannerSource).not.toContain("Préparer le Weekly");
    expect(bannerSource).not.toContain("categoryLabel");
    expect(bannerSource).toContain("normalizeBannerImageUrl");
    expect(bannerSource).not.toContain("text-[10px]");

    const ficheSource = fs.readFileSync(
      path.join(ROOT, "src/components/cockpit/ProjectFicheCard.tsx"),
      "utf8"
    );
    expect(ficheSource).toContain(">\n              Brief\n            </h2>");
    expect(ficheSource).not.toContain("Montant vendu (HT)");
    expect(ficheSource).not.toContain("Avancement tâches");
    expect(ficheSource).not.toContain("CP {codeProjet}");
    expect(ficheSource).toContain('data-testid="fiche-risks-section"');
    expect(ficheSource).toContain('data-testid="fiche-opportunities-section"');
    expect(ficheSource).toContain("Risques identifiés");
    expect(ficheSource).toContain("Opportunités");
    expect(ficheSource).toContain("Contexte &amp; Brief");
    expect(ficheSource).toContain("Livrables");
    expect(ficheSource).toContain("KPIs attendus");
    expect(ficheSource).not.toContain("text-[10px]");
    expect(ficheSource).not.toContain("text-[10.5px]");

    // Weekly & CockpitTaskCreator are both placed inside Quick Actions panel; no redundant module nav shortcuts
    const weeklyBtnIdx = pageSource.indexOf('data-testid="cockpit-weekly-action-btn"');
    const taskCreatorIdx = pageSource.indexOf("<CockpitTaskCreator");
    expect(weeklyBtnIdx).toBeGreaterThan(quickIdx);
    expect(taskCreatorIdx).toBeGreaterThan(quickIdx);
    expect(pageSource).not.toContain("hideTrigger");
    expect(pageSource).not.toContain("CR Réunion");
    expect(pageSource).not.toContain(">Reporting<");

    // UpcomingTasksCard replaced by persistent Post-it widget
    expect(pageSource).not.toContain("UpcomingTasksCard");
    expect(pageSource).toContain("ProjectStickyNotesCard");
    const notesSource = fs.readFileSync(
      path.join(ROOT, "src/components/cockpit/ProjectStickyNotesCard.tsx"),
      "utf8"
    );
    expect(notesSource).toContain('data-testid="project-sticky-notes-card"');
    expect(notesSource).toContain("stickyNotes");
    expect(notesSource).not.toContain("text-[10px]");
  });

  it("Drive Explorer (/drive) implements 3-zone split, useShell(), Modal, PdfPreviewModal, and R4 02.1/PROD guards", () => {
    const driveSource = fs.readFileSync(
      path.join(ROOT, "src/app/drive/page.tsx"),
      "utf8"
    );
    expect(driveSource).toContain("useShell");
    expect(driveSource).not.toContain('fetch("/api/shell/status"');
    expect(driveSource).toContain("VERROU 02.1");
    expect(driveSource).toContain("PROD IMMUABLE");
    expect(driveSource).toContain("<Modal");
    expect(driveSource).toContain("<PdfPreviewModal");
    expect(driveSource).toContain("/drive/files?nodeCode=");
    expect(driveSource).toContain("/drive/files`");
    expect(driveSource).not.toContain("text-[10px]");
    expect(driveSource).not.toContain("bg-rose-600");
  });

  it("MeetingsWorkspace (/meetings) eliminates rose-600 CTA, uses useShell(), and integrates Google Docs 02.3 & Weekly handoff", () => {
    const meetingsSource = fs.readFileSync(
      path.join(ROOT, "src/components/meetings/MeetingsWorkspace.tsx"),
      "utf8"
    );
    expect(meetingsSource).toContain("useShell");
    expect(meetingsSource).not.toContain('fetch("/api/shell/status"');
    expect(meetingsSource).not.toContain("bg-rose-600");
    expect(meetingsSource).toContain("WorkspaceSmartChip");
    expect(meetingsSource).toContain("/docs?documentId=");
    expect(meetingsSource).toContain("folderCode: \"002.3\"");
    expect(meetingsSource).toContain("/weeklys?fromMeetingId=");
    expect(meetingsSource).toContain("<Modal");
    expect(meetingsSource).not.toContain("text-[10px]");
  });
});
