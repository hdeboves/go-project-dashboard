import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");

describe("M5 Redesign: Retroplanning, Calendar, Weeklys & Reporting", () => {
  it("/api/calendar/global queries both SCHEDULED and ACTIVE calendar events", () => {
    const src = fs.readFileSync(
      path.join(ROOT, "src/app/api/calendar/global/route.ts"),
      "utf8"
    );
    expect(src).toContain('status: { in: ["SCHEDULED", "ACTIVE"] }');
    expect(src).not.toContain('status: "ACTIVE"');
  });

  it("Retroplanning components use useShell(), Sheet 02.1 & Verrou [EXT] chips, Indigo CTAs, and >= 11px typography", () => {
    const retroSrc = fs.readFileSync(
      path.join(ROOT, "src/components/retroplanning/RetroplanningWorkspace.tsx"),
      "utf8"
    );
    expect(retroSrc).toContain("useShell");
    expect(retroSrc).not.toContain('fetch("/api/shell/status"');
    expect(retroSrc).toContain("WorkspaceSmartChip");
    expect(retroSrc).toContain("Sheet 02.1");
    expect(retroSrc).toContain("Verrou [EXT] 02.1");
    expect(retroSrc).not.toContain("text-[10px]");

    const ganttSrc = fs.readFileSync(
      path.join(ROOT, "src/components/retroplanning/GanttBoard.tsx"),
      "utf8"
    );
    expect(ganttSrc).not.toContain("text-[9px]");
    expect(ganttSrc).not.toContain("text-[10px]");

    const snapSrc = fs.readFileSync(
      path.join(ROOT, "src/components/retroplanning/SnapshotComparator.tsx"),
      "utf8"
    );
    expect(snapSrc).not.toContain("bg-rose-600");
    expect(snapSrc).toContain("go-btn-primary");

    const veilleSrc = fs.readFileSync(
      path.join(ROOT, "src/components/retroplanning/VeilleProposalPanel.tsx"),
      "utf8"
    );
    expect(veilleSrc).not.toContain("bg-rose-600");
    expect(veilleSrc).toContain("go-btn-primary");
  });

  it("Calendar components use useShell(), WorkspaceSmartChip isolation badges, and >= 11px typography", () => {
    const calSrc = fs.readFileSync(
      path.join(ROOT, "src/components/calendar/CalendarWorkspace.tsx"),
      "utf8"
    );
    expect(calSrc).toContain("useShell");
    expect(calSrc).not.toContain('fetch("/api/shell/status"');
    expect(calSrc).toContain("WorkspaceSmartChip");
    expect(calSrc).toContain("Agenda secondaire projet");
    expect(calSrc).toContain("Agenda personnel (primary)");
    expect(calSrc).not.toContain("focus:border-rose-400");

    const rulesSrc = fs.readFileSync(
      path.join(ROOT, "src/components/calendar/CascadeRulesPanel.tsx"),
      "utf8"
    );
    expect(rulesSrc).not.toContain("text-[10px]");

    const timelineSrc = fs.readFileSync(
      path.join(ROOT, "src/components/calendar/CascadeTimeline.tsx"),
      "utf8"
    );
    expect(timelineSrc).not.toContain("text-[10px]");
  });

  it("Weeklys components use useShell(), Indigo CTAs, Slides/Gmail SmartChips, and >= 11px typography", () => {
    const weeklySrc = fs.readFileSync(
      path.join(ROOT, "src/components/weeklys/WeeklysWorkspace.tsx"),
      "utf8"
    );
    expect(weeklySrc).toContain("useShell");
    expect(weeklySrc).not.toContain('fetch("/api/shell/status"');
    expect(weeklySrc).toContain("WorkspaceSmartChip");
    expect(weeklySrc).toContain("Slides 03.2");
    expect(weeklySrc).toContain("Brouillons Gmail");
    expect(weeklySrc).toContain("fromMeetingId");
    expect(weeklySrc).not.toContain("bg-rose-600");
    expect(weeklySrc).not.toContain("border-rose-600");

    const visualSrc = fs.readFileSync(
      path.join(ROOT, "src/components/weeklys/VisualPicker.tsx"),
      "utf8"
    );
    expect(visualSrc).not.toContain("text-[10px]");

    const digestSrc = fs.readFileSync(
      path.join(ROOT, "src/components/weeklys/WeeklyDigestPreview.tsx"),
      "utf8"
    );
    expect(digestSrc).not.toContain("text-[10px]");
  });

  it("ReportingDashboard uses useShell(), Sheet/Slides SmartChips, Indigo primary CTAs, and >= 11px typography", () => {
    const repSrc = fs.readFileSync(
      path.join(ROOT, "src/components/reporting/ReportingDashboard.tsx"),
      "utf8"
    );
    expect(repSrc).toContain("useShell");
    expect(repSrc).not.toContain('fetch("/api/shell/status"');
    expect(repSrc).toContain("WorkspaceSmartChip");
    expect(repSrc).toContain("Sheet Bilan 06.2");
    expect(repSrc).toContain("Slides Client 06.3");
    expect(repSrc).not.toContain("bg-rose-600");
    expect(repSrc).not.toContain("text-[10px]");
  });
});
