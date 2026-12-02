import { describe, expect, it } from "vitest";
import {
  MANDATORY_ACCOUNTING_CC,
  MANDATORY_ACCOUNTING_TO,
  USER_ROLES,
  normalizeUserRole,
} from "@/lib/auth/roles";
import {
  appendGmailSignatureToDraftBody,
  extractGoogleDriveFileIdFromUrl,
  htmlSignatureToPlainText,
  inlineHtmlSignatureImages,
  wrapBase64Lines,
} from "@/lib/google/gmail";
import {
  buildAccountingCcEntries,
  buildAccountingEmailBody,
  buildAccountingEmailSubject,
  evaluateInvoiceVerificationWarnings,
  getAccountingToAddress,
  requiresVigilanceAttestation,
} from "@/lib/invoices/accounting-email";
import { normalizeCcList } from "@/lib/invoices/validate";
import {
  assertInvoiceOwnerAccess,
  buildVisibleInvoicesWhere,
} from "@/lib/auth/session";
import {
  computeNextSequentialInvoiceNumber,
  extractAmounts,
  extractInvoiceFieldsFromText,
  isOwnCompanyName,
} from "@/lib/invoices/local-extractor";
import { buildValidatedInvoiceFilename } from "@/lib/shared/filenames";

describe("M9 Cockpit Invoice Dropzone, Vigilance >3k€, Multi-CP, Roles & Accounting Drafts", () => {
  it("enforces mandatory Pennylane To address and mandatory Accounting CC addresses", () => {
    expect(getAccountingToAddress()).toBe(
      "gamersorigin-8j117x7x@suppliers.pennylane.com"
    );
    expect(MANDATORY_ACCOUNTING_TO).toBe(
      "gamersorigin-8j117x7x@suppliers.pennylane.com"
    );
    expect(MANDATORY_ACCOUNTING_CC).toEqual([
      "s.aslam@gamersorigin.com",
      "louis.berody@gamersorigin.com",
    ]);

    // Legacy bare first names MUST NOT generate ghost emails
    expect(normalizeCcList("Souléimane, Louis, Paul")).toEqual([]);
    expect(
      normalizeCcList(
        "s.aslam@gamersorigin.com, paul@gamersorigin.com, souleimane@gamersorigin.com, louis@gamersorigin.com"
      )
    ).toEqual(["s.aslam@gamersorigin.com"]);

    // Case 1: Paul sends from p.samuelson@gamersorigin.com -> Hugo is in CC, Paul & ghosts are excluded
    const ccAsPaul = buildAccountingCcEntries({
      projectCollaborators: [
        { email: "p.samuelson@gamersorigin.com", name: "Paul", role: "CHEF_DE_PROJET" },
        { email: "paul@gamersorigin.com", name: "Ghost Paul", role: "MEMBER" },
        { email: "claire@gamersorigin.com", name: "Claire", role: "CHEF_DE_PROJET" },
      ],
      accountingUsers: [
        { email: "s.aslam@gamersorigin.com", name: "Souleimane" }, // duplicate test
        { email: "souleimane@gamersorigin.com", name: "Ghost Souleimane" },
        { email: "louis@gamersorigin.com", name: "Ghost Louis" },
      ],
      currentUserEmail: "p.samuelson@gamersorigin.com",
    });

    expect(ccAsPaul.map((e) => e.email)).toEqual([
      "s.aslam@gamersorigin.com",
      "louis.berody@gamersorigin.com",
      "h.deboves@gamersorigin.com",
      "claire@gamersorigin.com",
    ]);
    expect(ccAsPaul[0].mandatory).toBe(true);
    expect(ccAsPaul[1].mandatory).toBe(true);

    // Case 2: Hugo sends from h.deboves@gamersorigin.com -> Hugo is excluded, Paul is in CC
    const ccAsHugo = buildAccountingCcEntries({
      projectCollaborators: [
        { email: "h.deboves@gamersorigin.com", name: "Hugo", role: "CHEF_DE_PROJET" },
      ],
      currentUserEmail: "h.deboves@gamersorigin.com",
    });

    expect(ccAsHugo.map((e) => e.email)).toEqual([
      "s.aslam@gamersorigin.com",
      "louis.berody@gamersorigin.com",
      "p.samuelson@gamersorigin.com",
    ]);
  });

  it("formats exact accounting email subject & body for single and multi-project invoices", () => {
    expect(
      buildAccountingEmailSubject({
        projectCodes: ["326027"],
        vendorName: "Vertigo Studio",
      })
    ).toBe("Facture - 326027 - Vertigo Studio");

    expect(
      buildAccountingEmailSubject({
        projectCodes: ["326027", "326018"],
        vendorName: "Vertigo Studio",
      })
    ).toBe("Facture - 326027 / 326018 - Vertigo Studio");

    expect(
      buildAccountingEmailBody({
        projectCodes: ["326027"],
        vendorName: "Vertigo Studio",
      })
    ).toBe(
      "Hello,\n\nVous trouverez en pièce jointe la facture de Vertigo Studio pour le code projet 326027\n\nMerci"
    );

    expect(
      buildAccountingEmailBody({
        projectCodes: ["326027", "326018"],
        vendorName: "Vertigo Studio",
      })
    ).toBe(
      "Hello,\n\nVous trouverez en pièce jointe la facture de Vertigo Studio pour les codes projet 326027 / 326018\n\nMerci"
    );

    // Gmail user HTML signature appended cleanly to both HTML & plain text parts
    const sigHtml =
      '<div><b>Paul Samuelson</b><br>Chef de projet &amp; Prod<br>GamersOrigin</div>';
    expect(htmlSignatureToPlainText(sigHtml)).toBe(
      "Paul Samuelson\nChef de projet & Prod\nGamersOrigin"
    );
    const withSig = appendGmailSignatureToDraftBody({
      textBody: "Hello,\n\nMerci",
      signatureHtml: sigHtml,
    });
    expect(withSig.textBody).toContain("--\nPaul Samuelson");
    expect(withSig.htmlBody).toContain("Hello,<br><br>Merci");
    expect(withSig.htmlBody).toContain('class="gmail_signature"');
    expect(withSig.htmlBody).toContain(sigHtml);

    // No signature configured -> leaves plain text draft untouched
    const withoutSig = appendGmailSignatureToDraftBody({
      textBody: "Hello",
      signatureHtml: null,
    });
    expect(withoutSig).toEqual({ textBody: "Hello", htmlBody: undefined });
  });

  it("inlines signature data-URI images as CID parts and extracts Google Drive image IDs cleanly", async () => {
    const tinyPngB64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const sigHtml = `<div>Paul<br><img src="data:image/png;base64,${tinyPngB64}" alt="GO"></div>`;
    const inlined = await inlineHtmlSignatureImages({ html: sigHtml });

    expect(inlined.inlineImages).toHaveLength(1);
    expect(inlined.inlineImages[0].mimeType).toBe("image/png");
    expect(inlined.inlineImages[0].content.length).toBeGreaterThan(20);
    expect(inlined.html).toContain(`src="cid:${inlined.inlineImages[0].cid}"`);
    expect(inlined.html).not.toContain("data:image/png");

    expect(
      extractGoogleDriveFileIdFromUrl(
        "https://docs.google.com/uc?export=download&id=1AbCdEfGhIjKlMnOpQr&revid=xyz"
      )
    ).toBe("1AbCdEfGhIjKlMnOpQr");
    expect(
      extractGoogleDriveFileIdFromUrl(
        "https://drive.google.com/file/d/1XyZ9876543210AbCd/view"
      )
    ).toBe("1XyZ9876543210AbCd");
    expect(
      extractGoogleDriveFileIdFromUrl(
        "https://lh3.googleusercontent.com/d/1DriveImgId123456=w200"
      )
    ).toBe("1DriveImgId123456");

    const wrapped = wrapBase64Lines("A".repeat(160), 76);
    expect(wrapped.split("\r\n").map((l) => l.length)).toEqual([76, 76, 8]);
  });

  it("triggers attestation de vigilance reminder strictly above 3 000 €", () => {
    expect(requiresVigilanceAttestation(2500, 3000)).toBe(false);
    expect(requiresVigilanceAttestation(3000, 3000)).toBe(false);
    expect(requiresVigilanceAttestation(3000.01, 3600.01)).toBe(true);
    expect(requiresVigilanceAttestation(2800, 3360)).toBe(true);
  });

  it("reports explicit warnings for every unmet condition and clears them once satisfied", () => {
    const warnings = evaluateInvoiceVerificationWarnings({
      vendorName: "",
      invoiceNumber: "",
      invoiceDate: "bad-date",
      amountHt: 4500,
      amountTtc: 5400,
      budgetLineId: "",
      activeProjectCode: "326027",
      projectCodes: ["326027", "326018"],
      multiProjectConfirmed: false,
      hasVigilanceAttestation: false,
    });

    const codes = warnings.map((w) => w.code);
    expect(codes).toContain("MISSING_VENDOR");
    expect(codes).toContain("MISSING_INVOICE_NUMBER");
    expect(codes).toContain("INVALID_DATE");
    expect(codes).toContain("MISSING_BUDGET_LINE");
    expect(codes).toContain("MULTI_CP_UNCONFIRMED");
    expect(codes).toContain("VIGILANCE_REQUIRED");

    const cleanWarnings = evaluateInvoiceVerificationWarnings({
      vendorName: "Vertigo Studio",
      invoiceNumber: "FAC-2026-099",
      invoiceDate: "2026-11-26",
      amountHt: 4500,
      amountTtc: 5400,
      budgetLineId: "line-1",
      activeProjectCode: "326027",
      projectCodes: ["326027", "326018"],
      multiProjectConfirmed: true,
      hasVigilanceAttestation: true,
    });
    expect(cleanWarnings).toHaveLength(0);
  });

  it("supports all 4 team roles (ADMIN, CHEF_DE_PROJET, COMPTA, MEMBER)", () => {
    expect(USER_ROLES).toEqual(["ADMIN", "CHEF_DE_PROJET", "COMPTA", "MEMBER"]);
    expect(normalizeUserRole("CHEF_DE_PROJET")).toBe("CHEF_DE_PROJET");
    expect(normalizeUserRole("COMPTA")).toBe("COMPTA");
    expect(normalizeUserRole("ADMIN")).toBe("ADMIN");
    expect(normalizeUserRole("unknown")).toBe("MEMBER");
  });

  it("excludes GamersOrigin and L'Intrus as buyer and auto-fills all invoice fields + nomenclature", () => {
    expect(isOwnCompanyName("GamersOrigin")).toBe(true);
    expect(isOwnCompanyName("SAS Gamers Origin")).toBe(true);
    expect(isOwnCompanyName("L'Intrus")).toBe(true);
    expect(isOwnCompanyName("SAS L'INTRUS")).toBe(true);
    expect(isOwnCompanyName("Studio Vertigo SAS")).toBe(false);

    // Case 1: Two-column French invoice billed to GamersOrigin with multi-CP & quote
    const invoiceTextGo = [
      "Studio Vertigo SAS  |  Facturé à : GamersOrigin SAS",
      "12 rue de la Paix  |  45 rue du Faubourg Saint-Denis",
      "75002 Paris  |  75010 Paris",
      "FACTURE N° FA-2026-042",
      "Date d'émission : 14/11/2026",
      "Date d'échéance : 14/12/2026",
      "Référence devis : DEV-2026-11",
      "Objet : Production Map Fortnite CP 326027 / CP 326018",
      "Désignation | Qté | Prix HT | Total HT",
      "Développement niveau principal | 1 | 3 500,00 € | 3 500,00 €",
      "Total HT : 3 500,00 €",
      "TVA (20%) : 700,00 €",
      "Net à payer TTC : 4 200,00 €",
    ].join("\n");

    const resGo = extractInvoiceFieldsFromText({
      pdfText: invoiceTextGo,
      filename: "scan_upload_001.pdf",
      activeCodeProjet: "326027",
      knownProjectCodes: ["326027", "326018", "326099"],
      quotes: [
        {
          id: "quote-11",
          quoteNumber: "DEV-2026-11",
          vendorName: "Studio Vertigo SAS",
          amountHt: 3500,
          budgetLineId: "line-prod-1",
        },
      ],
    });

    expect(resGo.prestataire).toBe("Studio Vertigo SAS");
    expect(resGo.numeroFacture).toBe("FA-2026-042");
    expect(resGo.dateFacture).toBe("2026-11-14");
    expect(resGo.montantHT).toBe(3500);
    expect(resGo.tvaRate).toBe(0);
    expect(resGo.montantTTC).toBe(3500);
    expect(resGo.detectedProjectCodes).toEqual(["326027", "326018"]);
    expect(resGo.suggestedQuoteId).toBe("quote-11");
    expect(resGo.suggestedBudgetLineId).toBe("line-prod-1");
    expect(resGo.prestationSummary).toContain("Production Map Fortnite");

    const autoName = buildValidatedInvoiceFilename({
      invoiceNumber: resGo.numeroFacture,
      invoiceDate: resGo.dateFacture,
      codeProjet: resGo.detectedProjectCodes.join("-"),
      vendorName: resGo.prestataire,
    });
    expect(autoName).toBe(
      "FA-2026-042_326027-326018_StudioVertigoSAS_2026-11-14.pdf"
    );

    // Case 2: Freelance invoice billed to L'Intrus with TVA non applicable (art. 293 B) and French month date
    const invoiceTextIntrus = [
      "Facturé à :",
      "L'Intrus",
      "10 rue de Lyon",
      "75012 Paris",
      "",
      "Émetteur : Maxime Laurent Creative",
      "Facture n° F2026-088",
      "Émise le 15 octobre 2026",
      "Échéance : 15 novembre 2026",
      "Prestation : Montage Reels campagne lancement",
      "Total : 1 250,00 €",
      "TVA non applicable, art. 293 B du CGI",
    ].join("\n");

    const resIntrus = extractInvoiceFieldsFromText({
      pdfText: invoiceTextIntrus,
      filename: "facture_octobre.pdf",
      activeCodeProjet: "326050",
      knownProjectCodes: ["326050"],
    });

    expect(resIntrus.prestataire).toBe("Maxime Laurent Creative");
    expect(resIntrus.numeroFacture).toBe("F2026-088");
    expect(resIntrus.dateFacture).toBe("2026-10-15");
    expect(resIntrus.montantHT).toBe(1250);
    expect(resIntrus.tvaRate).toBe(0);
    expect(resIntrus.montantTTC).toBe(1250);
    expect(resIntrus.prestationSummary).toBe(
      "Montage Reels campagne lancement"
    );
  });

  it("isolates pending invoices per user, auto-numbers sequentially from 1, and handles VAT 0% / 5% / 10% / 20%", () => {
    // 1. Per-user isolation for pending invoices
    const whereUserA = buildVisibleInvoicesWhere(
      "proj-1",
      { id: "user-a" },
      { onlyPending: true }
    );
    expect(JSON.stringify(whereUserA)).toContain("user-a");

    // User B is blocked from accessing User A's pending invoice
    expect(() =>
      assertInvoiceOwnerAccess(
        { status: "PENDING_VALIDATION", uploadedById: "user-a" },
        { id: "user-b" }
      )
    ).toThrow(/autre utilisateur/i);

    // User A can access their own pending invoice
    expect(() =>
      assertInvoiceOwnerAccess(
        { status: "PENDING_VALIDATION", uploadedById: "user-a" },
        { id: "user-a" }
      )
    ).not.toThrow();

    // Validated invoices are shared across project members
    expect(() =>
      assertInvoiceOwnerAccess(
        { status: "VALIDATED", uploadedById: "user-a" },
        { id: "user-b" }
      )
    ).not.toThrow();

    // 2. Sequential numbering starting strictly at 1
    expect(computeNextSequentialInvoiceNumber([])).toBe("1");
    expect(computeNextSequentialInvoiceNumber(["FAC-2026-01"])).toBe("1");
    expect(computeNextSequentialInvoiceNumber(["1"])).toBe("2");
    expect(computeNextSequentialInvoiceNumber(["1", "2", "5"])).toBe("6");
    expect(
      buildValidatedInvoiceFilename({
        invoiceNumber: computeNextSequentialInvoiceNumber([]),
        codeProjet: "326027",
        vendorName: "Studio Vertigo",
        invoiceDate: "2026-11-26",
      })
    ).toBe("1_326027_StudioVertigo_2026-11-26.pdf");

    // 3. Strictly HT-only extraction (TVA ignored, HT stored into budget)
    const noVat = extractAmounts("Total HT : 800,00 €\nTotal : 800,00 €");
    expect(noVat.montantHT).toBe(800);
    expect(noVat.tvaRate).toBe(0);
    expect(noVat.montantTTC).toBe(800);

    const withVatOnPdf = extractAmounts(
      "Total HT : 1 000,00 €\nTVA 20% : 200,00 €\nTotal TTC : 1 200,00 €"
    );
    expect(withVatOnPdf.montantHT).toBe(1000);
    expect(withVatOnPdf.tvaRate).toBe(0);
    expect(withVatOnPdf.montantTTC).toBe(1000);

    const recoverHtFromTtcMinusTva = extractAmounts(
      "TVA 20% : 200,00 €\nNet à payer TTC : 1 200,00 €"
    );
    expect(recoverHtFromTtcMinusTva.montantHT).toBe(1000);
    expect(recoverHtFromTtcMinusTva.tvaRate).toBe(0);
  });
});
