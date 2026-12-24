import {
  MediaItem,
  MediaKind,
  MediaVariant,
  PlatformId,
  ResolvedMedia,
} from '../src/types/media.js';
import {
  assertSafePublicUrl,
  readTextWithLimit,
  safeFetch,
  SecurityUrlError,
} from './security.js';

const DIRECT_EXT_MAP: Record<string, { kind: MediaKind; format: string }> = {
  jpg: { kind: 'image', format: 'jpg' },
  jpeg: { kind: 'image', format: 'jpg' },
  png: { kind: 'image', format: 'png' },
  webp: { kind: 'image', format: 'webp' },
  avif: { kind: 'image', format: 'avif' },
  svg: { kind: 'image', format: 'svg' },
  gif: { kind: 'gif', format: 'gif' },
  mp4: { kind: 'video', format: 'mp4' },
  webm: { kind: 'video', format: 'webm' },
  mov: { kind: 'video', format: 'mov' },
  m4v: { kind: 'video', format: 'mp4' },
  mp3: { kind: 'audio', format: 'mp3' },
  m4a: { kind: 'audio', format: 'm4a' },
  wav: { kind: 'audio', format: 'wav' },
  ogg: { kind: 'audio', format: 'ogg' },
};

const MIME_MAP: Record<string, { kind: MediaKind; format: string }> = {
  'image/jpeg': { kind: 'image', format: 'jpg' },
  'image/jpg': { kind: 'image', format: 'jpg' },
  'image/png': { kind: 'image', format: 'png' },
  'image/webp': { kind: 'image', format: 'webp' },
  'image/avif': { kind: 'image', format: 'avif' },
  'image/svg+xml': { kind: 'image', format: 'svg' },
  'image/gif': { kind: 'gif', format: 'gif' },
  'video/mp4': { kind: 'video', format: 'mp4' },
  'video/webm': { kind: 'video', format: 'webm' },
  'video/quicktime': { kind: 'video', format: 'mov' },
  'audio/mpeg': { kind: 'audio', format: 'mp3' },
  'audio/mp4': { kind: 'audio', format: 'm4a' },
  'audio/wav': { kind: 'audio', format: 'wav' },
  'audio/ogg': { kind: 'audio', format: 'ogg' },
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .trim();
}

function unescapeJsonUrl(raw: string): string {
  return raw
    .replace(/\\u0026/gi, '&')
    .replace(/\\u002f/gi, '/')
    .replace(/\\u003a/gi, ':')
    .replace(/\\u003f/gi, '?')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u0025/gi, '%')
    .replace(/\\\//g, '/');
}

function extractMetaMap(html: string): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  const metaTagRe = /<meta\s+([^>]*?)>/gi;
  let match: RegExpExecArray | null;

  while ((match = metaTagRe.exec(html)) !== null) {
    const attrs = match[1];
    const keyMatch = attrs.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i);
    const valMatch = attrs.match(/content\s*=\s*["']([^"']*)["']/i);
    if (!keyMatch || !valMatch) continue;
    const key = keyMatch[1].toLowerCase().trim();
    const val = decodeHtmlEntities(valMatch[1]);
    if (!val) continue;
    if (!map[key]) map[key] = [];
    map[key].push(val);
  }

  return map;
}

function extractTitle(html: string, meta: Record<string, string[]>, fallback: string): string {
  const candidate =
    meta['og:title']?.[0] ||
    meta['twitter:title']?.[0] ||
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ||
    fallback;
  return decodeHtmlEntities(candidate).slice(0, 140) || fallback;
}

function detectPlatform(url: URL): { id: PlatformId; label: string } {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');

  if (host === 'youtu.be' || host.endsWith('youtube.com')) {
    return { id: 'youtube', label: 'YouTube' };
  }
  if (host === 'instagr.am' || host.endsWith('instagram.com')) {
    return { id: 'instagram', label: 'Instagram' };
  }
  if (host === 'pin.it' || host.includes('pinterest.')) {
    return { id: 'pinterest', label: 'Pinterest' };
  }
  if (
    host === 'x.com' ||
    host.endsWith('.x.com') ||
    host === 'twitter.com' ||
    host.endsWith('.twitter.com') ||
    host === 'fxtwitter.com' ||
    host === 'fixupx.com' ||
    host === 'vxtwitter.com' ||
    host === 'fixvx.com'
  ) {
    return { id: 'twitter', label: 'X (Twitter)' };
  }
  if (host === 'redd.it' || host.endsWith('reddit.com')) {
    return { id: 'reddit', label: 'Reddit' };
  }
  if (host.endsWith('vimeo.com')) {
    return { id: 'vimeo', label: 'Vimeo' };
  }
  if (
    host === 'lnkd.in' ||
    host.endsWith('.lnkd.in') ||
    host === 'linkedin.com' ||
    host.endsWith('.linkedin.com')
  ) {
    return { id: 'linkedin', label: 'LinkedIn' };
  }
  if (host.endsWith('giphy.com')) {
    return { id: 'giphy', label: 'Giphy' };
  }
  if (host.endsWith('tenor.com')) {
    return { id: 'tenor', label: 'Tenor' };
  }
  if (host.endsWith('imgur.com')) {
    return { id: 'imgur', label: 'Imgur' };
  }

  return { id: 'web', label: host };
}

function guessMediaFromUrlPath(url: URL): { kind: MediaKind; format: string } | null {
  const cleanPath = url.pathname.toLowerCase();
  const extMatch = cleanPath.match(/\.([a-z0-9]{2,5})$/);
  if (!extMatch) return null;
  return DIRECT_EXT_MAP[extMatch[1]] ?? null;
}

function filenameFromUrl(url: URL, fallback = 'Direct Media'): string {
  const seg = url.pathname.split('/').filter(Boolean).pop();
  if (!seg) return fallback;
  try {
    return decodeURIComponent(seg).replace(/\.[a-z0-9]{2,5}$/i, '') || fallback;
  } catch {
    return seg;
  }
}

function buildDirectResolved(
  url: string,
  kind: MediaKind,
  format: string,
  title: string,
  sizeBytes?: number
): ResolvedMedia {
  const variant: MediaVariant = {
    id: 'direct-original',
    label: `Original ${format.toUpperCase()}`,
    kind,
    format,
    quality: 'Original',
    sizeBytes,
    hasAudio: kind === 'video' || kind === 'audio',
    url,
    requiresProxy: true,
  };

  return {
    id: `direct-${Date.now()}`,
    sourceUrl: url,
    platform: 'direct',
    platformLabel: 'Direct File',
    title,
    resolvedVia: 'server',
    items: [
      {
        id: 'item-1',
        title,
        kind,
        previewUrl: url,
        thumbnailUrl: kind === 'image' || kind === 'gif' ? url : undefined,
        variants: [variant],
      },
    ],
  };
}

async function tryCobaltExtraction(
  targetUrl: string,
  cobaltBaseUrl?: string
): Promise<ResolvedMedia | null> {
  const endpointBase = (cobaltBaseUrl || process.env.COBALT_API_URL || '').trim();
  if (!endpointBase) return null;

  try {
    const validBase = await assertSafePublicUrl(endpointBase);
    const endpoint = validBase.toString().replace(/\/+$/, '');
    const apiUrls = endpoint.endsWith('/api/json') ? [endpoint] : [endpoint, `${endpoint}/api/json`];

    for (const apiUrl of apiUrls) {
      const { response } = await safeFetch(apiUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: targetUrl,
          videoQuality: '1080',
          filenameStyle: 'pretty',
        }),
        timeoutMs: 9000,
      });

      if (!response.ok) continue;
      const data = (await response.json()) as Record<string, unknown>;
      const status = String(data.status || '');

      if ((status === 'tunnel' || status === 'redirect' || status === 'stream') && typeof data.url === 'string') {
        const mediaUrl = data.url;
        const filename = typeof data.filename === 'string' ? data.filename : 'Extracted Video';
        const isAudio = filename.endsWith('.mp3') || filename.endsWith('.m4a') || filename.endsWith('.ogg');
        const ext = filename.split('.').pop()?.toLowerCase() || (isAudio ? 'mp3' : 'mp4');
        const kind: MediaKind = isAudio ? 'audio' : ext === 'gif' ? 'gif' : 'video';

        return {
          id: `cobalt-${Date.now()}`,
          sourceUrl: targetUrl,
          platform: detectPlatform(new URL(targetUrl)).id,
          platformLabel: detectPlatform(new URL(targetUrl)).label,
          title: filename.replace(/\.[a-z0-9]+$/i, ''),
          resolvedVia: 'cobalt',
          items: [
            {
              id: 'cobalt-main',
              title: filename,
              kind,
              previewUrl: mediaUrl,
              variants: [
                {
                  id: 'cobalt-stream',
                  label: `Best Quality ${ext.toUpperCase()}`,
                  kind,
                  format: ext,
                  quality: 'Best',
                  hasAudio: true,
                  url: mediaUrl,
                  requiresProxy: true,
                },
              ],
            },
          ],
        };
      }

      if (status === 'picker' && Array.isArray(data.picker)) {
        const items: MediaItem[] = [];
        for (let i = 0; i < data.picker.length; i++) {
          const entry = data.picker[i] as Record<string, unknown>;
          if (typeof entry.url !== 'string') continue;
          const entryType = String(entry.type || 'video');
          const kind: MediaKind = entryType === 'photo' ? 'image' : entryType === 'gif' ? 'gif' : 'video';
          const format = kind === 'image' ? 'jpg' : kind === 'gif' ? 'gif' : 'mp4';

          items.push({
            id: `cobalt-picker-${i}`,
            title: `Media Item ${i + 1}`,
            kind,
            previewUrl: entry.url,
            thumbnailUrl: typeof entry.thumb === 'string' ? entry.thumb : undefined,
            variants: [
              {
                id: `cobalt-picker-var-${i}`,
                label: `Original ${format.toUpperCase()}`,
                kind,
                format,
                quality: 'Original',
                hasAudio: kind === 'video',
                url: entry.url,
                requiresProxy: true,
              },
            ],
          });
        }

        if (items.length > 0) {
          const platform = detectPlatform(new URL(targetUrl));
          return {
            id: `cobalt-picker-${Date.now()}`,
            sourceUrl: targetUrl,
            platform: platform.id,
            platformLabel: platform.label,
            title: `${platform.label} Collection (${items.length} items)`,
            resolvedVia: 'cobalt',
            items,
          };
        }
      }
    }
  } catch {
    return null;
  }

  return null;
}

function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  const vParam = url.searchParams.get('v');
  if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;

  const pathMatch = url.pathname.match(/\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
  return pathMatch ? pathMatch[1] : null;
}

interface YouTubeFormatEntry {
  itag?: number;
  url?: string;
  mimeType?: string;
  qualityLabel?: string;
  width?: number;
  height?: number;
  bitrate?: number;
  contentLength?: string;
  signatureCipher?: string;
  cipher?: string;
}

interface YouTubePlayerPayload {
  playabilityStatus?: { status?: string; reason?: string };
  videoDetails?: { title?: string; author?: string; lengthSeconds?: string };
  streamingData?: {
    hlsManifestUrl?: string;
    formats?: YouTubeFormatEntry[];
    adaptiveFormats?: YouTubeFormatEntry[];
  };
}

function appendYouTubeStreamsFromPlayerData(
  playerData: YouTubePlayerPayload,
  variants: MediaVariant[],
  seenUrls: Set<string>
): { title?: string; author?: string; durationSeconds?: number; sawCiphered: boolean } {
  let sawCiphered = false;
  const title = playerData.videoDetails?.title || undefined;
  const author = playerData.videoDetails?.author || undefined;
  const parsedDur = playerData.videoDetails?.lengthSeconds
    ? Number.parseInt(playerData.videoDetails.lengthSeconds, 10)
    : NaN;
  const durationSeconds = Number.isFinite(parsedDur) && parsedDur > 0 ? parsedDur : undefined;

  const formats = playerData.streamingData?.formats ?? [];
  const progressiveCandidates: Array<YouTubeFormatEntry & { url: string; mimeType: string }> = [];
  for (const f of formats) {
    if (!f.url && (f.signatureCipher || f.cipher)) {
      sawCiphered = true;
      continue;
    }
    if (f.url && f.mimeType && !seenUrls.has(f.url)) {
      progressiveCandidates.push(f as YouTubeFormatEntry & { url: string; mimeType: string });
    }
  }

  progressiveCandidates.sort((a, b) => {
    const areaDiff = (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0);
    if (areaDiff !== 0) return areaDiff;
    return (b.bitrate || 0) - (a.bitrate || 0);
  });

  let maxProgressiveHeight = 0;
  for (const f of progressiveCandidates) {
    if (seenUrls.has(f.url)) continue;
    seenUrls.add(f.url);
    const isWebm = f.mimeType.includes('webm');
    const ext = isWebm ? 'webm' : 'mp4';
    const q = f.qualityLabel || (f.height ? `${f.height}p` : 'SD');
    if (f.height && f.height > maxProgressiveHeight) maxProgressiveHeight = f.height;
    const sizeParsed = f.contentLength ? Number.parseInt(f.contentLength, 10) : NaN;
    variants.push({
      id: `yt-prog-${f.itag || q}-${variants.length}`,
      label: `${q} ${ext.toUpperCase()}`,
      kind: 'video',
      format: ext,
      quality: q,
      width: f.width,
      height: f.height,
      sizeBytes: Number.isFinite(sizeParsed) && sizeParsed > 0 ? sizeParsed : undefined,
      hasAudio: true,
      url: f.url,
      requiresProxy: true,
    });
  }

  // Adaptive video-only streams (useful for 1080p/720p when progressive only returns 360p or none)
  const adaptive = playerData.streamingData?.adaptiveFormats ?? [];
  const adaptiveVideoCandidates: Array<YouTubeFormatEntry & { url: string; mimeType: string }> = [];
  for (const f of adaptive) {
    if (!f.url && (f.signatureCipher || f.cipher)) {
      sawCiphered = true;
      continue;
    }
    if (f.url && f.mimeType?.startsWith('video/') && !seenUrls.has(f.url)) {
      adaptiveVideoCandidates.push(f as YouTubeFormatEntry & { url: string; mimeType: string });
    }
  }

  adaptiveVideoCandidates.sort((a, b) => {
    const aMp4 = a.mimeType.includes('mp4') ? 1 : 0;
    const bMp4 = b.mimeType.includes('mp4') ? 1 : 0;
    const hDiff = (b.height || 0) - (a.height || 0);
    if (hDiff !== 0) return hDiff;
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    return (b.bitrate || 0) - (a.bitrate || 0);
  });

  const seenAdaptiveHeights = new Set<string>();
  for (const f of adaptiveVideoCandidates) {
    const h = f.height || 0;
    if (maxProgressiveHeight > 0 && h > 0 && h <= maxProgressiveHeight) continue;
    const isWebm = f.mimeType.includes('webm');
    const ext = isWebm ? 'webm' : 'mp4';
    const q = f.qualityLabel || (h ? `${h}p` : 'HD');
    const key = `${h}-${ext}`;
    if (seenAdaptiveHeights.has(key)) continue;
    seenAdaptiveHeights.add(key);
    seenUrls.add(f.url);
    const sizeParsed = f.contentLength ? Number.parseInt(f.contentLength, 10) : NaN;
    variants.push({
      id: `yt-adap-${f.itag || q}-${variants.length}`,
      label: `${q} ${ext.toUpperCase()} (Video only)`,
      kind: 'video',
      format: ext,
      quality: q,
      width: f.width,
      height: f.height,
      sizeBytes: Number.isFinite(sizeParsed) && sizeParsed > 0 ? sizeParsed : undefined,
      hasAudio: false,
      url: f.url,
      requiresProxy: true,
    });
    if (seenAdaptiveHeights.size >= 3) break;
  }

  // Best adaptive audio-only stream
  const audioOnly = adaptive
    .filter((f): f is YouTubeFormatEntry & { url: string; mimeType: string } => Boolean(f.url && f.mimeType?.startsWith('audio/')))
    .sort((a, b) => {
      const aM4a = a.mimeType.includes('mp4') ? 1 : 0;
      const bM4a = b.mimeType.includes('mp4') ? 1 : 0;
      if (aM4a !== bM4a) return bM4a - aM4a;
      return (b.bitrate || Number(b.contentLength || 0)) - (a.bitrate || Number(a.contentLength || 0));
    })[0];

  if (audioOnly && !seenUrls.has(audioOnly.url)) {
    seenUrls.add(audioOnly.url);
    const isWebmAudio = audioOnly.mimeType.includes('webm');
    const ext = isWebmAudio ? 'webm' : 'm4a';
    const sizeParsed = audioOnly.contentLength ? Number.parseInt(audioOnly.contentLength, 10) : NaN;
    variants.push({
      id: `yt-audio-${audioOnly.itag || 'best'}`,
      label: `Audio Only ${ext.toUpperCase()}`,
      kind: 'audio',
      format: ext,
      quality: 'Audio',
      sizeBytes: Number.isFinite(sizeParsed) && sizeParsed > 0 ? sizeParsed : undefined,
      hasAudio: true,
      url: audioOnly.url,
      requiresProxy: true,
    });
  }

  // HLS manifest fallback if no direct video stream was extracted
  const hlsUrl = playerData.streamingData?.hlsManifestUrl;
  if (hlsUrl && !seenUrls.has(hlsUrl) && !variants.some((v) => v.kind === 'video')) {
    seenUrls.add(hlsUrl);
    variants.push({
      id: 'yt-hls-master',
      label: 'HLS Stream M3U8',
      kind: 'video',
      format: 'm3u8',
      quality: 'HLS',
      hasAudio: true,
      url: hlsUrl,
      requiresProxy: true,
    });
  }

  return { title, author, durationSeconds, sawCiphered };
}

