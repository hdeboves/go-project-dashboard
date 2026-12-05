import type { PrismaClient } from "@prisma/client";
import type { GoogleWorkspacePort } from "@/lib/ports";
import {
  normalizeVendorKey,
  type VendorContactType,
} from "@/lib/vendors/vendor-service";

const SHEET_MIME = "application/vnd.google-apps.spreadsheet";
const FOLDER_MIME = "application/vnd.google-apps.folder";

export interface DriveVendorImportResult {
  createdCount: number;
  updatedCount: number;
  mediaKitsLinked: number;
  sourcesFound: string[];
  warnings: string[];
}

interface ParsedVendorRow {
  name: string;
  contactType: VendorContactType;
  specialty: string | null;
  agency: string | null;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  discord: string | null;
  rateRange: string | null;
  rating: number | null;
  pastProjects: string[];
  ownerName: string | null;
  notes: string | null;
  sourceSheet: string;
}

function cellStr(row: unknown[], index: number): string {
  if (index < 0 || index >= row.length) return "";
  const val = row[index];
  return val === null || val === undefined ? "" : String(val).trim();
}

function parseStarRating(raw: string): { rating: number | null; leftoverNote: string | null } {
  const stars = (raw.match(/⭐|★/g) ?? []).length;
  if (stars > 0) {
    const cleaned = raw.replace(/[⭐★\s]+/g, " ").trim();
    return {
      rating: Math.max(1, Math.min(5, stars)),
      leftoverNote: cleaned || null,
    };
  }
  const numMatch = raw.match(/\b([1-5])\s*\/\s*5\b/);
  if (numMatch) {
    return { rating: Number(numMatch[1]), leftoverNote: null };
  }
  return { rating: null, leftoverNote: raw.trim() || null };
}

function extractEmailAndPhone(raw: string): {
  email: string | null;
  phone: string | null;
} {
  const emailMatch = raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const email = emailMatch ? emailMatch[0].toLowerCase() : null;
  const withoutEmail = email ? raw.replace(emailMatch![0], "") : raw;
  const phoneMatch = withoutEmail.match(/(?:\+?\d[\d\s().-]{7,}\d)/);
  const phone = phoneMatch ? phoneMatch[0].replace(/\s+/g, " ").trim() : null;
  return { email, phone };
}

