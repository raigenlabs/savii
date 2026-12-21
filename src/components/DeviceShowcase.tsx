import {
  ArrowLeft,
  Bookmark,
  Camera,
  Cast,
  ChevronLeft,
  ChevronRight,
  Heart,
  Maximize2,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  MoreVertical,
  Music2,
  Play,
  Repeat2,
  Search,
  Send,
  Settings,
  Share,
  Share2,
  SkipBack,
  SkipForward,
  ThumbsDown,
  ThumbsUp,
  Volume2,
} from 'lucide-react';
import { SaviiMark } from './SaviiMark';

const IMG_REEL = '/src/assets/images/savii_reel_portrait_1797852361735.jpg';
const IMG_STREET = '/src/assets/images/savii_street_portrait_1797852362256.jpg';
const IMG_STUDIO = '/src/assets/images/savii_studio_portrait_1797852361967.jpg';
const IMG_CINEMA = '/src/assets/images/savii_cinema_landscape_1797852361999.jpg';
const IMG_MUSIC = '/src/assets/images/savii_music_landscape_1797852365230.jpg';
const IMG_ARCH = '/src/assets/images/sample_editorial_architecture_1797227977985.jpg';
const IMG_BOTANICAL = '/src/assets/images/sample_botanical_still_1797227977698.jpg';

interface DeviceShowcaseProps {
  onFocusInput: () => void;
}

const ICON_SHADOW = 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]';

function AvatarSilhouette({ sizeClass = 'w-6 h-6', src }: { sizeClass?: string; src?: string }) {
  return (
    <span
      className={`${sizeClass} rounded-full overflow-hidden border border-white/80 bg-white/25 shrink-0 block shadow-[0_1px_3px_rgba(0,0,0,0.4)]`}
    >
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : null}
    </span>
  );
}

