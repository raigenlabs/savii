import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ClipboardPaste,
  Link2,
  Loader2,
  Menu,
  X,
} from 'lucide-react';
import ArchiveLedger from './components/ArchiveLedger';
import ClosingFooter from './components/ClosingFooter';
import DeviceShowcase from './components/DeviceShowcase';
import PreferencesModal from './components/PreferencesModal';
import PreviewDesk from './components/PreviewDesk';
import {
  SaviiMark,
  TileDownloadGlyph,
  TileInstagramGlyph,
  TilePinterestGlyph,
  TilePlayGlyph,
  TileWaveGlyph,
  TileXGlyph,
} from './components/SaviiMark';
import SourcesIndex from './components/SourcesIndex';
import {
  clientFallbackExtract,
  isValidHttpUrl,
  normalizeUrlInput,
} from './lib/clientFallback';
import type {
  ArchiveEntry,
  MediaItem,
  MediaVariant,
  ResolvedMedia,
} from './types/media';

const ARCHIVE_STORAGE_KEY = 'savii_archive_v1';
const LEGACY_ARCHIVE_KEY = 'foliosave_archive_v1';
const PREFS_STORAGE_KEY = 'savii_prefs_v1';
const LEGACY_PREFS_KEY = 'foliosave_prefs_v1';

