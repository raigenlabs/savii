export type PlatformId =
  | 'youtube'
  | 'instagram'
  | 'pinterest'
  | 'twitter'
  | 'reddit'
  | 'vimeo'
  | 'linkedin'
  | 'giphy'
  | 'tenor'
  | 'imgur'
  | 'direct'
  | 'web';

export type MediaKind = 'video' | 'image' | 'gif' | 'audio';

export interface MediaVariant {
  id: string;
  label: string;
  kind: MediaKind;
  format: string;
  quality?: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
  hasAudio?: boolean;
  url: string;
  requiresProxy: boolean;
}

export interface MediaItem {
  id: string;
  title: string;
  kind: MediaKind;
  previewUrl: string;
  thumbnailUrl?: string;
  variants: MediaVariant[];
}

export interface ResolvedMedia {
  id: string;
  sourceUrl: string;
  platform: PlatformId;
  platformLabel: string;
  title: string;
  author?: string;
  durationSeconds?: number;
  resolvedVia: 'server' | 'cobalt' | 'client-direct' | 'sample';
  notice?: string;
  items: MediaItem[];
}

export interface ExtractRequest {
  url: string;
  cobaltApiUrl?: string;
}

export interface ExtractErrorResponse {
  error: string;
  code?: 'INVALID_URL' | 'BLOCKED_URL' | 'UNSUPPORTED' | 'NOT_FOUND' | 'UPSTREAM_ERROR';
  hint?: string;
}

export interface ArchiveEntry {
  id: string;
  sourceUrl: string;
  platform: PlatformId;
  platformLabel: string;
  title: string;
  kind: MediaKind;
  format: string;
  quality?: string;
  thumbnailUrl?: string;
  savedAt: string;
}