function parseJsonObjectAfterMarker(text: string, markerRegex: RegExp): unknown | null {
  const match = markerRegex.exec(text);
  if (!match) return null;
  const start = text.indexOf('{', match.index + match[0].length - 1);
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function tryConfiguredInvidiousYouTube(
  videoId: string,
  baseUrlRaw: string
): Promise<{ variants: MediaVariant[]; title?: string; author?: string; durationSeconds?: number } | null> {
  const trimmed = baseUrlRaw.trim();
  if (!trimmed) return null;
  try {
    const base = (await assertSafePublicUrl(trimmed)).toString().replace(/\/+$/, '');
    const { response } = await safeFetch(`${base}/api/v1/videos/${encodeURIComponent(videoId)}`, {
      headers: { Accept: 'application/json' },
      timeoutMs: 8000,
    });
    if (!response.ok) return null;
    const json = (await response.json()) as {
      title?: string;
      author?: string;
      lengthSeconds?: number;
      formatStreams?: Array<{ url?: string; container?: string; qualityLabel?: string; resolution?: string; size?: string }>;
      adaptiveFormats?: Array<{ url?: string; type?: string; container?: string; qualityLabel?: string; size?: string; clen?: string }>;
    };

    const variants: MediaVariant[] = [];
    for (const f of json.formatStreams ?? []) {
      if (!f.url) continue;
      const ext = (f.container || 'mp4').toLowerCase();
      const q = f.qualityLabel || f.resolution || 'HD';
      const sizeBytes = f.size ? Number.parseInt(f.size, 10) : NaN;
      variants.push({
        id: `yt-inv-${variants.length}`,
        label: `${q} ${ext.toUpperCase()}`,
        kind: 'video',
        format: ext,
        quality: q,
        sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : undefined,
        hasAudio: true,
        url: f.url,
        requiresProxy: true,
      });
    }

    const bestAudio = (json.adaptiveFormats ?? [])
      .filter((f) => f.url && f.type?.startsWith('audio/'))
      .sort((a, b) => Number(b.clen || 0) - Number(a.clen || 0))[0];
    if (bestAudio?.url) {
      const ext = bestAudio.type?.includes('webm') ? 'webm' : 'm4a';
      const sizeBytes = bestAudio.clen ? Number.parseInt(bestAudio.clen, 10) : NaN;
      variants.push({
        id: 'yt-inv-audio',
        label: `Audio Only ${ext.toUpperCase()}`,
        kind: 'audio',
        format: ext,
        quality: 'Audio',
        sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : undefined,
        hasAudio: true,
        url: bestAudio.url,
        requiresProxy: true,
      });
    }

    if (variants.length === 0) return null;
    return {
      variants,
      title: json.title,
      author: json.author,
      durationSeconds: typeof json.lengthSeconds === 'number' ? json.lengthSeconds : undefined,
    };
  } catch {
    return null;
  }
}

async function tryConfiguredPipedYouTube(
  videoId: string,
  baseUrlRaw: string
): Promise<{ variants: MediaVariant[]; title?: string; author?: string; durationSeconds?: number } | null> {
  const trimmed = baseUrlRaw.trim();
  if (!trimmed) return null;
  try {
    const base = (await assertSafePublicUrl(trimmed)).toString().replace(/\/+$/, '');
    const { response } = await safeFetch(`${base}/streams/${encodeURIComponent(videoId)}`, {
      headers: { Accept: 'application/json' },
      timeoutMs: 8000,
    });
    if (!response.ok) return null;
    const json = (await response.json()) as {
      title?: string;
      uploader?: string;
      duration?: number;
      videoStreams?: Array<{ url?: string; format?: string; quality?: string; width?: number; height?: number; videoOnly?: boolean }>;
      audioStreams?: Array<{ url?: string; format?: string; bitrate?: number }>;
    };

    const variants: MediaVariant[] = [];
    const sortedVideos = [...(json.videoStreams ?? [])]
      .filter((v): v is NonNullable<typeof v> & { url: string } => Boolean(v?.url))
      .sort((a, b) => {
        if (Boolean(a.videoOnly) !== Boolean(b.videoOnly)) return a.videoOnly ? 1 : -1;
        return (b.height || 0) - (a.height || 0);
      });

    for (const v of sortedVideos.slice(0, 6)) {
      const ext = (v.format || 'mp4').toLowerCase() === 'mpeg_4' ? 'mp4' : (v.format || 'mp4').toLowerCase();
      const q = v.quality || (v.height ? `${v.height}p` : 'HD');
      variants.push({
        id: `yt-piped-vid-${variants.length}`,
        label: v.videoOnly ? `${q} ${ext.toUpperCase()} (Video only)` : `${q} ${ext.toUpperCase()}`,
        kind: 'video',
        format: ext,
        quality: q,
        width: v.width,
        height: v.height,
        hasAudio: !v.videoOnly,
        url: v.url,
        requiresProxy: true,
      });
    }

    const bestAudio = [...(json.audioStreams ?? [])]
      .filter((a): a is NonNullable<typeof a> & { url: string } => Boolean(a?.url))
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
    if (bestAudio) {
      const ext = (bestAudio.format || 'm4a').toLowerCase() === 'webm' ? 'webm' : 'm4a';
      variants.push({
        id: 'yt-piped-audio',
        label: `Audio Only ${ext.toUpperCase()}`,
        kind: 'audio',
        format: ext,
        quality: 'Audio',
        hasAudio: true,
        url: bestAudio.url,
        requiresProxy: true,
      });
    }

    if (variants.length === 0) return null;
    return {
      variants,
      title: json.title,
      author: json.uploader,
      durationSeconds: typeof json.duration === 'number' ? json.duration : undefined,
    };
  } catch {
    return null;
  }
}

async function extractYouTube(url: URL): Promise<ResolvedMedia | null> {
  const videoId = extractYouTubeVideoId(url);
  if (!videoId) return null;

  let title = 'YouTube Video';
  let author: string | undefined;
  let durationSeconds: number | undefined;
  const maxThumb = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
  const sdThumb = `https://i.ytimg.com/vi/${videoId}/sddefault.jpg`;
  const hqThumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  let previewThumb = hqThumb;
  let thumbWidth = 480;
  let thumbHeight = 360;

  // Stage 1: Fetch oEmbed metadata and best thumbnail availability in parallel
  let oembedThumb: string | undefined;
  let probedThumb: { url: string; w: number; h: number } | undefined;

  await Promise.all([
    (async () => {
      try {
        const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
          `https://www.youtube.com/watch?v=${videoId}`
        )}&format=json`;
        const { response } = await safeFetch(oembedUrl, { timeoutMs: 5000 });
        if (response.ok) {
          const oembed = (await response.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
          };
          if (oembed.title) title = oembed.title;
          if (oembed.author_name) author = oembed.author_name;
          if (oembed.thumbnail_url) oembedThumb = oembed.thumbnail_url;
        }
      } catch {
        // Continue to stream lookup
      }
    })(),
    (async () => {
      for (const candidate of [
        { url: maxThumb, w: 1280, h: 720 },
        { url: sdThumb, w: 640, h: 480 },
      ]) {
        try {
          const { response } = await safeFetch(candidate.url, { method: 'HEAD', timeoutMs: 3000 });
          if (response.ok) {
            probedThumb = candidate;
            break;
          }
        } catch {
          // Try next thumbnail tier
        }
      }
    })(),
  ]);

  if (probedThumb) {
    previewThumb = probedThumb.url;
    thumbWidth = probedThumb.w;
    thumbHeight = probedThumb.h;
  } else if (oembedThumb) {
    previewThumb = oembedThumb;
  }

  const variants: MediaVariant[] = [];
  const seenUrls = new Set<string>();
  let visitorData = '';
  let sawBotBlock = false;
  let sawCiphered = false;
  let lastPlayabilityReason = '';

  // Stage 2: Optional self-hosted Invidious / Piped backends (configured via environment)
  const invidiousUrl = (process.env.INVIDIOUS_API_URL || '').trim();
  if (invidiousUrl) {
    const invResult = await tryConfiguredInvidiousYouTube(videoId, invidiousUrl);
    if (invResult) {
      variants.push(...invResult.variants);
      if (invResult.title) title = invResult.title;
      if (invResult.author) author = invResult.author;
      if (invResult.durationSeconds) durationSeconds = invResult.durationSeconds;
    }
  }

  const pipedUrl = (process.env.PIPED_API_URL || '').trim();
  if (variants.length === 0 && pipedUrl) {
    const pipedResult = await tryConfiguredPipedYouTube(videoId, pipedUrl);
    if (pipedResult) {
      variants.push(...pipedResult.variants);
      if (pipedResult.title) title = pipedResult.title;
      if (pipedResult.author) author = pipedResult.author;
      if (pipedResult.durationSeconds) durationSeconds = pipedResult.durationSeconds;
    }
  }

  // Stage 3: Inspect watch page for visitorData & inline ytInitialPlayerResponse
  if (!variants.some((v) => v.kind === 'video')) {
    try {
      const { response } = await safeFetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        timeoutMs: 8000,
      });
      if (response.ok) {
        const html = await readTextWithLimit(response, 3_000_000);
        const vdMatch =
          html.match(/"VISITOR_DATA"\s*:\s*"([^"]+)"/) ||
          html.match(/"visitorData"\s*:\s*"([^"]+)"/);
        if (vdMatch) visitorData = vdMatch[1];

        const initialPlayer = parseJsonObjectAfterMarker(
          html,
          /var\s+ytInitialPlayerResponse\s*=\s*\{/
        ) as YouTubePlayerPayload | null;
        if (initialPlayer) {
          const status = initialPlayer.playabilityStatus?.status;
          const reason = initialPlayer.playabilityStatus?.reason || '';
          if (status === 'LOGIN_REQUIRED' && /bot|sign in/i.test(reason)) {
            sawBotBlock = true;
          }
          if (reason) lastPlayabilityReason = reason;
          const extracted = appendYouTubeStreamsFromPlayerData(initialPlayer, variants, seenUrls);
          if (extracted.title) title = extracted.title;
          if (extracted.author) author = extracted.author;
          if (extracted.durationSeconds) durationSeconds = extracted.durationSeconds;
          if (extracted.sawCiphered) sawCiphered = true;
        }
      }
    } catch {
      // Proceed to Innertube client profiles
    }
  }

  // Stage 4: Query Innertube player API with current client profiles
  if (!variants.some((v) => v.kind === 'video')) {
    const clientContexts: Array<{
      clientName: string;
      clientNameHeader: string;
      clientVersion: string;
      userAgent: string;
      extraClient?: Record<string, unknown>;
    }> = [
      {
        clientName: 'IOS',
        clientNameHeader: '5',
        clientVersion: '20.10.4',
        userAgent: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
        extraClient: { deviceMake: 'Apple', deviceModel: 'iPhone16,2' },
      },
      {
        clientName: 'ANDROID',
        clientNameHeader: '3',
        clientVersion: '20.10.38',
        userAgent: 'com.google.android.youtube/20.10.38 (Linux; U; Android 15) gzip',
        extraClient: { androidSdkVersion: 35 },
      },
      {
        clientName: 'ANDROID_VR',
        clientNameHeader: '28',
        clientVersion: '1.62.27',
        userAgent:
          'com.google.android.apps.youtube.vr.oculus/1.62.27 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
        extraClient: { deviceMake: 'Oculus', deviceModel: 'Quest 3', androidSdkVersion: 32 },
      },
      {
        clientName: 'MWEB',
        clientNameHeader: '2',
        clientVersion: '2.20250315.01.00',
        userAgent:
          'Mozilla/5.0 (iPad; CPU OS 16_7_10 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
      },
      {
        clientName: 'TVHTML5',
        clientNameHeader: '7',
        clientVersion: '7.20250312.16.00',
        userAgent: 'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version',
      },
    ];

    for (const client of clientContexts) {
      if (variants.some((v) => v.kind === 'video')) break;
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'User-Agent': client.userAgent,
          Origin: 'https://www.youtube.com',
          'X-YouTube-Client-Name': client.clientNameHeader,
          'X-YouTube-Client-Version': client.clientVersion,
        };
        if (visitorData) {
          headers['X-Goog-Visitor-Id'] = visitorData;
        }

        const { response } = await safeFetch(
          'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              videoId,
              context: {
                client: {
                  clientName: client.clientName,
                  clientVersion: client.clientVersion,
                  ...(client.extraClient ?? {}),
                  ...(visitorData ? { visitorData } : {}),
                  hl: 'en',
                  gl: 'US',
                },
              },
              contentCheckOk: true,
              racyCheckOk: true,
            }),
            timeoutMs: 6500,
          }
        );

        if (!response.ok) continue;
        const playerData = (await response.json()) as YouTubePlayerPayload;
        const status = playerData.playabilityStatus?.status;
        const reason = playerData.playabilityStatus?.reason || '';
        if (status === 'LOGIN_REQUIRED' && /bot|sign in/i.test(reason)) {
          sawBotBlock = true;
        }
        if (reason) lastPlayabilityReason = reason;

        const extracted = appendYouTubeStreamsFromPlayerData(playerData, variants, seenUrls);
        if (extracted.title) title = extracted.title;
        if (extracted.author) author = extracted.author;
        if (extracted.durationSeconds) durationSeconds = extracted.durationSeconds;
        if (extracted.sawCiphered) sawCiphered = true;
      } catch {
        // Try next client profile
      }
    }
  }

  // Always offer the high-resolution video cover image as a downloadable option
  variants.push({
    id: 'yt-thumb-hq',
    label: 'Cover Artwork JPG',
    kind: 'image',
    format: 'jpg',
    quality: `${thumbWidth}×${thumbHeight}`,
    width: thumbWidth,
    height: thumbHeight,
    url: previewThumb,
    requiresProxy: false,
  });

  const hasVideoStream = variants.some((v) => v.kind === 'video');
  const primaryVideo = variants.find((v) => v.kind === 'video');

  let notice: string | undefined;
  if (!hasVideoStream) {
    if (sawBotBlock) {
      notice =
        'YouTube blocked anonymous video downloads from this cloud server IP ("Sign in to confirm you\'re not a bot"). The high-resolution cover artwork is ready below. To download full YouTube videos on a hosted server, connect a self-hosted Cobalt instance in Preferences (or configure INVIDIOUS_API_URL / PIPED_API_URL).';
    } else if (sawCiphered) {
      notice =
        'YouTube returned encrypted stream signatures for this video without a direct playable URL. The cover artwork is ready below, or connect a self-hosted Cobalt instance in Preferences for full video downloads.';
    } else if (lastPlayabilityReason) {
      notice = `YouTube did not expose a direct video stream (${lastPlayabilityReason}). The cover artwork is ready below, or configure a Cobalt API URL in Preferences.`;
    } else {
      notice =
        'YouTube did not expose direct video streams from this server IP. High-resolution cover artwork is ready below, or configure a self-hosted Cobalt endpoint in Preferences for full video extraction.';
    }
  }

  return {
    id: `yt-${videoId}`,
    sourceUrl: url.toString(),
    platform: 'youtube',
    platformLabel: 'YouTube',
    title,
    author,
    durationSeconds,
    resolvedVia: 'server',
    notice,
    items: [
      {
        id: `yt-item-${videoId}`,
        title,
        kind: hasVideoStream ? 'video' : 'image',
        previewUrl: primaryVideo ? primaryVideo.url : previewThumb,
        thumbnailUrl: previewThumb,
        variants,
      },
    ],
  };
}

interface DiscoveredPinterestVideo {
  url: string;
  format: 'mp4' | 'm3u8';
  width?: number;
  height?: number;
  durationSeconds?: number;
  sizeBytes?: number;
  qualityKey?: string;
}

function extractPinterestPinId(url: URL): string | null {
  const pathMatch = url.pathname.match(/\/pin\/(?:[^/]+--)?(\d{6,24})/i);
  if (pathMatch) return pathMatch[1];
  const digitsMatch = url.pathname.match(/\/(\d{8,24})\/?$/);
  if (digitsMatch) return digitsMatch[1];
  return null;
}

function normalizeDurationSeconds(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    // Pinterest video_list duration values are usually milliseconds (e.g. 15430)
    return raw > 1000 ? Math.round(raw / 1000) : Math.round(raw);
  }
  if (typeof raw === 'string') {
    const isoMatch = raw.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
    if (isoMatch) {
      const h = Number.parseInt(isoMatch[1] || '0', 10);
      const m = Number.parseInt(isoMatch[2] || '0', 10);
      const s = Number.parseFloat(isoMatch[3] || '0');
      const total = Math.round(h * 3600 + m * 60 + s);
      return total > 0 ? total : undefined;
    }
    const numeric = Number.parseFloat(raw);
    if (Number.isFinite(numeric) && numeric > 0) {
      return numeric > 1000 ? Math.round(numeric / 1000) : Math.round(numeric);
    }
  }
  return undefined;
}

function inferPinterestVideoFormat(url: string): 'mp4' | 'm3u8' | null {
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.mp4')) return 'mp4';
  if (clean.endsWith('.m3u8')) return 'm3u8';
  return null;
}

function inferQualityScore(v: DiscoveredPinterestVideo): number {
  if (v.width && v.height) return v.width * v.height;
  const fromKey = v.qualityKey?.match(/(\d{3,4})p/i)?.[1];
  if (fromKey) {
    const h = Number.parseInt(fromKey, 10);
    return h * h;
  }
  const fromUrl = v.url.match(/\/(\d{3,4})p\//i)?.[1];
  if (fromUrl) {
    const h = Number.parseInt(fromUrl, 10);
    return h * h;
  }
  if (/expMp4/i.test(v.url)) return 720 * 720;
  return 0;
}

function inferQualityLabel(v: DiscoveredPinterestVideo): string {
  if (v.format === 'm3u8') return 'HLS Adaptive';
  if (v.height && v.width) {
    const shortEdge = Math.min(v.width, v.height);
    if (shortEdge >= 1000) return '1080p';
    if (shortEdge >= 700) return '720p';
    if (shortEdge >= 500) return '540p';
    if (shortEdge >= 440) return '480p';
    if (shortEdge >= 320) return '360p';
    return `${v.height}p`;
  }
  const urlMatch = v.url.match(/\/(\d{3,4})p\//i);
  if (urlMatch) return `${urlMatch[1]}p`;
  if (v.qualityKey && /^V_\d{3,4}P$/i.test(v.qualityKey)) {
    return `${v.qualityKey.replace(/^V_/i, '').replace(/P$/i, '')}p`;
  }
  return 'HD';
}

function collectPinterestDataFromObject(
  node: unknown,
  videos: DiscoveredPinterestVideo[],
  images: Set<string>,
  metaOut: { title?: string; author?: string; durationSeconds?: number; sawVideoSignal: boolean },
  targetPinId: string | null,
  visited: Set<object>,
  depth = 0
): void {
  if (!node || typeof node !== 'object' || depth > 18) return;
  if (visited.has(node as object)) return;
  visited.add(node as object);

  if (Array.isArray(node)) {
    for (const item of node) {
      collectPinterestDataFromObject(item, videos, images, metaOut, targetPinId, visited, depth + 1);
    }
    return;
  }

  const record = node as Record<string, unknown>;

  // Capture metadata if this looks like the target pin object
  const nodeId = typeof record.id === 'string' || typeof record.id === 'number'
    ? String(record.id)
    : null;
  const isTargetPin = !targetPinId || nodeId === targetPinId;

  if (record.is_video === true && isTargetPin) {
    metaOut.sawVideoSignal = true;
  }

  if (isTargetPin) {
    if (!metaOut.title) {
      const candidateTitle =
        (typeof record.title === 'string' && record.title.trim()) ||
        (typeof record.grid_title === 'string' && record.grid_title.trim()) ||
        (typeof record.closeup_unified_title === 'string' && record.closeup_unified_title.trim()) ||
        (typeof record.name === 'string' && record.name.trim()) ||
        '';
      if (candidateTitle && candidateTitle.length < 180) {
        metaOut.title = candidateTitle;
      }
    }

    if (!metaOut.author && record.pinner && typeof record.pinner === 'object') {
      const pinner = record.pinner as Record<string, unknown>;
      const author =
        (typeof pinner.full_name === 'string' && pinner.full_name.trim()) ||
        (typeof pinner.username === 'string' && pinner.username.trim()) ||
        '';
      if (author) metaOut.author = author;
    }

    if (record.images && typeof record.images === 'object') {
      const imgs = record.images as Record<string, unknown>;
      for (const sizeKey of ['orig', '1200x', '736x', '564x']) {
        const entry = imgs[sizeKey];
        if (entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>).url === 'string') {
          images.add((entry as Record<string, unknown>).url as string);
        }
      }
    }
  }

  // Extract JSON-LD VideoObject
  if (record['@type'] === 'VideoObject') {
    metaOut.sawVideoSignal = true;
    const contentUrl = typeof record.contentUrl === 'string' ? record.contentUrl : undefined;
    const dur = normalizeDurationSeconds(record.duration);
    if (dur && !metaOut.durationSeconds) metaOut.durationSeconds = dur;
    if (contentUrl) {
      const fmt = inferPinterestVideoFormat(contentUrl);
      if (fmt) {
        videos.push({
          url: contentUrl,
          format: fmt,
          durationSeconds: dur,
          qualityKey: 'LD_VIDEO',
        });
      }
    }
    if (typeof record.thumbnailUrl === 'string') {
      images.add(record.thumbnailUrl);
    }
  }

  // Extract Pinterest video_list entries (standard pins & story_pin_data blocks)
  if (record.video_list && typeof record.video_list === 'object' && !Array.isArray(record.video_list)) {
    metaOut.sawVideoSignal = true;
    const videoList = record.video_list as Record<string, unknown>;
    for (const [key, val] of Object.entries(videoList)) {
      if (!val || typeof val !== 'object') continue;
      const entry = val as Record<string, unknown>;
      if (typeof entry.url !== 'string') continue;
      const cleanUrl = unescapeJsonUrl(entry.url.trim());
      const fmt = inferPinterestVideoFormat(cleanUrl);
      if (!fmt) continue;

      const width = typeof entry.width === 'number' && entry.width > 0 ? entry.width : undefined;
      const height = typeof entry.height === 'number' && entry.height > 0 ? entry.height : undefined;
      const dur = normalizeDurationSeconds(entry.duration);
      if (dur && !metaOut.durationSeconds) metaOut.durationSeconds = dur;

      if (typeof entry.thumbnail === 'string') {
        images.add(unescapeJsonUrl(entry.thumbnail));
      }

      videos.push({
        url: cleanUrl,
        format: fmt,
        width,
        height,
        durationSeconds: dur,
        qualityKey: key,
      });
    }
  }

  // Only skip descending into unrelated pin records (not nested video/story objects that also carry numeric IDs)
  const looksLikeDistinctPin =
    Boolean(targetPinId && nodeId && /^\d{8,24}$/.test(nodeId) && nodeId !== targetPinId) &&
    ('pinner' in record || 'grid_title' in record || 'closeup_unified_title' in record || 'repin_count' in record);

  if (looksLikeDistinctPin) {
    return;
  }

  for (const [k, v] of Object.entries(record)) {
    // Skip massive feed/recommendation arrays to stay laser-focused on the requested pin
    if (
      k === 'related_pins' ||
      k === 'more_ideas' ||
      k === 'recommended_boards' ||
      k === 'homefeed' ||
      k === 'search'
    ) {
      continue;
    }
    // In maps keyed by pin ID (like initialReduxState.pins), skip other pins
    if (k === 'pins' && v && typeof v === 'object' && !Array.isArray(v) && targetPinId) {
      const pinsMap = v as Record<string, unknown>;
      if (targetPinId in pinsMap) {
        collectPinterestDataFromObject(pinsMap[targetPinId], videos, images, metaOut, targetPinId, visited, depth + 1);
        continue;
      }
    }
    collectPinterestDataFromObject(v, videos, images, metaOut, targetPinId, visited, depth + 1);
  }
}

function deriveMp4CandidatesFromHls(hlsUrl: string): string[] {
  const candidates = new Set<string>();
  const [basePath, query] = hlsUrl.split('?');
  if (!basePath.toLowerCase().endsWith('.m3u8')) return [];

  const qSuffix = query ? `?${query}` : '';
  const cleanedStem = basePath
    .replace(/\.m3u8$/i, '')
    .replace(/_(?:720w|540w|480w|360w|240w|t\d+)$/i, '');

  const addCandidate = (path: string) => {
    candidates.add(`${path}${qSuffix}`);
  };

  if (/\/hls\//i.test(basePath)) {
    addCandidate(cleanedStem.replace(/\/hls\//i, '/720p/') + '.mp4');
    addCandidate(cleanedStem.replace(/\/hls\//i, '/expMp4/') + '.mp4');
    addCandidate(cleanedStem.replace(/\/hls\//i, '/expMp4/') + '_720w.mp4');
    addCandidate(basePath.replace(/\/hls\//i, '/720p/').replace(/\.m3u8$/i, '.mp4'));
  }

  if (/\/mc\/hls\//i.test(basePath)) {
    addCandidate(cleanedStem.replace(/\/mc\/hls\//i, '/mc/720p/') + '.mp4');
    addCandidate(cleanedStem.replace(/\/mc\/hls\//i, '/mc/expMp4/') + '_t4.mp4');
    addCandidate(cleanedStem.replace(/\/mc\/hls\//i, '/mc/expMp4/') + '.mp4');
  }

  if (/\/iht\/hls\//i.test(basePath)) {
    addCandidate(cleanedStem.replace(/\/iht\/hls\//i, '/iht/expMp4/') + '.mp4');
    addCandidate(cleanedStem.replace(/\/iht\/hls\//i, '/iht/720p/') + '.mp4');
  }

  return Array.from(candidates);
}

async function probeVideoUrlHead(
  videoUrl: string
): Promise<{ ok: boolean; sizeBytes?: number; contentType?: string }> {
  try {
    const { response } = await safeFetch(videoUrl, {
      method: 'HEAD',
      headers: {
        Referer: 'https://www.pinterest.com/',
        Origin: 'https://www.pinterest.com',
      },
      timeoutMs: 3500,
    });
    if (!response.ok) return { ok: false };
    const ct = (response.headers.get('content-type') || '').toLowerCase();
    if (ct && !ct.includes('video') && !ct.includes('octet-stream') && !ct.includes('mpegurl')) {
      return { ok: false };
    }
    const len = response.headers.get('content-length');
    const parsedLen = len ? Number.parseInt(len, 10) : undefined;
    return {
      ok: true,
      contentType: ct,
      sizeBytes: parsedLen && Number.isFinite(parsedLen) && parsedLen > 0 ? parsedLen : undefined,
    };
  } catch {
    return { ok: false };
  }
}

async function extractPinterest(url: URL): Promise<ResolvedMedia | null> {
  const discoveredVideos: DiscoveredPinterestVideo[] = [];
  const imageCandidates = new Set<string>();
  const metaOut: { title?: string; author?: string; durationSeconds?: number; sawVideoSignal: boolean } = {
    sawVideoSignal: false,
  };

  let canonicalUrl = url.toString();
  let pinId = extractPinterestPinId(url);

  // Resolve pin.it short links or regional domains safely to grab the canonical Pin ID
  if (!pinId) {
    try {
      const { response, finalUrl } = await safeFetch(url.toString(), {
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        timeoutMs: 8000,
      });
      canonicalUrl = finalUrl;
      pinId = extractPinterestPinId(new URL(finalUrl));
      // Drain body cleanly only if we got HTML directly
      if (response.ok) {
        const quickHtml = await readTextWithLimit(response, 4_500_000);
        parsePinterestHtml(quickHtml, discoveredVideos, imageCandidates, metaOut, pinId);
      }
    } catch {
      // Proceed to remaining stages
    }
  }

  const normalizedPinPageUrl = pinId
    ? `https://www.pinterest.com/pin/${pinId}/`
    : canonicalUrl;

  // Stage 1: Query Pinterest's structured PinResource JSON API when we have a Pin ID
  if (pinId) {
    try {
      const resourceData = JSON.stringify({
        options: {
          id: pinId,
          field_set_key: 'detailed',
          noCache: true,
        },
        context: {},
      });
      const apiUrl = `https://www.pinterest.com/resource/PinResource/get/?source_url=${encodeURIComponent(
        `/pin/${pinId}/`
      )}&data=${encodeURIComponent(resourceData)}`;

      const { response } = await safeFetch(apiUrl, {
        headers: {
          Accept: 'application/json, text/javascript, */*; q=0.01',
          'Accept-Language': 'en-US,en;q=0.9',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Pinterest-AppState': 'active',
          'X-Pinterest-PWS-Handler': 'www/pin/[id].js',
          'X-Pinterest-Source-Url': `/pin/${pinId}/`,
          Referer: normalizedPinPageUrl,
          Origin: 'https://www.pinterest.com',
        },
        timeoutMs: 8000,
      });

      if (response.ok) {
        const text = await readTextWithLimit(response, 3_000_000);
        const parsed = JSON.parse(text) as { resource_response?: { data?: unknown } };
        if (parsed?.resource_response?.data) {
          collectPinterestDataFromObject(
            parsed.resource_response.data,
            discoveredVideos,
            imageCandidates,
            metaOut,
            pinId,
            new Set<object>()
          );
        }
      }
    } catch {
      // Fall back to HTML extraction
    }
  }

  // Stage 2: Fetch and parse full Pin HTML (expanded cap so __PWS_DATA__ & relay JSON are never truncated)
  if (discoveredVideos.filter((v) => v.format === 'mp4').length === 0) {
    try {
      const { response, finalUrl } = await safeFetch(normalizedPinPageUrl, {
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Cache-Control': 'no-cache',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none',
          'Upgrade-Insecure-Requests': '1',
        },
        timeoutMs: 10000,
      });

      if (response.ok) {
        canonicalUrl = finalUrl;
        const html = await readTextWithLimit(response, 6_000_000);
        parsePinterestHtml(html, discoveredVideos, imageCandidates, metaOut, pinId);
      }
    } catch {
      // Continue with whatever Stage 1 discovered
    }
  }

  // Stage 2b: Try Pinterest embed widget endpoint as a lightweight secondary source for videos
  if (pinId && discoveredVideos.filter((v) => v.format === 'mp4').length === 0) {
    try {
      const pidgetUrl = `https://widgets.pinterest.com/v3/pidgets/pins/info/?pin_ids=${encodeURIComponent(pinId)}`;
      const { response } = await safeFetch(pidgetUrl, {
        headers: { Accept: 'application/json' },
        timeoutMs: 5000,
      });
      if (response.ok) {
        const text = await readTextWithLimit(response, 1_500_000);
        const json = JSON.parse(text) as { data?: unknown };
        if (json?.data) {
          collectPinterestDataFromObject(
            json.data,
            discoveredVideos,
            imageCandidates,
            metaOut,
            pinId,
            new Set<object>()
          );
        }
      }
    } catch {
      // Optional secondary source
    }
  }

  // Deduplicate discovered videos by normalized base URL
  const videoMap = new Map<string, DiscoveredPinterestVideo>();
  for (const v of discoveredVideos) {
    const existing = videoMap.get(v.url);
    if (!existing || inferQualityScore(v) > inferQualityScore(existing)) {
      videoMap.set(v.url, v);
    }
  }

  // Stage 3: If no MP4 was discovered yet (or only HLS .m3u8 exists), derive & probe MP4 equivalents
  const hasMp4Already = Array.from(videoMap.values()).some((v) => v.format === 'mp4');
  if (!hasMp4Already) {
    const hlsUrls = Array.from(videoMap.values())
      .filter((v) => v.format === 'm3u8')
      .map((v) => v.url);

    const mp4Candidates = new Set<string>();
    for (const hls of hlsUrls) {
      for (const candidate of deriveMp4CandidatesFromHls(hls)) {
        if (!videoMap.has(candidate)) mp4Candidates.add(candidate);
      }
    }

    const probes = Array.from(mp4Candidates).slice(0, 8);
    const probeResults = await Promise.all(
      probes.map(async (candidate) => ({
        url: candidate,
        result: await probeVideoUrlHead(candidate),
      }))
    );

    for (const { url: candidateUrl, result } of probeResults) {
      if (result.ok) {
        videoMap.set(candidateUrl, {
          url: candidateUrl,
          format: 'mp4',
          sizeBytes: result.sizeBytes,
          qualityKey: candidateUrl.includes('/720p/') ? 'V_720P' : 'V_EXP7',
        });
      }
    }
  }

  // Probe HEAD size for top MP4 candidates missing sizeBytes (parallel, capped)
  const sortedVideos = Array.from(videoMap.values()).sort((a, b) => {
    if (a.format !== b.format) return a.format === 'mp4' ? -1 : 1;
    const scoreDiff = inferQualityScore(b) - inferQualityScore(a);
    if (scoreDiff !== 0) return scoreDiff;
    return (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0);
  });

  const topMp4s = sortedVideos.filter((v) => v.format === 'mp4').slice(0, 3);
  await Promise.all(
    topMp4s.map(async (v) => {
      if (!v.sizeBytes) {
        const probe = await probeVideoUrlHead(v.url);
        if (probe.ok && probe.sizeBytes) {
          v.sizeBytes = probe.sizeBytes;
        }
      }
    })
  );

  // Upgrade i.pinimg.com image paths to /originals/ if reachable (for cover artwork / photo pins)
  const rawImages = Array.from(imageCandidates).slice(0, 4);
  const upgradedImages: string[] = [];
  for (const imgUrl of rawImages) {
    if (/i\.pinimg\.com\/\d+x\//i.test(imgUrl)) {
      const origUrl = imgUrl.replace(/i\.pinimg\.com\/\d+x\//i, 'i.pinimg.com/originals/');
      try {
        const { response: headRes } = await safeFetch(origUrl, { method: 'HEAD', timeoutMs: 3000 });
        if (headRes.ok) {
          upgradedImages.push(origUrl);
          continue;
        }
      } catch {
        // Fallback to original discovered resolution
      }
    }
    upgradedImages.push(imgUrl);
  }

  const dedupedImages = Array.from(new Set(upgradedImages));
  const primaryThumb = dedupedImages[0];
  const variants: MediaVariant[] = [];

  // 1. Direct MP4 variants first (highest quality first)
  const mp4Variants = sortedVideos.filter((v) => v.format === 'mp4');
  const seenLabels = new Set<string>();
  mp4Variants.forEach((v, idx) => {
    const qLabel = inferQualityLabel(v);
    let label = `${qLabel} MP4`;
    if (seenLabels.has(label)) {
      label = `${qLabel} MP4 (Stream ${idx + 1})`;
    }
    seenLabels.add(label);

    variants.push({
      id: `pin-mp4-${idx}`,
      label,
      kind: 'video',
      format: 'mp4',
      quality: qLabel,
      width: v.width,
      height: v.height,
      sizeBytes: v.sizeBytes,
      hasAudio: true,
      url: v.url,
      requiresProxy: true,
    });
  });

  // 2. HLS .m3u8 fallback streams next
  const hlsVariants = sortedVideos.filter((v) => v.format === 'm3u8');
  hlsVariants.slice(0, 2).forEach((v, idx) => {
    variants.push({
      id: `pin-hls-${idx}`,
      label: idx === 0 ? 'HLS Stream M3U8' : `HLS Stream ${idx + 1} M3U8`,
      kind: 'video',
      format: 'm3u8',
      quality: 'HLS',
      width: v.width,
      height: v.height,
      hasAudio: true,
      url: v.url,
      requiresProxy: true,
    });
  });

  // 3. Cover artwork / photo option LAST when video exists, primary when pin is an image
  const hasVideo = variants.length > 0;
  dedupedImages.slice(0, hasVideo ? 1 : 2).forEach((iUrl, idx) => {
    const extMatch = iUrl.match(/\.([a-z0-9]+)(?:\?|$)/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const isGif = ext === 'gif';
    const isOrig = iUrl.includes('/originals/');
    variants.push({
      id: `pin-img-${idx}`,
      label: hasVideo
        ? `Cover Artwork ${ext.toUpperCase()}`
        : isGif
          ? 'Animated GIF'
          : isOrig
            ? `Original ${ext.toUpperCase()}`
            : `Standard ${ext.toUpperCase()}`,
      kind: isGif ? 'gif' : 'image',
      format: ext,
      quality: isOrig ? 'Original' : 'HD',
      url: iUrl,
      requiresProxy: true,
    });
  });

  if (variants.length === 0) return null;

  const title = metaOut.title || 'Pinterest Pin';
  const primary = variants[0];

  let notice: string | undefined;
  if (mp4Variants.length === 0 && hlsVariants.length > 0) {
    notice =
      'Pinterest exposed only an adaptive HLS (.m3u8) playlist for this video. You can download the playlist or copy its URL, or add a Cobalt API URL in Preferences to fetch a single MP4 file.';
  } else if (!hasVideo && metaOut.sawVideoSignal) {
    notice =
      'This Pin appears to contain a video, but Pinterest restricted direct video streams from this server region. The cover image is available below, or configure a Cobalt API URL in Preferences for full video extraction.';
  }

  return {
    id: `pin-${pinId || Date.now()}`,
    sourceUrl: canonicalUrl,
    platform: 'pinterest',
    platformLabel: 'Pinterest',
    title,
    author: metaOut.author,
    durationSeconds: metaOut.durationSeconds,
    resolvedVia: 'server',
    notice,
    items: [
      {
        id: `pin-main-${pinId || '1'}`,
        title,
        kind: hasVideo ? 'video' : primary.kind,
        previewUrl: primary.url,
        thumbnailUrl: primaryThumb,
        variants,
      },
    ],
  };
}

function parsePinterestHtml(
  html: string,
  discoveredVideos: DiscoveredPinterestVideo[],
  imageCandidates: Set<string>,
  metaOut: { title?: string; author?: string; durationSeconds?: number; sawVideoSignal: boolean },
  pinId: string | null
): void {
  const meta = extractMetaMap(html);
  if (!metaOut.title) {
    const htmlTitle = extractTitle(html, meta, '');
    if (htmlTitle && !/^pinterest$/i.test(htmlTitle)) {
      metaOut.title = htmlTitle;
    }
  }

  for (const t of meta['og:type'] ?? []) {
    if (/video/i.test(t)) metaOut.sawVideoSignal = true;
  }

  // OpenGraph / Twitter video tags
  for (const key of ['og:video:secure_url', 'og:video:url', 'og:video', 'twitter:player:stream']) {
    for (const raw of meta[key] ?? []) {
      const cleaned = unescapeJsonUrl(raw);
      const fmt = inferPinterestVideoFormat(cleaned);
      if (fmt) {
        metaOut.sawVideoSignal = true;
        discoveredVideos.push({ url: cleaned, format: fmt, qualityKey: 'OG_VIDEO' });
      }
    }
  }

  // OpenGraph / Twitter image tags
  for (const key of ['og:image:secure_url', 'og:image', 'twitter:image:src', 'twitter:image']) {
    for (const raw of meta[key] ?? []) {
      imageCandidates.add(unescapeJsonUrl(raw));
    }
  }

  // Embedded JSON script blocks (__PWS_DATA__, __PWS_INITIAL_PROPS__, JSON-LD)
  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let scriptMatch: RegExpExecArray | null;
  while ((scriptMatch = scriptRe.exec(html)) !== null) {
    const attrs = scriptMatch[1];
    const body = scriptMatch[2].trim();
    if (!body) continue;

    const isStructuredJson =
      /id\s*=\s*["'](?:__PWS_DATA__|__PWS_INITIAL_PROPS__|__NEXT_DATA__)["']/i.test(attrs) ||
      /type\s*=\s*["']application\/(?:ld\+)?json["']/i.test(attrs);

    if (!isStructuredJson) continue;

    try {
      const parsed = JSON.parse(body);
      collectPinterestDataFromObject(
        parsed,
        discoveredVideos,
        imageCandidates,
        metaOut,
        pinId,
        new Set<object>()
      );
    } catch {
      // Fall through to regex sweep on raw HTML below
    }
  }

  // Broad regex sweep ONLY as a fallback when structured JSON/meta found no video for this pin
  const unescapedHtml = unescapeJsonUrl(html);
  if (discoveredVideos.length === 0) {
    const videoUrlRe = /https?:\/\/v\d*\.pinimg\.com\/videos\/[^"'\s\\<>()]+?\.(?:mp4|m3u8)(?:\?[^"'\s\\<>()]*)?/gi;
    let vMatch: RegExpExecArray | null;
    while ((vMatch = videoUrlRe.exec(unescapedHtml)) !== null) {
      const foundUrl = vMatch[0];
      const fmt = inferPinterestVideoFormat(foundUrl);
      if (fmt) {
        metaOut.sawVideoSignal = true;
        discoveredVideos.push({ url: foundUrl, format: fmt });
      }
    }
  }

  if (imageCandidates.size === 0) {
    const iPinMatches =
      unescapedHtml.match(/https?:\/\/i\.pinimg\.com\/(?:originals|1200x|736x|564x)\/[^"'\s\\<>()]+\.(?:jpg|jpeg|png|webp|gif)/gi) ??
      [];
    for (const img of iPinMatches) {
      imageCandidates.add(img);
    }
  }
}

const INSTAGRAM_CRAWLER_UAS = [
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
];

interface InstagramImageCandidate {
  url?: string;
  width?: number;
  height?: number;
}

interface InstagramVideoVersion {
  type?: number;
  url?: string;
  width?: number;
  height?: number;
}

interface InstagramMediaNode {
  code?: string;
  id?: string;
  pk?: string;
  media_type?: number;
  product_type?: string;
  original_width?: number;
  original_height?: number;
  width?: number;
  height?: number;
  has_audio?: boolean;
  video_duration?: number;
  video_dash_manifest?: string;
  video_versions?: InstagramVideoVersion[];
  video_url?: string;
  display_url?: string;
  display_uri?: string;
  image_versions2?: { candidates?: InstagramImageCandidate[] };
  carousel_media?: InstagramMediaNode[];
  user?: { username?: string; full_name?: string };
  caption?: { text?: string } | null;
  accessibility_caption?: string | null;
}

function extractInstagramShortcode(url: URL): string | null {
  const match = url.pathname.match(/\/(?:reels?|p|tv)\/([A-Za-z0-9_-]{5,30})(?:\/|$)/i);
  return match ? match[1] : null;
}

function parseInstagramEfgMetadata(rawUrl: string): { durationSeconds?: number; qualityLabel?: string } {
  try {
    const parsed = new URL(rawUrl);
    const efg = parsed.searchParams.get('efg');
    if (!efg) return {};
    const normalized = efg.replace(/-/g, '+').replace(/_/g, '/');
    const jsonStr = Buffer.from(normalized, 'base64').toString('utf8');
    const data = JSON.parse(jsonStr) as { duration_s?: unknown; vencode_tag?: unknown };
    const out: { durationSeconds?: number; qualityLabel?: string } = {};
    if (typeof data.duration_s === 'number' && Number.isFinite(data.duration_s) && data.duration_s > 0) {
      out.durationSeconds = Math.round(data.duration_s);
    }
    if (typeof data.vencode_tag === 'string') {
      const qMatch = data.vencode_tag.match(/(\d{3,4}p)/i);
      if (qMatch) out.qualityLabel = qMatch[1].toLowerCase();
    }
    return out;
  } catch {
    return {};
  }
}

function parseInstagramDashInfo(manifest?: string): { durationSeconds?: number; audioUrl?: string } {
  if (!manifest || typeof manifest !== 'string') return {};
  const out: { durationSeconds?: number; audioUrl?: string } = {};

  const durMatch = manifest.match(/mediaPresentationDuration\s*=\s*"([^"]+)"/i);
  if (durMatch) {
    out.durationSeconds = normalizeDurationSeconds(durMatch[1]);
  }

  const audioBlock = manifest.match(/<AdaptationSet[^>]*contentType\s*=\s*"audio"[\s\S]*?<\/AdaptationSet>/i)?.[0];
  if (audioBlock) {
    const baseUrlRaw = audioBlock.match(/<BaseURL>([\s\S]*?)<\/BaseURL>/i)?.[1];
    if (baseUrlRaw) {
      const cleaned = decodeHtmlEntities(baseUrlRaw.trim());
      if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
        out.audioUrl = cleaned;
      }
    }
  }

  return out;
}

function pickBestInstagramImage(
  node: InstagramMediaNode
): { url: string; width?: number; height?: number } | null {
  const candidates = (node.image_versions2?.candidates ?? []).filter(
    (c): c is InstagramImageCandidate & { url: string } =>
      typeof c?.url === 'string' && c.url.startsWith('http')
  );

  if (candidates.length > 0) {
    const targetW = node.original_width || node.width || 0;
    const targetH = node.original_height || node.height || 0;
    const targetRatio = targetW > 0 && targetH > 0 ? targetW / targetH : null;

    const sorted = [...candidates].sort((a, b) => {
      const aw = a.width || 0;
      const ah = a.height || 0;
      const bw = b.width || 0;
      const bh = b.height || 0;

      if (targetRatio && aw > 0 && ah > 0 && bw > 0 && bh > 0) {
        const aRatioDiff = Math.abs(aw / ah - targetRatio);
        const bRatioDiff = Math.abs(bw / bh - targetRatio);
        const aMatches = aRatioDiff < 0.08;
        const bMatches = bRatioDiff < 0.08;
        if (aMatches !== bMatches) return aMatches ? -1 : 1;
      }
      return bw * bh - aw * ah;
    });

    const best = sorted[0];
    return {
      url: best.url,
      width: best.width,
      height: best.height,
    };
  }

  const fallback = node.display_url || node.display_uri;
  if (typeof fallback === 'string' && fallback.startsWith('http')) {
    return {
      url: fallback,
      width: node.original_width || node.width,
      height: node.original_height || node.height,
    };
  }
  return null;
}

function inferInstagramQualityLabel(width?: number, height?: number, efgQuality?: string): string {
  if (efgQuality) return efgQuality;
  if (width && height) {
    const shortEdge = Math.min(width, height);
    if (shortEdge >= 1000) return '1080p';
    if (shortEdge >= 700) return '720p';
    if (shortEdge >= 500) return '540p';
    if (shortEdge >= 440) return '480p';
    if (shortEdge >= 320) return '360p';
    return `${shortEdge}p`;
  }
  return 'HD';
}

function cleanInstagramCaptionTitle(raw: string | undefined | null, fallback: string): string {
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/^[^:]+?\s+on Instagram:\s*["“]?/i, '')
    .replace(/["”]\s*$/i, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^[.\s]+$/, '').trim())
    .find((line) => line.length > 0 && !line.startsWith('#'));

  const candidate = (cleaned || raw.replace(/\s+/g, ' ').trim()).replace(/\s+/g, ' ').trim();
  if (!candidate || /^instagram$/i.test(candidate) || candidate.toLowerCase().includes('log in')) {
    return fallback;
  }
  return candidate.length > 110 ? `${candidate.slice(0, 107).trim()}...` : candidate;
}

function findInstagramPolarisMedia(
  html: string,
  targetCode: string | null
): { node: InstagramMediaNode | null; isGated: boolean } {
  const scriptRe = /<script\b[^>]*type\s*=\s*["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let scriptMatch: RegExpExecArray | null;
  let isGated = false;

  while ((scriptMatch = scriptRe.exec(html)) !== null) {
    const body = scriptMatch[1];
    if (
      !body.includes('xig_polaris_media') &&
      !body.includes('video_versions') &&
      !body.includes('carousel_media') &&
      !body.includes('shortcode_media')
    ) {
      continue;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      continue;
    }

    let found: InstagramMediaNode | null = null;
    const visit = (node: unknown, depth: number): void => {
      if (!node || typeof node !== 'object' || depth > 26 || found) return;
      if (Array.isArray(node)) {
        for (const el of node) {
          visit(el, depth + 1);
          if (found) return;
        }
        return;
      }

      const rec = node as Record<string, unknown>;

      // Preferred modern Instagram SSR wrapper
      if (rec.xig_polaris_media && typeof rec.xig_polaris_media === 'object') {
        const polaris = rec.xig_polaris_media as Record<string, unknown>;
        const inner = polaris.if_not_gated_logged_out as InstagramMediaNode | null | undefined;
        if (inner && typeof inner === 'object') {
          if (!targetCode || !inner.code || inner.code === targetCode) {
            if (
              Array.isArray(inner.video_versions) ||
              Array.isArray(inner.carousel_media) ||
              inner.image_versions2 ||
              inner.video_url ||
              inner.display_url
            ) {
              found = inner;
              return;
            }
          }
        } else if (polaris.gating_ruling) {
          isGated = true;
        }
      }

      // Legacy / GraphQL shortcode_media wrapper
      if (rec.shortcode_media && typeof rec.shortcode_media === 'object') {
        const sm = rec.shortcode_media as InstagramMediaNode;
        if (!targetCode || !sm.code || sm.code === targetCode) {
          found = sm;
          return;
        }
      }

      // Direct media node fallback
      if (
        (Array.isArray(rec.video_versions) || Array.isArray(rec.carousel_media)) &&
        (!targetCode || rec.code === targetCode)
      ) {
        found = rec as InstagramMediaNode;
        return;
      }

      for (const value of Object.values(rec)) {
        visit(value, depth + 1);
        if (found) return;
      }
    };

    visit(parsed, 0);
    if (found) {
      return { node: found, isGated: false };
    }
  }

  return { node: null, isGated };
}

async function probeInstagramMediaSize(mediaUrl: string): Promise<number | undefined> {
  try {
    const { response } = await safeFetch(mediaUrl, {
      method: 'HEAD',
      headers: { Referer: 'https://www.instagram.com/' },
      timeoutMs: 3500,
    });
    if (!response.ok) return undefined;
    const len = response.headers.get('content-length');
    const parsed = len ? Number.parseInt(len, 10) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function isInstagramDirectCdnUrl(mediaUrl: string): boolean {
  try {
    const host = new URL(mediaUrl).hostname.toLowerCase();
    return host.includes('cdninstagram.com') || host.includes('fbcdn.net');
  } catch {
    return false;
  }
}

async function buildInstagramItemFromNode(
  node: InstagramMediaNode,
  itemId: string,
  title: string,
  includeDashAudio: boolean
): Promise<{ item: MediaItem | null; durationSeconds?: number }> {
  const bestImage = pickBestInstagramImage(node);
  const directVideoUrls = new Map<string, { width?: number; height?: number; efgQuality?: string; durationSeconds?: number }>();
  let durationSeconds =
    typeof node.video_duration === 'number' && node.video_duration > 0
      ? Math.round(node.video_duration)
      : undefined;

  if (Array.isArray(node.video_versions)) {
    for (const v of node.video_versions) {
      if (typeof v?.url !== 'string' || !v.url.startsWith('http')) continue;
      if (directVideoUrls.has(v.url)) continue;
      const efg = parseInstagramEfgMetadata(v.url);
      if (!durationSeconds && efg.durationSeconds) durationSeconds = efg.durationSeconds;
      directVideoUrls.set(v.url, {
        width: v.width || node.original_width || node.width,
        height: v.height || node.original_height || node.height,
        efgQuality: efg.qualityLabel,
        durationSeconds: efg.durationSeconds,
      });
    }
  }

  if (directVideoUrls.size === 0 && typeof node.video_url === 'string' && node.video_url.startsWith('http')) {
    const efg = parseInstagramEfgMetadata(node.video_url);
    if (!durationSeconds && efg.durationSeconds) durationSeconds = efg.durationSeconds;
    directVideoUrls.set(node.video_url, {
      width: node.original_width || node.width,
      height: node.original_height || node.height,
      efgQuality: efg.qualityLabel,
      durationSeconds: efg.durationSeconds,
    });
  }

  const dashInfo = parseInstagramDashInfo(node.video_dash_manifest);
  if (!durationSeconds && dashInfo.durationSeconds) {
    durationSeconds = dashInfo.durationSeconds;
  }

  if (directVideoUrls.size > 0) {
    const entries = Array.from(directVideoUrls.entries()).sort((a, b) => {
      const scoreA = (a[1].width || 0) * (a[1].height || 0);
      const scoreB = (b[1].width || 0) * (b[1].height || 0);
      return scoreB - scoreA;
    });

    const variants: MediaVariant[] = [];
    const sizeResults = await Promise.all(
      entries.slice(0, 2).map(([u]) => probeInstagramMediaSize(u))
    );

    entries.forEach(([vUrl, meta], idx) => {
      const quality = inferInstagramQualityLabel(meta.width, meta.height, meta.efgQuality);
      const label =
        entries.length > 1
          ? `${quality} MP4${idx === 0 ? ' (Best)' : ''}`
          : `${quality} MP4`;

      variants.push({
        id: `${itemId}-mp4-${idx}`,
        label,
        kind: 'video',
        format: 'mp4',
        quality,
        width: meta.width,
        height: meta.height,
        sizeBytes: sizeResults[idx],
        hasAudio: node.has_audio !== false,
        url: vUrl,
        requiresProxy: !isInstagramDirectCdnUrl(vUrl),
      });
    });

    if (includeDashAudio && dashInfo.audioUrl && node.has_audio !== false) {
      variants.push({
        id: `${itemId}-audio`,
        label: 'Audio Only M4A',
        kind: 'audio',
        format: 'm4a',
        quality: 'Audio',
        hasAudio: true,
        url: dashInfo.audioUrl,
        requiresProxy: !isInstagramDirectCdnUrl(dashInfo.audioUrl),
      });
    }

    if (bestImage) {
      variants.push({
        id: `${itemId}-cover`,
        label: 'Cover Image JPG',
        kind: 'image',
        format: 'jpg',
        quality: bestImage.width && bestImage.height ? `${bestImage.width}×${bestImage.height}` : 'Original',
        width: bestImage.width,
        height: bestImage.height,
        url: bestImage.url,
        requiresProxy: !isInstagramDirectCdnUrl(bestImage.url),
      });
    }

    return {
      durationSeconds,
      item: {
        id: itemId,
        title,
        kind: 'video',
        previewUrl: variants[0].url,
        thumbnailUrl: bestImage?.url,
        variants,
      },
    };
  }

  if (bestImage) {
    return {
      durationSeconds,
      item: {
        id: itemId,
        title,
        kind: 'image',
        previewUrl: bestImage.url,
        thumbnailUrl: bestImage.url,
        variants: [
          {
            id: `${itemId}-img`,
            label: 'Original JPG',
            kind: 'image',
            format: 'jpg',
            quality: bestImage.width && bestImage.height ? `${bestImage.width}×${bestImage.height}` : 'Original',
            width: bestImage.width,
            height: bestImage.height,
            url: bestImage.url,
            requiresProxy: !isInstagramDirectCdnUrl(bestImage.url),
          },
        ],
      },
    };
  }

  return { item: null, durationSeconds };
}

async function extractInstagram(url: URL): Promise<ResolvedMedia | null> {
  let canonicalUrl = `${url.origin}${url.pathname.replace(/\/+$/, '')}/`;
  let shortcode = extractInstagramShortcode(url);

  // Resolve /share/... or instagr.am short links to the canonical Reel/Post URL
  if (!shortcode) {
    try {
      const { finalUrl } = await safeFetch(url.toString(), {
        headers: {
          'User-Agent': INSTAGRAM_CRAWLER_UAS[0],
          Accept: 'text/html,application/xhtml+xml',
        },
        timeoutMs: 8000,
      });
      const resolved = new URL(finalUrl);
      canonicalUrl = `${resolved.origin}${resolved.pathname.replace(/\/+$/, '')}/`;
      shortcode = extractInstagramShortcode(resolved);
    } catch {
      // Continue with original URL
    }
  }

  const fetchPlan: Array<{ target: string; ua?: string }> = [];
  if (shortcode) {
    const isReelPath = /\/reels?\//i.test(canonicalUrl);
    const primaryPath = isReelPath
      ? `https://www.instagram.com/reel/${shortcode}/`
      : `https://www.instagram.com/p/${shortcode}/`;
    const altPath = isReelPath
      ? `https://www.instagram.com/p/${shortcode}/`
      : `https://www.instagram.com/reel/${shortcode}/`;

    fetchPlan.push({ target: primaryPath, ua: INSTAGRAM_CRAWLER_UAS[0] });
    fetchPlan.push({ target: altPath, ua: INSTAGRAM_CRAWLER_UAS[1] });
    fetchPlan.push({ target: `https://www.instagram.com/p/${shortcode}/embed/captioned/` });
  } else {
    fetchPlan.push({ target: canonicalUrl, ua: INSTAGRAM_CRAWLER_UAS[0] });
    fetchPlan.push({ target: `${canonicalUrl}embed/captioned/` });
  }

  let bestTitle = 'Instagram Post';
  let author: string | undefined;
  let durationSeconds: number | undefined;
  let sawGated = false;
  const fallbackVideoUrls = new Set<string>();
  const fallbackImageUrls = new Set<string>();

  for (const step of fetchPlan) {
    try {
      const headers: Record<string, string> = {
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      };
      if (step.ua) {
        headers['User-Agent'] = step.ua;
      }

      const { response } = await safeFetch(step.target, {
        headers,
        timeoutMs: 10000,
      });
      if (!response.ok) continue;

      const html = await readTextWithLimit(response, 3_500_000);
      const meta = extractMetaMap(html);

      const ogTitle = meta['og:title']?.[0] || extractTitle(html, meta, '');
      const ogAuthorMatch = ogTitle.match(/^([^:]+?)\s+on Instagram/i);
      if (ogAuthorMatch && !author) {
        author = ogAuthorMatch[1].trim();
      }
      if (ogTitle && !ogTitle.toLowerCase().includes('login')) {
        bestTitle = cleanInstagramCaptionTitle(ogTitle, bestTitle);
      }

      // Stage 1: Parse structured Polaris SSR JSON (works on Reels, videos, photos & carousels)
      const { node: polarisNode, isGated } = findInstagramPolarisMedia(html, shortcode);
      if (isGated) sawGated = true;

      if (polarisNode) {
        const username = polarisNode.user?.username;
        const fullName = polarisNode.user?.full_name;
        if (fullName && username) {
          author = `${fullName} (@${username})`;
        } else if (username) {
          author = `@${username}`;
        }

        const isReel = polarisNode.product_type === 'clips' || /\/reels?\//i.test(canonicalUrl);
        const fallbackLabel = username
          ? `Instagram ${isReel ? 'Reel' : 'Post'} by @${username}`
          : isReel
            ? 'Instagram Reel'
            : 'Instagram Post';
        bestTitle = cleanInstagramCaptionTitle(
          polarisNode.caption?.text || ogTitle || polarisNode.accessibility_caption,
          fallbackLabel
        );

        const items: MediaItem[] = [];
        if (Array.isArray(polarisNode.carousel_media) && polarisNode.carousel_media.length > 0) {
          const slides = polarisNode.carousel_media.slice(0, 12);
          for (let i = 0; i < slides.length; i++) {
            const slideResult = await buildInstagramItemFromNode(
              slides[i],
              `ig-slide-${i}`,
              slides.length > 1 ? `${bestTitle} — Slide ${i + 1}` : bestTitle,
              false
            );
            if (slideResult.item) items.push(slideResult.item);
            if (!durationSeconds && slideResult.durationSeconds) {
              durationSeconds = slideResult.durationSeconds;
            }
          }
        } else {
          const single = await buildInstagramItemFromNode(
            polarisNode,
            `ig-${shortcode || 'main'}`,
            bestTitle,
            true
          );
          if (single.item) items.push(single.item);
          if (single.durationSeconds) durationSeconds = single.durationSeconds;
        }

        if (items.length > 0) {
          return {
            id: `ig-${shortcode || Date.now()}`,
            sourceUrl: url.toString(),
            platform: 'instagram',
            platformLabel: 'Instagram',
            title: bestTitle,
            author,
            durationSeconds,
            resolvedVia: 'server',
            items,
          };
        }
      }

      // Stage 2: Collect OpenGraph / embedded JSON token fallbacks
      for (const key of ['og:video:secure_url', 'og:video:url', 'og:video']) {
        for (const v of meta[key] ?? []) {
          fallbackVideoUrls.add(v);
        }
      }

      for (const key of ['og:image:secure_url', 'og:image']) {
        for (const img of meta[key] ?? []) {
          if (!img.includes('static.cdninstagram.com')) {
            fallbackImageUrls.add(img);
          }
        }
      }

      const jsonVideoMatches = html.match(/"video_url"\s*:\s*"([^"]+)"/g) ?? [];
      for (const m of jsonVideoMatches) {
        const inner = m.match(/"video_url"\s*:\s*"([^"]+)"/)?.[1];
        if (inner) fallbackVideoUrls.add(unescapeJsonUrl(inner));
      }

      const jsonImgMatches = html.match(/"display_url"\s*:\s*"([^"]+)"/g) ?? [];
      for (const m of jsonImgMatches) {
        const inner = m.match(/"display_url"\s*:\s*"([^"]+)"/)?.[1];
        if (inner) fallbackImageUrls.add(unescapeJsonUrl(inner));
      }

      if (fallbackVideoUrls.size > 0) break;
    } catch {
      // Try next endpoint / User-Agent
    }
  }

  const items: MediaItem[] = [];
  const videos = Array.from(fallbackVideoUrls);
  const images = Array.from(fallbackImageUrls);

  if (videos.length > 0) {
    const thumb = images[0];
    videos.forEach((vUrl, idx) => {
      const variants: MediaVariant[] = [
        {
          id: `ig-vid-${idx}`,
          label: 'Reel / Video MP4',
          kind: 'video',
          format: 'mp4',
          quality: 'HD',
          hasAudio: true,
          url: vUrl,
          requiresProxy: !isInstagramDirectCdnUrl(vUrl),
        },
      ];
      if (thumb) {
        variants.push({
          id: `ig-cover-${idx}`,
          label: 'Cover Image JPG',
          kind: 'image',
          format: 'jpg',
          quality: 'Original',
          url: thumb,
          requiresProxy: !isInstagramDirectCdnUrl(thumb),
        });
      }
      items.push({
        id: `ig-item-vid-${idx}`,
        title: videos.length > 1 ? `${bestTitle} (${idx + 1})` : bestTitle,
        kind: 'video',
        previewUrl: vUrl,
        thumbnailUrl: thumb,
        variants,
      });
    });
  } else if (images.length > 0) {
    images.slice(0, 10).forEach((imgUrl, idx) => {
      items.push({
        id: `ig-item-img-${idx}`,
        title: images.length > 1 ? `${bestTitle} — Slide ${idx + 1}` : bestTitle,
        kind: 'image',
        previewUrl: imgUrl,
        thumbnailUrl: imgUrl,
        variants: [
          {
            id: `ig-img-var-${idx}`,
            label: 'Original JPG',
            kind: 'image',
            format: 'jpg',
            quality: 'Original',
            url: imgUrl,
            requiresProxy: !isInstagramDirectCdnUrl(imgUrl),
          },
        ],
      });
    });
  }

  if (items.length === 0) {
    return {
      id: `ig-empty-${shortcode || Date.now()}`,
      sourceUrl: url.toString(),
      platform: 'instagram',
      platformLabel: 'Instagram',
      title: sawGated ? 'Instagram Post Restricted' : 'Instagram Media Unavailable',
      resolvedVia: 'server',
      notice: sawGated
        ? 'This Instagram post is age-restricted, private, or requires signing in to view.'
        : 'No public video or photo could be loaded from this Instagram link. Double-check that the account is public and the link is still active.',
      items: [],
    };
  }

  return {
    id: `ig-${shortcode || Date.now()}`,
    sourceUrl: url.toString(),
    platform: 'instagram',
    platformLabel: 'Instagram',
    title: bestTitle,
    author,
    durationSeconds,
    resolvedVia: 'server',
    items,
  };
}

async function extractReddit(url: URL): Promise<ResolvedMedia | null> {
  try {
    const clean = `${url.origin}${url.pathname.replace(/\/+$/, '')}.json`;
    const { response, finalUrl } = await safeFetch(clean, {
      headers: { Accept: 'application/json' },
      timeoutMs: 8000,
    });
    if (!response.ok) return null;

    const json = (await response.json()) as Array<{
      data?: {
        children?: Array<{
          data?: {
            title?: string;
            author?: string;
            url?: string;
            is_video?: boolean;
            media?: { reddit_video?: { fallback_url?: string; width?: number; height?: number; duration?: number } };
            secure_media?: { reddit_video?: { fallback_url?: string; width?: number; height?: number; duration?: number } };
            preview?: { images?: Array<{ source?: { url?: string; width?: number; height?: number } }> };
          };
        }>;
      };
    }>;

    const post = json?.[0]?.data?.children?.[0]?.data;
    if (!post) return null;

    const title = post.title || 'Reddit Media';
    const author = post.author ? `u/${post.author}` : undefined;
    const redditVideo = post.secure_media?.reddit_video || post.media?.reddit_video;
    const previewImg = post.preview?.images?.[0]?.source?.url
      ? decodeHtmlEntities(post.preview.images[0].source.url)
      : undefined;

    if (redditVideo?.fallback_url) {
      const vUrl = decodeHtmlEntities(redditVideo.fallback_url);
      return {
        id: `reddit-${Date.now()}`,
        sourceUrl: finalUrl,
        platform: 'reddit',
        platformLabel: 'Reddit',
        title,
        author,
        durationSeconds: redditVideo.duration,
        resolvedVia: 'server',
        items: [
          {
            id: 'reddit-vid',
            title,
            kind: 'video',
            previewUrl: vUrl,
            thumbnailUrl: previewImg,
            variants: [
              {
                id: 'reddit-mp4',
                label: `${redditVideo.height ? `${redditVideo.height}p` : 'HD'} MP4`,
                kind: 'video',
                format: 'mp4',
                quality: redditVideo.height ? `${redditVideo.height}p` : 'HD',
                width: redditVideo.width,
                height: redditVideo.height,
                url: vUrl,
                requiresProxy: true,
              },
              ...(previewImg
                ? [
                    {
                      id: 'reddit-thumb',
                      label: 'Preview JPG',
                      kind: 'image' as MediaKind,
                      format: 'jpg',
                      quality: 'Original',
                      url: previewImg,
                      requiresProxy: true,
                    },
                  ]
                : []),
            ],
          },
        ],
      };
    }

    const directImg = post.url || previewImg;
    if (directImg && /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(directImg)) {
      const ext = directImg.match(/\.([a-z0-9]+)(?:\?|$)/i)?.[1].toLowerCase() || 'jpg';
      const kind: MediaKind = ext === 'gif' ? 'gif' : 'image';
      return {
        id: `reddit-${Date.now()}`,
        sourceUrl: finalUrl,
        platform: 'reddit',
        platformLabel: 'Reddit',
        title,
        author,
        resolvedVia: 'server',
        items: [
          {
            id: 'reddit-img',
            title,
            kind,
            previewUrl: directImg,
            thumbnailUrl: directImg,
            variants: [
              {
                id: 'reddit-orig',
                label: `Original ${ext.toUpperCase()}`,
                kind,
                format: ext,
                quality: 'Original',
                url: directImg,
                requiresProxy: true,
              },
            ],
          },
        ],
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function extractVimeo(url: URL): Promise<ResolvedMedia | null> {
  const idMatch = url.pathname.match(/\/(?:video\/)?(\d+)/);
  if (!idMatch) return null;
  const videoId = idMatch[1];

  try {
    const { response } = await safeFetch(`https://player.vimeo.com/video/${videoId}/config`, {
      headers: { Referer: 'https://vimeo.com/' },
      timeoutMs: 8000,
    });
    if (!response.ok) return null;
    const config = (await response.json()) as {
      video?: { title?: string; owner?: { name?: string }; duration?: number; thumbs?: Record<string, string> };
      request?: { files?: { progressive?: Array<{ url?: string; quality?: string; width?: number; height?: number; mime?: string }> } };
    };

    const title = config.video?.title || 'Vimeo Video';
    const author = config.video?.owner?.name;
    const thumb = config.video?.thumbs?.['1280'] || config.video?.thumbs?.base;
    const progressive = (config.request?.files?.progressive ?? [])
      .filter((p) => p.url)
      .sort((a, b) => (b.height ?? 0) - (a.height ?? 0));

    if (progressive.length === 0) return null;

    const variants: MediaVariant[] = progressive.map((p, idx) => ({
      id: `vimeo-${p.quality || idx}`,
      label: `${p.quality || `${p.height}p`} MP4`,
      kind: 'video',
      format: 'mp4',
      quality: p.quality || `${p.height}p`,
      width: p.width,
      height: p.height,
      hasAudio: true,
      url: p.url!,
      requiresProxy: true,
    }));

    return {
      id: `vimeo-${videoId}`,
      sourceUrl: url.toString(),
      platform: 'vimeo',
      platformLabel: 'Vimeo',
      title,
      author,
      durationSeconds: config.video?.duration,
      resolvedVia: 'server',
      items: [
        {
          id: `vimeo-item-${videoId}`,
          title,
          kind: 'video',
          previewUrl: variants[0].url,
          thumbnailUrl: thumb,
          variants,
        },
      ],
    };
  } catch {
    return null;
  }
}

interface LinkedInSourceCandidate {
  url: string;
  format: string;
  quality: string;
  height: number;
  bitrate: number;
  sizeBytes?: number;
}

function parseLinkedInQuality(url: string): { quality: string; height: number } {
  const resMatch = url.match(/\/mp4-(\d{3,4})p-/i) || url.match(/(\d{3,4})p/i);
  if (resMatch) {
    const h = Number.parseInt(resMatch[1], 10);
    if (Number.isFinite(h) && h > 0) {
      return { quality: `${h}p`, height: h };
    }
  }
  if (/\.m3u8(\?|$)/i.test(url) || /\/playlist\/vid\/.*\/hls/i.test(url)) {
    return { quality: 'HLS', height: 0 };
  }
  return { quality: 'HD', height: 0 };
}

function extractLinkedInUrn(urlStr: string, html: string): string | null {
  const sources = [urlStr, html];
  for (const src of sources) {
    const urnMatch = src.match(/urn:li:(activity|ugcPost|share):(\d{8,25})/i);
    if (urnMatch) {
      return `urn:li:${urnMatch[1]}:${urnMatch[2]}`;
    }
    const slugMatch = src.match(/-(activity|ugcPost|share)-(\d{8,25})(?:-|\b|\/|\?)/i);
    if (slugMatch) {
      return `urn:li:${slugMatch[1]}:${slugMatch[2]}`;
    }
  }
  return null;
}

function parseIsoDurationSeconds(raw?: string): number | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const m = raw.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (!m) return undefined;
  const h = m[1] ? Number.parseInt(m[1], 10) : 0;
  const min = m[2] ? Number.parseInt(m[2], 10) : 0;
  const sec = m[3] ? Math.round(Number.parseFloat(m[3])) : 0;
  const total = h * 3600 + min * 60 + sec;
  return total > 0 ? total : undefined;
}

function parseLinkedInMarkup(html: string, finalUrl: string): {
  title: string;
  author?: string;
  durationSeconds?: number;
  posterUrl?: string;
  videos: LinkedInSourceCandidate[];
  images: string[];
} {
  const meta = extractMetaMap(html);
  const videoMap = new Map<string, LinkedInSourceCandidate>();

  const addVideoCandidate = (rawUrl: string, mimeHint?: string, bitrateHint?: number) => {
    try {
      const cleaned = decodeHtmlEntities(rawUrl).replace(/\\u0026/gi, '&').replace(/\\\//g, '/').trim();
      const parsed = new URL(cleaned, finalUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
      const fullUrl = parsed.toString();

      const isHls =
        /\.m3u8(\?|$)/i.test(fullUrl) ||
        /mpegurl/i.test(mimeHint || '') ||
        /\/hls/i.test(parsed.pathname);
      const format = isHls ? 'm3u8' : 'mp4';
      const { quality, height } = parseLinkedInQuality(fullUrl);
      const bitrate = Number.isFinite(bitrateHint) && (bitrateHint ?? 0) > 0 ? Number(bitrateHint) : 0;

      const existing = videoMap.get(fullUrl);
      if (existing) {
        if (bitrate > existing.bitrate) existing.bitrate = bitrate;
        if (height > existing.height) {
          existing.height = height;
          existing.quality = quality;
        }
        return;
      }

      videoMap.set(fullUrl, {
        url: fullUrl,
        format,
        quality,
        height,
        bitrate,
      });
    } catch {
      // Skip malformed video candidate
    }
  };

  let posterUrl: string | undefined;
  let jsonLdTitle: string | undefined;
  let jsonLdAuthor: string | undefined;
  let durationSeconds: number | undefined;
  const imageSet = new Set<string>();

  // 1. Parse <video data-sources="[...]" data-poster-url="...">
  const posterRe = /data-poster-url\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
  let match: RegExpExecArray | null;
  while ((match = posterRe.exec(html)) !== null) {
    const rawPoster = decodeHtmlEntities(match[1] || match[2] || '').trim();
    if (rawPoster.startsWith('http://') || rawPoster.startsWith('https://')) {
      posterUrl = rawPoster;
      break;
    }
  }

  const dataSourcesRe = /data-sources\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
  while ((match = dataSourcesRe.exec(html)) !== null) {
    const decoded = decodeHtmlEntities(match[1] || match[2] || '').trim();
    if (!decoded.startsWith('[')) continue;
    try {
      const parsed = JSON.parse(decoded) as Array<{
        src?: string;
        type?: string;
        'data-bitrate'?: number | string;
      }>;
      if (!Array.isArray(parsed)) continue;
      for (const entry of parsed) {
        if (!entry || typeof entry.src !== 'string') continue;
        const typeStr = typeof entry.type === 'string' ? entry.type.toLowerCase() : '';
        if (typeStr && !typeStr.startsWith('video/') && !typeStr.includes('mpegurl')) continue;
        const bitrate =
          typeof entry['data-bitrate'] === 'number'
            ? entry['data-bitrate']
            : typeof entry['data-bitrate'] === 'string'
              ? Number.parseInt(entry['data-bitrate'], 10)
              : 0;
        addVideoCandidate(entry.src, typeStr, bitrate);
      }
    } catch {
      // Ignore malformed data-sources JSON
    }
  }

  // 2. Parse JSON-LD (VideoObject / SocialMediaPosting)
  const ldRe = /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  while ((match = ldRe.exec(html)) !== null) {
    try {
      const rawJson = match[1].trim();
      if (!rawJson) continue;
      const obj = JSON.parse(rawJson) as Record<string, unknown>;
      const typeVal = String(obj['@type'] ?? '').toLowerCase();
      if (typeVal.includes('videoobject') || obj.contentUrl) {
        if (typeof obj.contentUrl === 'string') {
          addVideoCandidate(obj.contentUrl, 'video/mp4');
        }
        if (typeof obj.headline === 'string' && obj.headline.trim()) {
          jsonLdTitle = jsonLdTitle || decodeHtmlEntities(obj.headline.trim());
        } else if (typeof obj.name === 'string' && obj.name.trim()) {
          jsonLdTitle = jsonLdTitle || decodeHtmlEntities(obj.name.trim());
        }
        if (typeof obj.duration === 'string') {
          durationSeconds = durationSeconds || parseIsoDurationSeconds(obj.duration);
        }
        if (!posterUrl && typeof obj.thumbnailUrl === 'string' && obj.thumbnailUrl.startsWith('http')) {
          posterUrl = decodeHtmlEntities(obj.thumbnailUrl);
        }
        const authorObj = (obj.author ?? obj.creator) as { name?: string } | undefined;
        if (!jsonLdAuthor && authorObj && typeof authorObj.name === 'string' && authorObj.name.trim()) {
          jsonLdAuthor = decodeHtmlEntities(authorObj.name.trim());
        }
      } else if (typeVal.includes('socialmediaposting')) {
        if (!jsonLdTitle && typeof obj.headline === 'string' && obj.headline.trim()) {
          jsonLdTitle = decodeHtmlEntities(obj.headline.trim());
        }
        const authorObj = obj.author as { name?: string } | undefined;
        if (!jsonLdAuthor && authorObj && typeof authorObj.name === 'string' && authorObj.name.trim()) {
          jsonLdAuthor = decodeHtmlEntities(authorObj.name.trim());
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  // 3. OpenGraph video meta fallback
  for (const key of ['og:video:secure_url', 'og:video:url', 'og:video']) {
    for (const val of meta[key] ?? []) {
      if (
        /\.(mp4|webm|mov|m4v|m3u8)(\?|$)/i.test(val) ||
        /dms\.licdn\.com\/playlist\/vid/i.test(val)
      ) {
        addVideoCandidate(val);
      }
    }
  }

  // 4. Regex scan for dms.licdn.com playlist video URLs if none parsed above
  if (videoMap.size === 0) {
    const dmsVideoRe = /https?:\/\/dms\.licdn\.com\/playlist\/vid\/[^\s"'<>\\]+/gi;
    while ((match = dmsVideoRe.exec(html)) !== null) {
      const candidate = match[0];
      if (/thumbnail|videocover|play-button/i.test(candidate)) continue;
      addVideoCandidate(candidate);
    }
  }

  // 5. Clean image fallback for non-video LinkedIn image/carousel posts
  if (videoMap.size === 0) {
    const feedImgRe = /https?:\/\/media\.licdn\.com\/dms\/image\/[^\s"'<>\\]+/gi;
    while ((match = feedImgRe.exec(html)) !== null) {
      const rawImg = decodeHtmlEntities(match[0]).replace(/\\u0026/gi, '&');
      if (/feedshare-shrink_|feedshare-image|videocover-high/i.test(rawImg)) {
        if (!/profile-displayphoto|company-logo|play-button-overlay/i.test(rawImg)) {
          imageSet.add(rawImg);
        }
      }
    }
    if (imageSet.size === 0) {
      for (const key of ['og:image:secure_url', 'og:image', 'twitter:image']) {
        for (const val of meta[key] ?? []) {
          const decoded = decodeHtmlEntities(val);
          if (decoded.startsWith('http') && !/static\.licdn\.com\/.*logo/i.test(decoded)) {
            imageSet.add(decoded);
          }
        }
      }
    }
  }

  if (!posterUrl) {
    const ogImg = meta['og:image:secure_url']?.[0] || meta['og:image']?.[0];
    if (ogImg) posterUrl = decodeHtmlEntities(ogImg);
  }

  // Derive clean title & author
  const ogTitleRaw = meta['og:title']?.[0] ? decodeHtmlEntities(meta['og:title'][0]) : '';
  const ogParts = ogTitleRaw
    .split('|')
    .map((p) => p.trim())
    .filter(Boolean);
  let author = jsonLdAuthor;
  if (!author && ogParts.length >= 2) {
    const maybeAuthor = ogParts.length >= 3 ? ogParts[ogParts.length - 2] : ogParts[ogParts.length - 1];
    if (maybeAuthor && !/\bcomments?\b|\blikes?\b|\breactions?\b|linkedin/i.test(maybeAuthor)) {
      author = maybeAuthor;
    }
  }
  const titleCandidate =
    jsonLdTitle ||
    (ogParts[0] && !/^#/.test(ogParts[0]) ? ogParts[0] : '') ||
    (meta['og:description']?.[0]
      ? decodeHtmlEntities(meta['og:description'][0]).split(/\r?\n/)[0].trim()
      : '') ||
    extractTitle(html, meta, 'LinkedIn Post');
  const title = titleCandidate.slice(0, 140) || 'LinkedIn Post';

  const videos = Array.from(videoMap.values()).sort((a, b) => {
    const aDirect = a.format === 'mp4' ? 0 : 1;
    const bDirect = b.format === 'mp4' ? 0 : 1;
    if (aDirect !== bDirect) return aDirect - bDirect;
    if (b.height !== a.height) return b.height - a.height;
    return b.bitrate - a.bitrate;
  });

  return {
    title,
    author,
    durationSeconds,
    posterUrl,
    videos,
    images: Array.from(imageSet).slice(0, 20),
  };
}

async function probeLinkedInVideoSizes(candidates: LinkedInSourceCandidate[]): Promise<void> {
  const targets = candidates.filter((c) => c.format === 'mp4').slice(0, 4);
  await Promise.allSettled(
    targets.map(async (c) => {
      try {
        const { response } = await safeFetch(c.url, {
          method: 'HEAD',
          headers: { Referer: 'https://www.linkedin.com/' },
          timeoutMs: 4000,
        });
        const len =
          response.headers.get('content-length') ||
          response.headers.get('x-ambry-blob-size');
        if (len && /^\d+$/.test(len)) {
          const parsed = Number.parseInt(len, 10);
          if (Number.isFinite(parsed) && parsed > 0) {
            c.sizeBytes = parsed;
          }
        }
      } catch {
        // Optional size probe
      }
    })
  );
}

async function extractLinkedIn(url: URL, cobaltApiUrl?: string): Promise<ResolvedMedia | null> {
  const headers = {
    Accept: 'text/html,application/xhtml+xml,*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    Referer: 'https://www.linkedin.com/',
  };

  let finalUrl = url.toString();
  let html = '';
  try {
    const res = await safeFetch(url.toString(), { headers, timeoutMs: 12000 });
    finalUrl = res.finalUrl;

    // If an lnkd.in short URL redirects to an external site, delegate to its extractor
    const finalHost = new URL(finalUrl).hostname.toLowerCase().replace(/^www\./, '');
    if (
      finalHost !== 'lnkd.in' &&
      !finalHost.endsWith('.lnkd.in') &&
      finalHost !== 'linkedin.com' &&
      !finalHost.endsWith('.linkedin.com')
    ) {
      return extractMediaFromUrl(finalUrl, cobaltApiUrl);
    }

    html = await readTextWithLimit(res.response);
  } catch {
    return null;
  }

  let parsed = parseLinkedInMarkup(html, finalUrl);

  // If the main post page omitted video markup, try LinkedIn's public embed page
  if (parsed.videos.length === 0) {
    const urn = extractLinkedInUrn(finalUrl, html);
    if (urn) {
      try {
        const embedUrl = `https://www.linkedin.com/embed/feed/update/${encodeURIComponent(urn)}`;
        const embedRes = await safeFetch(embedUrl, { headers, timeoutMs: 10000 });
        const embedHtml = await readTextWithLimit(embedRes.response);
        const embedParsed = parseLinkedInMarkup(embedHtml, embedRes.finalUrl);
        if (embedParsed.videos.length > 0) {
          parsed = {
            ...embedParsed,
            title: embedParsed.title !== 'LinkedIn Post' ? embedParsed.title : parsed.title,
            author: embedParsed.author || parsed.author,
            posterUrl: embedParsed.posterUrl || parsed.posterUrl,
          };
        } else if (parsed.images.length === 0 && embedParsed.images.length > 0) {
          parsed.images = embedParsed.images;
        }
      } catch {
        // Proceed with whatever was parsed from the main page
      }
    }
  }

  if (parsed.videos.length > 0) {
    await probeLinkedInVideoSizes(parsed.videos);
    const variants: MediaVariant[] = parsed.videos.map((v, idx) => ({
      id: `li-vid-${idx + 1}`,
      label:
        v.format === 'm3u8'
          ? 'HLS Stream'
          : v.quality !== 'HD'
            ? `MP4 ${v.quality}`
            : `MP4 Video ${idx + 1}`,
      kind: 'video',
      format: v.format,
      quality: v.quality,
      height: v.height > 0 ? v.height : undefined,
      sizeBytes: v.sizeBytes,
      hasAudio: true,
      url: v.url,
      requiresProxy: true,
    }));

    return {
      id: `linkedin-${Date.now()}`,
      sourceUrl: finalUrl,
      platform: 'linkedin',
      platformLabel: 'LinkedIn',
      title: parsed.title,
      author: parsed.author,
      durationSeconds: parsed.durationSeconds,
      resolvedVia: 'server',
      items: [
        {
          id: `li-item-1`,
          title: parsed.title,
          kind: 'video',
          previewUrl: variants[0].url,
          thumbnailUrl: parsed.posterUrl,
          variants,
        },
      ],
    };
  }

  if (parsed.images.length > 0) {
    const items: MediaItem[] = parsed.images.map((imgUrl, idx) => ({
      id: `li-img-${idx + 1}`,
      title:
        parsed.images.length > 1
          ? `${parsed.title} — Image ${idx + 1}`
          : parsed.title,
      kind: 'image',
      previewUrl: imgUrl,
      thumbnailUrl: imgUrl,
      variants: [
        {
          id: `li-img-var-${idx + 1}`,
          label: 'Original Image',
          kind: 'image',
          format: 'jpg',
          quality: 'Original',
          url: imgUrl,
          requiresProxy: true,
        },
      ],
    }));

    return {
      id: `linkedin-${Date.now()}`,
      sourceUrl: finalUrl,
      platform: 'linkedin',
      platformLabel: 'LinkedIn',
      title: parsed.title,
      author: parsed.author,
      resolvedVia: 'server',
      items,
    };
  }

  return null;
}

async function extractGenericWebPage(url: URL, platform: { id: PlatformId; label: string }): Promise<ResolvedMedia> {
  const { response, finalUrl } = await safeFetch(url.toString(), {
    headers: {
      Accept: 'text/html,application/xhtml+xml,*/*',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    timeoutMs: 10000,
  });

  const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (MIME_MAP[contentType]) {
    const { kind, format } = MIME_MAP[contentType];
    const sizeHeader = response.headers.get('content-length');
    const sizeBytes = sizeHeader ? Number.parseInt(sizeHeader, 10) : undefined;
    return buildDirectResolved(
      finalUrl,
      kind,
      format,
      filenameFromUrl(new URL(finalUrl), 'Direct Media'),
      Number.isFinite(sizeBytes) ? sizeBytes : undefined
    );
  }

  const html = await readTextWithLimit(response);
  const meta = extractMetaMap(html);
  const title = extractTitle(html, meta, platform.label);
  const base = new URL(finalUrl);

  const items: MediaItem[] = [];
  const seen = new Set<string>();

  const pushAsset = (rawSrc: string, kindHint?: MediaKind, labelHint?: string) => {
    try {
      const resolved = new URL(decodeHtmlEntities(rawSrc), base).toString();
      if (!resolved.startsWith('http://') && !resolved.startsWith('https://')) return;
      if (seen.has(resolved)) return;
      if (/(?:favicon|apple-touch-icon|1x1|pixel|spacer)/i.test(resolved)) return;
      seen.add(resolved);

      const ext = resolved.match(/\.([a-z0-9]{2,5})(?:\?|$)/i)?.[1].toLowerCase();
      const guessed = ext ? DIRECT_EXT_MAP[ext] : undefined;
      const kind: MediaKind = kindHint || guessed?.kind || 'image';
      const format = guessed?.format || (kind === 'video' ? 'mp4' : kind === 'gif' ? 'gif' : 'jpg');

      items.push({
        id: `web-asset-${items.length + 1}`,
        title: labelHint || `${title} — Asset ${items.length + 1}`,
        kind,
        previewUrl: resolved,
        thumbnailUrl: kind === 'image' || kind === 'gif' ? resolved : meta['og:image']?.[0],
        variants: [
          {
            id: `web-var-${items.length + 1}`,
            label: `${labelHint || 'Original'} ${format.toUpperCase()}`,
            kind,
            format,
            quality: 'Original',
            hasAudio: kind === 'video' || kind === 'audio',
            url: resolved,
            requiresProxy: true,
          },
        ],
      });
    } catch {
      // Ignore malformed relative URLs
    }
  };

  // 1. OpenGraph & Twitter Card Videos
  for (const key of ['og:video:secure_url', 'og:video:url', 'og:video', 'twitter:player:stream']) {
    for (const val of meta[key] ?? []) {
      if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(val) || key === 'twitter:player:stream') {
        pushAsset(val, 'video', 'Featured Video');
      }
    }
  }

  // 2. HTML5 <video> and <source> tags
  const videoSrcRe = /<(?:video|source)[^>]+src\s*=\s*["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = videoSrcRe.exec(html)) !== null && items.length < 12) {
    if (/\.(mp4|webm|mov|m4v|mp3|m4a|ogg|wav)(\?|$)/i.test(match[1])) {
      const isAudio = /\.(mp3|m4a|ogg|wav)(\?|$)/i.test(match[1]);
      pushAsset(match[1], isAudio ? 'audio' : 'video', isAudio ? 'Embedded Audio' : 'Embedded Video');
    }
  }

  // 3. OpenGraph & Twitter Images (including Giphy/Tenor GIFs)
  for (const key of ['og:image:secure_url', 'og:image', 'twitter:image:src', 'twitter:image']) {
    for (const val of meta[key] ?? []) {
      const isGif = /\.gif(\?|$)/i.test(val);
      pushAsset(val, isGif ? 'gif' : 'image', isGif ? 'Featured GIF' : 'Featured Image');
    }
  }

  // 4. Inline <img> elements on page
  const imgRe = /<img[^>]+src\s*=\s*["']([^"']+)["']/gi;
  while ((match = imgRe.exec(html)) !== null && items.length < 14) {
    const src = match[1];
    if (src.startsWith('data:')) continue;
    pushAsset(src, /\.gif(\?|$)/i.test(src) ? 'gif' : 'image');
  }

  return {
    id: `web-${Date.now()}`,
    sourceUrl: finalUrl,
    platform: platform.id,
    platformLabel: platform.label,
    title,
    author: meta['og:site_name']?.[0] || meta['author']?.[0],
    resolvedVia: 'server',
    notice:
      items.length === 0
        ? 'No downloadable image, GIF, audio, or video files were detected in the public markup of this URL.'
        : undefined,
    items,
  };
}

export async function extractMediaFromUrl(
  rawUrl: string,
  cobaltApiUrl?: string
): Promise<ResolvedMedia> {
  const validUrl = await assertSafePublicUrl(rawUrl);
  const platform = detectPlatform(validUrl);

  // 1. Direct media link fast-path (extension or HEAD MIME probe)
  const pathGuess = guessMediaFromUrlPath(validUrl);
  if (pathGuess) {
    let sizeBytes: number | undefined;
    try {
      const { response } = await safeFetch(validUrl.toString(), { method: 'HEAD', timeoutMs: 5000 });
      const len = response.headers.get('content-length');
      if (len) {
        const parsed = Number.parseInt(len, 10);
        if (Number.isFinite(parsed)) sizeBytes = parsed;
      }
    } catch {
      // Proceed even if HEAD is rejected
    }
    return buildDirectResolved(
      validUrl.toString(),
      pathGuess.kind,
      pathGuess.format,
      filenameFromUrl(validUrl),
      sizeBytes
    );
  }

  // Probe unknown URLs with HEAD first in case it's a direct media stream without file extension
  if (platform.id === 'web') {
    try {
      const { response, finalUrl } = await safeFetch(validUrl.toString(), { method: 'HEAD', timeoutMs: 5000 });
      const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (MIME_MAP[contentType]) {
        const { kind, format } = MIME_MAP[contentType];
        const len = response.headers.get('content-length');
        const parsedLen = len ? Number.parseInt(len, 10) : undefined;
        return buildDirectResolved(
          finalUrl,
          kind,
          format,
          filenameFromUrl(new URL(finalUrl)),
          Number.isFinite(parsedLen) ? parsedLen : undefined
        );
      }
    } catch {
      // Continue to platform/webpage extraction
    }
  }

  // 2. If user/server configured a Cobalt API endpoint, try it first for social video platforms
  if (
    (cobaltApiUrl || process.env.COBALT_API_URL) &&
    ['youtube', 'instagram', 'pinterest', 'twitter', 'reddit', 'vimeo'].includes(platform.id)
  ) {
    const cobaltResult = await tryCobaltExtraction(validUrl.toString(), cobaltApiUrl);
    if (cobaltResult) return cobaltResult;
  }

  // 3. Dedicated platform extractors
  if (platform.id === 'youtube') {
    const yt = await extractYouTube(validUrl);
    if (yt) return yt;
  }

  if (platform.id === 'pinterest') {
    const pin = await extractPinterest(validUrl);
    if (pin) return pin;
  }

  if (platform.id === 'twitter') {
    const tw = await extractTwitter(validUrl);
    if (tw) return tw;
  }

  if (platform.id === 'instagram') {
    const ig = await extractInstagram(validUrl);
    if (ig) return ig;
  }

  if (platform.id === 'reddit') {
    const reddit = await extractReddit(validUrl);
    if (reddit) return reddit;
  }

  if (platform.id === 'vimeo') {
    const vimeo = await extractVimeo(validUrl);
    if (vimeo) return vimeo;
  }

  if (platform.id === 'linkedin') {
    const linkedin = await extractLinkedIn(validUrl, cobaltApiUrl);
    if (linkedin) return linkedin;
  }

  // 4. Universal webpage discovery (also handles Giphy, Tenor, Imgur, blogs, portfolios)
  return extractGenericWebPage(validUrl, platform);
}

function extractTweetId(url: URL): { id: string; screenName: string } | null {
  const match = url.pathname.match(/^\/(?:([a-zA-Z0-9_]{1,30})\/)?(?:web\/)?status(?:es)?\/(\d{5,25})/i);
  if (match) {
    const screenName = match[1] && match[1].toLowerCase() !== 'i' ? match[1] : 'i';
    return { id: match[2], screenName };
  }
  const fallback = url.pathname.match(/\/status(?:es)?\/(\d{5,25})/i);
  if (fallback) {
    return { id: fallback[1], screenName: 'i' };
  }
  return null;
}

function upgradeTwimgPhotoUrl(rawUrl: string): { url: string; format: string } {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.toLowerCase().includes('pbs.twimg.com')) {
      const ext = parsed.pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1].toLowerCase() || 'jpg';
      return { url: rawUrl, format: ext === 'jpeg' ? 'jpg' : ext };
    }
    const fmtParam = parsed.searchParams.get('format')?.toLowerCase();
    const extMatch = parsed.pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1].toLowerCase();
    const format = (fmtParam || extMatch || 'jpg') === 'jpeg' ? 'jpg' : (fmtParam || extMatch || 'jpg');

    if (fmtParam) {
      parsed.searchParams.set('name', 'orig');
      return { url: parsed.toString(), format };
    }
    if (parsed.pathname.includes('/media/')) {
      parsed.searchParams.set('format', format);
      parsed.searchParams.set('name', 'orig');
      return { url: parsed.toString(), format };
    }
    return { url: rawUrl, format };
  } catch {
    return { url: rawUrl, format: 'jpg' };
  }
}

function parseDimensionsFromTwimgUrl(url: string): { width?: number; height?: number } {
  const match = url.match(/\/(\d{2,4})x(\d{2,4})\//);
  if (!match) return {};
  return {
    width: Number.parseInt(match[1], 10),
    height: Number.parseInt(match[2], 10),
  };
}

function labelTwitterVideoQuality(width?: number, height?: number, isGif?: boolean): string {
  if (isGif) return 'Animated GIF';
  if (width && height) {
    const shortEdge = Math.min(width, height);
    if (shortEdge >= 1000) return '1080p';
    if (shortEdge >= 700) return '720p';
    if (shortEdge >= 500) return '540p';
    if (shortEdge >= 440) return '480p';
    if (shortEdge >= 320) return '360p';
    return `${shortEdge}p`;
  }
  return 'HD';
}

function isH264TwimgVariant(url: string, codec?: string): boolean {
  const c = (codec || '').toLowerCase();
  if (c.includes('avc') || c.includes('h264')) return true;
  if (c.includes('av01') || c.includes('av1') || c.includes('hvc1') || c.includes('hev1') || c.includes('vp9')) {
    return false;
  }
  const lower = url.toLowerCase();
  if (lower.includes('/vid/av01/') || lower.includes('/vid/hvc1/') || lower.includes('/vid/hev1/')) {
    return false;
  }
  return true;
}

function buildTwitterVideoVariants(
  rawCandidates: Array<{ url: string; width?: number; height?: number; bitrate?: number; contentType?: string; codec?: string }>,
  prefix: string,
  isGif: boolean,
  thumbnailUrl?: string
): MediaVariant[] {
  const deduped = new Map<
    string,
    { url: string; width?: number; height?: number; bitrate: number; isHls: boolean; isH264: boolean }
  >();

  for (const c of rawCandidates) {
    if (!c.url) continue;
    const clean = c.url.trim();
    const pathLower = clean.split('?')[0].toLowerCase();
    const ctLower = (c.contentType || '').toLowerCase();
    const isHls = pathLower.endsWith('.m3u8') || ctLower.includes('mpegurl') || ctLower.includes('hls');
    const isMp4 = pathLower.endsWith('.mp4') || ctLower.includes('video/mp4');
    if (!isMp4 && !isHls) continue;

    const dims = c.width && c.height ? { width: c.width, height: c.height } : parseDimensionsFromTwimgUrl(clean);
    const bitrate = c.bitrate ?? 0;
    const isH264 = !isHls && isH264TwimgVariant(clean, c.codec);
    const existing = deduped.get(clean);
    if (!existing || bitrate > existing.bitrate) {
      deduped.set(clean, { url: clean, width: dims.width, height: dims.height, bitrate, isHls, isH264 });
    }
  }

  const sorted = Array.from(deduped.values()).sort((a, b) => {
    if (a.isHls !== b.isHls) return a.isHls ? 1 : -1;
    // Prefer universal H.264/AVC MP4s so downloads play and stream reliably everywhere
    if (a.isH264 !== b.isH264) return a.isH264 ? -1 : 1;
    const areaA = (a.width ?? 0) * (a.height ?? 0);
    const areaB = (b.width ?? 0) * (b.height ?? 0);
    if (areaB !== areaA) return areaB - areaA;
    return b.bitrate - a.bitrate;
  });

  const variants: MediaVariant[] = [];
  const seenLabels = new Set<string>();
  let hlsCount = 0;

  sorted.forEach((v, idx) => {
    if (v.isHls) {
      hlsCount += 1;
      variants.push({
        id: `${prefix}-hls-${hlsCount}`,
        label: hlsCount === 1 ? 'HLS Stream M3U8' : `HLS Stream ${hlsCount} M3U8`,
        kind: 'video',
        format: 'm3u8',
        quality: 'HLS',
        width: v.width,
        height: v.height,
        hasAudio: !isGif,
        url: v.url,
        requiresProxy: false,
      });
      return;
    }

    const q = labelTwitterVideoQuality(v.width, v.height, isGif);
    let label = isGif ? 'Animated GIF (MP4)' : `${q} MP4`;
    if (seenLabels.has(label)) {
      label = isGif ? `Animated GIF ${idx + 1} (MP4)` : `${q} MP4 (${idx + 1})`;
    }
    seenLabels.add(label);

    variants.push({
      id: `${prefix}-mp4-${idx}`,
      label,
      kind: 'video',
      format: 'mp4',
      quality: q,
      width: v.width,
      height: v.height,
      hasAudio: !isGif,
      url: v.url,
      requiresProxy: false,
    });
  });

  if (thumbnailUrl) {
    const thumb = upgradeTwimgPhotoUrl(thumbnailUrl);
    variants.push({
      id: `${prefix}-thumb`,
      label: `Cover Artwork ${thumb.format.toUpperCase()}`,
      kind: 'image',
      format: thumb.format,
      quality: 'Original',
      url: thumb.url,
      requiresProxy: false,
    });
  }

  return variants;
}

async function probeTwitterMp4Sizes(items: MediaItem[]): Promise<void> {
  const candidates: Array<{ item: MediaItem; variant: MediaVariant }> = [];
  for (const item of items) {
    for (const v of item.variants) {
      if (v.kind === 'video' && v.format === 'mp4' && !v.sizeBytes) {
        candidates.push({ item, variant: v });
        if (candidates.length >= 6) break;
      }
    }
    if (candidates.length >= 6) break;
  }

  const deadUrls = new Set<string>();

  await Promise.all(
    candidates.map(async ({ variant: v }) => {
      try {
        let { response } = await safeFetch(v.url, {
          method: 'HEAD',
          headers: { Referer: 'https://x.com/' },
          timeoutMs: 3500,
        });
        if (response.status === 404 || response.status === 410) {
          deadUrls.add(v.url);
          return;
        }
        if (!response.ok || !response.headers.get('content-length')) {
          // Some twimg edge nodes reject HEAD or omit length unless given a byte range
          const ranged = await safeFetch(v.url, {
            method: 'GET',
            headers: { Referer: 'https://x.com/', Range: 'bytes=0-0' },
            timeoutMs: 3500,
          });
          response = ranged.response;
          try {
            await response.body?.cancel();
          } catch {
            // Ignore cancel failure
          }
          if (response.status === 404 || response.status === 410) {
            deadUrls.add(v.url);
            return;
          }
        }
        const contentRange = response.headers.get('content-range');
        if (contentRange) {
          const match = contentRange.match(/\/(\d+)$/);
          if (match) {
            const parsed = Number.parseInt(match[1], 10);
            if (Number.isFinite(parsed) && parsed > 0) {
              v.sizeBytes = parsed;
              return;
            }
          }
        }
        const len = response.headers.get('content-length');
        if (len && response.status === 200) {
          const parsed = Number.parseInt(len, 10);
          if (Number.isFinite(parsed) && parsed > 0) v.sizeBytes = parsed;
        }
      } catch {
        // Keep variant on transient probe errors
      }
    })
  );

  if (deadUrls.size > 0) {
    for (const item of items) {
      const alive = item.variants.filter((v) => !deadUrls.has(v.url));
      if (alive.length > 0) {
        item.variants = alive;
        if (deadUrls.has(item.previewUrl)) {
          item.previewUrl = alive[0].url;
        }
      }
    }
  }
}

function formatTweetTitle(text: string | undefined, author: string | undefined): string {
  const cleaned = (text || '')
    .replace(/https?:\/\/t\.co\/\w+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned) return cleaned.length > 110 ? `${cleaned.slice(0, 107).trim()}...` : cleaned;
  return author ? `Post by ${author}` : 'X (Twitter) Media';
}

async function extractTwitterFromFxTwitter(
  tweetId: string,
  screenName: string,
  sourceUrl: string
): Promise<ResolvedMedia | null> {
  try {
    const apiUrl = `https://api.fxtwitter.com/${encodeURIComponent(screenName)}/status/${encodeURIComponent(tweetId)}`;
    const { response } = await safeFetch(apiUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'FolioSave/1.0' },
      timeoutMs: 8000,
    });
    if (!response.ok) return null;

    type FxMediaVideo = {
      url?: string;
      thumbnail_url?: string;
      width?: number;
      height?: number;
      duration?: number;
      type?: string;
      formats?: Array<{ url?: string; bitrate?: number; container?: string; codec?: string; width?: number; height?: number }>;
    };
    type FxMediaPhoto = { url?: string; width?: number; height?: number };
    type FxTweet = {
      text?: string;
      author?: { name?: string; screen_name?: string };
      media?: {
        all?: Array<FxMediaVideo & FxMediaPhoto>;
        videos?: FxMediaVideo[];
        photos?: FxMediaPhoto[];
      };
      quote?: FxTweet;
    };

    const data = (await response.json()) as { code?: number; tweet?: FxTweet };
    const rootTweet = data?.tweet;
    if (!rootTweet) return null;

    const tweetHasMedia = (t?: FxTweet) =>
      Boolean(
        (t?.media?.all && t.media.all.length > 0) ||
        (t?.media?.videos && t.media.videos.length > 0) ||
        (t?.media?.photos && t.media.photos.length > 0)
      );

    const activeTweet = tweetHasMedia(rootTweet)
      ? rootTweet
      : tweetHasMedia(rootTweet.quote)
        ? rootTweet.quote!
        : rootTweet;

    const authorHandle = activeTweet.author?.screen_name ? `@${activeTweet.author.screen_name}` : undefined;
    const author = activeTweet.author?.name
      ? `${activeTweet.author.name}${authorHandle ? ` (${authorHandle})` : ''}`
      : authorHandle;
    const title = formatTweetTitle(activeTweet.text, authorHandle);
    let durationSeconds: number | undefined;
    const items: MediaItem[] = [];

    const allMedia = activeTweet.media?.all ?? [];
    if (allMedia.length > 0) {
      allMedia.forEach((m, idx) => {
        const type = String(m.type || '').toLowerCase();
        if (type === 'video' || type === 'gif') {
          const isGif = type === 'gif';
          if (!isGif && typeof m.duration === 'number' && m.duration > 0 && !durationSeconds) {
            durationSeconds = Math.round(m.duration);
          }
          const rawVideos: Array<{ url: string; width?: number; height?: number; bitrate?: number; contentType?: string; codec?: string }> = [];
          if (Array.isArray(m.formats)) {
            for (const f of m.formats) {
              if (f.url) {
                const container = String(f.container || '').toLowerCase();
                rawVideos.push({
                  url: f.url,
                  width: f.width,
                  height: f.height,
                  bitrate: f.bitrate,
                  codec: f.codec,
                  contentType:
                    container === 'm3u8' || container === 'hls'
                      ? 'application/vnd.apple.mpegurl'
                      : container === 'mp4'
                        ? 'video/mp4'
                        : undefined,
                });
              }
            }
          }
          if (m.url) {
            rawVideos.push({ url: m.url, width: m.width, height: m.height, bitrate: 1 });
          }
          const variants = buildTwitterVideoVariants(rawVideos, `tw-vid-${idx}`, isGif, m.thumbnail_url);
          if (variants.length > 0) {
            items.push({
              id: `tw-item-${idx}`,
              title: allMedia.length > 1 ? `${title} — Item ${idx + 1}` : title,
              kind: 'video',
              previewUrl: variants[0].url,
              thumbnailUrl: m.thumbnail_url,
              variants,
            });
          }
        } else if (m.url) {
          const photo = upgradeTwimgPhotoUrl(m.url);
          items.push({
            id: `tw-item-${idx}`,
            title: allMedia.length > 1 ? `${title} — Photo ${idx + 1}` : title,
            kind: 'image',
            previewUrl: photo.url,
            thumbnailUrl: photo.url,
            variants: [
              {
                id: `tw-photo-${idx}`,
                label: `Original ${photo.format.toUpperCase()}`,
                kind: 'image',
                format: photo.format,
                quality: m.width && m.height ? `${m.width}×${m.height}` : 'Original',
                width: m.width,
                height: m.height,
                url: photo.url,
                requiresProxy: false,
              },
            ],
          });
        }
      });
    } else {
      (activeTweet.media?.videos ?? []).forEach((v, idx) => {
        const isGif = String(v.type || '').toLowerCase() === 'gif';
        if (!isGif && typeof v.duration === 'number' && v.duration > 0 && !durationSeconds) {
          durationSeconds = Math.round(v.duration);
        }
        const rawVideos: Array<{ url: string; width?: number; height?: number; bitrate?: number; contentType?: string; codec?: string }> = [];
        for (const f of v.formats ?? []) {
          if (f.url) {
            const container = String(f.container || '').toLowerCase();
            rawVideos.push({
              url: f.url,
              width: f.width,
              height: f.height,
              bitrate: f.bitrate,
              codec: f.codec,
              contentType:
                container === 'm3u8' || container === 'hls'
                  ? 'application/vnd.apple.mpegurl'
                  : container === 'mp4'
                    ? 'video/mp4'
                    : undefined,
            });
          }
        }
        if (v.url) rawVideos.push({ url: v.url, width: v.width, height: v.height, bitrate: 1 });
        const variants = buildTwitterVideoVariants(rawVideos, `tw-vid-${idx}`, isGif, v.thumbnail_url);
        if (variants.length > 0) {
          items.push({
            id: `tw-vid-item-${idx}`,
            title,
            kind: 'video',
            previewUrl: variants[0].url,
            thumbnailUrl: v.thumbnail_url,
            variants,
          });
        }
      });

      (activeTweet.media?.photos ?? []).forEach((p, idx) => {
        if (!p.url) return;
        const photo = upgradeTwimgPhotoUrl(p.url);
        items.push({
          id: `tw-photo-item-${idx}`,
          title: (activeTweet.media?.photos?.length ?? 0) > 1 ? `${title} — Photo ${idx + 1}` : title,
          kind: 'image',
          previewUrl: photo.url,
          thumbnailUrl: photo.url,
          variants: [
            {
              id: `tw-photo-${idx}`,
              label: `Original ${photo.format.toUpperCase()}`,
              kind: 'image',
              format: photo.format,
              quality: p.width && p.height ? `${p.width}×${p.height}` : 'Original',
              width: p.width,
              height: p.height,
              url: photo.url,
              requiresProxy: false,
            },
          ],
        });
      });
    }

    if (items.length === 0) return null;
    await probeTwitterMp4Sizes(items);

    return {
      id: `tw-${tweetId}`,
      sourceUrl,
      platform: 'twitter',
      platformLabel: 'X (Twitter)',
      title,
      author,
      durationSeconds,
      resolvedVia: 'server',
      items,
    };
  } catch {
    return null;
  }
}

async function extractTwitterFromSyndication(
  tweetId: string,
  sourceUrl: string
): Promise<ResolvedMedia | null> {
  try {
    const token = ((Number(tweetId) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
    const apiUrl = `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(
      tweetId
    )}&lang=en&token=${encodeURIComponent(token)}`;

    const { response } = await safeFetch(apiUrl, {
      headers: { Accept: 'application/json' },
      timeoutMs: 8000,
    });
    if (!response.ok) return null;

    type SyndicationMedia = {
      type?: string;
      media_url_https?: string;
      original_info?: { width?: number; height?: number };
      video_info?: {
        duration_millis?: number;
        variants?: Array<{ url?: string; bitrate?: number; content_type?: string }>;
      };
    };
    type SyndicationTweet = {
      text?: string;
      user?: { name?: string; screen_name?: string };
      mediaDetails?: SyndicationMedia[];
      quoted_tweet?: SyndicationTweet;
    };

    const root = (await response.json()) as SyndicationTweet;
    const active =
      root.mediaDetails && root.mediaDetails.length > 0
        ? root
        : root.quoted_tweet?.mediaDetails && root.quoted_tweet.mediaDetails.length > 0
          ? root.quoted_tweet
          : root;

    const mediaList = active.mediaDetails ?? [];
    if (mediaList.length === 0) return null;

    const authorHandle = active.user?.screen_name ? `@${active.user.screen_name}` : undefined;
    const author = active.user?.name
      ? `${active.user.name}${authorHandle ? ` (${authorHandle})` : ''}`
      : authorHandle;
    const title = formatTweetTitle(active.text, authorHandle);
    let durationSeconds: number | undefined;
    const items: MediaItem[] = [];

    mediaList.forEach((m, idx) => {
      if (m.type === 'video' || m.type === 'animated_gif') {
        const isGif = m.type === 'animated_gif';
        if (!isGif && typeof m.video_info?.duration_millis === 'number' && !durationSeconds) {
          durationSeconds = Math.round(m.video_info.duration_millis / 1000);
        }
        const rawVideos = (m.video_info?.variants ?? [])
          .filter((v) => v.url)
          .map((v) => ({
            url: v.url!,
            bitrate: v.bitrate,
            contentType: v.content_type,
          }));
        const variants = buildTwitterVideoVariants(rawVideos, `tw-syn-${idx}`, isGif, m.media_url_https);
        if (variants.length > 0) {
          items.push({
            id: `tw-syn-item-${idx}`,
            title: mediaList.length > 1 ? `${title} — Item ${idx + 1}` : title,
            kind: 'video',
            previewUrl: variants[0].url,
            thumbnailUrl: m.media_url_https,
            variants,
          });
        }
      } else if (m.media_url_https) {
        const photo = upgradeTwimgPhotoUrl(m.media_url_https);
        items.push({
          id: `tw-syn-item-${idx}`,
          title: mediaList.length > 1 ? `${title} — Photo ${idx + 1}` : title,
          kind: 'image',
          previewUrl: photo.url,
          thumbnailUrl: photo.url,
          variants: [
            {
              id: `tw-syn-photo-${idx}`,
              label: `Original ${photo.format.toUpperCase()}`,
              kind: 'image',
              format: photo.format,
              quality:
                m.original_info?.width && m.original_info?.height
                  ? `${m.original_info.width}×${m.original_info.height}`
                  : 'Original',
              width: m.original_info?.width,
              height: m.original_info?.height,
              url: photo.url,
              requiresProxy: false,
            },
          ],
        });
      }
    });

    if (items.length === 0) return null;
    await probeTwitterMp4Sizes(items);

    return {
      id: `tw-${tweetId}`,
      sourceUrl,
      platform: 'twitter',
      platformLabel: 'X (Twitter)',
      title,
      author,
      durationSeconds,
      resolvedVia: 'server',
      items,
    };
  } catch {
    return null;
  }
}

async function extractTwitterFromVxTwitter(
  tweetId: string,
  screenName: string,
  sourceUrl: string
): Promise<ResolvedMedia | null> {
  try {
    const apiUrl = `https://api.vxtwitter.com/${encodeURIComponent(screenName)}/status/${encodeURIComponent(tweetId)}`;
    const { response } = await safeFetch(apiUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'FolioSave/1.0' },
      timeoutMs: 8000,
    });
    if (!response.ok) return null;

    const data = (await response.json()) as {
      text?: string;
      user_name?: string;
      user_screen_name?: string;
      media_extended?: Array<{
        url?: string;
        thumbnail_url?: string;
        type?: string;
        duration_millis?: number;
        size?: { width?: number; height?: number };
      }>;
    };

    const mediaExt = data?.media_extended ?? [];
    if (mediaExt.length === 0) return null;

    const authorHandle = data.user_screen_name ? `@${data.user_screen_name}` : undefined;
    const author = data.user_name
      ? `${data.user_name}${authorHandle ? ` (${authorHandle})` : ''}`
      : authorHandle;
    const title = formatTweetTitle(data.text, authorHandle);
    let durationSeconds: number | undefined;
    const items: MediaItem[] = [];

    mediaExt.forEach((m, idx) => {
      if (!m.url) return;
      const t = String(m.type || '').toLowerCase();
      if (t === 'video' || t === 'gif') {
        const isGif = t === 'gif';
        if (!isGif && typeof m.duration_millis === 'number' && !durationSeconds) {
          durationSeconds = Math.round(m.duration_millis / 1000);
        }
        const variants = buildTwitterVideoVariants(
          [{ url: m.url, width: m.size?.width, height: m.size?.height }],
          `tw-vx-${idx}`,
          isGif,
          m.thumbnail_url
        );
        if (variants.length > 0) {
          items.push({
            id: `tw-vx-item-${idx}`,
            title: mediaExt.length > 1 ? `${title} — Item ${idx + 1}` : title,
            kind: 'video',
            previewUrl: variants[0].url,
            thumbnailUrl: m.thumbnail_url,
            variants,
          });
        }
      } else {
        const photo = upgradeTwimgPhotoUrl(m.url);
        items.push({
          id: `tw-vx-item-${idx}`,
          title: mediaExt.length > 1 ? `${title} — Photo ${idx + 1}` : title,
          kind: 'image',
          previewUrl: photo.url,
          thumbnailUrl: photo.url,
          variants: [
            {
              id: `tw-vx-photo-${idx}`,
              label: `Original ${photo.format.toUpperCase()}`,
              kind: 'image',
              format: photo.format,
              quality:
                m.size?.width && m.size?.height ? `${m.size.width}×${m.size.height}` : 'Original',
              width: m.size?.width,
              height: m.size?.height,
              url: photo.url,
              requiresProxy: false,
            },
          ],
        });
      }
    });

    if (items.length === 0) return null;
    await probeTwitterMp4Sizes(items);

    return {
      id: `tw-${tweetId}`,
      sourceUrl,
      platform: 'twitter',
      platformLabel: 'X (Twitter)',
      title,
      author,
      durationSeconds,
      resolvedVia: 'server',
      items,
    };
  } catch {
    return null;
  }
}

async function extractTwitter(url: URL): Promise<ResolvedMedia | null> {
  const parsed = extractTweetId(url);
  if (!parsed) return null;

  const { id: tweetId, screenName } = parsed;
  const sourceUrl = url.toString();

  // Query FxTwitter, Syndication, and VxTwitter in parallel for maximum reliability & quality coverage
  const [fx, syn, vx] = await Promise.all([
    extractTwitterFromFxTwitter(tweetId, screenName, sourceUrl),
    extractTwitterFromSyndication(tweetId, sourceUrl),
    extractTwitterFromVxTwitter(tweetId, screenName, sourceUrl),
  ]);

  const candidates = [fx, syn, vx].filter((r): r is ResolvedMedia => Boolean(r && r.items.length > 0));
  if (candidates.length > 0) {
    const countMp4s = (r: ResolvedMedia) =>
      r.items.reduce(
        (sum, i) => sum + i.variants.filter((v) => v.kind === 'video' && v.format === 'mp4').length,
        0
      );

    candidates.sort((a, b) => {
      const aMp4 = countMp4s(a);
      const bMp4 = countMp4s(b);
      if (bMp4 !== aMp4) return bMp4 - aMp4;
      const aVars = a.items.reduce((sum, i) => sum + i.variants.length, 0);
      const bVars = b.items.reduce((sum, i) => sum + i.variants.length, 0);
      return bVars - aVars;
    });

    const primary = candidates[0];
    // Merge unique direct MP4 variants from backup providers so every short/video tweet exposes reliable MP4s
    for (let i = 0; i < primary.items.length; i++) {
      const targetItem = primary.items[i];
      if (targetItem.kind !== 'video') continue;
      const seenUrls = new Set(targetItem.variants.map((v) => v.url));
      for (const other of candidates.slice(1)) {
        const matchItem = other.items[i];
        if (!matchItem || matchItem.kind !== 'video') continue;
        for (const v of matchItem.variants) {
          if (v.kind === 'video' && v.format === 'mp4' && !seenUrls.has(v.url)) {
            seenUrls.add(v.url);
            targetItem.variants.push(v);
          }
        }
      }
      targetItem.variants.sort((a, b) => {
        const rank = (v: MediaVariant) =>
          v.kind === 'video' && v.format === 'mp4'
            ? isH264TwimgVariant(v.url)
              ? 0
              : 1
            : v.kind === 'video' && v.format === 'm3u8'
              ? 2
              : 3;
        const rDiff = rank(a) - rank(b);
        if (rDiff !== 0) return rDiff;
        const areaDiff = (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0);
        if (areaDiff !== 0) return areaDiff;
        return (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0);
      });
      if (targetItem.variants[0]) {
        targetItem.previewUrl = targetItem.variants[0].url;
      }
    }

    return primary;
  }

  return {
    id: `tw-empty-${tweetId}`,
    sourceUrl,
    platform: 'twitter',
    platformLabel: 'X (Twitter)',
    title: 'No Public Media Found',
    resolvedVia: 'server',
    notice:
      'No public images, GIFs, or videos could be loaded from this X (Twitter) post on the server. The post may be protected, deleted, age-restricted, or text-only.',
    items: [],
  };
}

export { SecurityUrlError };
