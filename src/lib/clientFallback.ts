import { zipSync } from 'fflate';
import { buildImagesPdf } from './pdfBuilder';
import type { MediaItem, MediaKind, MediaVariant, ResolvedMedia } from '../types/media';

const EXT_KIND_MAP: Record<string, { kind: MediaKind; format: string }> = {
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

export function isValidHttpUrl(input: string): boolean {
  try {
    const parsed = new URL(input.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeUrlInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/|$)/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 'Stream';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hrs = Math.floor(mins / 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins % 60).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function buildProxyDownloadUrl(
  targetUrl: string,
  filename: string,
  ext: string,
  inline = false
): string {
  if (targetUrl.startsWith('/') || targetUrl.startsWith('blob:')) {
    return targetUrl;
  }
  const params = new URLSearchParams({
    url: targetUrl,
    filename,
    ext,
  });
  if (inline) {
    params.set('inline', '1');
  }
  return `/api/download?${params.toString()}`;
}

export function getDisplayPreviewUrl(item: MediaItem, activeVariant?: MediaVariant): string {
  const target = activeVariant?.url || item.previewUrl;
  const effectiveKind = activeVariant?.kind || item.kind;
  if (target.startsWith('/') || target.startsWith('blob:')) {
    return target;
  }
  const requiresProxy = activeVariant ? activeVariant.requiresProxy : (item.variants[0]?.requiresProxy ?? true);
  if (!requiresProxy) {
    return target;
  }
  if (effectiveKind === 'image' || effectiveKind === 'gif') {
    // Route external images through inline proxy so hotlink-protected CDNs (Instagram/Pinterest) preview cleanly
    const ext = activeVariant?.format || 'jpg';
    return buildProxyDownloadUrl(target, item.title || 'preview', ext, true);
  }
  if (effectiveKind === 'video' || effectiveKind === 'audio') {
    const ext = activeVariant?.format || (effectiveKind === 'audio' ? 'm4a' : 'mp4');
    return buildProxyDownloadUrl(target, item.title || 'preview', ext, true);
  }
  return target;
}

function parseClientTweetUrl(url: URL): { id: string; screenName: string } | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const isTwitter =
    host === 'x.com' ||
    host.endsWith('.x.com') ||
    host === 'twitter.com' ||
    host.endsWith('.twitter.com') ||
    host === 'fxtwitter.com' ||
    host === 'fixupx.com' ||
    host === 'vxtwitter.com' ||
    host === 'fixvx.com';
  if (!isTwitter) return null;

  const match = url.pathname.match(/^\/(?:([a-zA-Z0-9_]{1,30})\/)?(?:web\/)?status(?:es)?\/(\d{5,25})/i);
  if (match) {
    const screenName = match[1] && match[1].toLowerCase() !== 'i' ? match[1] : 'i';
    return { id: match[2], screenName };
  }
  const fallback = url.pathname.match(/\/status(?:es)?\/(\d{5,25})/i);
  return fallback ? { id: fallback[1], screenName: 'i' } : null;
}

function upgradeClientTwimgPhoto(rawUrl: string): { url: string; format: string } {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.toLowerCase().includes('pbs.twimg.com')) {
      const ext = parsed.pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1].toLowerCase() || 'jpg';
      return { url: rawUrl, format: ext === 'jpeg' ? 'jpg' : ext };
    }
    const fmt = (parsed.searchParams.get('format') || parsed.pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1] || 'jpg').toLowerCase();
    const format = fmt === 'jpeg' ? 'jpg' : fmt;
    if (parsed.searchParams.has('format') || parsed.pathname.includes('/media/')) {
      parsed.searchParams.set('format', format);
      parsed.searchParams.set('name', 'orig');
      return { url: parsed.toString(), format };
    }
    return { url: rawUrl, format };
  } catch {
    return { url: rawUrl, format: 'jpg' };
  }
}

