import { NextRequest, NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api-error";
import { assertProjectAccess, getCurrentUser } from "@/lib/auth/session";
import { AppHttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  ProjectFicheSchema,
  parseProjectFiche,
  summarizeFicheDiff,
} from "@/lib/projects/fiche";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const currentUser = await getCurrentUser(prisma);
    await assertProjectAccess(prisma, id, currentUser, "VIEW");

    const project = await prisma.project.findUnique({
      where: { id },
      select: {
        id: true,
        codeProjet: true,
        client: true,
        nomJeu: true,
        ficheJson: true,
      },
    });
    if (!project) {
      throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
    }

    const fiche = parseProjectFiche(project.ficheJson, {
      clientName: project.client,
    });
    return NextResponse.json({ fiche });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const currentUser = await getCurrentUser(prisma);
    await assertProjectAccess(prisma, id, currentUser, "EDIT");

    const project = await prisma.project.findUnique({
      where: { id },
      select: {
        id: true,
        codeProjet: true,
        client: true,
        nomJeu: true,
        ficheJson: true,
      },
    });
    if (!project) {
      throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
    }

    const rawBody = (await req.json()) as Record<string, unknown>;
    const prevFiche = parseProjectFiche(project.ficheJson, {
      clientName: project.client,
    });

    const requestedNomJeu =
      typeof rawBody?.nomJeu === "string" ? rawBody.nomJeu.trim() : undefined;
    const requestedClient =
      typeof rawBody?.client === "string" ? rawBody.client.trim() : undefined;

    if (requestedNomJeu !== undefined && requestedNomJeu.length === 0) {
      throw new AppHttpError(
        400,
        "INVALID_PROJECT_NAME",
        "Le nom du projet ne peut pas être vide."
      );
    }

    // Allow partial patches (e.g. stickyNotes-only or banner-only updates) without clobbering other fields
    const mergedInput =
      rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
        ? { ...prevFiche, ...rawBody }
        : rawBody;

    const parsed = ProjectFicheSchema.safeParse(mergedInput);
    if (!parsed.success) {
      throw new AppHttpError(
        400,
        "INVALID_FICHE_PAYLOAD",
        parsed.error.issues[0]?.message ?? "Données de fiche projet invalides."
      );
    }

    const actorLabel =
      currentUser?.name?.trim() || currentUser?.email?.trim() || "Équipe";
    const nowIso = new Date().toISOString();

    const cleanedClients = parsed.data.clients
      .map((c) => ({
        ...c,
        name: c.name.trim(),
        websiteUrl: c.websiteUrl.trim(),
      }))
      .filter((c) => c.name.length > 0);

    const cleanedKpis = parsed.data.kpis
      .map((k) => ({
        ...k,
        label: k.label.trim(),
        target: k.target.trim(),
      }))
      .filter((k) => k.label.length > 0);

    const cleanedDeliverables = parsed.data.deliverables
      .map((d) => {
        const old = prevFiche.deliverables.find((o) => o.id === d.id);
        const justValidated = d.validated && (!old || !old.validated);
        return {
          ...d,
          title: d.title.trim(),
          category: (d.category ?? "").trim(),
          dueDate: (d.dueDate ?? "").trim(),
          validatedBy: d.validated
            ? justValidated
              ? actorLabel
              : d.validatedBy ?? old?.validatedBy ?? actorLabel
            : null,
          validatedAt: d.validated
            ? justValidated
              ? nowIso
              : d.validatedAt ?? old?.validatedAt ?? nowIso
            : null,
        };
      })
      .filter((d) => d.title.length > 0);

    const nextFiche = {
      ...parsed.data,
      clients:
        cleanedClients.length > 0
          ? cleanedClients
          : [
              {
                id: "client-primary",
                name: project.client,
                role: "CLIENT_FINAL" as const,
                websiteUrl: "",
              },
            ],
      kpis: cleanedKpis,
      deliverables: cleanedDeliverables,
      stickyNotes: (parsed.data.stickyNotes ?? [])
        .map((n) => ({
          ...n,
          content: n.content.trim(),
          author: n.author?.trim() || actorLabel,
          updatedAt: n.updatedAt?.trim() || nowIso,
        }))
        .filter((n) => n.content.length > 0),
      updatedByName: actorLabel,
      updatedAtIso: nowIso,
    };

    const nextNomJeu =
      requestedNomJeu && requestedNomJeu.length > 0
        ? requestedNomJeu.slice(0, 160)
        : project.nomJeu;
    const nextClient =
      requestedClient && requestedClient.length > 0
        ? requestedClient.slice(0, 160)
        : cleanedClients[0]?.name || project.client;

    const baseSummary = summarizeFicheDiff(prevFiche, nextFiche);
    const nameChanged = nextNomJeu !== project.nomJeu;
    const summary = nameChanged
      ? `Projet renommé (« ${nextNomJeu} »)`
      : baseSummary;

    await prisma.project.update({
      where: { id },
      data: {
        nomJeu: nextNomJeu,
        client: nextClient,
        ficheJson: JSON.stringify(nextFiche),
      },
    });

    const auditEntry = await prisma.auditLog.create({
      data: {
        projectId: id,
        actor: actorLabel,
        action: "PROJECT_FICHE_UPDATED",
        targetType: "PROJECT_FICHE",
        targetId: id,
        detailsJson: JSON.stringify({
          summary,
          actorName: actorLabel,
        }),
      },
    });

    return NextResponse.json({
      ok: true,
      project: {
        id: project.id,
        nomJeu: nextNomJeu,
        client: nextClient,
      },
      fiche: nextFiche,
      summary,
      auditEntry: {
        id: auditEntry.id,
        actor: auditEntry.actor,
        action: auditEntry.action,
        detailsJson: auditEntry.detailsJson,
        createdAt: auditEntry.createdAt.toISOString(),
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
