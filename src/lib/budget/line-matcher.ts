import {
  type SimpleBudgetCategory,
  resolveSimpleBudgetCategory,
} from "@/lib/budget/categories";

export interface MatchableBudgetLine {
  id: string;
  category: string;
  objet: string;
  preOpTotalHt: number;
  postOpTotalHt: number;
}

export interface MatchableQuoteRef {
  id: string;
  quoteNumber: string;
  vendorName: string;
  amountHt: number;
  budgetLineId: string | null;
}

export interface BudgetLineImpact {
  beforePct: number;
  afterPct: number;
  remainingBefore: number;
  remainingAfter: number;
  willOverrun: boolean;
  overrunAmount: number;
}

export interface RankedBudgetLineSuggestion {
  line: MatchableBudgetLine;
  bucket: SimpleBudgetCategory;
  score: number;
  reason: string;
  reasonTone: "violet" | "emerald" | "sky" | "indigo";
  matchedQuoteId: string | null;
  impact: BudgetLineImpact;
}

const STOP_WORDS = new Set([
  "de",
  "du",
  "des",
  "la",
  "le",
  "les",
  "et",
  "pour",
  "sur",
  "avec",
  "dans",
  "par",
  "une",
  "un",
  "au",
  "aux",
  "sas",
  "sarl",
  "eurl",
  "prestation",
  "facture",
  "devis",
  "ht",
  "ttc",
]);

function tokenize(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export function computeBudgetLineImpact(
  line: MatchableBudgetLine,
  amountHt: number
): BudgetLineImpact {
  const safeAmount = Number.isFinite(amountHt) && amountHt > 0 ? amountHt : 0;
  const preOp = Math.max(0, line.preOpTotalHt || 0);
  const postOp = Math.max(0, line.postOpTotalHt || 0);
  const nextPostOp = postOp + safeAmount;
  const remainingBefore = preOp - postOp;
  const remainingAfter = preOp - nextPostOp;
  const beforePct = preOp > 0 ? Math.min(100, Math.round((postOp / preOp) * 100)) : 0;
  const afterPct =
    preOp > 0
      ? Math.min(100, Math.round((nextPostOp / preOp) * 100))
      : safeAmount > 0
        ? 100
        : 0;
  const willOverrun = remainingAfter < -0.01;
  const overrunAmount = willOverrun ? Math.abs(remainingAfter) : 0;

  return {
    beforePct,
    afterPct,
    remainingBefore,
    remainingAfter,
    willOverrun,
    overrunAmount,
  };
}

export function rankBudgetLineSuggestions(params: {
  lines: MatchableBudgetLine[];
  quotes?: MatchableQuoteRef[];
  vendorName?: string;
  prestationLabel?: string;
  amountHt?: number;
  selectedQuoteId?: string;
  maxResults?: number;
}): RankedBudgetLineSuggestion[] {
  const {
    lines,
    quotes = [],
    vendorName = "",
    prestationLabel = "",
    amountHt = 0,
    selectedQuoteId = "",
    maxResults = 3,
  } = params;

  if (lines.length === 0) return [];

  const vendorTokens = tokenize(vendorName);
  const queryTokens = tokenize(`${vendorName} ${prestationLabel}`);
  const inferredBucket =
    queryTokens.length > 0
      ? resolveSimpleBudgetCategory("", `${vendorName} ${prestationLabel}`)
      : null;

  // Map budgetLineId -> best matching quote
  const quoteByLineId = new Map<
    string,
    { quote: MatchableQuoteRef; priority: number }
  >();
  for (const q of quotes) {
    if (!q.budgetLineId) continue;
    let priority = 0;
    if (selectedQuoteId && q.id === selectedQuoteId) {
      priority = 100;
    } else {
      const qVendorTokens = tokenize(q.vendorName);
      const vendorOverlap = vendorTokens.filter((t) =>
        qVendorTokens.some((qt) => qt.includes(t) || t.includes(qt))
      ).length;
      if (vendorOverlap > 0) {
        priority = 65 + vendorOverlap * 10;
        if (
          amountHt > 0 &&
          q.amountHt > 0 &&
          Math.abs(q.amountHt - amountHt) / q.amountHt <= 0.15
        ) {
          priority += 15;
        }
      }
    }
    if (priority > 0) {
      const existing = quoteByLineId.get(q.budgetLineId);
      if (!existing || priority > existing.priority) {
        quoteByLineId.set(q.budgetLineId, { quote: q, priority });
      }
    }
  }

  const scored: RankedBudgetLineSuggestion[] = lines.map((line) => {
    const bucket = resolveSimpleBudgetCategory(line.category, line.objet);
    const impact = computeBudgetLineImpact(line, amountHt);
    const lineTokens = tokenize(`${line.objet} ${line.category}`);

    let score = 0;
    let reason = `Reste disponible dans ${bucket}`;
    let reasonTone: RankedBudgetLineSuggestion["reasonTone"] = "indigo";
    let matchedQuoteId: string | null = null;

    // 1. Quote match (highest confidence)
    const qMatch = quoteByLineId.get(line.id);
    if (qMatch) {
      score += qMatch.priority;
      matchedQuoteId = qMatch.quote.id;
      reason = `Devis #${qMatch.quote.quoteNumber} · ${qMatch.quote.vendorName}`;
      reasonTone = "violet";
    }

    // 2. Vendor / prestation lexical match
    const overlapCount = queryTokens.filter((qt) =>
      lineTokens.some((lt) => lt === qt || (qt.length >= 4 && lt.includes(qt)))
    ).length;
    if (overlapCount > 0) {
      score += 32 + Math.min(30, overlapCount * 14);
      if (!qMatch) {
        reason = "Correspond à la prestation";
        reasonTone = "emerald";
      }
    }

    // 3. Category semantic match
    if (inferredBucket && bucket === inferredBucket) {
      score += 14;
      if (!qMatch && overlapCount === 0) {
        reason = `Famille ${bucket}`;
        reasonTone = "indigo";
      }
    }

    // 4. Amount proximity to remaining budget or pre-op budget
    if (amountHt > 0 && line.preOpTotalHt > 0) {
      const diffRem = Math.abs(impact.remainingBefore - amountHt);
      const diffPre = Math.abs(line.preOpTotalHt - amountHt);
      if (impact.remainingBefore > 0 && diffRem / Math.max(amountHt, 1) <= 0.12) {
        score += 24;
        if (!qMatch && overlapCount === 0) {
          reason = "Montant proche du reste HT";
          reasonTone = "sky";
        }
      } else if (diffPre / Math.max(amountHt, 1) <= 0.12) {
        score += 16;
        if (!qMatch && overlapCount === 0) {
          reason = "Montant proche du budget prévu";
          reasonTone = "sky";
        }
      } else if (!impact.willOverrun && impact.remainingBefore >= amountHt) {
        score += 8;
      }
    } else if (impact.remainingBefore > 0) {
      score += 4;
    }

    // Slight tie-breaker for lines that won't overrun
    if (!impact.willOverrun && line.preOpTotalHt > 0) {
      score += 2;
    }

    return {
      line,
      bucket,
      score,
      reason,
      reasonTone,
      matchedQuoteId,
      impact,
    };
  });

  return scored
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.impact.remainingBefore - a.impact.remainingBefore;
    })
    .slice(0, maxResults);
}