function loadArchive(): ArchiveEntry[] {
  try {
    const raw =
      localStorage.getItem(ARCHIVE_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_ARCHIVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadPrefs(): { cobaltApiUrl: string; autoSaveArchive: boolean } {
  try {
    const raw =
      localStorage.getItem(PREFS_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_PREFS_KEY);
    if (!raw) return { cobaltApiUrl: '', autoSaveArchive: true };
    const parsed = JSON.parse(raw) as {
      cobaltApiUrl?: unknown;
      autoSaveArchive?: unknown;
    };
    return {
      cobaltApiUrl: typeof parsed.cobaltApiUrl === 'string' ? parsed.cobaltApiUrl : '',
      autoSaveArchive:
        typeof parsed.autoSaveArchive === 'boolean' ? parsed.autoSaveArchive : true,
    };
  } catch {
    return { cobaltApiUrl: '', autoSaveArchive: true };
  }
}

export default function App() {
  const [urlInput, setUrlInput] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resolvedMedia, setResolvedMedia] = useState<ResolvedMedia | null>(null);
  const [archive, setArchive] = useState<ArchiveEntry[]>(() => loadArchive());
  const [prefs, setPrefs] = useState(() => loadPrefs());
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const previewAnchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify(archive.slice(0, 30)));
    } catch {
      // Ignore storage quota errors
    }
  }, [archive]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors
    }
  }, [prefs]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const focusInputAtTop = () => {
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => inputRef.current?.focus(), 200);
  };

  const resolveUrl = async (rawCandidate: string) => {
    const normalized = normalizeUrlInput(rawCandidate);
    setUrlInput(normalized);
    setErrorMsg(null);
    setClipboardNotice(null);

    if (!isValidHttpUrl(normalized)) {
      setErrorMsg('Enter a valid web address starting with https:// or http://.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsExtracting(true);
    setResolvedMedia(null);

    try {
      const response = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: normalized,
          cobaltApiUrl: prefs.cobaltApiUrl || undefined,
        }),
        signal: controller.signal,
      });

      if (response.ok) {
        const data = (await response.json()) as ResolvedMedia;
        if (data.items.length === 0) {
          const clientRescued = await clientFallbackExtract(normalized);
          if (clientRescued && clientRescued.items.length > 0) {
            setResolvedMedia(clientRescued);
            setIsExtracting(false);
            return;
          }
        }
        setResolvedMedia(data);
        setIsExtracting(false);
        setTimeout(() => {
          previewAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 80);
        return;
      }

      // Attempt client-side fallback for X (Twitter) & direct media URLs if serverless route failed
      const fallback = await clientFallbackExtract(normalized);
      if (fallback) {
        setResolvedMedia(fallback);
        setIsExtracting(false);
        return;
      }

      let serverErr = 'Unable to extract media from this link.';
      try {
        const errPayload = (await response.json()) as { error?: string };
        if (errPayload.error) serverErr = errPayload.error;
      } catch {
        // Ignore parse error
      }
      setErrorMsg(serverErr);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const fallback = await clientFallbackExtract(normalized);
      if (fallback) {
        setResolvedMedia(fallback);
      } else {
        setErrorMsg(
          'Could not connect to the extraction route. For direct image or video URLs, verify the link is publicly reachable.'
        );
      }
    } finally {
      if (abortRef.current === controller) {
        setIsExtracting(false);
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void resolveUrl(urlInput);
  };

  const handlePasteFromClipboard = async () => {
    setClipboardNotice(null);
    setErrorMsg(null);
    try {
      const text = await navigator.clipboard.readText();
      const trimmed = text.trim();
      if (!trimmed) {
        setClipboardNotice('Clipboard is empty. Paste a link manually with Ctrl/Cmd + V.');
        inputRef.current?.focus();
        return;
      }
      setUrlInput(trimmed);
      if (isValidHttpUrl(normalizeUrlInput(trimmed))) {
        void resolveUrl(trimmed);
      } else {
        inputRef.current?.focus();
      }
    } catch {
      setClipboardNotice(
        'Browser blocked clipboard access. Press Ctrl/Cmd + V inside the input box.'
      );
      inputRef.current?.focus();
    }
  };

  const handleDownloaded = (item: MediaItem, variant: MediaVariant) => {
    if (!prefs.autoSaveArchive || !resolvedMedia) return;
    const entry: ArchiveEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sourceUrl: resolvedMedia.sourceUrl,
      platform: resolvedMedia.platform,
      platformLabel: resolvedMedia.platformLabel,
      title: item.title || resolvedMedia.title,
      kind: variant.kind,
      format: variant.format,
      quality: variant.quality,
      thumbnailUrl:
        item.thumbnailUrl &&
        (item.thumbnailUrl.startsWith('/') || item.thumbnailUrl.startsWith('http'))
          ? item.thumbnailUrl
          : undefined,
      savedAt: new Date().toISOString(),
    };
    setArchive((prev) => [entry, ...prev].slice(0, 30));
  };

  const handleBulkDownloaded = (
    savedCount: number,
    firstItem: MediaItem,
    firstVariant: MediaVariant,
    format: 'zip' | 'pdf' = 'zip'
  ) => {
    if (!prefs.autoSaveArchive || !resolvedMedia) return;
    const isPdf = format === 'pdf';
    const entry: ArchiveEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sourceUrl: resolvedMedia.sourceUrl,
      platform: resolvedMedia.platform,
      platformLabel: resolvedMedia.platformLabel,
      title: isPdf
        ? `${resolvedMedia.title} (${savedCount} images)`
        : `${resolvedMedia.title} (${savedCount} items)`,
      kind: isPdf ? 'image' : firstVariant.kind,
      format,
      quality: isPdf ? `${savedCount} pages` : `${savedCount} files`,
      thumbnailUrl:
        firstItem.thumbnailUrl &&
        (firstItem.thumbnailUrl.startsWith('/') || firstItem.thumbnailUrl.startsWith('http'))
          ? firstItem.thumbnailUrl
          : undefined,
      savedAt: new Date().toISOString(),
    };
    setArchive((prev) => [entry, ...prev].slice(0, 30));
  };

  const navItems: Array<{ label: string; onClick: () => void }> = [
    { label: 'Downloader', onClick: () => scrollToSection('downloader') },
    { label: 'Showcase', onClick: () => scrollToSection('showcase') },
    { label: 'Platforms', onClick: () => scrollToSection('sources') },
    { label: 'Archive', onClick: () => scrollToSection('archive') },
    { label: 'Preferences', onClick: () => { setMobileMenuOpen(false); setPrefsOpen(true); } },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F4F4] text-[#333333]">
      {/* Transparent 3-Zone Navigation matching design.md Section 5 */}
      <header className="relative z-40 w-full bg-transparent">
        <div className="c-nav savii-nav-grid">
          {/* Left: Brand Wordmark */}
          <div className="flex items-center justify-start">
            <a
              href="#downloader"
              onClick={(e) => {
                e.preventDefault();
                focusInputAtTop();
              }}
              className="savii-wordmark inline-flex items-center gap-2.5 text-[24px] leading-[30px] text-[#0777F4] whitespace-nowrap shrink-0"
            >
              <SaviiMark variant="blue" className="w-[28px] h-[28px] shrink-0" />
              <span>savii</span>
            </a>
          </div>

          {/* Center: Desktop Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden min-[900px]:flex items-center gap-7"
          >
            {navItems.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="text-[15px] font-medium leading-[20px] text-[#1A1A1A] hover:text-[#0777F4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Right: Soft Periwinkle Pill CTA + Mobile Hamburger */}
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={focusInputAtTop}
              className="w-[142px] h-[44px] rounded-full bg-[#CFDAFB] hover:bg-[#BECDFA] text-[15px] font-semibold text-[#111111] transition-colors whitespace-nowrap shrink-0 cursor-pointer hidden sm:inline-flex items-center justify-center"
            >
              Paste Link
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="min-[900px]:hidden w-10 h-10 rounded-full bg-[#FFFFFF] border border-[#E2E2E6] flex items-center justify-center text-[#1A1A1A] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="min-[900px]:hidden c-nav pb-4">
            <div className="bg-[#FFFFFF] rounded-[20px] border border-[#E2E2E6] shadow-[0_12px_32px_rgb(0_0_0/0.08)] p-3 flex flex-col">
              {navItems.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className="px-4 py-3 text-left text-[15px] font-medium text-[#1A1A1A] hover:bg-[#F4F4F4] rounded-[12px] transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={focusInputAtTop}
                className="mt-2 h-[44px] rounded-full bg-[#CFDAFB] text-[15px] font-semibold text-[#111111] cursor-pointer sm:hidden"
              >
                Paste Link
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Section 1: Hero + Floating Tiles + Live Pastebox + Concentric Domes */}
        <section
          id="downloader"
          className="relative w-full overflow-hidden pt-6 md:pt-[42px]"
        >
          {/* 6 Decorative Scattered Platform & Media Tiles (4 compact on tablet, 6 on laptop/desktop, hidden on phones) */}
          <div className="hidden md:block pointer-events-none select-none" aria-hidden="true">
            {/* Upper-left: YouTube */}
            <div
              className="savii-tile flex absolute z-[5] w-[64px] h-[64px] lg:w-[88px] lg:h-[88px] xl:w-[100px] xl:h-[100px] left-[24px] lg:left-[36px] xl:left-[clamp(3.5rem,7vw,8rem)] top-[24px] lg:top-[64px] xl:top-[68px]"
              style={
                {
                  '--tile-rot': '-11deg',
                  '--tile-amp': '-7px',
                  '--tile-dur': '7.2s',
                  '--tile-delay': '0s',
                } as React.CSSProperties
              }
            >
              <TilePlayGlyph />
            </div>

            {/* Upper-right: Instagram */}
            <div
              className="savii-tile flex absolute z-[5] w-[64px] h-[64px] lg:w-[88px] lg:h-[88px] xl:w-[98px] xl:h-[98px] right-[24px] lg:right-[36px] xl:right-[clamp(3.5rem,7.2vw,8.5rem)] top-[30px] lg:top-[76px] xl:top-[82px]"
              style={
                {
                  '--tile-rot': '10deg',
                  '--tile-amp': '-9px',
                  '--tile-dur': '8s',
                  '--tile-delay': '-1.8s',
                } as React.CSSProperties
              }
            >
              <TileInstagramGlyph />
            </div>

            {/* Mid-left (lower-left corner on tablet): Pinterest */}
            <div
              className="savii-tile flex absolute z-[5] w-[58px] h-[58px] lg:w-[76px] lg:h-[76px] xl:w-[84px] xl:h-[84px] left-[32px] lg:left-[26px] xl:left-[clamp(7.5rem,13.5vw,15rem)] top-[406px] lg:top-[224px] xl:top-[232px]"
              style={
                {
                  '--tile-rot': '9deg',
                  '--tile-amp': '-6px',
                  '--tile-dur': '6.8s',
                  '--tile-delay': '-3.2s',
                } as React.CSSProperties
              }
            >
              <TilePinterestGlyph />
            </div>

            {/* Mid-right (lower-right corner on tablet): X */}
            <div
              className="savii-tile flex absolute z-[5] w-[58px] h-[58px] lg:w-[76px] lg:h-[76px] xl:w-[82px] xl:h-[82px] right-[32px] lg:right-[26px] xl:right-[clamp(7.5rem,13vw,14.5rem)] top-[412px] lg:top-[236px] xl:top-[226px]"
              style={
                {
                  '--tile-rot': '-8deg',
                  '--tile-amp': '-8px',
                  '--tile-dur': '7.6s',
                  '--tile-delay': '-0.9s',
                } as React.CSSProperties
              }
            >
              <TileXGlyph />
            </div>

            {/* Lower-left (laptop & desktop): Download */}
            <div
              className="savii-tile absolute z-[5] hidden lg:flex lg:w-[82px] lg:h-[82px] xl:w-[94px] xl:h-[94px] lg:left-[56px] xl:left-[clamp(4.5rem,8.5vw,10rem)] lg:top-[378px] xl:top-[376px]"
              style={
                {
                  '--tile-rot': '6deg',
                  '--tile-amp': '-7px',
                  '--tile-dur': '8.4s',
                  '--tile-delay': '-4.1s',
                } as React.CSSProperties
              }
            >
              <TileDownloadGlyph />
            </div>

            {/* Lower-right (laptop & desktop): Music / Audio */}
            <div
              className="savii-tile absolute z-[5] hidden lg:flex lg:w-[84px] lg:h-[84px] xl:w-[96px] xl:h-[96px] lg:right-[56px] xl:right-[clamp(4.5rem,8.2vw,9.5rem)] lg:top-[386px] xl:top-[382px]"
              style={
                {
                  '--tile-rot': '-5deg',
                  '--tile-amp': '-6px',
                  '--tile-dur': '7s',
                  '--tile-delay': '-2.4s',
                } as React.CSSProperties
              }
            >
              <TileWaveGlyph />
            </div>
          </div>

          {/* Centered Hero Stack */}
          <div className="relative z-10 max-w-[960px] mx-auto px-6 flex flex-col items-center text-center">
            {/* Announcement Badge */}
            <div className="savii-hero-badge inline-flex items-center gap-2.5 h-[37px] pl-1.5 pr-4 rounded-full">
              <span className="savii-hero-badge-pill inline-flex items-center justify-center px-2.5 h-[25px] rounded-full text-[12px] font-semibold tracking-[-0.01em] text-white">
                New
              </span>
              <span className="text-[13px] font-semibold leading-[18px] tracking-[-0.01em] text-[#555555] whitespace-nowrap">
                Zero-watermark HD extraction
              </span>
            </div>

            {/* Display Headline with inline interactive blue pill toggle */}
            <h1 className="savii-hero-display mt-5 md:mt-6 [text-wrap:balance]">
              <span className="inline-flex items-center justify-center flex-wrap gap-x-3 md:gap-x-4">
                <span>Save</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.autoSaveArchive}
                  aria-label="Toggle automatic local archive recording"
                  title={
                    prefs.autoSaveArchive
                      ? 'Auto-archive enabled — click to pause'
                      : 'Auto-archive paused — click to enable'
                  }
                  onClick={() =>
                    setPrefs((prev) => ({
                      ...prev,
                      autoSaveArchive: !prev.autoSaveArchive,
                    }))
                  }
                  className={`relative inline-flex items-center shrink-0 rounded-full p-[5px] transition-all cursor-pointer align-middle ${
                    prefs.autoSaveArchive ? 'justify-end' : 'justify-start'
                  }`}
                  style={{
                    width: 'clamp(66px, 7.5vw, 108px)',
                    height: 'clamp(38px, 4vw, 58px)',
                    background: prefs.autoSaveArchive
                      ? 'linear-gradient(180deg, #355CFF 0%, #318CF7 100%)'
                      : '#CBD5E1',
                    boxShadow: prefs.autoSaveArchive
                      ? '0 10px 24px rgb(31 90 245 / 0.28), inset 0 1px 0 rgb(255 255 255 / 0.35)'
                      : 'inset 0 2px 6px rgb(0 0 0 / 0.12)',
                  }}
                >
                  <span
                    className="block rounded-full bg-white shadow-[0_2px_8px_rgb(0_0_0/0.16)]"
                    style={{
                      width: 'clamp(28px, 3.3vw, 48px)',
                      height: 'clamp(28px, 3.3vw, 48px)',
                    }}
                  />
                </button>
                <span>every</span>
              </span>
              <br />
              <span>
                link with{' '}
                <span className="text-[#0777F4]">savii</span>
              </span>
            </h1>

            {/* Subtitle */}
            <p className="mt-5 max-w-[560px] savii-t-lead font-medium text-[#6B6B6B] [text-wrap:balance]">
              Paste any Instagram, YouTube, X, Pinterest, Reddit, or direct media URL to preview
              formats and save straight to your device.
            </p>

            {/* Primary Live URL Pastebox & Pill Button */}
            <form
              onSubmit={handleFormSubmit}
              className="mt-6 w-full max-w-[700px] bg-[#FFFFFF] rounded-[28px] sm:rounded-full p-2 shadow-[0_14px_40px_rgb(15_23_42/0.07),0_0_0_1px_rgb(0_0_0/0.04)] focus-within:shadow-[0_18px_46px_rgb(7_119_244/0.14),0_0_0_2px_rgb(7_119_244/0.45)] transition-shadow"
            >
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="flex-1 flex items-center gap-2.5 pl-4 pr-2 min-w-0">
                  <Link2 className="w-4 h-4 text-[#6B6B6B] shrink-0" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Paste a video, reel, or image link..."
                    aria-label="Media or platform link"
                    className="w-full py-2.5 text-[15px] bg-transparent text-[#1D1D1F] placeholder:text-[#6B6B6B]/75 focus:outline-none min-w-0"
                  />
                  {urlInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setUrlInput('');
                        setErrorMsg(null);
                        inputRef.current?.focus();
                      }}
                      aria-label="Clear link"
                      className="p-1.5 rounded-full text-[#6B6B6B] hover:text-[#1D1D1F] hover:bg-[#F4F4F4] transition-colors shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handlePasteFromClipboard}
                    className="h-[44px] px-4 rounded-full bg-[#F4F4F4] hover:bg-[#E8EAF0] text-[13px] font-semibold text-[#333333] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Paste</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isExtracting}
                    className="savii-hero-btn flex-1 sm:flex-none h-[44px] px-6 rounded-full text-[15px] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-65"
                  >
                    {isExtracting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Resolving</span>
                      </>
                    ) : (
                      <>
                        <span>Save Media</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>

            {/* Quiet utility status line */}
            <p className="mt-3 text-[13px] font-medium text-[#6B6B6B]">
              {prefs.autoSaveArchive
                ? 'Local archive enabled · Click toggle above to pause'
                : 'Auto-archive paused · Downloads save straight to disk'}
            </p>

            {/* Clipboard notice or Error state */}
            {clipboardNotice && (
              <p className="mt-3 text-[13px] text-[#6B6B6B]">{clipboardNotice}</p>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="mt-5 w-full max-w-[700px] bg-[#FFFFFF] border border-[#B91C1C]/30 rounded-[18px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left shadow-sm"
              >
                <div className="flex items-start gap-2.5 text-[13px] leading-[1.45] text-[#B91C1C]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPrefsOpen(true)}
                    className="text-[13px] font-semibold text-[#1D1D1F] underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Preferences
                  </button>
                  <button
                    type="button"
                    onClick={() => void resolveUrl(urlInput)}
                    className="px-3.5 py-1.5 text-[13px] font-semibold rounded-full bg-[#F4F4F4] hover:bg-[#E2E2E6] text-[#1D1D1F] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Live Resolved PreviewDesk / Skeleton rising smoothly above domes */}
          {(isExtracting || resolvedMedia) && (
            <div
              ref={previewAnchorRef}
              className="c-card relative z-20 mt-10 md:mt-12"
            >
              {isExtracting ? (
                <section
                  aria-label="Resolving media"
                  className="bg-[#FFFFFF] rounded-[24px] overflow-hidden shadow-[0_24px_60px_rgb(15_23_42/0.14)]"
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12">
                    <div className="lg:col-span-7 bg-[#F4F4F4] p-6 md:p-7 border-b lg:border-b-0 lg:border-r border-[#E2E2E6]">
                      <div className="w-full aspect-[4/3] rounded-[18px] bg-[#E2E2E6]/70 animate-pulse" />
                      <div className="mt-4 h-4 w-48 rounded-full bg-[#E2E2E6]/80 animate-pulse" />
                    </div>
                    <div className="lg:col-span-5 p-6 md:p-8 space-y-5">
                      <div className="h-3.5 w-36 rounded-full bg-[#E2E2E6]/80 animate-pulse" />
                      <div className="h-7 w-4/5 rounded-full bg-[#E2E2E6]/80 animate-pulse" />
                      <div className="space-y-2.5 pt-2">
                        <div className="h-14 w-full rounded-[14px] bg-[#F4F4F4] animate-pulse" />
                        <div className="h-14 w-full rounded-[14px] bg-[#F4F4F4] animate-pulse" />
                      </div>
                      <div className="h-12 w-full rounded-full bg-[#CFDAFB]/70 animate-pulse mt-4" />
                    </div>
                  </div>
                </section>
              ) : resolvedMedia ? (
                <PreviewDesk
                  media={resolvedMedia}
                  onDownloaded={handleDownloaded}
                  onBulkDownloaded={handleBulkDownloaded}
                  onOpenPreferences={() => setPrefsOpen(true)}
                />
              ) : null}
            </div>
          )}

          {/* 3 Concentric Blue Domes clipped at bottom edge of hero (design.md Section 9 & 10) */}
          <div className="savii-dome-stage mt-8 md:mt-12" aria-hidden="true">
            <div className="savii-dome savii-dome-outer" />
            <div className="savii-dome savii-dome-mid" />
            <div className="savii-dome savii-dome-inner" />
          </div>
        </section>

        {/* Section 2: Scattered Device Showcase + Centered Intro + Clipped White Feature Card */}
        <DeviceShowcase onFocusInput={focusInputAtTop} />

        {/* Section 3: How Savii Works (3 White 24px Pillars) */}
        <SourcesIndex />

        {/* Section 4: Local Archive Ledger */}
        <ArchiveLedger
          entries={archive}
          onReloadUrl={(url) => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            void resolveUrl(url);
          }}
          onRemoveEntry={(id) =>
            setArchive((prev) => prev.filter((item) => item.id !== id))
          }
          onClearAll={() => setArchive([])}
        />
      </main>

      {/* Section 5: Seamless Closing CTA + Misty Blue 5-Column Footer + Mega Lockup */}
      <ClosingFooter
        onStartSaving={focusInputAtTop}
        onOpenPreferences={() => setPrefsOpen(true)}
        onJumpToSection={scrollToSection}
      />

      <PreferencesModal
        key={`${prefsOpen}-${prefs.cobaltApiUrl}-${prefs.autoSaveArchive}`}
        isOpen={prefsOpen}
        cobaltApiUrl={prefs.cobaltApiUrl}
        autoSaveArchive={prefs.autoSaveArchive}
        onClose={() => setPrefsOpen(false)}
        onSave={(cobaltApiUrl, autoSaveArchive) =>
          setPrefs({ cobaltApiUrl, autoSaveArchive })
        }
      />
    </div>
  );
}
