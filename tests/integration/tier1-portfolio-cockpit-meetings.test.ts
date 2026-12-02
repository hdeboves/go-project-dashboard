import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ValidationStatus } from "@/lib/drive/sync-policy";
import { getOrCreateKrispWebhookSecret } from "@/lib/krisp/krisp-service";
import {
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

import { GET as getAudit } from "@/app/api/admin/audit/route";
import { GET as getBackups, POST as postBackup } from "@/app/api/admin/backups/route";
import { GET as getBackupDownload } from "@/app/api/admin/backups/[backupId]/route";
import { POST as postKrispWebhook } from "@/app/api/integrations/krisp/webhook/route";
import { GET as getNotifications, PATCH as patchNotifications } from "@/app/api/notifications/route";
import { GET as getProjects, POST as postProject } from "@/app/api/projects/route";
import { PATCH as patchArchive } from "@/app/api/projects/[id]/archive/route";
import { GET as getDrive, POST as postDrive } from "@/app/api/projects/[id]/drive/route";
import { PATCH as patchDriveNode } from "@/app/api/projects/[id]/drive/nodes/[nodeId]/route";
import { POST as postSyncExt } from "@/app/api/projects/[id]/drive/sync-ext/route";
import { GET as getFiche, PATCH as patchFiche } from "@/app/api/projects/[id]/fiche/route";
import { GET as getMeetings, POST as postMeeting } from "@/app/api/projects/[id]/meetings/route";
import { POST as postCreateTasks } from "@/app/api/projects/[id]/meetings/[meetingId]/create-tasks/route";
import {
  DELETE as deleteMember,
  GET as getMembers,
  PATCH as patchMember,
  POST as postMember,
} from "@/app/api/projects/[id]/members/route";
import { POST as postTalent } from "@/app/api/projects/[id]/talents/route";
import { GET as getTeamWorkload } from "@/app/api/team/workload/route";
import { GET as getVendors } from "@/app/api/vendors/route";

describe("Tier 1 — Portfolio, Admin, Cockpit Fiche, Drive 61+8 & Krisp Meetings", () => {
  let harness: IntegrationHarness;

  beforeEach(() => {
    harness = setupIntegrationHarness();
  });

  afterEach(() => {
    harness.teardown();
  });

  it("supports full Portfolio lifecycle: creation with category/kickoffDate, clone with zeroed amounts, archive, and RBAC sharing", async () => {
    const admin = await harness.createUser({
      email: "admin@gamersorigin.com",
      name: "Admin GO",
      role: "ADMIN",
    });
    const pm = await harness.createUser({
      email: "pm@lintrus.fr",
      name: "Marie L'Intrus",
      role: "CHEF_DE_PROJET",
    });
    const colleague = await harness.createUser({
      email: "editor@gamersorigin.com",
      name: "Lucas Editor",
      role: "MEMBER",
    });

    harness.setSessionUser(pm);

    // 1. Create source project with kickoffDate + blank templates
    const createRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326201",
        client: "Caisse d'Épargne",
        nomJeu: "Fortnite Arena",
        category: "JEU",
        isSandbox: true,
        seedBlankTemplates: true,
        kickoffDate: "2027-01-11",
      })
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      project: { id: string; codeProjet: string };
      templatesSeeded: { budgetLinesCount: number; retroTasksCount: number };
    };
    expect(createdJson.templatesSeeded.budgetLinesCount).toBeGreaterThan(0);
    expect(createdJson.templatesSeeded.retroTasksCount).toBeGreaterThan(0);

    const projectId = createdJson.project.id;

    // Seeded tasks should have auto-scheduled dates
    const datedTasks = await harness.prisma.retroTask.findMany({
      where: { projectId },
    });
    expect(datedTasks.every((t) => t.startDate !== null && t.endDate !== null)).toBe(true);

    // 2. Share with colleague as VIEWER -> upgrade to EDITOR -> verify GET /members
    const shareRes = await postMember(
      jsonRequest(`http://localhost/api/projects/${projectId}/members`, "POST", {
        email: colleague.email,
        role: "VIEWER",
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(shareRes.status).toBe(201);

    harness.setSessionUser(colleague);
    const viewerFicheRes = await patchFiche(
      jsonRequest(`http://localhost/api/projects/${projectId}/fiche`, "PATCH", {
        clients: [{ id: "c1", name: "Test", role: "CLIENT_FINAL", websiteUrl: "" }],
        kpis: [],
        deliverables: [],
        notes: "",
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(viewerFicheRes.status).toBe(403);
    expect(((await viewerFicheRes.json()) as { code?: string }).code).toBe(
      "PROJECT_READ_ONLY"
    );

    harness.setSessionUser(pm);
    const upgradeRes = await patchMember(
      jsonRequest(`http://localhost/api/projects/${projectId}/members`, "PATCH", {
        userId: colleague.id,
        role: "EDITOR",
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(upgradeRes.status).toBe(200);

    const membersGetRes = await getMembers(
      jsonRequest(`http://localhost/api/projects/${projectId}/members`, "GET"),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(membersGetRes.status).toBe(200);

    // 3. Clone project A -> project B with zeroed amounts & A_FAIRE tasks
    const cloneRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326202",
        client: "Caisse d'Épargne",
        nomJeu: "Fortnite Season 2",
        cloneFromProjectId: projectId,
        isSandbox: true,
      })
    );
    expect(cloneRes.status).toBe(201);
    const clonedJson = (await cloneRes.json()) as {
      project: { id: string };
      templatesSeeded: { budgetLinesCount: number; retroTasksCount: number };
    };
    expect(clonedJson.templatesSeeded.budgetLinesCount).toBe(
      createdJson.templatesSeeded.budgetLinesCount
    );
    const clonedLines = await harness.prisma.budgetLine.findMany({
      where: { projectId: clonedJson.project.id },
    });
    expect(clonedLines.every((l) => l.saleTotalHt === 0 && l.postOpTotalHt === 0)).toBe(
      true
    );
    const clonedTasks = await harness.prisma.retroTask.findMany({
      where: { projectId: clonedJson.project.id },
    });
    expect(clonedTasks.every((t) => t.status === "A_FAIRE")).toBe(true);

    // 4. Remove member & Archive cloned project
    const delMemberRes = await deleteMember(
      jsonRequest(
        `http://localhost/api/projects/${projectId}/members?userId=${colleague.id}`,
        "DELETE"
      ),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(delMemberRes.status).toBe(200);

    const archRes = await patchArchive(
      jsonRequest(`http://localhost/api/projects/${clonedJson.project.id}/archive`, "PATCH", {
        archived: true,
      }),
      { params: Promise.resolve({ id: clonedJson.project.id }) }
    );
    expect(archRes.status).toBe(200);
    expect(
      ((await archRes.json()) as { project: { isArchived: boolean } }).project.isArchived
    ).toBe(true);

    // 5. Team workload, Vendors vault & Admin Backups/Audit
    const workloadRes = await getTeamWorkload();
    expect(workloadRes.status).toBe(200);
    const workloadJson = (await workloadRes.json()) as {
      workload: Array<{ user: { id: string }; ownedProjectsCount: number }>;
    };
    const pmWorkload = workloadJson.workload.find((w) => w.user.id === pm.id);
    expect(pmWorkload?.ownedProjectsCount).toBe(1); // cloned project is archived

    await harness.prisma.vendor.create({
      data: {
        name: "Studio Alpha",
        normalizedName: "studio alpha",
        vigilanceDriveFileId: "vig_file_1",
        vigilanceFilename: "Attestation_Alpha.pdf",
        vigilanceIssuedAt: new Date(),
        vigilanceExpiresAt: new Date(Date.now() + 90 * 86_400_000),
      },
    });
    const vendorsRes = await getVendors();
    expect(vendorsRes.status).toBe(200);
    const vendorsJson = (await vendorsRes.json()) as {
      vendors: Array<{ name: string; vigilanceStatus: string }>;
    };
    expect(vendorsJson.vendors[0]).toMatchObject({
      name: "Studio Alpha",
      vigilanceStatus: "VALID",
    });

    harness.setSessionUser(admin);
    const backupCreateRes = await postBackup();
    expect(backupCreateRes.status).toBe(201);
    const { backup } = (await backupCreateRes.json()) as {
      backup: { id: string; projectsCount: number };
    };
    expect(backup.projectsCount).toBe(2);

    const backupsListRes = await getBackups();
    expect(backupsListRes.status).toBe(200);

    const backupDownloadRes = await getBackupDownload(
      jsonRequest(`http://localhost/api/admin/backups/${backup.id}`, "GET"),
      { params: Promise.resolve({ backupId: backup.id }) }
    );
    expect(backupDownloadRes.status).toBe(200);
    const downloadedJson = JSON.parse(await backupDownloadRes.text()) as {
      schemaVersion: number;
    };
    expect(downloadedJson.schemaVersion).toBe(3);

    const auditRes = await getAudit();
    expect(auditRes.status).toBe(200);
    const { logs } = (await auditRes.json()) as { logs: Array<{ action: string }> };
    expect(logs.some((l) => l.action === "BACKUP_CREATED")).toBe(true);
    expect(logs.some((l) => l.action === "PROJECT_ARCHIVED")).toBe(true);

    // Portfolio GET summary
    const portfolioRes = await getProjects(
      jsonRequest("http://localhost/api/projects?scope=all", "GET")
    );
    expect(portfolioRes.status).toBe(200);
    const portfolioJson = (await portfolioRes.json()) as {
      portfolioSummary: { totalProjects: number; archivedCount: number };
    };
    expect(portfolioJson.portfolioSummary.totalProjects).toBe(1);
    expect(portfolioJson.portfolioSummary.archivedCount).toBe(1);
  });

  it("updates Cockpit Fiche Projet (PATCH /fiche) with deliverables validation & audit diff", async () => {
    const pm = await harness.createUser({
      email: "cockpit@gamersorigin.com",
      name: "Hugo Cockpit",
      role: "CHEF_DE_PROJET",
    });
    harness.setSessionUser(pm);

    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326203",
        client: "Red Bull",
        nomJeu: "Valorant",
        isSandbox: true,
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    const patchRes = await patchFiche(
      jsonRequest(`http://localhost/api/projects/${project.id}/fiche`, "PATCH", {
        clients: [
          {
            id: "cli_1",
            name: "Red Bull France",
            role: "CLIENT_FINAL",
            websiteUrl: "https://redbull.com",
          },
        ],
        kpis: [{ id: "k1", label: "Vues cumulées", target: "1M" }],
        deliverables: [
          {
            id: "d1",
            title: "Kit Social Media",
            category: "Créa",
            dueDate: "2027-02-01",
            validated: true,
          },
        ],
        risks: "Délai validation juridique",
        opportunities: "Extension tournoi",
        rex: "Bonne vélocité équipe.",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(patchRes.status).toBe(200);
    const patchJson = (await patchRes.json()) as {
      fiche: {
        deliverables: Array<{ validatedBy: string | null; validatedAt: string | null }>;
      };
      auditEntry: { action: string };
    };
    expect(patchJson.fiche.deliverables[0].validatedBy).toBe("Hugo Cockpit");
    expect(patchJson.fiche.deliverables[0].validatedAt).toBeTruthy();
    expect(patchJson.auditEntry.action).toBe("PROJECT_FICHE_UPDATED");

    const getRes = await getFiche(
      jsonRequest(`http://localhost/api/projects/${project.id}/fiche`, "GET"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as {
      fiche: { clients: Array<{ websiteUrl: string }> };
    };
    expect(getJson.fiche.clients[0].websiteUrl).toBe("https://redbull.com");
  });

  it("provisions Drive 61+8 tree, 4+4 talent subfolders, detects drift on refresh=1, and syncs VALIDE_CLIENT nodes to [EXT]", async () => {
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326204",
        client: "Drive Client",
        nomJeu: "Fortnite",
        isSandbox: true,
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    const provRes = await postDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(provRes.status).toBe(200);
    const provJson = (await provRes.json()) as {
      internalNodesCount: number;
      externalNodesCount: number;
    };
    expect(provJson.internalNodesCount).toBe(61);
    expect(provJson.externalNodesCount).toBe(8);

    // Provision talent -> 4 phases + 4 platforms
    const talentRes = await postTalent(
      jsonRequest(`http://localhost/api/projects/${project.id}/talents`, "POST", {
        talentName: "Kalut",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(talentRes.status).toBe(201);
    const talentJson = (await talentRes.json()) as {
      slug: string;
      createdNodes: unknown[];
    };
    expect(talentJson.slug).toBe("kalut");
    expect(talentJson.createdNodes.length).toBe(10);

    // Seed a syncable file in 004.4, validate client, sync to EXT.03.3, then modify on Drive to trigger drift
    const folder0044 = await harness.prisma.driveNode.findFirstOrThrow({
      where: { projectId: project.id, code: "004.4" },
    });
    const createdFile = await harness.google.drive.createFile({
      name: "Affiche_Finale.png",
      parentId: folder0044.driveFileId!,
      mimeType: "image/png",
      body: Buffer.from("v1"),
    });
    const node = await harness.prisma.driveNode.create({
      data: {
        projectId: project.id,
        code: "004.4.affiche",
        name: "Affiche_Finale.png",
        driveFileId: createdFile.id,
        parentNodeId: folder0044.id,
        isFolder: false,
        mimeType: "image/png",
        isExtEligible: true,
      },
    });

    await patchDriveNode(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/drive/nodes/${node.id}`,
        "PATCH",
        {
          validationStatus: ValidationStatus.VALIDE_CLIENT,
          allowPermanentExtSync: true,
        }
      ),
      { params: Promise.resolve({ id: project.id, nodeId: node.id }) }
    );

    const syncRes = await postSyncExt(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive/sync-ext`, "POST", {}),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(syncRes.status).toBe(200);
    expect(((await syncRes.json()) as { syncedCount: number }).syncedCount).toBe(1);

    // Simulate internal Drive edit newer than lastSyncedAt
    const stored = harness.google.drive.files.get(createdFile.id)!;
    stored.modifiedTime = new Date(Date.now() + 60_000).toISOString();

    const refreshRes = await getDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive?refresh=1`, "GET"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(refreshRes.status).toBe(200);
    const refreshJson = (await refreshRes.json()) as { driftCount: number };
    expect(refreshJson.driftCount).toBe(1);
  });

  it("ingests Krisp webhook & manual meetings, creates notifications, and converts actions to RetroTasks without duplicate conversion", async () => {
    const pm = await harness.createUser({
      email: "krisp-pm@gamersorigin.com",
      name: "Samira",
      role: "CHEF_DE_PROJET",
    });
    harness.setSessionUser(pm);

    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326205",
        client: "Krisp Client",
        nomJeu: "Rocket League",
        isSandbox: true,
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    // 1. Krisp webhook ingestion
    const secret = await getOrCreateKrispWebhookSecret(harness.prisma);
    const webhookRes = await postKrispWebhook(
      jsonRequest(
        "http://localhost/api/integrations/krisp/webhook",
        "POST",
        {
          id: "krisp_ext_1",
          projectCode: "326205",
          title: "Comité Production S1",
          summary: "Validation du tournage et des assets social media.",
          keyDecisions: ["Tournage fixé le 15"],
          actionItems: [
            { text: "Envoyer le brief talent", owner: "Samira", dueDate: "2027-02-01" },
            { text: "Valider devis son", owner: "Hugo", dueDate: "2027-02-02" },
          ],
        },
        { "x-krisp-secret": secret }
      )
    );
    expect(webhookRes.status).toBe(201);
    const webhookJson = (await webhookRes.json()) as {
      meeting: { id: string; title: string };
    };

    // Notification should appear and be markable as read
    const notifRes = await getNotifications();
    expect(notifRes.status).toBe(200);
    const notifJson = (await notifRes.json()) as {
      unreadCount: number;
      notifications: Array<{ id: string }>;
    };
    expect(notifJson.unreadCount).toBeGreaterThanOrEqual(1);

    await patchNotifications(
      jsonRequest("http://localhost/api/notifications", "PATCH", {
        markAllRead: true,
      })
    );
    const notifAfter = (await (await getNotifications()).json()) as {
      unreadCount: number;
    };
    expect(notifAfter.unreadCount).toBe(0);

    // 2. Manual simulation meeting
    const simRes = await postMeeting(
      jsonRequest(`http://localhost/api/projects/${project.id}/meetings`, "POST", {
        simulate: true,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(simRes.status).toBe(201);

    // 3. Convert action index 0 to RetroTask and verify convertedActionIndexes persists
    const convRes = await postCreateTasks(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/meetings/${webhookJson.meeting.id}/create-tasks`,
        "POST",
        {
          items: [
            {
              index: 0,
              text: "Envoyer le brief talent",
              owner: "Samira",
              dueDate: "2027-02-01",
            },
          ],
        }
      ),
      {
        params: Promise.resolve({
          id: project.id,
          meetingId: webhookJson.meeting.id,
        }),
      }
    );
    expect(convRes.status).toBe(201);
    const convJson = (await convRes.json()) as {
      createdCount: number;
      tasks: Array<{ phase: string; tache: string }>;
      convertedActionIndexes: number[];
    };
    expect(convJson.createdCount).toBe(1);
    expect(convJson.tasks[0].phase).toBe("Suivi Réunions (Krisp)");
    expect(convJson.convertedActionIndexes).toEqual([0]);

    const meetingsListRes = await getMeetings(
      jsonRequest(`http://localhost/api/projects/${project.id}/meetings`, "GET"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(meetingsListRes.status).toBe(200);
    const meetingsJson = (await meetingsListRes.json()) as {
      meetings: Array<{ id: string; convertedActionIndexes: number[] }>;
    };
    expect(meetingsJson.meetings).toHaveLength(2);
    const targetMeeting = meetingsJson.meetings.find(
      (m) => m.id === webhookJson.meeting.id
    );
    expect(targetMeeting?.convertedActionIndexes).toEqual([0]);
  });
});
