export interface ParsedYouTubeUrl {
  videoId: string;
  isShort: boolean;
  canonicalUrl: string;
  thumbnailUrl: string;
}

export interface YouTubeVideoStats {
  videoId: string;
  canonicalUrl: string;
  isShort: boolean;
  title: string;
  channelName: string;
  publishedAt: string | null;
  thumbnailUrl: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  source: "youtube_api" | "youtube_watch" | "youtube_oembed";
}

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function extractYouTubeVideoId(
  rawUrl: string | null | undefined
): ParsedYouTubeUrl | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    const withProto = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    parsed = new URL(withProto);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  let videoId: string | null = null;
  let isShort = false;

  if (host === "youtu.be") {
    const seg = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    if (VIDEO_ID_RE.test(seg)) videoId = seg;
  } else if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtube-nocookie.com"
  ) {
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments[0] === "shorts" && segments[1] && VIDEO_ID_RE.test(segments[1])) {
      videoId = segments[1];
      isShort = true;
    } else if (
      (segments[0] === "embed" || segments[0] === "live" || segments[0] === "v") &&
      segments[1] &&
      VIDEO_ID_RE.test(segments[1])
    ) {
      videoId = segments[1];
    } else {
      const v = parsed.searchParams.get("v");
      if (v && VIDEO_ID_RE.test(v)) videoId = v;
    }
  }

  if (!videoId) return null;
  return {
    videoId,
    isShort,
    canonicalUrl: isShort
      ? `https://www.youtube.com/shorts/${videoId}`
      : `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailUrl: getYouTubeThumbnailUrl(videoId),
  };
}

export function isYouTubeUrl(rawUrl: string | null | undefined): boolean {
  return extractYouTubeVideoId(rawUrl) !== null;
}

/**
 * Parses compact/localized YouTube numbers such as:
 * "14,523", "14 523", "12.4K", "1,2 M", "450 k", "1.3B"
 */
export function parseYouTubeCount(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : null;
  }
  if (!raw) return null;
  const text = String(raw).replace(/\u00a0|\u202f/g, " ").trim();
  if (!text) return null;

  // Compact suffix (K, M, B, Md)
  const compactMatch = text.match(/(\d+(?:[.,]\d+)?)\s*([kKmMbB])\b/);
  if (compactMatch) {
    const base = Number(compactMatch[1].replace(",", "."));
    if (!Number.isFinite(base)) return null;
    const unit = compactMatch[2].toLowerCase();
    const mult = unit === "k" ? 1_000 : unit === "m" ? 1_000_000 : 1_000_000_000;
    return Math.round(base * mult);
  }

  // Exact integer with separators (commas, spaces, dots as thousand separators)
  const digitsMatch = text.match(/\d[\d,.\s]*/);
  if (!digitsMatch) return null;
  const cleaned = digitsMatch[0].replace(/[\s,.]/g, "");
  if (!cleaned) return null;
  const num = Number.parseInt(cleaned, 10);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function extractBalancedJsonObject(
  html: string,
  markers: string[]
): Record<string, unknown> | null {
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx === -1) continue;
    const start = html.indexOf("{", idx + marker.length);
    if (start === -1) continue;

    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          const slice = html.slice(start, i + 1);
          try {
            return JSON.parse(slice) as Record<string, unknown>;
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

function extractCountsFromYtInitialData(
  initialData: Record<string, unknown> | null,
  rawHtml: string
): { likes: number | null; comments: number | null } {
  let likes: number | null = null;
  let comments: number | null = null;

  const serialized = initialData ? JSON.stringify(initialData) : rawHtml;

  // 1. Exact like count from factoidRenderer (modern YouTube description panel)
  const factoidLikes = serialized.match(
    /"factoidRenderer":\{"value":\{"simpleText":"([^"]+)"\},"label":\{"simpleText":"(?:Likes|J'aime)"\}/i
  );
  if (factoidLikes?.[1]) {
    likes = parseYouTubeCount(factoidLikes[1]);
  }

  // 2. Exact like count from accessibility text ("like this video along with 14,523 other people")
  if (likes === null) {
    const accMatch = serialized.match(
      /like this video along with\s+([\d,.\s]+)\s+other/i
    );
    if (accMatch?.[1]) {
      likes = parseYouTubeCount(accMatch[1]);
    }
  }

  // 3. Like count from segmentedLikeDislikeButtonViewModel / toggleButtonViewModel title
  if (likes === null) {
    const toggleMatch = serialized.match(
      /"likeButtonViewModel":\{[\s\S]{0,900}?"title":"([^"]+)"/
    );
    if (toggleMatch?.[1] && /\d/.test(toggleMatch[1])) {
      likes = parseYouTubeCount(toggleMatch[1]);
    }
  }

  // 4. Legacy likes accessibility label ("14,523 likes")
  if (likes === null) {
    const legacyLike = serialized.match(/"label":"([\d,.\s]+)\s+likes"/i);
    if (legacyLike?.[1]) {
      likes = parseYouTubeCount(legacyLike[1]);
    }
  }

  // Comments count: commentsEntryPointHeaderRenderer
  const commentEntry = serialized.match(
    /"commentsEntryPointHeaderRenderer":\{[\s\S]{0,600}?"commentCount":\{"simpleText":"([^"]+)"\}/
  );
  if (commentEntry?.[1]) {
    comments = parseYouTubeCount(commentEntry[1]);
  }

  // Comments count: engagementPanelTitleHeaderRenderer ("Comments" + contextualInfo)
  if (comments === null) {
    const panelComment = serialized.match(
      /"text":"(?:Comments|Commentaires)"[\s\S]{0,250}?"contextualInfo":\{"runs":\[\{"text":"([^"]+)"\}/i
    );
    if (panelComment?.[1]) {
      comments = parseYouTubeCount(panelComment[1]);
    }
  }

  return { likes, comments };
}

async function fetchViaYouTubeDataApi(
  parsed: ParsedYouTubeUrl,
  apiKey: string
): Promise<YouTubeVideoStats | null> {
  const endpoint = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(parsed.videoId)}&key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    items?: Array<{
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
      statistics?: {
        viewCount?: string;
        likeCount?: string;
        commentCount?: string;
      };
    }>;
  };
  const item = json.items?.[0];
  if (!item) return null;

  return {
    videoId: parsed.videoId,
    canonicalUrl: parsed.canonicalUrl,
    isShort: parsed.isShort,
    title: item.snippet?.title?.trim() || "Vidéo YouTube",
    channelName: item.snippet?.channelTitle?.trim() || "Chaîne YouTube",
    publishedAt: item.snippet?.publishedAt ?? null,
    thumbnailUrl:
      item.snippet?.thumbnails?.high?.url ||
      item.snippet?.thumbnails?.medium?.url ||
      parsed.thumbnailUrl,
    views: parseYouTubeCount(item.statistics?.viewCount),
    likes: parseYouTubeCount(item.statistics?.likeCount),
    comments: parseYouTubeCount(item.statistics?.commentCount),
    source: "youtube_api",
  };
}

async function fetchViaYouTubeWatchPage(
  parsed: ParsedYouTubeUrl
): Promise<YouTubeVideoStats | null> {
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(parsed.videoId)}&hl=en&bpctr=9999999999`;
  const res = await fetch(watchUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      Cookie: "CONSENT=YES+cb.20210328-17-p0.en+FX+667; SOCS=CAI",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) return null;
  const html = await res.text();
  if (!html) return null;

  const playerResponse = extractBalancedJsonObject(html, [
    "var ytInitialPlayerResponse = ",
    "ytInitialPlayerResponse = ",
  ]);
  const initialData = extractBalancedJsonObject(html, [
    "var ytInitialData = ",
    "window[\"ytInitialData\"] = ",
    "ytInitialData = ",
  ]);

  const videoDetails = (playerResponse?.videoDetails ?? {}) as Record<
    string,
    unknown
  >;
  const microformat = (
    (playerResponse?.microformat as Record<string, unknown> | undefined)
      ?.playerMicroformatRenderer ?? {}
  ) as Record<string, unknown>;

  const title =
    typeof videoDetails.title === "string" && videoDetails.title.trim()
      ? videoDetails.title.trim()
      : null;
  const channelName =
    typeof videoDetails.author === "string" && videoDetails.author.trim()
      ? videoDetails.author.trim()
      : typeof microformat.ownerChannelName === "string" &&
          microformat.ownerChannelName.trim()
        ? microformat.ownerChannelName.trim()
        : null;

  let views = parseYouTubeCount(
    (videoDetails.viewCount as string | number | undefined) ??
      (microformat.viewCount as string | number | undefined)
  );
  if (views === null) {
    const metaViews = html.match(
      /<meta\s+itemprop="interactionCount"\s+content="(\d+)"/i
    );
    if (metaViews?.[1]) {
      views = parseYouTubeCount(metaViews[1]);
    }
  }

  const publishedAt =
    typeof microformat.publishDate === "string"
      ? microformat.publishDate
      : typeof microformat.uploadDate === "string"
        ? microformat.uploadDate
        : null;

  const { likes, comments } = extractCountsFromYtInitialData(initialData, html);

  if (!title && views === null && likes === null && comments === null) {
    return null;
  }

  return {
    videoId: parsed.videoId,
    canonicalUrl: parsed.canonicalUrl,
    isShort: parsed.isShort,
    title: title ?? "Vidéo YouTube",
    channelName: channelName ?? "Chaîne YouTube",
    publishedAt,
    thumbnailUrl: parsed.thumbnailUrl,
    views,
    likes,
    comments,
    source: "youtube_watch",
  };
}

