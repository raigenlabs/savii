import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  FolderDown,
  Image as ImageIcon,
  Loader2,
  Music,
  Terminal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MediaItem, MediaVariant, ResolvedMedia } from '../types/media';
import {
  formatBytes,
  formatDuration,
  getDisplayPreviewUrl,
  getPdfEligibleItems,
  triggerBulkDownloadPdf,
  triggerBulkDownloadZip,
  triggerOneClickDownload,
} from '../lib/clientFallback';
import type { BulkDownloadProgress, DownloadProgress } from '../lib/clientFallback';

interface PreviewDeskProps {
  media: ResolvedMedia;
  onDownloaded: (item: MediaItem, variant: MediaVariant) => void;
  onBulkDownloaded?: (
    savedCount: number,
    firstItem: MediaItem,
    firstVariant: MediaVariant,
    format: 'zip' | 'pdf'
  ) => void;
  onOpenPreferences: () => void;
}

export default function PreviewDesk({
  media,
  onDownloaded,
  onBulkDownloaded,
  onOpenPreferences,
}: PreviewDeskProps) {
  const [activeItemIndex, setActiveItemIndex] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [downloadState, setDownloadState] = useState<'idle' | 'downloading' | 'saved' | 'error'>('idle');
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [bulkFormat, setBulkFormat] = useState<'zip' | 'pdf' | null>(null);
  const [bulkState, setBulkState] = useState<'idle' | 'downloading' | 'saved' | 'error'>('idle');
  const [bulkProgress, setBulkProgress] = useState<BulkDownloadProgress | null>(null);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const [videoLoadFailed, setVideoLoadFailed] = useState(false);

  const supportsNativeHls =
    typeof document !== 'undefined' &&
    document.createElement('video').canPlayType('application/vnd.apple.mpegurl') !== '';

  const items = media.items;
  const activeItem = items[activeItemIndex] ?? items[0];

  useEffect(() => {
    setActiveItemIndex(0);
    const firstVar = media.items[0]?.variants[0]?.id ?? '';
    setSelectedVariantId(firstVar);
    setDownloadState('idle');
    setDownloadProgress(null);
    setDownloadError(null);
    setBulkFormat(null);
    setBulkState('idle');
    setBulkProgress(null);
    setBulkNotice(null);
    setBulkError(null);
    setCopiedCmd(false);
    setImageLoadFailed(false);
    setVideoLoadFailed(false);
  }, [media]);

  useEffect(() => {
    if (!activeItem) return;
    const exists = activeItem.variants.some((v) => v.id === selectedVariantId);
    if (!exists) {
      setSelectedVariantId(activeItem.variants[0]?.id ?? '');
    }
    setImageLoadFailed(false);
    setVideoLoadFailed(false);
    setDownloadState('idle');
    setDownloadError(null);
  }, [activeItemIndex, activeItem, selectedVariantId]);

  const hasVideoVariant = items.some((it) =>
    it.variants.some((v) => v.kind === 'video')
  );
  const showYtDlpHelper =
    media.platform === 'youtube' && !hasVideoVariant && media.sourceUrl.startsWith('http');
  const ytDlpCommand = `yt-dlp -f "bv*+ba/b" --merge-output-format mp4 "${media.sourceUrl}"`;

  const handleCopyYtDlp = async () => {
    try {
      await navigator.clipboard.writeText(ytDlpCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (!activeItem) {
    return (
      <section className="bg-[#FFFFFF] rounded-[24px] p-8 md:p-10 shadow-[0_20px_50px_rgb(15_23_42/0.12)]">
        <div className="flex flex-col gap-3 max-w-2xl">
          <div className="flex items-center gap-2 text-[12px] font-mono text-[#6B6B6B]">
            <span className="text-[#0777F4] font-semibold">{media.platformLabel}</span>
            <span aria-hidden="true">·</span>
            <span>No downloadable stream</span>
          </div>
          <h2
            className="savii-t-title text-[#1D1D1F]"
          >
            {media.title}
          </h2>
          <p className="text-[14px] leading-relaxed text-[#6B6B6B]">
            {media.notice ||
              'No public image, GIF, audio, or video files could be resolved from this URL.'}
          </p>
          <div className="pt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenPreferences}
              className="px-5 py-2.5 text-[14px] font-semibold rounded-full bg-[#CFDAFB] text-[#111111] hover:bg-[#BECDFA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Configure Cobalt Endpoint
            </button>
            <a
              href={media.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-medium text-[#0777F4] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Open Original Link</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </section>
    );
  }

  const activeVariant =
    activeItem.variants.find((v) => v.id === selectedVariantId) ?? activeItem.variants[0];
  const displayPreviewUrl = getDisplayPreviewUrl(activeItem, activeVariant);
  const durationLabel = formatDuration(media.durationSeconds);

  const handleDownload = async () => {
    if (!activeVariant || downloadState === 'downloading') return;
    setDownloadState('downloading');
    setDownloadProgress(null);
    setDownloadError(null);

    try {
      await triggerOneClickDownload(activeVariant, activeItem.title || media.title, (progress) => {
        setDownloadProgress(progress);
      });
      setDownloadState('saved');
      onDownloaded(activeItem, activeVariant);
      setTimeout(() => {
        setDownloadState((prev) => (prev === 'saved' ? 'idle' : prev));
      }, 3200);
    } catch (err) {
      setDownloadState('error');
      setDownloadError(
        err instanceof Error ? err.message : 'Unable to save this file automatically.'
      );
    }
  };

  const pdfEligibleItems = getPdfEligibleItems(items);
  const canExportPdf = pdfEligibleItems.length >= 2;

  const handleBulkDownload = async () => {
    if (items.length < 2 || bulkState === 'downloading') return;
    setBulkFormat('zip');
    setBulkState('downloading');
    setBulkProgress({ completed: 0, total: items.length, currentTitle: '', phase: 'fetching' });
    setBulkNotice(null);
    setBulkError(null);

    try {
      const result = await triggerBulkDownloadZip(items, media.title, (progress) => {
        setBulkProgress(progress);
      });
      setBulkState('saved');
      if (result.skippedCount > 0) {
        setBulkNotice(
          `Saved ${result.savedCount} of ${items.length} items (${result.skippedCount} skipped).`
        );
      }
      const first = result.savedEntries[0];
      if (first) {
        onBulkDownloaded?.(result.savedCount, first.item, first.variant, 'zip');
      }
      setTimeout(() => {
        setBulkState((prev) => (prev === 'saved' ? 'idle' : prev));
        setBulkFormat((prev) => (prev === 'zip' ? null : prev));
      }, 3600);
    } catch (err) {
      setBulkState('error');
      setBulkError(
        err instanceof Error ? err.message : 'Unable to bundle carousel items into a ZIP.'
      );
    }
  };

  const handleBulkPdfDownload = async () => {
    if (!canExportPdf || bulkState === 'downloading') return;
    setBulkFormat('pdf');
    setBulkState('downloading');
    setBulkProgress({
      completed: 0,
      total: pdfEligibleItems.length,
      currentTitle: '',
      phase: 'fetching',
    });
    setBulkNotice(null);
    setBulkError(null);

    try {
      const result = await triggerBulkDownloadPdf(pdfEligibleItems, media.title, (progress) => {
        setBulkProgress(progress);
      });
      setBulkState('saved');
      const nonImageCount = items.length - pdfEligibleItems.length;
      if (result.skippedCount > 0 || nonImageCount > 0) {
        const parts: string[] = [];
        if (result.skippedCount > 0) {
          parts.push(`${result.skippedCount} failed`);
        }
        if (nonImageCount > 0) {
          parts.push(`${nonImageCount} video${nonImageCount === 1 ? '' : 's'} omitted`);
        }
        setBulkNotice(
          `Saved ${result.savedCount} image${result.savedCount === 1 ? '' : 's'} as PDF (${parts.join(', ')} — use ZIP for all files).`
        );
      }
      const first = result.savedEntries[0];
      if (first) {
        onBulkDownloaded?.(result.savedCount, first.item, first.variant, 'pdf');
      }
      setTimeout(() => {
        setBulkState((prev) => (prev === 'saved' ? 'idle' : prev));
        setBulkFormat((prev) => (prev === 'pdf' ? null : prev));
      }, 3600);
    } catch (err) {
      setBulkState('error');
      setBulkError(
        err instanceof Error ? err.message : 'Unable to combine images into a PDF.'
      );
    }
  };

  const handleCopyUrl = async () => {
    if (!activeVariant) return;
    try {
      await navigator.clipboard.writeText(activeVariant.url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const kindLabel =
    activeVariant?.kind === 'gif'
      ? 'Animated GIF'
      : activeVariant?.kind === 'video'
        ? 'Video'
        : activeVariant?.kind === 'audio'
          ? 'Audio'
          : 'Image';

  return (
    <section
      aria-label="Resolved media preview"
      className="bg-[#FFFFFF] rounded-[24px] overflow-hidden shadow-[0_24px_60px_rgb(15_23_42/0.14)] transition-opacity duration-200"
      style={{ fontFamily: 'var(--font-mid)' }}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left: Clean Preview Stage */}
        <div className="lg:col-span-7 bg-[#F4F4F4]/90 p-5 md:p-7 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#E2E2E6]">
          <div className="relative w-full aspect-[4/3] bg-[#111113]/5 border border-[#E2E2E6] rounded-[18px] overflow-hidden flex items-center justify-center">
            {activeItem.kind === 'video' && activeVariant?.kind === 'video' ? (
              (activeVariant.format === 'm3u8' && !supportsNativeHls) || videoLoadFailed ? (
                <div className="relative w-full h-full bg-[#F4F4F4] flex items-center justify-center">
                  {activeItem.thumbnailUrl && !imageLoadFailed ? (
                    <img
                      src={
                        activeItem.thumbnailUrl.startsWith('/') || activeItem.thumbnailUrl.startsWith('blob:')
                          ? activeItem.thumbnailUrl
                          : getDisplayPreviewUrl(
                              { ...activeItem, kind: 'image', previewUrl: activeItem.thumbnailUrl },
                              undefined
                            )
                      }
                      alt={activeItem.title}
                      referrerPolicy="no-referrer"
                      onError={() => setImageLoadFailed(true)}
                      className="w-full h-full object-contain bg-[#F4F4F4]"
                    />
                  ) : (
                    <Film className="w-10 h-10 text-[#6B6B6B]" />
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent p-4 pt-10 text-white">
                    <p className="text-[12px] font-medium">
                      {activeVariant.format === 'm3u8'
                        ? 'HLS (.m3u8) adaptive stream ready to download or copy.'
                        : 'Inline preview could not play in this browser — click Download to save the video file.'}
                    </p>
                  </div>
                </div>
              ) : (
                <video
                  key={displayPreviewUrl}
                  src={displayPreviewUrl}
                  poster={
                    activeItem.thumbnailUrl && !activeItem.thumbnailUrl.startsWith('/')
                      ? getDisplayPreviewUrl(
                          { ...activeItem, kind: 'image', previewUrl: activeItem.thumbnailUrl },
                          undefined
                        )
                      : activeItem.thumbnailUrl
                  }
                  controls
                  playsInline
                  preload="metadata"
                  onError={() => setVideoLoadFailed(true)}
                  className="w-full h-full object-contain bg-[#111113]"
                />
              )
            ) : activeItem.kind === 'audio' || activeVariant?.kind === 'audio' ? (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#FFFFFF]">
                <div className="w-14 h-14 rounded-full bg-[#CFDAFB]/60 flex items-center justify-center mb-4">
                  <Music className="w-6 h-6 text-[#0777F4]" />
                </div>
                <p className="text-[17px] font-semibold text-[#1D1D1F] mb-4 max-w-sm line-clamp-2">
                  {activeItem.title}
                </p>
                <audio
                  key={displayPreviewUrl}
                  src={displayPreviewUrl}
                  controls
                  className="w-full max-w-md"
                />
              </div>
            ) : !imageLoadFailed ? (
              <img
                key={displayPreviewUrl}
                src={displayPreviewUrl}
                alt={activeItem.title}
                referrerPolicy="no-referrer"
                onError={() => setImageLoadFailed(true)}
                className="w-full h-full object-contain bg-[#F4F4F4]"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#FFFFFF]">
                <ImageIcon className="w-8 h-8 text-[#6B6B6B] mb-2" />
                <p className="text-[14px] font-medium text-[#1D1D1F]">{activeItem.title}</p>
                <p className="text-[12px] text-[#6B6B6B] mt-1">
                  Preview blocked by origin host — click Download to save via proxy.
                </p>
              </div>
            )}
          </div>

          {/* Multi-Asset Carousel Selector Strip */}
          {items.length > 1 && (
            <div className="mt-4 pt-4 border-t border-[#E2E2E6]">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-[12px] font-semibold text-[#1D1D1F]">
                  Discovered Assets ({items.length})
                </span>
                <span className="text-[12px] font-mono tabular-nums text-[#6B6B6B]">
                  {activeItemIndex + 1} / {items.length}
                </span>
              </div>
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                {items.map((item, idx) => {
                  const isActive = idx === activeItemIndex;
                  const thumbUrl = item.thumbnailUrl
                    ? item.thumbnailUrl.startsWith('/') || item.thumbnailUrl.startsWith('blob:')
                      ? item.thumbnailUrl
                      : getDisplayPreviewUrl({ ...item, kind: 'image' }, undefined)
                    : undefined;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveItemIndex(idx)}
                      className={`group relative shrink-0 w-20 h-14 rounded-[10px] overflow-hidden border-2 transition-all cursor-pointer ${
                        isActive
                          ? 'border-[#0777F4] shadow-sm'
                          : 'border-transparent hover:border-[#6B6B6B]/40'
                      }`}
                      title={item.title}
                    >
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-[#FFFFFF] flex items-center justify-center">
                          <Film className="w-4 h-4 text-[#6B6B6B]" />
                        </div>
                      )}
                      <span className="sr-only">Select {item.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Subtle Preview Caption */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6B6B6B]">
            <span className="font-medium">
              Item {String(activeItemIndex + 1).padStart(2, '0')} · {kindLabel} preview
            </span>
            <span className="font-mono tabular-nums">
              {activeVariant?.format.toUpperCase()}
              {activeVariant?.quality ? ` · ${activeVariant.quality}` : ''}
              {activeVariant?.sizeBytes ? ` · ${formatBytes(activeVariant.sizeBytes)}` : ''}
            </span>
          </div>
        </div>

        {/* Right: Format Picker & One-Click Download Controls */}
        <div className="lg:col-span-5 p-6 md:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono text-[#6B6B6B]">
              <span className="text-[#0777F4] font-semibold">{media.platformLabel}</span>
              {media.author && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[180px]">{media.author}</span>
                </>
              )}
              {durationLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{durationLabel}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                {media.resolvedVia === 'cobalt'
                  ? 'Cobalt Engine'
                  : media.resolvedVia === 'client-direct'
                    ? 'Browser Direct'
                    : 'Serverless'}
              </span>
            </div>

            <h2
              className="savii-t-title text-[#1D1D1F] [text-wrap:balance]"
            >
              {activeItem.title || media.title}
            </h2>

            {media.notice && (
              <div className="p-3.5 rounded-[14px] bg-[#F4F4F4] border border-[#E2E2E6] text-[13px] leading-relaxed text-[#6B6B6B]">
                {media.notice}
              </div>
            )}

            {/* One-click yt-dlp helper if YouTube only returned thumbnail due to cloud IP check */}
            {showYtDlpHelper && (
              <div className="p-3.5 rounded-[14px] bg-[#CFDAFB]/35 border border-[#0777F4]/20 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#1D1D1F]">
                    <Terminal className="w-3.5 h-3.5 text-[#0777F4]" />
                    <span>Save full video with yt-dlp</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyYtDlp}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFFFFF] text-[11px] font-semibold text-[#0777F4] border border-[#E2E2E6] hover:bg-[#F4F4F4] transition-colors cursor-pointer"
                  >
                    {copiedCmd ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy command</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-[#1D1D1F] bg-[#FFFFFF]/80 rounded-[10px] p-2.5 overflow-x-auto select-all">
                  {ytDlpCommand}
                </pre>
              </div>
            )}

            {/* Format & Quality Picker */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-[13px] font-semibold text-[#1D1D1F]">
                  Select Format &amp; Quality
                </span>
                <span className="text-[12px] font-mono tabular-nums text-[#6B6B6B]">
                  {activeItem.variants.length}{' '}
                  {activeItem.variants.length === 1 ? 'option' : 'options'}
                </span>
              </div>

              <div className="border border-[#E2E2E6] rounded-[14px] divide-y divide-[#E2E2E6] overflow-hidden bg-[#FFFFFF]">
                {activeItem.variants.map((variant) => {
                  const selected = variant.id === activeVariant?.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => setSelectedVariantId(variant.id)}
                      className={`w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        selected ? 'bg-[#CFDAFB]/30' : 'hover:bg-[#F4F4F4]/70'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                            selected
                              ? 'border-[#0777F4] bg-[#0777F4]'
                              : 'border-[#6B6B6B]/45 bg-[#FFFFFF]'
                          }`}
                        >
                          {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[14px] font-medium text-[#1D1D1F] truncate">
                            {variant.label}
                          </div>
                          <div className="text-[12px] text-[#6B6B6B] flex items-center gap-1.5">
                            <span className="font-mono uppercase">{variant.format}</span>
                            {variant.width && variant.height && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {variant.width}×{variant.height}
                                </span>
                              </>
                            )}
                            {variant.kind === 'video' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  {variant.hasAudio === false ? (
                                    <>
                                      <VolumeX className="w-3 h-3" />
                                      <span>Video only</span>
                                    </>
                                  ) : (
                                    <>
                                      <Volume2 className="w-3 h-3" />
                                      <span>With audio</span>
                                    </>
                                  )}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <span className="text-[12px] font-mono tabular-nums text-[#6B6B6B] shrink-0">
                        {formatBytes(variant.sizeBytes)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Primary One-Click Download & Bulk ZIP Actions */}
          <div className="space-y-3 pt-3 border-t border-[#E2E2E6]">
            {downloadError && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#B91C1C] font-medium leading-relaxed">
                <span>{downloadError}</span>
                {activeVariant?.url.startsWith('http') && (
                  <a
                    href={activeVariant.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#0777F4] hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>Open Direct Stream</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleDownload}
              disabled={!activeVariant || downloadState === 'downloading'}
              className={`w-full py-3.5 px-5 rounded-full font-semibold text-[15px] flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                downloadState === 'saved'
                  ? 'bg-[#0F766E] text-white'
                  : 'savii-hero-btn'
              }`}
            >
              {downloadState === 'downloading' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {downloadProgress?.percent !== null && downloadProgress?.percent !== undefined
                      ? `Saving File (${downloadProgress.percent}%)`
                      : downloadProgress && downloadProgress.loadedBytes > 0
                        ? `Saving File (${formatBytes(downloadProgress.loadedBytes)})`
                        : 'Preparing Stream...'}
                  </span>
                </>
              ) : downloadState === 'saved' ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Saved to Device</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>
                    Download {activeVariant?.format.toUpperCase()}
                    {activeVariant?.quality ? ` · ${activeVariant.quality}` : ''}
                  </span>
                </>
              )}
            </button>

            {items.length > 1 && (
              <div className="space-y-1.5">
                {bulkError && (
                  <p className="text-[12px] text-[#B91C1C] font-medium leading-relaxed">
                    {bulkError}
                  </p>
                )}
                {bulkNotice && (
                  <p className="text-[12px] text-[#6B6B6B] leading-relaxed">{bulkNotice}</p>
                )}
                <div className={canExportPdf ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : ''}>
                  <button
                    type="button"
                    onClick={handleBulkDownload}
                    disabled={bulkState === 'downloading'}
                    className={`w-full py-3 px-4 rounded-full font-semibold text-[14px] flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                      bulkState === 'saved' && bulkFormat === 'zip'
                        ? 'bg-[#0F766E]/10 text-[#0F766E]'
                        : 'bg-[#CFDAFB] text-[#111111] hover:bg-[#BECDFA]'
                    }`}
                  >
                    {bulkState === 'downloading' && bulkFormat === 'zip' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>
                          {bulkProgress?.phase === 'building'
                            ? 'Creating ZIP...'
                            : bulkProgress
                              ? `ZIP ${Math.min(bulkProgress.completed + 1, bulkProgress.total)}/${bulkProgress.total}...`
                              : 'Bundling ZIP...'}
                        </span>
                      </>
                    ) : bulkState === 'saved' && bulkFormat === 'zip' ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>{canExportPdf ? `Saved ZIP (${items.length})` : `Saved All (${items.length}) as ZIP`}</span>
                      </>
                    ) : (
                      <>
                        <FolderDown className="w-4 h-4" />
                        <span>{canExportPdf ? `All (${items.length}) · ZIP` : `Download All (${items.length}) as ZIP`}</span>
                      </>
                    )}
                  </button>

                  {canExportPdf && (
                    <button
                      type="button"
                      onClick={handleBulkPdfDownload}
                      disabled={bulkState === 'downloading'}
                      className={`w-full py-3 px-4 rounded-full font-semibold text-[14px] flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 border ${
                        bulkState === 'saved' && bulkFormat === 'pdf'
                          ? 'bg-[#0F766E]/10 border-[#0F766E]/25 text-[#0F766E]'
                          : 'bg-[#FFFFFF] border-[#D4D4DC] text-[#111111] hover:bg-[#F4F4F4]'
                      }`}
                    >
                      {bulkState === 'downloading' && bulkFormat === 'pdf' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>
                            {bulkProgress?.phase === 'building'
                              ? 'Creating PDF...'
                              : bulkProgress
                                ? `PDF ${Math.min(bulkProgress.completed + 1, bulkProgress.total)}/${bulkProgress.total}...`
                                : 'Building PDF...'}
                          </span>
                        </>
                      ) : bulkState === 'saved' && bulkFormat === 'pdf' ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Saved PDF ({pdfEligibleItems.length})</span>
                        </>
                      ) : (
                        <>
                          <FileText className="w-4 h-4" />
                          <span>Images ({pdfEligibleItems.length}) · PDF</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#6B6B6B] hover:text-[#1D1D1F] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                    <span className="text-[#0F766E]">Stream Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Direct URL</span>
                  </>
                )}
              </button>

              {media.sourceUrl.startsWith('http') && (
                <a
                  href={media.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#6B6B6B] hover:text-[#1D1D1F] transition-colors whitespace-nowrap shrink-0 py-1"
                >
                  <span>Source Page</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