function InstagramReelChrome({ compact = false }: { compact?: boolean }) {
  const iconCls = compact ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const padCls = compact ? 'p-2.5' : 'p-3';

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-white">
      {/* Top gradient + chrome */}
      <div
        className={`absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/55 via-black/15 to-transparent ${padCls} ${compact ? 'pb-5' : 'pb-8'}`}
      >
        <ChevronLeft className={`${iconCls} text-white/95 ${ICON_SHADOW}`} />
        <div className="flex items-center gap-2">
          <Camera className={`${iconCls} text-white/95 ${ICON_SHADOW}`} />
          <MoreHorizontal className={`${iconCls} text-white/90 ${ICON_SHADOW}`} />
        </div>
      </div>

      {/* Bottom scrim */}
      <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

      {/* Right vertical action rail */}
      <div
        className={`absolute flex flex-col items-center ${compact ? 'right-2.5 bottom-4 gap-2.5' : 'right-3 bottom-5 gap-3.5'}`}
      >
        <Heart className={`${iconCls} text-white/95 ${ICON_SHADOW}`} />
        <MessageCircle className={`${iconCls} text-white/95 ${ICON_SHADOW}`} />
        <Send className={`${iconCls} text-white/95 ${ICON_SHADOW}`} />
        <MoreVertical className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-white/90 ${ICON_SHADOW}`} />
        <span
          className={`${compact ? 'w-4 h-4 rounded-[4px]' : 'w-5 h-5 rounded-[5px]'} border border-white/80 bg-black/40 backdrop-blur-[2px] flex items-center justify-center`}
        >
          <Music2 className={compact ? 'w-2 h-2 text-white' : 'w-2.5 h-2.5 text-white'} />
        </span>
      </div>

      {/* Bottom-left profile avatar + subtle clean bars */}
      <div
        className={`absolute left-0 flex items-center gap-2 ${compact ? 'bottom-4 pl-2.5 pr-10' : 'bottom-5 pl-3 pr-12'}`}
      >
        <AvatarSilhouette sizeClass={compact ? 'w-5 h-5' : 'w-6 h-6'} src={IMG_REEL} />
        <div className="flex flex-col gap-1">
          <span className={`${compact ? 'w-10 h-1.5' : 'w-14 h-1.5'} rounded-full bg-white/85`} />
          <span className={`${compact ? 'w-7 h-1' : 'w-9 h-1'} rounded-full bg-white/50`} />
        </div>
      </div>

      {/* Hairline progress scrub bar */}
      <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/30">
        <div className="h-full w-[42%] bg-white" />
      </div>
    </div>
  );
}

function YouTubeLandscapeChrome() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-white">
      {/* Top gradient + right utility icons */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-end gap-2.5 bg-gradient-to-b from-black/60 via-black/20 to-transparent px-3.5 pt-2.5 pb-6">
        <span className="px-1 py-[1px] rounded-[3px] border border-white/85 text-[7px] font-semibold leading-none tracking-tight text-white/95">
          CC
        </span>
        <Settings className={`w-3.5 h-3.5 text-white/90 ${ICON_SHADOW}`} />
        <MoreVertical className={`w-3.5 h-3.5 text-white/90 ${ICON_SHADOW}`} />
      </div>

      {/* Center playback transport */}
      <div className="absolute inset-0 flex items-center justify-center gap-5">
        <SkipBack className={`w-4 h-4 text-white/85 fill-white/85 ${ICON_SHADOW}`} />
        <span className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-[2px] border border-white/25 flex items-center justify-center shadow-[0_2px_10px_rgba(0,0,0,0.35)]">
          <Play className="w-4 h-4 text-white fill-white translate-x-[0.5px]" />
        </span>
        <SkipForward className={`w-4 h-4 text-white/85 fill-white/85 ${ICON_SHADOW}`} />
      </div>

      {/* Bottom scrim + red progress scrub bar + compact controls */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3.5 pt-6 pb-2.5">
        {/* Progress bar */}
        <div className="relative h-[2.5px] w-full rounded-full bg-white/30">
          <div className="absolute inset-y-0 left-0 w-[62%] rounded-full bg-white/40" />
          <div className="absolute inset-y-0 left-0 w-[38%] rounded-full bg-[#FF0033]" />
          <span
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#FF0033] shadow-[0_1px_3px_rgba(0,0,0,0.45)]"
            style={{ left: '38%' }}
          />
        </div>

        {/* Bottom control bar */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Play className="w-3 h-3 text-white fill-white" />
            <SkipForward className="w-3 h-3 text-white/90 fill-white/90" />
            <Volume2 className="w-3 h-3 text-white/90" />
            <span className="text-[9.5px] font-mono tabular-nums text-white/90 leading-none">
              1:36 / 4:18
            </span>
          </div>
          <Maximize2 className="w-3 h-3 text-white/90" />
        </div>
      </div>
    </div>
  );
}

function InstagramCarouselChrome({ compact = false }: { compact?: boolean }) {
  const iconCls = compact ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const padCls = compact ? 'p-2.5' : 'p-3';

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-white">
      {/* Top profile bar */}
      <div
        className={`absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 via-black/20 to-transparent ${padCls} ${compact ? 'pb-5' : 'pb-7'}`}
      >
        <div className="flex items-center gap-2">
          <AvatarSilhouette sizeClass={compact ? 'w-5 h-5' : 'w-6 h-6'} src={IMG_STREET} />
          <span className={`${compact ? 'w-10 h-1.5' : 'w-12 h-1.5'} rounded-full bg-white/85`} />
        </div>
        <MoreHorizontal className={`${iconCls} text-white/90 ${ICON_SHADOW}`} />
      </div>

      {/* Bottom scrim + carousel dots + action row */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent ${padCls} ${compact ? 'pt-7' : 'pt-10'}`}
      >
        {/* Pagination dots */}
        <div className={`flex items-center justify-center gap-1 ${compact ? 'mb-2' : 'mb-2.5'}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-white" />
          <span className="w-1 h-1 rounded-full bg-white/45" />
          <span className="w-1 h-1 rounded-full bg-white/45" />
          <span className="w-1 h-1 rounded-full bg-white/45" />
          <span className="w-1 h-1 rounded-full bg-white/45" />
        </div>

        {/* Feed action bar */}
        <div className="flex items-center justify-between">
          <div className={`flex items-center ${compact ? 'gap-2.5' : 'gap-3'}`}>
            <Heart className={`${iconCls} text-white/95 ${ICON_SHADOW}`} />
            <MessageCircle className={`${iconCls} text-white/95 ${ICON_SHADOW}`} />
            <Send className={`${iconCls} text-white/95 ${ICON_SHADOW}`} />
          </div>
          <Bookmark className={`${iconCls} text-white/95 ${ICON_SHADOW}`} />
        </div>
      </div>
    </div>
  );
}

function YouTubeShortsChrome() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-white">
      {/* Top gradient + search & 3 dots */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-end gap-2 bg-gradient-to-b from-black/55 via-black/15 to-transparent p-3 pb-8">
        <Search className={`w-4 h-4 text-white/95 ${ICON_SHADOW}`} />
        <MoreVertical className={`w-4 h-4 text-white/90 ${ICON_SHADOW}`} />
      </div>

      {/* Bottom scrim */}
      <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

      {/* Right vertical Shorts action rail */}
      <div className="absolute right-3 bottom-5 flex flex-col items-center gap-3.5">
        <ThumbsUp className={`w-4 h-4 text-white/95 ${ICON_SHADOW}`} />
        <ThumbsDown className={`w-4 h-4 text-white/90 ${ICON_SHADOW}`} />
        <MessageSquare className={`w-4 h-4 text-white/95 ${ICON_SHADOW}`} />
        <Share2 className={`w-4 h-4 text-white/95 ${ICON_SHADOW}`} />
        <span className="w-5 h-5 rounded-[5px] border border-white/80 bg-black/40 backdrop-blur-[2px] flex items-center justify-center">
          <Music2 className="w-2.5 h-2.5 text-white" />
        </span>
      </div>

      {/* Bottom-left channel avatar + minimal bars */}
      <div className="absolute left-0 bottom-5 flex items-center gap-2 pl-3 pr-12">
        <AvatarSilhouette sizeClass="w-6 h-6" src={IMG_STUDIO} />
        <div className="flex flex-col gap-1">
          <span className="w-14 h-1.5 rounded-full bg-white/85" />
          <span className="w-10 h-1 rounded-full bg-white/50" />
        </div>
      </div>

      {/* YouTube red hairline progress bar */}
      <div className="absolute inset-x-0 bottom-0 h-[2.5px] bg-white/30">
        <div className="h-full w-[54%] bg-[#FF0033]" />
      </div>
    </div>
  );
}

function XMediaChrome() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-white">
      {/* Top navigation bar */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 via-black/20 to-transparent p-3 pb-7">
        <ArrowLeft className={`w-4 h-4 text-white/95 ${ICON_SHADOW}`} />
        <MoreHorizontal className={`w-4 h-4 text-white/90 ${ICON_SHADOW}`} />
      </div>

      {/* Bottom scrim + author avatar + horizontal lightbox actions */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3 pt-10">
        <div className="flex items-center gap-2 mb-3">
          <AvatarSilhouette sizeClass="w-6 h-6" src={IMG_ARCH} />
          <div className="flex flex-col gap-1">
            <span className="w-14 h-1.5 rounded-full bg-white/85" />
            <span className="w-9 h-1 rounded-full bg-white/50" />
          </div>
        </div>
        <div className="flex items-center justify-between px-0.5">
          <MessageCircle className={`w-3.5 h-3.5 text-white/90 ${ICON_SHADOW}`} />
          <Repeat2 className={`w-3.5 h-3.5 text-white/90 ${ICON_SHADOW}`} />
          <Heart className={`w-3.5 h-3.5 text-white/90 ${ICON_SHADOW}`} />
          <Bookmark className={`w-3.5 h-3.5 text-white/90 ${ICON_SHADOW}`} />
          <Share className={`w-3.5 h-3.5 text-white/90 ${ICON_SHADOW}`} />
        </div>
      </div>
    </div>
  );
}

function AudioStreamChrome() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-white">
      {/* Top right cast & 3 dots */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-end gap-2.5 bg-gradient-to-b from-black/55 via-black/15 to-transparent px-3.5 pt-2.5 pb-6">
        <Cast className={`w-3.5 h-3.5 text-white/90 ${ICON_SHADOW}`} />
        <MoreHorizontal className={`w-3.5 h-3.5 text-white/90 ${ICON_SHADOW}`} />
      </div>

      {/* Bottom player panel */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3.5 pt-7 pb-2.5">
        <div className="flex items-center justify-between gap-3 mb-2.5">
          {/* Artist avatar + static mini level bars */}
          <div className="flex items-center gap-2.5">
            <AvatarSilhouette sizeClass="w-7 h-7" src={IMG_MUSIC} />
            <div className="flex items-end gap-[2.5px] h-3.5">
              <span className="w-[2px] h-2 rounded-full bg-white/80" />
              <span className="w-[2px] h-3.5 rounded-full bg-white/95" />
              <span className="w-[2px] h-2.5 rounded-full bg-white/85" />
              <span className="w-[2px] h-1.5 rounded-full bg-white/70" />
            </div>
          </div>

          {/* Transport controls */}
          <div className="flex items-center gap-2.5">
            <SkipBack className="w-3.5 h-3.5 text-white/90 fill-white/90" />
            <span className="w-7 h-7 rounded-full bg-white/20 backdrop-blur-[2px] border border-white/30 flex items-center justify-center">
              <Play className="w-3 h-3 text-white fill-white translate-x-[0.5px]" />
            </span>
            <SkipForward className="w-3.5 h-3.5 text-white/90 fill-white/90" />
            <Volume2 className="w-3.5 h-3.5 text-white/85 ml-0.5" />
          </div>
        </div>

        {/* White progress bar + timecode */}
        <div className="flex items-center gap-2.5">
          <div className="relative h-[2px] flex-1 rounded-full bg-white/30">
            <div className="absolute inset-y-0 left-0 w-[62%] rounded-full bg-white" />
            <span
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.4)]"
              style={{ left: '62%' }}
            />
          </div>
          <span className="text-[9.5px] font-mono tabular-nums text-white/85 leading-none shrink-0">
            2:04 / 3:18
          </span>
        </div>
      </div>
    </div>
  );
}

export default function DeviceShowcase({ onFocusInput }: DeviceShowcaseProps) {
  return (
    <section
      id="showcase"
      className="pt-20 md:pt-28 pb-16 md:pb-24 overflow-hidden"
      style={{ fontFamily: 'var(--font-mid)' }}
    >
      {/* Scattered device field — exact Section 11 percentages on desktop */}
      <div className="c-devices">
        <div className="hidden md:block relative w-full" style={{ aspectRatio: '1280 / 760' }}>
          {/* 1. Left portrait (212×432) — Instagram Reel */}
          <div
            className="savii-phone-frame absolute"
            style={{ left: '0%', top: '2.3%', width: '16.56%', height: '56.84%' }}
          >
            <div className="savii-phone-screen">
              <img
                src={IMG_REEL}
                alt="Coastal cliff road vertical reel preview"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <InstagramReelChrome />
            </div>
          </div>

          {/* 2. Upper-left landscape (426×206) — YouTube Widescreen Video */}
          <div
            className="savii-tablet-frame absolute"
            style={{ left: '19.37%', top: '2.3%', width: '33.28%', height: '27.1%' }}
          >
            <div className="savii-tablet-screen">
              <img
                src={IMG_CINEMA}
                alt="Pacific highway twilight widescreen video preview"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <YouTubeLandscapeChrome />
            </div>
          </div>

          {/* 3. Upper-right portrait (212×432) — Instagram Carousel */}
          <div
            className="savii-phone-frame absolute"
            style={{ left: '55.47%', top: '0%', width: '16.56%', height: '56.84%' }}
          >
            <div className="savii-phone-screen">
              <img
                src={IMG_STREET}
                alt="Kyoto dusk alley photo carousel preview"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <InstagramCarouselChrome />
            </div>
          </div>

          {/* 4. Far-right portrait (212×432) — YouTube Shorts */}
          <div
            className="savii-phone-frame absolute"
            style={{ left: '83.44%', top: '10.5%', width: '16.56%', height: '56.84%' }}
          >
            <div className="savii-phone-screen">
              <img
                src={IMG_STUDIO}
                alt="Ceramic studio portrait video pin preview"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <YouTubeShortsChrome />
            </div>
          </div>

          {/* 5. Lower-left portrait (212×432) — X Media Viewer */}
          <div
            className="savii-phone-frame absolute"
            style={{ left: '19.37%', top: '33.68%', width: '16.56%', height: '56.84%' }}
          >
            <div className="savii-phone-screen">
              <img
                src={IMG_ARCH}
                alt="Travertine architecture original photo preview"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <XMediaChrome />
            </div>
          </div>

          {/* 6. Lower-right landscape (432×208) — Audio Stream Player */}
          <div
            className="savii-tablet-frame absolute"
            style={{ left: '46.25%', top: '63.16%', width: '33.75%', height: '27.37%' }}
          >
            <div className="savii-tablet-screen">
              <img
                src={IMG_MUSIC}
                alt="Analog synthesizer and vinyl desk audio extraction preview"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <AudioStreamChrome />
            </div>
          </div>

          {/* 7. Centered app icon (115×115) */}
          <div
            className="absolute flex items-center justify-center rounded-full"
            style={{
              left: '42.19%',
              top: '40.79%',
              width: '8.98%',
              aspectRatio: '1 / 1',
              boxShadow: '0 22px 44px rgb(26 92 252 / 0.34)',
            }}
          >
            <SaviiMark variant="badge" className="w-full h-full" />
          </div>
        </div>

        {/* Responsive mobile fallback: 2 clean portraits + central mark */}
        <div className="md:hidden flex flex-col items-center gap-6">
          <div className="w-20 h-20 rounded-full shadow-[0_18px_36px_rgb(26_92_252/0.30)]">
            <SaviiMark variant="badge" className="w-full h-full" />
          </div>
          <div className="grid grid-cols-2 gap-4 w-full max-w-sm">
            <div className="savii-phone-frame aspect-[9/16]">
              <div className="savii-phone-screen">
                <img
                  src={IMG_REEL}
                  alt="Coastal cliff road vertical reel preview"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <InstagramReelChrome compact />
              </div>
            </div>
            <div className="savii-phone-frame aspect-[9/16] translate-y-4">
              <div className="savii-phone-screen">
                <img
                  src={IMG_STREET}
                  alt="Kyoto dusk alley photo carousel preview"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <InstagramCarouselChrome compact />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Centered intro block on unified editorial type scale */}
      <div className="mt-16 md:mt-20 px-6 flex flex-col items-center text-center">
        <p className="savii-wordmark text-[18px] leading-[24px] text-[#0777F4]">
          savii
        </p>

        <h2 className="mt-3 md:mt-4 savii-t-display text-[#1D1D1F]">
          Save it.
          <br />
          Keep every frame.
        </h2>

        <p className="mt-4 md:mt-5 max-w-[600px] savii-t-lead text-[#1D1D1F]/80 [text-wrap:pretty]">
          Pull original videos, Reels, full Instagram carousels as one ZIP, Pinterest MP4 and HLS
          streams, X clips, and direct web files — without watermarks, sign-ins, or cluttered
          pop-ups.
        </p>

        <p className="mt-6 md:mt-8 text-[13px] font-medium text-[#6B6B6B]">
          Direct Blob capture &amp; serverless extraction built in.
        </p>

        <button
          type="button"
          onClick={onFocusInput}
          className="mt-3 inline-flex items-center gap-0.5 text-[15px] font-semibold text-[#0071E3] hover:underline underline-offset-4 cursor-pointer"
        >
          <span>Paste your first link</span>
          <ChevronRight className="w-4 h-4 mt-0.5" />
        </button>
      </div>

      {/* Section label aligned near card copy left edge (172px at 1440 -> +32px inside c-card) */}
      <div className="c-card mt-24 md:mt-32">
        <h3 className="md:pl-8 savii-t-feature text-[#0A84D8]">
          Built for real collections
        </h3>

        {/* Clipped white feature card (1160px, ~600px tall, 42% copy / 58% bleeding device columns) */}
        <div className="mt-5 md:mt-7 bg-[#FFFFFF] rounded-[24px] overflow-hidden grid grid-cols-1 md:grid-cols-12 md:h-[600px]">
          <div className="md:col-span-5 p-8 md:p-10 md:pl-12 flex flex-col justify-between">
            <p className="savii-t-eyebrow text-[#0071E3]">
              Original Quality
            </p>

            <div className="my-10 md:my-auto max-w-[320px]">
              <h4 className="savii-t-feature text-[#1D1D1F] [text-wrap:balance]">
                Every format, unlocked in one quiet click.
              </h4>
              <p className="mt-4 text-[15px] leading-[1.58] text-[#6B6B6B] [text-wrap:pretty]">
                Pull watermark-free 1080p video, HLS streams, crisp photos, GIFs, and raw audio
                straight from social links or open web pages — preview every option before it saves,
                with no accounts or pop-ups.
              </p>
            </div>

            <button
              type="button"
              onClick={onFocusInput}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#0777F4] hover:underline underline-offset-4 self-start cursor-pointer"
            >
              <span>Paste any link</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 3 staggered vertical device columns bleeding past top, bottom, and right clipped edges */}
          <div className="md:col-span-7 relative h-[380px] sm:h-[440px] md:h-full overflow-hidden">
            <div className="absolute -top-14 md:-top-20 left-4 sm:left-8 md:left-4 -right-10 md:-right-14 grid grid-cols-3 gap-4 md:gap-5">
              {/* Column 1 */}
              <div className="flex flex-col gap-4 md:gap-5 translate-y-6 md:translate-y-10">
                <div className="savii-phone-frame aspect-[9/17]">
                  <div className="savii-phone-screen">
                    <img
                      src={IMG_REEL}
                      alt="Slide 1 coastal cliff road"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="savii-phone-frame aspect-[9/17]">
                  <div className="savii-phone-screen">
                    <img
                      src={IMG_BOTANICAL}
                      alt="Slide 4 stoneware botanical still life"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>

              {/* Column 2 */}
              <div className="flex flex-col gap-4 md:gap-5 -translate-y-6 md:-translate-y-10">
                <div className="savii-phone-frame aspect-[9/17]">
                  <div className="savii-phone-screen">
                    <img
                      src={IMG_STREET}
                      alt="Slide 2 Kyoto alley dusk"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="savii-phone-frame aspect-[9/17]">
                  <div className="savii-phone-screen">
                    <img
                      src={IMG_ARCH}
                      alt="Slide 5 travertine courtyard"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>

              {/* Column 3 */}
              <div className="flex flex-col gap-4 md:gap-5 translate-y-8 md:translate-y-12">
                <div className="savii-phone-frame aspect-[9/17]">
                  <div className="savii-phone-screen">
                    <img
                      src={IMG_STUDIO}
                      alt="Slide 3 ceramicist studio"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="savii-phone-frame aspect-[9/17]">
                  <div className="savii-phone-screen">
                    <img
                      src={IMG_CINEMA}
                      alt="Slide 6 twilight highway"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
