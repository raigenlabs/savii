import type { IncomingMessage, ServerResponse } from 'node:http';
import { extractMediaFromUrl, SecurityUrlError } from '../lib/extractor.js';

export interface ApiRequest extends IncomingMessage {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

export interface ApiResponse extends ServerResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
}

function sendJson(res: ApiResponse, code: number, payload: unknown): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(code).json(payload);
    return;
  }
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 32_768) {
      throw new Error('Request payload too large.');
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST' && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  try {
    let rawUrl = '';
    let cobaltApiUrl: string | undefined;

    if (req.method === 'GET') {
      const qUrl = req.query?.url;
      rawUrl = Array.isArray(qUrl)
        ? typeof qUrl[0] === 'string'
          ? qUrl[0]
          : ''
        : typeof qUrl === 'string'
          ? qUrl
          : '';
    } else {
      const body = await readJsonBody(req);
      rawUrl = typeof body.url === 'string' ? body.url : '';
      cobaltApiUrl = typeof body.cobaltApiUrl === 'string' && body.cobaltApiUrl.trim()
        ? body.cobaltApiUrl.trim()
        : undefined;
    }

    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > 2048) {
      sendJson(res, 400, {
        error: 'Provide a valid media or platform link.',
        code: 'INVALID_URL',
      });
      return;
    }

    const resolved = await extractMediaFromUrl(trimmed, cobaltApiUrl);
    sendJson(res, 200, resolved);
  } catch (err) {
    if (err instanceof SecurityUrlError) {
      const status = err.code === 'NOT_FOUND' ? 404 : 400;
      sendJson(res, status, { error: err.message, code: err.code });
      return;
    }

    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Could not extract media from this link.';

    sendJson(res, 502, {
      error: message,
      code: 'UPSTREAM_ERROR',
      hint: 'Verify the link is publicly accessible or try another format.',
    });
  }
}
