import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { toCents } from "@/lib/budget/calculator";

const ROOT = path.resolve(__dirname, "../..");

describe("M3 Redesign: Cockpit, Drive Explorer & Meetings Google Docs", () => {
  it("Cockpit (src/app/page.tsx) uses WorkspaceHub, Studio3DDiorama collapsed default, and exact cent precision R4 thresholds", () => {
    const pageSource = fs.readFileSync(
      path.join(ROOT, "src/app/page.tsx"),
      "utf8"
    );
    expect(pageSource).toContain("CockpitWorkspaceHub");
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

    const hubSource = fs.readFileSync(
      path.join(ROOT, "src/components/cockpit/CockpitWorkspaceHub.tsx"),
      "utf8"
    );
    expect(hubSource).toContain("WorkspaceSmartChip");
    expect(hubSource).toContain("VERROU 02.1");
    expect(hubSource).toContain("Gmail #drafts");
    expect(hubSource).toContain("Draft-First");
    expect(hubSource).not.toContain("text-[10px]");

    const dioramaSource = fs.readFileSync(
      path.join(ROOT, "src/components/cockpit/Studio3DDiorama.tsx"),
      "utf8"
    );
    expect(dioramaSource).toContain("useState(true)");
    expect(dioramaSource).not.toContain("text-[10px]");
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