function splitList(raw: string): string[] {
  return raw
    .split(/[,;/\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

export function parsePrestasSheetRows(rows: unknown[][]): ParsedVendorRow[] {
  let headerIdx = -1;
  let colName = 0;
  let colPresta = 1;
  let colMail = 2;
  let colDiscord = 3;
  let colTel = 4;
  let colTarif = 5;
  let colProjects = 6;
  let colOwner = 7;

  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const norm = rows[i].map((c) => normalizeVendorKey(String(c ?? "")));
    const namePos = norm.findIndex((c) => c === "nom" || c === "prestataire");
    if (namePos >= 0) {
      headerIdx = i;
      colName = namePos;
      const pIdx = norm.findIndex((c) => c.includes("prestation") || c.includes("specialite"));
      if (pIdx >= 0) colPresta = pIdx;
      const mIdx = norm.findIndex((c) => c.includes("mail"));
      if (mIdx >= 0) colMail = mIdx;
      const dIdx = norm.findIndex((c) => c.includes("discord"));
      if (dIdx >= 0) colDiscord = dIdx;
      const tIdx = norm.findIndex((c) => c.includes("tel"));
      if (tIdx >= 0) colTel = tIdx;
      const rIdx = norm.findIndex((c) => c.includes("tarif") || c.includes("prix"));
      if (rIdx >= 0) colTarif = rIdx;
      const exIdx = norm.findIndex((c) => c.includes("projet"));
      if (exIdx >= 0) colProjects = exIdx;
      const oIdx = norm.findIndex((c) => c.includes("interlocuteur") || c.includes("referent"));
      if (oIdx >= 0) colOwner = oIdx;
      break;
    }
  }

  if (headerIdx < 0) return [];

  const out: ParsedVendorRow[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    const name = cellStr(row, colName);
    if (!name || normalizeVendorKey(name).length < 2) continue;
    const specialty = cellStr(row, colPresta) || null;
    const isUefn = /fortnite|uefn/i.test(`${name} ${specialty ?? ""}`);
    out.push({
      name,
      contactType: isUefn ? "UEFN" : "PRESTA",
      specialty,
      agency: null,
      contactPerson: null,
      email: cellStr(row, colMail) || null,
      phone: cellStr(row, colTel) || null,
      discord: cellStr(row, colDiscord) || null,
      rateRange: cellStr(row, colTarif) || null,
      rating: null,
      pastProjects: splitList(cellStr(row, colProjects)),
      ownerName: cellStr(row, colOwner) || null,
      notes: null,
      sourceSheet: "ANNUAIRE_PRESTAS",
    });
  }
  return out;
}

export function parseInfluenceSheetRows(rows: unknown[][]): ParsedVendorRow[] {
  let headerIdx = -1;
  let colTalent = 1;
  let colAgency = 2;
  let colContact = 3;
  let colMailTel = 4;
  let colNote = 5;

  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const norm = rows[i].map((c) => normalizeVendorKey(String(c ?? "")));
    const tPos = norm.findIndex((c) => c === "talent" || c === "influenceur");
    if (tPos >= 0) {
      headerIdx = i;
      colTalent = tPos;
      const aPos = norm.findIndex((c) => c.includes("agence"));
      if (aPos >= 0) colAgency = aPos;
      const cPos = norm.findIndex((c) => c === "contact");
      if (cPos >= 0) colContact = cPos;
      const mtPos = norm.findIndex((c) => c.includes("mail") || c.includes("tel"));
      if (mtPos >= 0) colMailTel = mtPos;
      const nPos = norm.findIndex((c) => c.includes("note") || c.includes("relation"));
      if (nPos >= 0) colNote = nPos;
      break;
    }
  }

  if (headerIdx < 0) return [];

  const out: ParsedVendorRow[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    const name = cellStr(row, colTalent);
    if (!name || normalizeVendorKey(name).length < 2) continue;
    if (/^(deja travaille|a contacter|listing)/i.test(normalizeVendorKey(name))) {
      continue;
    }

    const { email, phone } = extractEmailAndPhone(cellStr(row, colMailTel));
    const { rating, leftoverNote } = parseStarRating(cellStr(row, colNote));

    out.push({
      name,
      contactType: "INFLUENCE",
      specialty: "Influence / Création de contenu",
      agency: cellStr(row, colAgency) || null,
      contactPerson: cellStr(row, colContact) || null,
      email,
      phone,
      discord: null,
      rateRange: null,
      rating,
      pastProjects: [],
      ownerName: null,
      notes: leftoverNote,
      sourceSheet: "LISTING_INFLUENCE",
    });
  }
  return out;
}

export function parseUefnSheetRows(rows: unknown[][]): ParsedVendorRow[] {
  if (rows.length < 2) return [];
  let headerIdx = 0;
  let colName = 0;
  let colContact = -1;
  let colTarif = -1;
  let colNotes = -1;

  for (let i = 0; i < Math.min(rows.length, 6); i++) {
    const norm = rows[i].map((c) => normalizeVendorKey(String(c ?? "")));
    const nPos = norm.findIndex(
      (c) => c.includes("nom") || c.includes("createur") || c.includes("studio") || c.includes("pseudo")
    );
    if (nPos >= 0) {
      headerIdx = i;
      colName = nPos;
      colContact = norm.findIndex(
        (c) => c.includes("contact") || c.includes("mail") || c.includes("discord") || c.includes("twitter") || c.includes("x")
      );
      colTarif = norm.findIndex((c) => c.includes("tarif") || c.includes("prix"));
      colNotes = norm.findIndex((c) => c.includes("note") || c.includes("info") || c.includes("commentaire"));
      break;
    }
  }

  const out: ParsedVendorRow[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    const name = cellStr(row, colName);
    if (!name || normalizeVendorKey(name).length < 2) continue;
    const rawContact = colContact >= 0 ? cellStr(row, colContact) : "";
    const { email, phone } = extractEmailAndPhone(rawContact);
    const discord = !email && !phone && rawContact ? rawContact : null;
    out.push({
      name,
      contactType: "UEFN",
      specialty: "Créateur UEFN / Fortnite",
      agency: null,
      contactPerson: null,
      email,
      phone,
      discord,
      rateRange: colTarif >= 0 ? cellStr(row, colTarif) || null : null,
      rating: null,
      pastProjects: [],
      ownerName: null,
      notes: colNotes >= 0 ? cellStr(row, colNotes) || null : null,
      sourceSheet: "CREATEURS_UEFN",
    });
  }
  return out;
}

async function readFirstSheetMatrix(
  gateway: GoogleWorkspacePort,
  spreadsheetId: string
): Promise<unknown[][]> {
  const meta = await gateway.sheets.getSpreadsheet({
    spreadsheetId,
    fields: "sheets(properties(title))",
  });
  const sheets = Array.isArray(meta.sheets) ? meta.sheets : [];
  const firstTitle =
    (sheets[0] as { properties?: { title?: string } } | undefined)?.properties
      ?.title ?? "Feuille 1";
  const escaped = firstTitle.replace(/'/g, "''");
  return gateway.sheets.getValues({
    spreadsheetId,
    range: `'${escaped}'!A1:L250`,
    valueRenderOption: "FORMATTED_VALUE",
  });
}

async function upsertParsedVendor(
  prisma: PrismaClient,
  row: ParsedVendorRow
): Promise<"created" | "updated"> {
  const key = normalizeVendorKey(row.name);
  const existing = await prisma.vendor.findUnique({
    where: { normalizedName: key },
  });

  if (!existing) {
    await prisma.vendor.create({
      data: {
        name: row.name,
        normalizedName: key,
        contactType: row.contactType,
        specialty: row.specialty,
        category: row.specialty,
        agency: row.agency,
        contactPerson: row.contactPerson,
        email: row.email,
        phone: row.phone,
        discord: row.discord,
        rateRange: row.rateRange,
        rating: row.rating,
        pastProjectsJson: JSON.stringify(row.pastProjects),
        ownerName: row.ownerName,
        notes: row.notes,
        sourceSheet: row.sourceSheet,
      },
    });
    return "created";
  }

  let existingProjects: string[] = [];
  try {
    const parsed = JSON.parse(existing.pastProjectsJson || "[]");
    if (Array.isArray(parsed)) {
      existingProjects = parsed.map((s) => String(s).trim()).filter(Boolean);
    }
  } catch {
    existingProjects = [];
  }
  const mergedProjects = Array.from(
    new Set([...existingProjects, ...row.pastProjects])
  );

  // Never overwrite existing URSSAF attestation or manual non-empty fields
  await prisma.vendor.update({
    where: { id: existing.id },
    data: {
      contactType:
        existing.sourceSheet === "MANUAL"
          ? existing.contactType
          : row.contactType,
      specialty: existing.specialty || row.specialty,
      category: existing.category || row.specialty,
      agency: existing.agency || row.agency,
      contactPerson: existing.contactPerson || row.contactPerson,
      email: existing.email || row.email,
      phone: existing.phone || row.phone,
      discord: existing.discord || row.discord,
      rateRange: existing.rateRange || row.rateRange,
      rating: existing.rating ?? row.rating,
      pastProjectsJson: JSON.stringify(mergedProjects),
      ownerName: existing.ownerName || row.ownerName,
      notes: existing.notes || row.notes,
      sourceSheet: existing.sourceSheet || row.sourceSheet,
    },
  });
  return "updated";
}

export async function importVendorsFromDrive(params: {
  prisma: PrismaClient;
  gateway: GoogleWorkspacePort;
  actor: string;
}): Promise<DriveVendorImportResult> {
  const { prisma, gateway, actor } = params;
  let createdCount = 0;
  let updatedCount = 0;
  let mediaKitsLinked = 0;
  const sourcesFound: string[] = [];
  const warnings: string[] = [];

  const sheetSpecs: Array<{
    label: string;
    query: string;
    parser: (rows: unknown[][]) => ParsedVendorRow[];
  }> = [
    {
      label: "Annuaire des prestataires validés",
      query: `name contains 'Annuaire des prestataires' and mimeType = '${SHEET_MIME}' and trashed = false`,
      parser: parsePrestasSheetRows,
    },
    {
      label: "LISTING INFLUENCE",
      query: `name contains 'LISTING INFLUENCE' and mimeType = '${SHEET_MIME}' and trashed = false`,
      parser: parseInfluenceSheetRows,
    },
    {
      label: "Créateurs Francais UEFN",
      query: `name contains 'UEFN' and mimeType = '${SHEET_MIME}' and trashed = false`,
      parser: parseUefnSheetRows,
    },
  ];

  for (const spec of sheetSpecs) {
    try {
      const found = await gateway.drive.listFiles({
        q: spec.query,
        pageSize: 5,
        orderBy: "modifiedTime desc",
      });
      const target =
        found.files.find((f) =>
          normalizeVendorKey(f.name).includes(normalizeVendorKey(spec.label))
        ) ?? found.files[0];

      if (!target) {
        warnings.push(`Feuille « ${spec.label} » non trouvée sur Drive.`);
        continue;
      }

      const matrix = await readFirstSheetMatrix(gateway, target.id);
      const parsed = spec.parser(matrix);
      sourcesFound.push(`${target.name} (${parsed.length})`);

      for (const row of parsed) {
        const res = await upsertParsedVendor(prisma, row);
        if (res === "created") createdCount++;
        else updatedCount++;
      }
    } catch (err) {
      warnings.push(
        `Erreur lecture « ${spec.label} » : ${err instanceof Error ? err.message : "inconnue"}`
      );
    }
  }

  // Link 2. GLOBAL MEDIA KITS folders
  try {
    const mkSearch = await gateway.drive.listFiles({
      q: `name contains 'GLOBAL MEDIA KITS' and mimeType = '${FOLDER_MIME}' and trashed = false`,
      pageSize: 5,
    });
    const mkFolder = mkSearch.files[0];
    if (mkFolder) {
      const children = await gateway.drive.listChildren(mkFolder.id);
      const talentFolders = children.filter(
        (c) =>
          c.mimeType === FOLDER_MIME &&
          !c.trashed &&
          !/ancien/i.test(c.name) &&
          !c.name.startsWith("//")
      );
      sourcesFound.push(`${mkFolder.name} (${talentFolders.length} dossiers)`);

      for (const folder of talentFolders) {
        const key = normalizeVendorKey(folder.name);
        if (key.length < 2) continue;
        const url =
          folder.webViewLink ??
          `https://drive.google.com/drive/folders/${folder.id}`;

        const existing = await prisma.vendor.findUnique({
          where: { normalizedName: key },
        });
        if (existing) {
          await prisma.vendor.update({
            where: { id: existing.id },
            data: {
              mediaKitDriveId: folder.id,
              mediaKitUrl: url,
            },
          });
          mediaKitsLinked++;
        } else {
          // Format uppercase folder name cleanly (e.g. "AUDREY PIRAULT" -> "Audrey Pirault")
          const prettyName = folder.name
            .toLowerCase()
            .replace(/\b\p{L}/gu, (ch) => ch.toUpperCase());
          await prisma.vendor.create({
            data: {
              name: prettyName,
              normalizedName: key,
              contactType: "INFLUENCE",
              specialty: "Talent Roster · Media Kit",
              category: "Talent Roster · Media Kit",
              mediaKitDriveId: folder.id,
              mediaKitUrl: url,
              sourceSheet: "GLOBAL_MEDIA_KITS",
            },
          });
          createdCount++;
          mediaKitsLinked++;
        }
      }
    }
  } catch (err) {
    warnings.push(
      `Dossier Media Kits non lu : ${err instanceof Error ? err.message : "erreur inconnue"}`
    );
  }

  await prisma.auditLog.create({
    data: {
      actor,
      action: "VENDORS_IMPORTED_DRIVE",
      targetType: "VENDOR",
      detailsJson: JSON.stringify({
        createdCount,
        updatedCount,
        mediaKitsLinked,
        sourcesFound,
      }),
    },
  });

  return {
    createdCount,
    updatedCount,
    mediaKitsLinked,
    sourcesFound,
    warnings,
  };
}
