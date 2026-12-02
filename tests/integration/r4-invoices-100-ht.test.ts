import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMinimalPdfBuffer,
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

import { POST as postProject } from "@/app/api/projects/route";
import { POST as postBudget } from "@/app/api/projects/[id]/budget/route";
import { POST as postQuotes } from "@/app/api/projects/[id]/quotes/route";
import { POST as postInvoice } from "@/app/api/projects/[id]/invoices/route";
import { POST as postScanGmail } from "@/app/api/projects/[id]/invoices/scan-gmail/route";
import { PATCH as patchInvoice } from "@/app/api/projects/[id]/invoices/[invoiceId]/route";
import { POST as postEmailPreview } from "@/app/api/projects/[id]/invoices/[invoiceId]/email-preview/route";
import { POST as postValidateInvoice } from "@/app/api/projects/[id]/invoices/[invoiceId]/validate/route";

describe("R4.4 — Supplier Invoices & Quotes 100% HT (Zero VAT / TVA)", () => {
  let harness: IntegrationHarness;

  beforeEach(() => {
    harness = setupIntegrationHarness();
  });

  afterEach(() => {
    harness.teardown();
  });

  async function seedProjectAndLine() {
    const createRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326098",
        client: "Zero TVA Client",
        nomJeu: "Fortnite",
        isSandbox: true,
        provisionDrive: false,
      })
    );
    const { project } = (await createRes.json()) as { project: { id: string } };

    const blRes = await postBudget(
      jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "POST", {
        category: "PRODUCTION",
        objet: "Sound Design",
        expenseType: "Externe",
        saleTotalHt: 5000,
        preOpTotalHt: 3000,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { line } = (await blRes.json()) as { line: { id: string } };
    return { projectId: project.id, budgetLineId: line.id };
  }

  it("forces tvaAmount = 0 and amountTtc = amountHt on Quote creation even if caller submits VAT/TTC", async () => {
    const { projectId, budgetLineId } = await seedProjectAndLine();

    const quoteRes = await postQuotes(
      jsonRequest(`http://localhost/api/projects/${projectId}/quotes`, "POST", {
        quoteNumber: "DEV-100",
        vendorName: "Audio Studio",
        amountHt: 1500,
        tvaAmount: 300,
        amountTtc: 1800,
        status: "ACCEPTE",
        budgetLineId,
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(quoteRes.status).toBe(201);
    const { quote } = (await quoteRes.json()) as {
      quote: { amountHt: number; tvaAmount: number; amountTtc: number };
    };
    expect(quote.amountHt).toBe(1500);
    expect(quote.tvaAmount).toBe(0);
    expect(quote.amountTtc).toBe(1500);
  });

  it("forces tvaAmount = 0 and amountTtc = amountHt during interactive PDF upload even when Gemini OCR returns 20% VAT", async () => {
    const { projectId, budgetLineId } = await seedProjectAndLine();

    harness.gemini.setNextInvoiceExtraction({
      prestataire: "Audio Studio",
      numeroFacture: "FAC-2026-10",
      montantHT: 1000,
      tvaRate: 20,
      montantTTC: 1200,
      codeProjetDetecte: "326098",
    });

    const pdf = createMinimalPdfBuffer([
      "FACTURE FAC-2026-10",
      "CP 326098",
      "Montant HT : 1000,00 EUR",
      "TVA 20% : 200,00 EUR",
      "Total TTC : 1200,00 EUR",
    ]);
    const fd = new FormData();
    fd.append(
      "file",
      new File([new Uint8Array(pdf)], "326098_AudioStudio.pdf", {
        type: "application/pdf",
      })
    );
    fd.append("budgetLineId", budgetLineId);

    const res = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${projectId}/invoices`, fd),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(res.status).toBe(201);
    const { invoice } = (await res.json()) as {
      invoice: { amountHt: number; tvaAmount: number; amountTtc: number };
    };
    expect(invoice.amountHt).toBe(1000);
    expect(invoice.tvaAmount).toBe(0);
    expect(invoice.amountTtc).toBe(1000);
  });

  it("forces tvaAmount = 0 and amountTtc = amountHt during Gmail invoice scan ingestion even when OCR returns 20% VAT", async () => {
    const { projectId, budgetLineId } = await seedProjectAndLine();

    const pdf = createMinimalPdfBuffer([
      "FACTURE SCAN-01",
      "CP 326098",
      "Audio Studio",
      "Montant HT: 750.00 EUR",
      "Total TTC: 900.00 EUR",
    ]);
    harness.gemini.setNextInvoiceExtraction({
      prestataire: "Audio Studio",
      numeroFacture: "SCAN-01",
      montantHT: 750,
      tvaRate: 20,
      montantTTC: 900,
      codeProjetDetecte: "326098",
      suggestedBudgetLineId: budgetLineId,
    });
    harness.google.gmailLog.seedMessage(
      {
        id: "gmail_inv_1",
        subject: "Facture CP 326098 Audio Studio",
        from: "billing@audiostudio.fr",
        to: "factures@gamersorigin.com",
        date: "2026-11-20",
        snippet: "Facture 326098",
        textBody: "CP 326098",
        htmlBody: "",
        labelIds: [],
        attachments: [
          {
            attachmentId: "att_1",
            filename: "326098_AudioStudio_SCAN01.pdf",
            mimeType: "application/pdf",
            size: pdf.length,
          },
        ],
      },
      { att_1: pdf }
    );

    const scanRes = await postScanGmail(
      jsonRequest(`http://localhost/api/projects/${projectId}/invoices/scan-gmail`, "POST", {}),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(scanRes.status).toBe(200);

    const created = await harness.prisma.invoice.findFirstOrThrow({
      where: { projectId, gmailMessageId: "gmail_inv_1" },
    });
    expect(created.amountHt).toBe(750);
    expect(created.tvaAmount).toBe(0);
    expect(created.amountTtc).toBe(750);
  });

  it("forces tvaAmount = 0 and amountTtc = amountHt in PATCH /invoices/[id] even when caller sends amountTtc > amountHt", async () => {
    const { projectId, budgetLineId } = await seedProjectAndLine();
    const pdf = createMinimalPdfBuffer(["CP 326098", "Montant HT: 500 EUR"]);
    const fd = new FormData();
    fd.append(
      "file",
      new File([new Uint8Array(pdf)], "326098_Patch.pdf", { type: "application/pdf" })
    );
    fd.append("budgetLineId", budgetLineId);

    const invRes = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${projectId}/invoices`, fd),
      { params: Promise.resolve({ id: projectId }) }
    );
    const { invoice } = (await invRes.json()) as { invoice: { id: string } };

    const patchRes = await patchInvoice(
      jsonRequest(
        `http://localhost/api/projects/${projectId}/invoices/${invoice.id}`,
        "PATCH",
        {
          amountHt: 800,
          amountTtc: 960,
        }
      ),
      { params: Promise.resolve({ id: projectId, invoiceId: invoice.id }) }
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as {
      invoice: { amountHt: number; tvaAmount: number; amountTtc: number };
    };
    expect(patched.invoice.amountHt).toBe(800);
    expect(patched.invoice.tvaAmount).toBe(0);
    expect(patched.invoice.amountTtc).toBe(800);
  });

  it("forces tvaAmount = 0 and amountTtc = amountHt during Pennylane email-preview & validate, incrementing Budget postOpTotalHt strictly by amountHt", async () => {
    const { projectId, budgetLineId } = await seedProjectAndLine();
    const pdf = createMinimalPdfBuffer(["CP 326098", "Montant HT: 333.33 EUR"]);
    const fd = new FormData();
    fd.append(
      "file",
      new File([new Uint8Array(pdf)], "326098_Validate.pdf", { type: "application/pdf" })
    );
    fd.append("budgetLineId", budgetLineId);

    const invRes = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${projectId}/invoices`, fd),
      { params: Promise.resolve({ id: projectId }) }
    );
    const { invoice } = (await invRes.json()) as { invoice: { id: string } };

    // Email preview must not emit VAT warnings when amountTtc differs from amountHt
    const previewRes = await postEmailPreview(
      jsonRequest(
        `http://localhost/api/projects/${projectId}/invoices/${invoice.id}/email-preview`,
        "POST",
        {
          vendorName: "Audio Studio",
          amountHt: 333.33,
          amountTtc: 400,
          budgetLineId,
        }
      ),
      { params: Promise.resolve({ id: projectId, invoiceId: invoice.id }) }
    );
    expect(previewRes.status).toBe(200);
    const previewJson = (await previewRes.json()) as { warnings: string[] };
    expect(previewJson.warnings.some((w) => /ttc|tva/i.test(w))).toBe(false);

    // Validate with caller trying to pass tvaAmount: 66.67 and amountTtc: 400
    const valRes = await postValidateInvoice(
      jsonRequest(
        `http://localhost/api/projects/${projectId}/invoices/${invoice.id}/validate`,
        "POST",
        {
          budgetLineId,
          vendorName: "Audio Studio",
          amountHt: 333.33,
          tvaAmount: 66.67,
          amountTtc: 400,
        }
      ),
      { params: Promise.resolve({ id: projectId, invoiceId: invoice.id }) }
    );
    expect(valRes.status).toBe(200);
    const valJson = (await valRes.json()) as {
      invoice: { amountHt: number; tvaAmount: number; amountTtc: number };
      summary: { postOpTotalHt: number };
    };
    expect(valJson.invoice.amountHt).toBe(333.33);
    expect(valJson.invoice.tvaAmount).toBe(0);
    expect(valJson.invoice.amountTtc).toBe(333.33);
    expect(valJson.summary.postOpTotalHt).toBe(333.33);
  });
});
