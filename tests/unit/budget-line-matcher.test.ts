import { describe, expect, it } from "vitest";
import {
  type MatchableBudgetLine,
  type MatchableQuoteRef,
  computeBudgetLineImpact,
  rankBudgetLineSuggestions,
} from "@/lib/budget/line-matcher";

const SAMPLE_LINES: MatchableBudgetLine[] = [
  {
    id: "line-montage",
    category: "PRODUCTION",
    objet: "Montage vidéo YouTube & Shorts",
    preOpTotalHt: 4000,
    postOpTotalHt: 1500,
  },
  {
    id: "line-talent",
    category: "INFLUENCE",
    objet: "Cachet influenceur Kameto",
    preOpTotalHt: 12000,
    postOpTotalHt: 0,
  },
  {
    id: "line-media",
    category: "MEDIA",
    objet: "Spark Ads TikTok campagne lancement",
    preOpTotalHt: 3500,
    postOpTotalHt: 3000,
  },
  {
    id: "line-tech",
    category: "DEVELOPPEMENT",
    objet: "Développement map Fortnite UEFN",
    preOpTotalHt: 8000,
    postOpTotalHt: 2000,
  },
];

const SAMPLE_QUOTES: MatchableQuoteRef[] = [
  {
    id: "quote-uefn",
    quoteNumber: "DEV-2026-042",
    vendorName: "PixelForge Studio",
    amountHt: 6000,
    budgetLineId: "line-tech",
  },
];

describe("computeBudgetLineImpact", () => {
  it("computes remaining budget and percentages when staying within budget", () => {
    const impact = computeBudgetLineImpact(SAMPLE_LINES[0], 1500);
    expect(impact.beforePct).toBe(38);
    expect(impact.afterPct).toBe(75);
    expect(impact.remainingBefore).toBe(2500);
    expect(impact.remainingAfter).toBe(1000);
    expect(impact.willOverrun).toBe(false);
    expect(impact.overrunAmount).toBe(0);
  });

  it("detects exact overrun amount when invoice pushes post-op above pre-op", () => {
    const impact = computeBudgetLineImpact(SAMPLE_LINES[2], 950);
    expect(impact.beforePct).toBe(86);
    expect(impact.afterPct).toBe(100);
    expect(impact.remainingBefore).toBe(500);
    expect(impact.remainingAfter).toBe(-450);
    expect(impact.willOverrun).toBe(true);
    expect(impact.overrunAmount).toBe(450);
  });

  it("handles zero-budget lines safely without NaN", () => {
    const impact = computeBudgetLineImpact(
      {
        id: "line-zero",
        category: "DIVERS",
        objet: "Imprévu",
        preOpTotalHt: 0,
        postOpTotalHt: 0,
      },
      250
    );
    expect(impact.beforePct).toBe(0);
    expect(impact.afterPct).toBe(100);
    expect(impact.willOverrun).toBe(true);
    expect(impact.overrunAmount).toBe(250);
  });
});

describe("rankBudgetLineSuggestions", () => {
  it("ranks quote-matched vendor line #1 and returns matchedQuoteId with violet badge", () => {
    const ranked = rankBudgetLineSuggestions({
      lines: SAMPLE_LINES,
      quotes: SAMPLE_QUOTES,
      vendorName: "PixelForge Studio SAS",
      prestationLabel: "Acompte map interactive",
      amountHt: 5900,
      maxResults: 3,
    });

    expect(ranked).toHaveLength(3);
    expect(ranked[0].line.id).toBe("line-tech");
    expect(ranked[0].matchedQuoteId).toBe("quote-uefn");
    expect(ranked[0].reasonTone).toBe("violet");
    expect(ranked[0].reason).toContain("DEV-2026-042");
  });

  it("prioritizes explicitly selectedQuoteId above all other signals", () => {
    const ranked = rankBudgetLineSuggestions({
      lines: SAMPLE_LINES,
      quotes: SAMPLE_QUOTES,
      vendorName: "Autre prestataire",
      prestationLabel: "Montage vidéo YouTube",
      amountHt: 2500,
      selectedQuoteId: "quote-uefn",
    });

    expect(ranked[0].line.id).toBe("line-tech");
    expect(ranked[0].matchedQuoteId).toBe("quote-uefn");
  });

  it("ranks lexical prestation match #1 with emerald badge when no quote matches", () => {
    const ranked = rankBudgetLineSuggestions({
      lines: SAMPLE_LINES,
      vendorName: "Studio Cut",
      prestationLabel: "Montage vidéo YouTube épisode 1",
      amountHt: 1200,
    });

    expect(ranked[0].line.id).toBe("line-montage");
    expect(ranked[0].reasonTone).toBe("emerald");
    expect(ranked[0].matchedQuoteId).toBeNull();
  });

  it("suggests line whose remaining HT closely matches invoice amount with sky badge", () => {
    const ranked = rankBudgetLineSuggestions({
      lines: SAMPLE_LINES,
      vendorName: "Prestataire inconnu",
      prestationLabel: "Facture solde",
      amountHt: 11900,
    });

    expect(ranked[0].line.id).toBe("line-talent");
    expect(ranked[0].reasonTone).toBe("sky");
  });
});
