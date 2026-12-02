import { describe, expect, it } from "vitest";
import { resolveSimpleBudgetCategory } from "@/lib/budget/categories";
import {
  extractYouTubeVideoId,
  isYouTubeUrl,
  parseYouTubeCount,
} from "@/lib/reporting/youtube-fetcher";

describe("YouTube URL & count parser", () => {
  it("extracts video IDs from watch, shorts, youtu.be, live and embed URLs", () => {
    expect(
      extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s")
    ).toMatchObject({ videoId: "dQw4w9WgXcQ", isShort: false });
    expect(
      extractYouTubeVideoId("https://youtube.com/shorts/abcDEF_1234?feature=share")
    ).toMatchObject({ videoId: "abcDEF_1234", isShort: true });
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ")).toMatchObject({
      videoId: "dQw4w9WgXcQ",
      isShort: false,
    });
    expect(isYouTubeUrl("https://www.tiktok.com/@user/video/123")).toBe(false);
  });

  it("parses exact and compact YouTube counts", () => {
    expect(parseYouTubeCount("14,523")).toBe(14523);
    expect(parseYouTubeCount("12.4K")).toBe(12400);
    expect(parseYouTubeCount("1,2 M")).toBe(1200000);
    expect(parseYouTubeCount("1843059563")).toBe(1843059563);
  });
});

describe("Simplified agency budget categories", () => {
  it("classifies raw Excel categories into clean agency buckets", () => {
    expect(resolveSimpleBudgetCategory("INFLUENCEURS", "Cachet Gotaga")).toBe(
      "Talents & Influence"
    );
    expect(resolveSimpleBudgetCategory("DEV MAP", "UEFN Fortnite")).toBe(
      "Production & Dev"
    );
    expect(resolveSimpleBudgetCategory("COMMUNICATION", "Key Art & Motion")).toBe(
      "Créa & Contenu"
    );
    expect(resolveSimpleBudgetCategory("RH", "Chef de projet")).toBe(
      "Équipe & Pilotage"
    );
    expect(resolveSimpleBudgetCategory("MEDIA", "Spark Ads TikTok")).toBe(
      "Média & Ads"
    );
  });
});
