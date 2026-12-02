import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ValidationStatus } from "@/lib/drive/sync-policy";
import { isTaskAssignedToUser } from "@/lib/retroplanning/task-filter";
import {
  createFortniteXlsxBuffer,
  createMinimalPngBuffer,
  formDataRequest,
  jsonRequest,
  setupIntegrationHarness,
  type IntegrationHarness,
} from "./helpers/test-harness";

vi.mock("@/lib/prisma", async () => {
  const { getSharedInMemoryPrisma } = await import("./helpers/test-harness");
  return { prisma: getSharedInMemoryPrisma() };
});

vi.mock("next/headers", async () => {
  const { getTestCookieStore } = await import("./helpers/test-harness");
  return { cookies: async () => getTestCookieStore() };
});

import { GET as getGlobalCalendar } from "@/app/api/calendar/global/route";
import { POST as postProject } from "@/app/api/projects/route";
import {
  DELETE as deleteCalendarRule,
  GET as getCalendar,
  PATCH as patchCalendarRule,
  POST as postCalendar,
} from "@/app/api/projects/[id]/calendar/route";
import { POST as postSyncCascades } from "@/app/api/projects/[id]/calendar/sync-cascades/route";
import { POST as postDrive } from "@/app/api/projects/[id]/drive/route";
import { PATCH as patchDriveNode } from "@/app/api/projects/[id]/drive/nodes/[nodeId]/route";
import { POST as postConsolidate } from "@/app/api/projects/[id]/reporting/consolidate/route";
import { GET as getExportReportingXlsx } from "@/app/api/projects/[id]/reporting/export-xlsx/route";
import { POST as postFortnite } from "@/app/api/projects/[id]/reporting/fortnite/route";
import { POST as postGenerateSlides } from "@/app/api/projects/[id]/reporting/generate-slides/route";
import { POST as postInfluence } from "@/app/api/projects/[id]/reporting/influence/route";
import { PATCH as patchInfluence } from "@/app/api/projects/[id]/reporting/influence/[metricId]/route";
import { POST as postPublishExt } from "@/app/api/projects/[id]/reporting/publish-ext/route";
import { POST as postVerbatims } from "@/app/api/projects/[id]/reporting/verbatims/route";
import {
  DELETE as deleteRetro,
  GET as getRetro,
  PATCH as patchRetro,
  POST as postRetro,
} from "@/app/api/projects/[id]/retroplanning/route";
import { GET as getExportRetroXlsx } from "@/app/api/projects/[id]/retroplanning/export-xlsx/route";
import { POST as postApplyProposal } from "@/app/api/projects/[id]/retroplanning/proposals/[proposalId]/apply/route";
import { GET as getSnapshots, POST as postSnapshot } from "@/app/api/projects/[id]/retroplanning/snapshots/route";
import { POST as postVeille } from "@/app/api/projects/[id]/retroplanning/veille/route";
import { GET as getWeeklys, POST as postWeekly } from "@/app/api/projects/[id]/weeklys/route";

