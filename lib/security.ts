import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((part) => Number.parseInt(part, 10));
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return -1;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function isBlockedIPv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n < 0) return true;

  const inRange = (cidrBase: string, prefixLen: number): boolean => {
    const base = ipv4ToInt(cidrBase);
    const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
    return (n & mask) === (base & mask);
  };

  return (
    inRange('0.0.0.0', 8) || // Current network
    inRange('10.0.0.0', 8) || // Private RFC1918
    inRange('100.64.0.0', 10) || // Carrier-grade NAT
    inRange('127.0.0.0', 8) || // Loopback
    inRange('169.254.0.0', 16) || // Link-local / Cloud metadata
    inRange('172.16.0.0', 12) || // Private RFC1918
    inRange('192.0.0.0', 24) || // IETF Protocol Assignments
    inRange('192.0.2.0', 24) || // TEST-NET-1
    inRange('192.168.0.0', 16) || // Private RFC1918
    inRange('198.18.0.0', 15) || // Benchmarking
    inRange('198.51.100.0', 24) || // TEST-NET-2
    inRange('203.0.113.0', 24) || // TEST-NET-3
    inRange('224.0.0.0', 4) || // Multicast
    inRange('240.0.0.0', 4) // Reserved
  );
}

function isBlockedIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase().split('%')[0];
  if (normalized === '::' || normalized === '::1') return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7);
    if (net.isIPv4(mapped)) {
      return isBlockedIPv4(mapped);
    }
  }

  // Unique local fc00::/7 (fc.. or fd..)
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  // Link-local fe80::/10 (fe80..febf)
  if (/^fe[89ab][0-9a-f]:/i.test(normalized)) return true;
  // Multicast ff00::/8
  if (normalized.startsWith('ff')) return true;

  return false;
}

export function isBlockedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIPv4(ip);
  if (version === 6) return isBlockedIPv6(ip);
  return true;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new SecurityUrlError('Enter a valid web address starting with http:// or https://.', 'INVALID_URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SecurityUrlError('Only HTTP and HTTPS web links are supported.', 'INVALID_URL');
  }

  if (parsed.username || parsed.password) {
    throw new SecurityUrlError('Links containing embedded credentials are not permitted.', 'BLOCKED_URL');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new SecurityUrlError('Local or internal network addresses cannot be accessed.', 'BLOCKED_URL');
  }

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new SecurityUrlError('Private or reserved IP addresses cannot be accessed.', 'BLOCKED_URL');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      throw new SecurityUrlError('Could not resolve the domain name for this link.', 'NOT_FOUND');
    }
    for (const record of records) {
      if (isBlockedIp(record.address)) {
        throw new SecurityUrlError('This link resolves to a restricted network address.', 'BLOCKED_URL');
      }
    }
  } catch (err) {
    if (err instanceof SecurityUrlError) throw err;
    throw new SecurityUrlError('Could not resolve the domain name for this link.', 'NOT_FOUND');
  }

  return parsed;
}

export class SecurityUrlError extends Error {
  code: 'INVALID_URL' | 'BLOCKED_URL' | 'NOT_FOUND';

  constructor(message: string, code: 'INVALID_URL' | 'BLOCKED_URL' | 'NOT_FOUND') {
    super(message);
    this.name = 'SecurityUrlError';
    this.code = code;
  }
}

export interface SafeFetchOptions {
  method?: 'GET' | 'HEAD' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  headerOnlyTimeout?: boolean;
  signal?: AbortSignal;
  maxRedirects?: number;
}

export const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<{ response: Response; finalUrl: string }> {
  const maxRedirects = options.maxRedirects ?? 5;
  const timeoutMs = options.timeoutMs ?? 10000;
  const headerOnlyTimeout = Boolean(options.headerOnlyTimeout);

  let currentUrl = (await assertSafePublicUrl(rawUrl)).toString();

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const headers: Record<string, string> = {
      'User-Agent': DEFAULT_USER_AGENT,
      Accept: '*/*',
      ...options.headers,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new Error('Upstream request timed out.'));
    }, timeoutMs);

    const onExternalAbort = () => {
      controller.abort(options.signal?.reason ?? new Error('Request aborted.'));
    };
    if (options.signal) {
      if (options.signal.aborted) {
        clearTimeout(timer);
        throw new Error('Request aborted.');
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    let response: Response;
    try {
      response = await fetch(currentUrl, {
        method: hop === 0 ? options.method ?? 'GET' : 'GET',
        headers,
        body: hop === 0 ? options.body : undefined,
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (options.signal) {
        options.signal.removeEventListener('abort', onExternalAbort);
      }
      throw err;
    }

    if (headerOnlyTimeout) {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      clearTimeout(timer);
      if (options.signal) {
        options.signal.removeEventListener('abort', onExternalAbort);
      }
      const location = response.headers.get('location');
      if (!location) {
        return { response, finalUrl: currentUrl };
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafePublicUrl(nextUrl)).toString();
      continue;
    }

    if (!headerOnlyTimeout && response.body) {
      // Clear timer only if external signal wasn't used; otherwise timer acts as total cap
      void options.signal;
    } else if (options.signal) {
      // Leave abort listener attached until caller finishes streaming or disconnects
    }

    return { response, finalUrl: currentUrl };
  }

  throw new Error('Too many redirects while resolving this link.');
}

export async function readTextWithLimit(response: Response, maxBytes = 2_500_000): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      const remaining = maxBytes - total;
      if (remaining <= 0) {
        await reader.cancel();
        break;
      }
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel();
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

export function sanitizeFilename(rawName: string, extension: string): string {
  const cleanExt = extension.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 8) || 'bin';
  const base = rawName
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 80);

  const finalBase = base || 'foliosave-media';
  if (finalBase.toLowerCase().endsWith(`.${cleanExt}`)) {
    return finalBase;
  }
  return `${finalBase}.${cleanExt}`;
}