async function fetchViaYouTubeOEmbed(
  parsed: ParsedYouTubeUrl
): Promise<YouTubeVideoStats | null> {
  const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${parsed.videoId}`
  )}&format=json`;
  const res = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
  };
  return {
    videoId: parsed.videoId,
    canonicalUrl: parsed.canonicalUrl,
    isShort: parsed.isShort,
    title: json.title?.trim() || "Vidéo YouTube",
    channelName: json.author_name?.trim() || "Chaîne YouTube",
    publishedAt: null,
    thumbnailUrl: json.thumbnail_url || parsed.thumbnailUrl,
    views: null,
    likes: null,
    comments: null,
    source: "youtube_oembed",
  };
}

export async function fetchYouTubeVideoStats(
  rawUrl: string
): Promise<YouTubeVideoStats> {
  const parsed = extractYouTubeVideoId(rawUrl);
  if (!parsed) {
    throw new Error(
      "Lien YouTube non reconnu. Formats acceptés : youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/..."
    );
  }

  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (apiKey) {
    try {
      const viaApi = await fetchViaYouTubeDataApi(parsed, apiKey);
      if (viaApi) return viaApi;
    } catch {
      // Fall through to watch-page parser
    }
  }

  try {
    const viaWatch = await fetchViaYouTubeWatchPage(parsed);
    if (viaWatch) return viaWatch;
  } catch {
    // Fall through to oEmbed fallback
  }

  const viaOEmbed = await fetchViaYouTubeOEmbed(parsed);
  if (viaOEmbed) return viaOEmbed;

  throw new Error(
    "Impossible de récupérer les performances de cette vidéo YouTube (vérifiez que la vidéo est publique ou non répertoriée)."
  );
}