async function clientExtractTwitter(url: URL): Promise<ResolvedMedia | null> {
  const parsed = parseClientTweetUrl(url);
  if (!parsed) return null;

  try {
    const endpoint = `https://api.vxtwitter.com/${encodeURIComponent(parsed.screenName)}/status/${encodeURIComponent(parsed.id)}`;
    const res = await fetch(endpoint, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;

    const data = (await res.json()) as {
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

    const handle = data.user_screen_name ? `@${data.user_screen_name}` : undefined;
    const author = data.user_name ? `${data.user_name}${handle ? ` (${handle})` : ''}` : handle;
    const cleanedText = (data.text || '').replace(/https?:\/\/t\.co\/\w+/gi, '').replace(/\s+/g, ' ').trim();
    const title = cleanedText
      ? (cleanedText.length > 110 ? `${cleanedText.slice(0, 107).trim()}...` : cleanedText)
      : (handle ? `Post by ${handle}` : 'X (Twitter) Media');

    let durationSeconds: number | undefined;
    const items: MediaItem[] = [];

    mediaExt.forEach((m, idx) => {
      if (!m.url) return;
      const type = String(m.type || '').toLowerCase();
      if (type === 'video' || type === 'gif') {
        const isGif = type === 'gif';
        if (!isGif && typeof m.duration_millis === 'number' && !durationSeconds) {
          durationSeconds = Math.round(m.duration_millis / 1000);
        }
        const width = m.size?.width;
        const height = m.size?.height;
        const shortEdge = width && height ? Math.min(width, height) : 0;
        const isHlsUrl = m.url.split('?')[0].toLowerCase().endsWith('.m3u8');
        const quality = isGif
          ? 'Animated GIF'
          : isHlsUrl
            ? 'HLS'
            : shortEdge >= 1000
              ? '1080p'
              : shortEdge >= 700
                ? '720p'
                : shortEdge >= 500
                  ? '540p'
                  : shortEdge >= 440
                    ? '480p'
                    : shortEdge > 0
                      ? `${shortEdge}p`
                      : 'HD';

        const variants: MediaVariant[] = [
          {
            id: `client-tw-vid-${idx}`,
            label: isGif
              ? 'Animated GIF (MP4)'
              : isHlsUrl
                ? 'HLS Stream M3U8'
                : `${quality} MP4`,
            kind: 'video',
            format: isHlsUrl ? 'm3u8' : 'mp4',
            quality,
            width,
            height,
            hasAudio: !isGif,
            url: m.url,
            requiresProxy: false,
          },
        ];

        if (m.thumbnail_url) {
          const thumb = upgradeClientTwimgPhoto(m.thumbnail_url);
          variants.push({
            id: `client-tw-thumb-${idx}`,
            label: `Cover Artwork ${thumb.format.toUpperCase()}`,
            kind: 'image',
            format: thumb.format,
            quality: 'Original',
            url: thumb.url,
            requiresProxy: false,
          });
        }

        items.push({
          id: `client-tw-item-${idx}`,
          title: mediaExt.length > 1 ? `${title} — Item ${idx + 1}` : title,
          kind: 'video',
          previewUrl: m.url,
          thumbnailUrl: m.thumbnail_url,
          variants,
        });
      } else {
        const photo = upgradeClientTwimgPhoto(m.url);
        items.push({
          id: `client-tw-photo-${idx}`,
          title: mediaExt.length > 1 ? `${title} — Photo ${idx + 1}` : title,
          kind: 'image',
          previewUrl: photo.url,
          thumbnailUrl: photo.url,
          variants: [
            {
              id: `client-tw-img-${idx}`,
              label: `Original ${photo.format.toUpperCase()}`,
              kind: 'image',
              format: photo.format,
              quality: m.size?.width && m.size?.height ? `${m.size.width}×${m.size.height}` : 'Original',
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

    return {
      id: `tw-client-${parsed.id}`,
      sourceUrl: url.toString(),
      platform: 'twitter',
      platformLabel: 'X (Twitter)',
      title,
      author,
      durationSeconds,
      resolvedVia: 'client-direct',
      items,
    };
  } catch {
    return null;
  }
}

export async function clientFallbackExtract(rawUrl: string): Promise<ResolvedMedia | null> {
  try {
    const url = new URL(rawUrl);

    // Browser-direct fallback for X (Twitter) via CORS-enabled VxTwitter API
    const twFallback = await clientExtractTwitter(url);
    if (twFallback) return twFallback;

    const extMatch = url.pathname.toLowerCase().match(/\.([a-z0-9]{2,5})$/);
    if (!extMatch) return null;
    const mapped = EXT_KIND_MAP[extMatch[1]];
    if (!mapped) return null;

    const seg = url.pathname.split('/').filter(Boolean).pop() || 'Direct Media';
    const title = decodeURIComponent(seg).replace(/\.[a-z0-9]{2,5}$/i, '') || 'Direct Media';

    let sizeBytes: number | undefined;
    try {
      const head = await fetch(url.toString(), { method: 'HEAD' });
      const len = head.headers.get('content-length');
      if (len) {
        const parsed = Number.parseInt(len, 10);
        if (Number.isFinite(parsed)) sizeBytes = parsed;
      }
    } catch {
      // Cross-origin HEAD blocked, still return direct variant
    }

    return {
      id: `client-${Date.now()}`,
      sourceUrl: url.toString(),
      platform: 'direct',
      platformLabel: 'Direct Link',
      title,
      resolvedVia: 'client-direct',
      items: [
        {
          id: 'client-item-1',
          title,
          kind: mapped.kind,
          previewUrl: url.toString(),
          thumbnailUrl: mapped.kind === 'image' || mapped.kind === 'gif' ? url.toString() : undefined,
          variants: [
            {
              id: 'client-var-1',
              label: `Original ${mapped.format.toUpperCase()}`,
              kind: mapped.kind,
              format: mapped.format,
              quality: 'Original',
              sizeBytes,
              hasAudio: mapped.kind === 'video' || mapped.kind === 'audio',
              url: url.toString(),
              requiresProxy: false,
            },
          ],
        },
      ],
    };
  } catch {
    return null;
  }
}

export interface DownloadProgress {
  percent: number | null;
  loadedBytes: number;
}

async function fetchWithHeaderTimeout(
  url: string,
  headerTimeoutMs: number,
  init: RequestInit = {}
): Promise<{ res: Response; controller: AbortController }> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error('Connection timed out while preparing stream.'));
  }, headerTimeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    clearTimeout(timer);
    return { res, controller };
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

function isHtmlErrorResponse(res: Response, expectedFormat: string): boolean {
  if (expectedFormat === 'html' || expectedFormat === 'svg') return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('text/html');
}

export async function triggerOneClickDownload(
  variant: MediaVariant,
  title: string,
  onProgress?: (progress: DownloadProgress) => void
): Promise<'client-blob' | 'server-stream'> {
  const safeBase = title.replace(/[\\/:*?"<>|]/g, '-').trim() || 'savii-media';
  const finalFilename = safeBase.toLowerCase().endsWith(`.${variant.format}`)
    ? safeBase
    : `${safeBase}.${variant.format}`;

  // Local assets or generated blobs download directly via client fetch -> Blob
  const canTryClientDirect =
    !variant.requiresProxy || variant.url.startsWith('/') || variant.url.startsWith('blob:');

  if (canTryClientDirect) {
    try {
      const { res, controller } = await fetchWithHeaderTimeout(variant.url, 7000);
      if (res.ok && !isHtmlErrorResponse(res, variant.format)) {
        const blob = await downloadResponseWithProgress(res, controller, onProgress, 15000);
        saveBlobToDisk(blob, finalFilename);
        return 'client-blob';
      }
      try {
        await res.body?.cancel();
      } catch {
        // Ignore cancel failure
      }
    } catch {
      // Fall through cleanly to server proxy stream
    }
  }

  // Reset progress indicator when handing off to proxy stream
  onProgress?.({ percent: null, loadedBytes: 0 });

  // Fetch through /api/download with header + chunk stall protection
  const proxyUrl = buildProxyDownloadUrl(variant.url, safeBase, variant.format, false);
  const { res: proxyRes, controller: proxyController } = await fetchWithHeaderTimeout(
    proxyUrl,
    12000
  );
  if (!proxyRes.ok || isHtmlErrorResponse(proxyRes, variant.format)) {
    let errMsg = `Download failed with status ${proxyRes.status}.`;
    try {
      const errJson = (await proxyRes.json()) as { error?: string };
      if (errJson.error) errMsg = errJson.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(errMsg);
  }

  const blob = await downloadResponseWithProgress(proxyRes, proxyController, onProgress, 15000);
  saveBlobToDisk(blob, finalFilename);
  return 'server-stream';
}

export interface BulkDownloadProgress {
  completed: number;
  total: number;
  currentTitle: string;
  phase?: 'fetching' | 'building';
}

export interface BulkDownloadResult {
  savedCount: number;
  skippedCount: number;
  zipFilename: string;
  savedEntries: Array<{ item: MediaItem; variant: MediaVariant }>;
}

export interface BulkPdfResult {
  savedCount: number;
  skippedCount: number;
  pdfFilename: string;
  savedEntries: Array<{ item: MediaItem; variant: MediaVariant }>;
}

function selectPrimaryBulkVariant(item: MediaItem): MediaVariant | undefined {
  // Prefer the first direct video or image variant (e.g., original photo or MP4 with audio)
  return (
    item.variants.find((v) => v.kind === 'video' && v.format === 'mp4') ??
    item.variants.find((v) => v.kind === 'image' || v.kind === 'gif') ??
    item.variants[0]
  );
}

const PDF_FORMAT_PRIORITY: Record<string, number> = {
  jpg: 0,
  jpeg: 0,
  png: 1,
  webp: 2,
  avif: 3,
  gif: 4,
};

function selectPdfImageVariant(item: MediaItem): MediaVariant | undefined {
  const candidates = item.variants.filter((v) => v.kind === 'image' || v.kind === 'gif');
  if (candidates.length === 0) return undefined;

  return [...candidates].sort((a, b) => {
    const aArea = (a.width ?? 0) * (a.height ?? 0);
    const bArea = (b.width ?? 0) * (b.height ?? 0);
    if (aArea !== bArea) return bArea - aArea;

    const aPrio = PDF_FORMAT_PRIORITY[a.format.toLowerCase()] ?? 10;
    const bPrio = PDF_FORMAT_PRIORITY[b.format.toLowerCase()] ?? 10;
    return aPrio - bPrio;
  })[0];
}

export function getPdfEligibleItems(items: MediaItem[]): MediaItem[] {
  return items.filter((item) => Boolean(selectPdfImageVariant(item)));
}

function sanitizeArchiveSegment(input: string, fallback: string): string {
  const cleaned = input
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
}

async function fetchVariantData(
  variant: MediaVariant,
  baseTitle: string
): Promise<{ bytes: Uint8Array; mimeType: string }> {
  const canTryClientDirect =
    !variant.requiresProxy || variant.url.startsWith('/') || variant.url.startsWith('blob:');

  if (canTryClientDirect) {
    try {
      const { res, controller } = await fetchWithHeaderTimeout(variant.url, 7000);
      if (res.ok && !isHtmlErrorResponse(res, variant.format)) {
        const mimeType = res.headers.get('content-type') || '';
        const blob = await downloadResponseWithProgress(res, controller, undefined, 15000);
        const buffer = await blob.arrayBuffer();
        if (buffer.byteLength > 0) {
          return { bytes: new Uint8Array(buffer), mimeType: mimeType || blob.type };
        }
      }
    } catch {
      // Fall through to server proxy stream
    }
  }

  const proxyUrl = buildProxyDownloadUrl(variant.url, baseTitle, variant.format, false);
  const { res: proxyRes, controller: proxyController } = await fetchWithHeaderTimeout(
    proxyUrl,
    12000
  );
  if (!proxyRes.ok || isHtmlErrorResponse(proxyRes, variant.format)) {
    throw new Error(`Status ${proxyRes.status}`);
  }
  const mimeType = proxyRes.headers.get('content-type') || '';
  const blob = await downloadResponseWithProgress(proxyRes, proxyController, undefined, 15000);
  const buffer = await blob.arrayBuffer();
  if (buffer.byteLength === 0) {
    throw new Error('Empty response');
  }
  return { bytes: new Uint8Array(buffer), mimeType: mimeType || blob.type };
}

export async function triggerBulkDownloadZip(
  items: MediaItem[],
  collectionTitle: string,
  onProgress?: (progress: BulkDownloadProgress) => void
): Promise<BulkDownloadResult> {
  const total = items.length;
  const files: Record<string, Uint8Array> = {};
  const savedEntries: Array<{ item: MediaItem; variant: MediaVariant }> = [];
  const usedNames = new Set<string>();
  let skippedCount = 0;

  const padWidth = Math.max(2, String(total).length);
  const collectionSlug = sanitizeArchiveSegment(collectionTitle, 'savii-collection');

  for (let i = 0; i < total; i++) {
    const item = items[i];
    const variant = selectPrimaryBulkVariant(item);
    onProgress?.({
      completed: i,
      total,
      currentTitle: item.title || `Item ${i + 1}`,
      phase: 'fetching',
    });

    if (!variant) {
      skippedCount += 1;
      continue;
    }

    try {
      const safeItemBase = sanitizeArchiveSegment(item.title || collectionSlug, `item-${i + 1}`);
      const { bytes } = await fetchVariantData(variant, safeItemBase);
      const ext = (variant.format || 'bin').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
      const indexPrefix = String(i + 1).padStart(padWidth, '0');
      let entryName = `${indexPrefix}-${safeItemBase}.${ext}`;
      let suffix = 2;
      while (usedNames.has(entryName.toLowerCase())) {
        entryName = `${indexPrefix}-${safeItemBase}-${suffix}.${ext}`;
        suffix += 1;
      }
      usedNames.add(entryName.toLowerCase());
      files[entryName] = bytes;
      savedEntries.push({ item, variant });
    } catch {
      skippedCount += 1;
    }

    onProgress?.({
      completed: i + 1,
      total,
      currentTitle: item.title || `Item ${i + 1}`,
      phase: 'fetching',
    });
  }

  if (savedEntries.length === 0) {
    throw new Error('Could not download any items from this carousel.');
  }

  onProgress?.({
    completed: total,
    total,
    currentTitle: collectionTitle,
    phase: 'building',
  });

  // Store-only ZIP (level 0) avoids wasting CPU/memory recompressing JPG/MP4/WEBP files
  const zippedBytes = zipSync(files, { level: 0 });
  const zipArray = new Uint8Array(zippedBytes.byteLength);
  zipArray.set(zippedBytes);
  const zipBlob = new Blob([zipArray], { type: 'application/zip' });
  const zipFilename = `${collectionSlug}-${savedEntries.length}-items.zip`;
  saveBlobToDisk(zipBlob, zipFilename);

  return {
    savedCount: savedEntries.length,
    skippedCount,
    zipFilename,
    savedEntries,
  };
}

export async function triggerBulkDownloadPdf(
  items: MediaItem[],
  collectionTitle: string,
  onProgress?: (progress: BulkDownloadProgress) => void
): Promise<BulkPdfResult> {
  const total = items.length;
  const collectedImages: Array<{ bytes: Uint8Array; mimeType: string }> = [];
  const savedEntries: Array<{ item: MediaItem; variant: MediaVariant }> = [];
  let skippedCount = 0;

  const collectionSlug = sanitizeArchiveSegment(collectionTitle, 'savii-collection');

  for (let i = 0; i < total; i++) {
    const item = items[i];
    const variant = selectPdfImageVariant(item);
    onProgress?.({
      completed: i,
      total,
      currentTitle: item.title || `Image ${i + 1}`,
      phase: 'fetching',
    });

    if (!variant) {
      skippedCount += 1;
      continue;
    }

    try {
      const safeItemBase = sanitizeArchiveSegment(item.title || collectionSlug, `image-${i + 1}`);
      const data = await fetchVariantData(variant, safeItemBase);
      collectedImages.push(data);
      savedEntries.push({ item, variant });
    } catch {
      skippedCount += 1;
    }

    onProgress?.({
      completed: i + 1,
      total,
      currentTitle: item.title || `Image ${i + 1}`,
      phase: 'fetching',
    });
  }

  if (collectedImages.length === 0) {
    throw new Error('Could not find any downloadable images to include in a PDF.');
  }

  onProgress?.({
    completed: total,
    total,
    currentTitle: collectionTitle,
    phase: 'building',
  });

  const { blob: pdfBlob, pageCount, includedIndexes } = await buildImagesPdf(collectedImages, {
    title: collectionTitle,
    creator: 'savii',
  });
  const pdfFilename = `${collectionSlug}-${pageCount}-images.pdf`;
  saveBlobToDisk(pdfBlob, pdfFilename);

  const finalSkippedCount = skippedCount + (collectedImages.length - pageCount);
  const finalSavedEntries = includedIndexes
    .map((idx) => savedEntries[idx])
    .filter((entry): entry is { item: MediaItem; variant: MediaVariant } => Boolean(entry));

  return {
    savedCount: pageCount,
    skippedCount: finalSkippedCount,
    pdfFilename,
    savedEntries: finalSavedEntries,
  };
}

async function downloadResponseWithProgress(
  res: Response,
  controller: AbortController,
  onProgress?: (progress: DownloadProgress) => void,
  stallTimeoutMs = 15000
): Promise<Blob> {
  const totalHeader = res.headers.get('content-length');
  const parsedTotal = totalHeader ? Number.parseInt(totalHeader, 10) : 0;
  const total = Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : 0;
  const contentType = res.headers.get('content-type') || 'application/octet-stream';

  if (!res.body) {
    const blob = await res.blob();
    if (blob.size === 0) {
      throw new Error('The source returned an empty file.');
    }
    onProgress?.({ percent: 100, loadedBytes: blob.size });
    return blob;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let lastEmit = 0;

  while (true) {
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    let chunkResult: ReadableStreamReadResult<Uint8Array>;
    try {
      chunkResult = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => {
          stallTimer = setTimeout(() => {
            controller.abort(new Error('Stream stalled while downloading.'));
            reject(new Error('Stream stalled while downloading.'));
          }, stallTimeoutMs);
        }),
      ]);
    } finally {
      if (stallTimer) clearTimeout(stallTimer);
    }

    const { done, value } = chunkResult;
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      const now = Date.now();
      if (onProgress && now - lastEmit >= 80) {
        lastEmit = now;
        onProgress({
          percent: total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : null,
          loadedBytes: loaded,
        });
      }
    }
  }

  if (loaded === 0) {
    throw new Error('The source returned an empty file.');
  }

  onProgress?.({ percent: 100, loadedBytes: loaded });
  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new Blob([merged], { type: contentType });
}

function saveBlobToDisk(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
}

// Create a small, crisp animated editorial GIF in-browser for instant sample testing
export function createSampleAnimatedGifUrl(): string {
  // Minimal valid 4-frame 64x48 GIF89a generated cleanly from indexed frames
  const width = 96;
  const height = 72;
  const frameCount = 6;
  const bytes: number[] = [];

  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
  };
  const pushU16 = (n: number) => {
    bytes.push(n & 0xff, (n >> 8) & 0xff);
  };

  // Header & Logical Screen Descriptor (4-color global palette: 2 bits -> 2^(1+1) = 4 colors)
  pushStr('GIF89a');
  pushU16(width);
  pushU16(height);
  bytes.push(0b10010001, 0, 0); // Global color table flag=1, color res=1, sort=0, size=1 (4 colors)

  // 4-color warm editorial palette: paper, limestone, charcoal, lapis
  bytes.push(
    0xf7, 0xf4, 0xee, // 0: Archival Warm Paper
    0xeb, 0xe6, 0xdf, // 1: Warm Limestone
    0x1c, 0x19, 0x17, // 2: Antique Charcoal
    0x1e, 0x3a, 0x8a // 3: Deep Lapis Ink
  );

  // Netscape 2.0 Application Extension for infinite looping
  bytes.push(0x21, 0xff, 0x0b);
  pushStr('NETSCAPE2.0');
  bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

  // Uncompressed LZW writer with clear codes every 120 pixels (lzwMinCodeSize = 2, clear=4, eoi=5)
  const encodeFrame = (pixels: number[]) => {
    bytes.push(0x02); // LZW minimum code size
    // Pack 3-bit codes (clear=4, eoi=5, pixels 0..3) into sub-blocks
    let bitBuf = 0;
    let bitCount = 0;
    const out: number[] = [];

    const writeCode = (code: number) => {
      bitBuf |= code << bitCount;
      bitCount += 3;
      while (bitCount >= 8) {
        out.push(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCount -= 8;
      }
    };

    writeCode(4); // Clear
    for (let i = 0; i < pixels.length; i++) {
      writeCode(pixels[i]);
      if ((i + 1) % 3 === 0) {
        writeCode(4); // Keep code width at 3 bits cleanly without dictionary overflow
      }
    }
    writeCode(5); // EOI
    if (bitCount > 0) {
      out.push(bitBuf & 0xff);
    }

    for (let offset = 0; offset < out.length; offset += 255) {
      const slice = out.slice(offset, offset + 255);
      bytes.push(slice.length, ...slice);
    }
    bytes.push(0x00); // Block terminator
  };

  for (let f = 0; f < frameCount; f++) {
    // Graphic Control Extension (delay 180ms = 18 * 10ms)
    bytes.push(0x21, 0xf9, 0x04, 0x04);
    pushU16(18);
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(width);
    pushU16(height);
    bytes.push(0x00);

    const pixels = new Array<number>(width * height);
    const barX = 14 + Math.round(((width - 44) * f) / (frameCount - 1));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let color = 0;
        if (x === 6 || x === width - 7 || y === 6 || y === height - 7) {
          color = 2; // Hairline border
        } else if (x > 12 && x < width - 13 && y > 12 && y < height - 13) {
          color = 1; // Inner limestone mat
        }
        if (y >= 26 && y <= 46 && x >= barX && x <= barX + 16) {
          color = 3; // Moving lapis editorial block
        }
        if (y === 54 && x >= 16 && x <= width - 17) {
          color = 2; // Baseline rule
        }
        pixels[y * width + x] = color;
      }
    }
    encodeFrame(pixels);
  }

  bytes.push(0x3b); // Trailer
  const blob = new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
  return URL.createObjectURL(blob);
}