describe("Tier 1 — Retroplanning, Calendar, Weeklys & Reporting End-to-End", () => {
  let harness: IntegrationHarness;

  beforeEach(() => {
    harness = setupIntegrationHarness();
  });

  afterEach(() => {
    harness.teardown();
  });

  it("manages Retroplanning CRUD, ?mine=1 filter, SHIFT_DATES (weekends & excludeDone), Veille IA, Snapshots diff, and XLSX export", async () => {
    const pm = await harness.createUser({
      email: "retro-pm@gamersorigin.com",
      name: "Claire",
      role: "CHEF_DE_PROJET",
    });
    const dev = await harness.createUser({
      email: "retro-dev@gamersorigin.com",
      name: "Thomas",
      role: "MEMBER",
    });
    harness.setSessionUser(pm);

    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326301",
        client: "Retro Client",
        nomJeu: "Fortnite",
        isSandbox: true,
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };
    await postDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );

    // Create 3 tasks across 2 phases
    const t1Res = await postRetro(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning`, "POST", {
        phase: "Production",
        etape: "Map",
        tache: "Livrer build V1",
        owner: "Claire",
        ownerUserId: pm.id,
        status: "TERMINE",
        startDate: "2027-01-04",
        endDate: "2027-01-08",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(t1Res.status).toBe(201);
    const { task: task1 } = (await t1Res.json()) as { task: { id: string } };

    const t2Res = await postRetro(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning`, "POST", {
        phase: "Lancement",
        etape: "Activation",
        tache: "Lancement Map Fortnite",
        owner: "Thomas",
        ownerUserId: dev.id,
        status: "A_FAIRE",
        isMilestone: true,
        milestoneType: "LANCEMENT_MAP",
        startDate: "2027-01-11",
        endDate: "2027-01-15",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(t2Res.status).toBe(201);
    const { task: task2 } = (await t2Res.json()) as { task: { id: string } };

    // ?mine=1 task-filter parity against returned tasks
    const retroRes = await getRetro(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning?mine=1`, "GET"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(retroRes.status).toBe(200);
    const retroJson = (await retroRes.json()) as {
      tasks: Array<{ id: string; owner: string | null; ownerUserId: string | null }>;
    };
    const mineFiltered = retroJson.tasks.filter((t) =>
      isTaskAssignedToUser(t, { id: pm.id, name: pm.name, email: pm.email })
    );
    expect(mineFiltered.map((t) => t.id)).toEqual([task1.id]);

    // SHIFT_DATES with retroFromLaunchDate landing on Saturday (2027-02-06) + excludeDone: true
    // Task 1 (TERMINE) keeps 2027-01-04; Task 2 shifts to Friday 2027-02-05 (weekday shift from Saturday)
    const shiftRes = await postRetro(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning`, "POST", {
        action: "SHIFT_DATES",
        retroFromLaunchDate: "2027-02-06",
        excludeDone: true,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(shiftRes.status).toBe(200);

    const afterShift1 = await harness.prisma.retroTask.findUniqueOrThrow({
      where: { id: task1.id },
    });
    const afterShift2 = await harness.prisma.retroTask.findUniqueOrThrow({
      where: { id: task2.id },
    });
    expect(afterShift1.startDate?.toISOString().slice(0, 10)).toBe("2027-01-04");
    expect(afterShift2.startDate?.getUTCDay()).not.toBe(0);
    expect(afterShift2.startDate?.getUTCDay()).not.toBe(6);

    // Snapshot 1 -> update task2 -> Snapshot 2 -> Compare
    const snap1Res = await postSnapshot(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning/snapshots`, "POST", {
        snapshotDate: "2027-01-10",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(snap1Res.status).toBe(201);
    const { snapshot: snap1 } = (await snap1Res.json()) as { snapshot: { id: string } };

    // Veille IA: 1 valid proposal + 1 foreign CP quarantined
    harness.gemini.setNextVeilleOutput({
      proposals: [
        {
          retroTaskId: task2.id,
          taskTitle: "Lancement Map Fortnite",
          proposedStatus: "EN_COURS",
          proposedStartDate: "2027-02-08",
          proposedEndDate: "2027-02-12",
          deltaDays: 3,
          sourceType: "GMAIL",
          sourceRef: "em_valid",
          summary: "Client confirme ouverture le 12/02",
          detectedCodeProjet: "326301",
          confidence: 0.95,
        },
      ],
    });
    const veilleRes = await postVeille(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning/veille`, "POST", {
        emails: [
          {
            id: "em_valid",
            subject: "[326301] Confirmation lancement",
            snippet: "On vise le 12 février pour 326301",
            date: "2027-01-18",
          },
          {
            id: "em_foreign",
            subject: "[326018] Cristaline planning",
            snippet: "CP 326018 décalage",
            date: "2027-01-18",
          },
        ],
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(veilleRes.status).toBe(200);
    const veilleJson = (await veilleRes.json()) as {
      proposals: Array<{ id: string }>;
      blockedConflicts: Array<{ id: string }>;
    };
    expect(veilleJson.proposals).toHaveLength(1);
    expect(veilleJson.blockedConflicts).toHaveLength(1);

    // Apply proposal -> updates task2
    const applyRes = await postApplyProposal(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/retroplanning/proposals/${veilleJson.proposals[0].id}/apply`,
        "POST",
        { action: "APPLY" }
      ),
      {
        params: Promise.resolve({
          id: project.id,
          proposalId: veilleJson.proposals[0].id,
        }),
      }
    );
    expect(applyRes.status).toBe(200);
    const updatedTask2 = await harness.prisma.retroTask.findUniqueOrThrow({
      where: { id: task2.id },
    });
    expect(updatedTask2.status).toBe("EN_COURS");

    const snap2Res = await postSnapshot(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning/snapshots`, "POST", {
        snapshotDate: "2027-01-24",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { snapshot: snap2 } = (await snap2Res.json()) as { snapshot: { id: string } };

    const cmpRes = await getSnapshots(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/retroplanning/snapshots?fromId=${snap1.id}&toId=${snap2.id}`,
        "GET"
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(cmpRes.status).toBe(200);
    const cmpJson = (await cmpRes.json()) as {
      comparison?: { diffs: unknown[] };
    };
    expect(cmpJson.comparison?.diffs.length).toBeGreaterThanOrEqual(1);

    // PATCH & DELETE task + XLSX export
    await patchRetro(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning`, "PATCH", {
        id: task1.id,
        status: "TERMINE",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );

    const xlsxRes = await getExportRetroXlsx(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/retroplanning/export-xlsx`,
        "GET"
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers.get("content-type")).toContain("spreadsheetml");

    const delRes = await deleteRetro(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/retroplanning?taskId=${task1.id}`,
        "DELETE"
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(delRes.status).toBe(200);
  });

  it("provisions Secondary Calendar, manages J-X rules & cascades, and exposes global calendar feed", async () => {
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326302",
        client: "Agenda Client",
        nomJeu: "League",
        isSandbox: true,
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    const provRes = await postCalendar(
      jsonRequest(`http://localhost/api/projects/${project.id}/calendar`, "POST", {
        summary: "[326302] Agenda Projet",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(provRes.status).toBe(201);
    const { calendarId } = (await provRes.json()) as { calendarId: string };
    expect(calendarId).not.toBe("primary");

    const futureDate = new Date(Date.now() + 20 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const cascadeRes = await postSyncCascades(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/calendar/sync-cascades`,
        "POST",
        {
          milestoneType: "INFLUENCE",
          anchorDate: futureDate,
        }
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(cascadeRes.status).toBe(200);
    const cascadeJson = (await cascadeRes.json()) as {
      syncedCount: number;
      events: unknown[];
    };
    expect(cascadeJson.syncedCount).toBeGreaterThanOrEqual(3);

    // Upsert & delete custom rule
    const ruleRes = await patchCalendarRule(
      jsonRequest(`http://localhost/api/projects/${project.id}/calendar`, "PATCH", {
        action: "UPSERT_RULE",
        milestoneType: "INFLUENCE",
        offsetDays: -5,
        titleTemplate: "J-5 Check",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(ruleRes.status).toBe(200);
    const { rule } = (await ruleRes.json()) as { rule: { id: string } };

    const delRuleRes = await deleteCalendarRule(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/calendar?ruleId=${rule.id}`,
        "DELETE"
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(delRuleRes.status).toBe(200);

    const calStateRes = await getCalendar(
      jsonRequest(`http://localhost/api/projects/${project.id}/calendar`, "GET"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(calStateRes.status).toBe(200);

    const globalRes = await getGlobalCalendar();
    expect(globalRes.status).toBe(200);
    const globalJson = (await globalRes.json()) as {
      items: Array<{ kind: string }>;
    };
    expect(globalJson.items.some((i) => i.kind === "CALENDAR_REMINDER")).toBe(true);
  });

  it("generates Weeklys (03.2 Slides + <=3 visuals + Gmail Draft) and runs full 4-step Reporting pipeline", async () => {
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326303",
        client: "Reporting Client",
        nomJeu: "Fortnite",
        isSandbox: true,
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };
    await postDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );
    await harness.prisma.project.update({
      where: { id: project.id },
      data: { talentsJson: JSON.stringify(["Kalut", "Wig"]) },
    });

    // Seed 4 images in 004.4 -> Weekly should cap at 3
    const folder0044 = await harness.prisma.driveNode.findFirstOrThrow({
      where: { projectId: project.id, code: "004.4" },
    });
    for (let i = 1; i <= 4; i++) {
      const f = await harness.google.drive.createFile({
        name: `Visual_${i}.png`,
        parentId: folder0044.driveFileId!,
        mimeType: "image/png",
        body: Buffer.from(`img_${i}`),
      });
      await harness.prisma.driveNode.create({
        data: {
          projectId: project.id,
          code: `004.4.v${i}`,
          name: `Visual_${i}.png`,
          driveFileId: f.id,
          parentNodeId: folder0044.id,
          isFolder: false,
          mimeType: "image/png",
        },
      });
    }

    // Weekly generation
    const weeklyPreviewRes = await getWeeklys(
      jsonRequest(`http://localhost/api/projects/${project.id}/weeklys?preview=1`, "GET"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(weeklyPreviewRes.status).toBe(200);

    const weeklyPostRes = await postWeekly(
      jsonRequest(`http://localhost/api/projects/${project.id}/weeklys`, "POST", {
        recipientEmail: "client@reporting-client.com",
        nextStepsClient: ["Valider maquettes"],
        nextStepsGo: ["Consolider KPIs"],
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(weeklyPostRes.status).toBe(201);
    const weeklyPostJson = (await weeklyPostRes.json()) as {
      weekly: { visualsDriveIdsJson: string; gmailDraftId: string };
    };
    const visualIds = JSON.parse(weeklyPostJson.weekly.visualsDriveIdsJson) as string[];
    expect(visualIds.length).toBeGreaterThanOrEqual(1);
    expect(harness.google.slidesLog.replaceShapesWithDriveImageCalls.length).toBeLessThanOrEqual(3);
    expect(weeklyPostJson.weekly.gmailDraftId).toBeTruthy();

    // Reporting Step 1a: Fortnite XLSX
    const fnXlsx = await createFortniteXlsxBuffer([
      {
        date: "2027-01-10",
        uniquePlayers: 12500,
        sessions: 28000,
        avgPlaytimeSec: 540,
        retentionD1: 0.31,
        peakConcurrent: 920,
      },
      {
        date: "2027-01-11",
        uniquePlayers: 14000,
        sessions: 31000,
        avgPlaytimeSec: 600,
        retentionD1: 0.34,
        peakConcurrent: 1100,
      },
    ]);
    const fnFd = new FormData();
    fnFd.append(
      "file",
      new File([new Uint8Array(fnXlsx)], "326303_fortnite_creator.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
    );
    const fnRes = await postFortnite(
      formDataRequest(
        `http://localhost/api/projects/${project.id}/reporting/fortnite`,
        fnFd
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(fnRes.status).toBe(201);

    // Reporting Step 1b: Influence (1 verified, 1 unverified)
    const pngBuf = createMinimalPngBuffer();
    const inf1Fd = new FormData();
    inf1Fd.append("talentName", "Kalut");
    inf1Fd.append("platform", "TIKTOK");
    inf1Fd.append(
      "file",
      new File([new Uint8Array(pngBuf)], "kalut_tt.png", {
        type: "image/png",
      })
    );
    const inf1Res = await postInfluence(
      formDataRequest(
        `http://localhost/api/projects/${project.id}/reporting/influence`,
        inf1Fd
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(inf1Res.status).toBe(201);
    const { metric: inf1 } = (await inf1Res.json()) as {
      metric: { id: string; verifiedByHuman: boolean };
    };
    expect(inf1.verifiedByHuman).toBe(false);

    // Verify metric 1 by human
    const verifyRes = await patchInfluence(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/reporting/influence/${inf1.id}`,
        "PATCH",
        { views: 50000, likes: 4500, comments: 200, verifiedByHuman: true }
      ),
      { params: Promise.resolve({ id: project.id, metricId: inf1.id }) }
    );
    expect(verifyRes.status).toBe(200);

    // Add second unverified metric (must be excluded from consolidation)
    const inf2Fd = new FormData();
    inf2Fd.append("talentName", "Wig");
    inf2Fd.append("platform", "INSTAGRAM");
    inf2Fd.append(
      "file",
      new File([new Uint8Array(pngBuf)], "wig_ig.png", {
        type: "image/png",
      })
    );
    await postInfluence(
      formDataRequest(
        `http://localhost/api/projects/${project.id}/reporting/influence`,
        inf2Fd
      ),
      { params: Promise.resolve({ id: project.id }) }
    );

    // Reporting Step 1c: Verbatims (1 selectedForSlides: true, 1 false)
    await postVerbatims(
      jsonRequest(`http://localhost/api/projects/${project.id}/reporting/verbatims`, "POST", {
        authorHandle: "@fan1",
        platform: "TIKTOK",
        talentName: "Kalut",
        quote: "Incroyable cette map Fortnite !",
        likesCount: 340,
        selectedForSlides: true,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    await postVerbatims(
      jsonRequest(`http://localhost/api/projects/${project.id}/reporting/verbatims`, "POST", {
        authorHandle: "@fan2",
        platform: "TIKTOK",
        quote: "Non sélectionné pour les slides",
        selectedForSlides: false,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );

    // Reporting Step 2: Consolidate -> Sheet 006.2, excludes unverified Wig metric
    const consRes = await postConsolidate(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/reporting/consolidate`,
        "POST"
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(consRes.status).toBe(200);
    const consJson = (await consRes.json()) as {
      excludedUnverifiedCount: number;
      chartId: number;
      summary: { totals: { views: number } };
    };
    expect(consJson.excludedUnverifiedCount).toBe(1);
    expect(consJson.summary.totals.views).toBe(50000);

    // Reporting Step 3: Generate Slides -> 16:9 EMU, zero {{tokens}}
    const slidesRes = await postGenerateSlides(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/reporting/generate-slides`,
        "POST",
        { chartId: consJson.chartId }
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(slidesRes.status).toBe(201);
    const slidesJson = (await slidesRes.json()) as {
      nodeId: string;
      dimensionsEmu: { width: number; height: number };
    };
    expect(slidesJson.dimensionsEmu).toEqual({ width: 9144000, height: 5143500 });

    // Reporting Step 4: Publish EXT -> requires VALIDE_CLIENT on 006.3 then copies to EXT.04 with NOT_LINKED_IMAGE
    const blockedPubRes = await postPublishExt(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/reporting/publish-ext`,
        "POST",
        { confirmValidation: true }
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(blockedPubRes.status).toBe(403);
    expect(((await blockedPubRes.json()) as { code?: string }).code).toBe(
      "CLIENT_VALIDATION_REQUIRED"
    );

    await patchDriveNode(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/drive/nodes/${slidesJson.nodeId}`,
        "PATCH",
        {
          validationStatus: ValidationStatus.VALIDE_CLIENT,
          allowPermanentExtSync: true,
        }
      ),
      { params: Promise.resolve({ id: project.id, nodeId: slidesJson.nodeId }) }
    );

    const pubRes = await postPublishExt(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/reporting/publish-ext`,
        "POST",
        { confirmValidation: true }
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as {
      destinationFolderCode: string;
      chartsLinkingMode: string;
      detachedChartsCount: number;
    };
    expect(pubJson.destinationFolderCode).toBe("EXT.04");
    expect(pubJson.chartsLinkingMode).toBe("NOT_LINKED_IMAGE");
    expect(pubJson.detachedChartsCount).toBeGreaterThanOrEqual(1);

    // Reporting XLSX export
    const repXlsxRes = await getExportReportingXlsx(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/reporting/export-xlsx`,
        "GET"
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(repXlsxRes.status).toBe(200);
  });
});
