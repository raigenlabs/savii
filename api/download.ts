import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { safeFetch, sanitizeFilename, SecurityUrlError } from '../lib/security.js';

export interface DownloadRequest extends IncomingMessage {
  method?: string;
  query?: Record<string, unknown>;
  url?: string;
}

export interface DownloadResponse extends ServerResponse {
  status?: (code: number) => DownloadResponse;
  json?: (body: unknown) => void;
}

function getQueryParam(req: DownloadRequest, key: string): string {
  if (req.query && key in req.query) {
    const val = req.query[key];
    if (Array.isArray(val)) {
      return typeof val[0] === 'string' ? val[0] : '';
    }
    return typeof val === 'string' ? val : '';
  }
  const parsed = new URL(req.url || '/', 'http://localhost');
  return parsed.searchParams.get(key) ?? '';
}

function inferRefererHeaders(targetUrl: string): Record<string, string> {
  try {
    const host = new URL(targetUrl).hostname.toLowerCase();
    if (host.includes('pinimg.com')) {
      return {
        Referer: 'https://www.pinterest.com/',
        Origin: 'https://www.pinterest.com',
      };
    }
    if (host.includes('cdninstagram.com') || host.includes('fbcdn.net')) {
      return { Referer: 'https://www.instagram.com/' };
    }
    if (host.includes('googlevideo.com') || host.includes('ytimg.com')) {
      return { Referer: 'https://www.youtube.com/' };
    }
    if (host.includes('vimeocdn.com')) {
      return { Referer: 'https://vimeo.com/' };
    }
    if (host.includes('redd.it')) {
      return { Referer: 'https://www.reddit.com/' };
    }
    if (host.includes('twimg.com')) {
      return { Referer: 'https://x.com/' };
    }
    if (host.includes('licdn.com') || host.includes('linkedin.com')) {
      return { Referer: 'https://www.linkedin.com/' };
    }
  } catch {
    return {};
  }
  return {};
}

function extensionFromMime(contentType: string): string {
  const mime = contentType.split(';')[0].trim().toLowerCase();
  const map: Record<string, string> = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'application/vnd.apple.mpegurl': 'm3u8',
    'application/x-mpegurl': 'm3u8',
    'audio/mpegurl': 'm3u8',
    'audio/x-mpegurl': 'm3u8',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
    'image/svg+xml': 'svg',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/wav': 'wav',
    'audio/ogg': 'ogg',
  };
  return map[mime] || 'bin';
}

export default async function handler(req: DownloadRequest, res: DownloadResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }

  const targetUrl = getQueryParam(req, 'url').trim();
  const rawFilename = getQueryParam(req, 'filename').trim() || 'foliosave-media';
  const rawExt = getQueryParam(req, 'ext').trim();
  const inlinePreview = getQueryParam(req, 'inline') === '1';

  if (!targetUrl || targetUrl.length > 4096) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Missing or invalid media URL.' }));
    return;
  }

  const abortController = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.on('close', onClose);

  try {
    const refererHeaders = inferRefererHeaders(targetUrl);
    const requestHeaders: Record<string, string> = {
      'Accept-Encoding': 'identity',
      ...refererHeaders,
    };
    const rangeHeader = req.headers.range;
    if (inlinePreview && typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
      requestHeaders.Range = rangeHeader;
    }

    let { response } = await safeFetch(targetUrl, {
      method: 'GET',
      headers: requestHeaders,
      timeoutMs: 12000,
      headerOnlyTimeout: true,
      signal: abortController.signal,
    });

    // Some video.twimg.com edge nodes reject requests depending on Referer header
    let isTwimg = false;
    try {
      isTwimg = new URL(targetUrl).hostname.toLowerCase().includes('twimg.com');
    } catch {
      isTwimg = false;
    }
    if (isTwimg && (response.status === 400 || response.status === 403) && refererHeaders.Referer) {
      try {
        await response.body?.cancel();
      } catch {
        // Ignore cancel failure
      }
      const fallbackHeaders: Record<string, string> = {
        'Accept-Encoding': 'identity',
      };
      if (inlinePreview && typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
        fallbackHeaders.Range = rangeHeader;
      }
      const retry = await safeFetch(targetUrl, {
        method: 'GET',
        headers: fallbackHeaders,
        timeoutMs: 12000,
        headerOnlyTimeout: true,
        signal: abortController.signal,
      });
      response = retry.response;
    }

    if (!response.ok && response.status !== 206) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: `Source returned status ${response.status}.` }));
      return;
    }

    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    const ext = rawExt || extensionFromMime(contentType);
    const safeName = sanitizeFilename(rawFilename, ext);

    res.statusCode = response.status;
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', inlinePreview ? 'private, max-age=300' : 'no-store');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Length, Content-Range, Content-Disposition'
    );

    const contentLength =
      response.headers.get('content-length') ||
      (response.status === 200 ? response.headers.get('x-ambry-blob-size') : null);
    if (contentLength && /^\d+$/.test(contentLength) && !response.headers.get('content-encoding')) {
      res.setHeader('Content-Length', contentLength);
    }

    const contentRange = response.headers.get('content-range');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
    }

    const acceptRanges = response.headers.get('accept-ranges');
    if (acceptRanges) {
      res.setHeader('Accept-Ranges', acceptRanges);
    }

    if (!inlinePreview) {
      const encodedName = encodeURIComponent(safeName);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeName.replace(/"/g, '')}"; filename*=UTF-8''${encodedName}`
      );
    }

    if (!response.body) {
      const arr = Buffer.from(await response.arrayBuffer());
      res.end(arr);
      return;
    }

    const nodeStream = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
    await pipeline(nodeStream, res);
  } catch (err) {
    if (res.headersSent) {
      res.end();
      return;
    }
    if (abortController.signal.aborted) {
      return;
    }
    if (err instanceof SecurityUrlError) {
      res.statusCode = err.code === 'NOT_FOUND' ? 404 : 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: err.message }));
      return;
    }
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Unable to stream media from the source server.' }));
  } finally {
    res.off('close', onClose);
  }
}
