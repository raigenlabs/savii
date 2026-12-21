import { useState } from 'react';
import { ArrowUpRight, Check, Github, Globe, Mail, Share2 } from 'lucide-react';
import { SaviiMark } from './SaviiMark';

interface ClosingFooterProps {
  onStartSaving: () => void;
  onOpenPreferences: () => void;
  onJumpToSection: (id: string) => void;
}

export default function ClosingFooter({
  onStartSaving,
  onOpenPreferences,
  onJumpToSection,
}: ClosingFooterProps) {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'error' | 'subscribed'>('idle');

  const [copiedShare, setCopiedShare] = useState(false);

  const handleShare = async () => {
    const shareData = {
      title: 'savii — Universal Media Downloader',
      text: 'Save original-quality videos, Reels, X posts, Pinterest pins, GIFs, and audio in one clean click with savii.',
      url: window.location.href,
    };

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(shareData.url);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setStatus('error');
      return;
    }
    setStatus('subscribed');
    setEmail('');
  };

  return (
    <div
      className="savii-footer-mist w-full overflow-hidden"
      style={{ fontFamily: 'var(--font-footer)' }}
    >
      {/* Closing CTA — blends seamlessly into the blue mist with no hard divider */}
      <section className="pt-24 md:pt-32 pb-28 md:pb-36 px-6 flex flex-col items-center text-center">
        <span className="inline-flex items-center px-4 py-1.5 rounded-full bg-white/85 border border-[#E2E2E6] text-[13px] font-medium leading-[18px] text-[#222222]">
          No account required
        </span>

        <h2 className="mt-5 max-w-[540px] savii-t-display text-[#1D1D1F]">
          Save{' '}
          <span className="savii-t-serif-accent text-[#1D1D1F]">
            everything
          </span>
          <br />
          in{' '}
          <span className="savii-t-serif-accent text-[#1D1D1F]">
            one quiet place.
          </span>
        </h2>

        <p className="mt-6 max-w-[440px] savii-t-lead text-[#1D1D1F]/85 [text-wrap:pretty]">
          Paste any public link to preview resolutions, grab original audio, or bundle complete
          Instagram carousels into a single ZIP.
        </p>

        <button
          type="button"
          onClick={onStartSaving}
          className="savii-cta-btn mt-8 inline-flex items-center justify-center gap-2 text-[15px] font-semibold cursor-pointer"
        >
          <span>Start saving</span>
          <ArrowUpRight className="w-4 h-4 stroke-[2]" />
        </button>
      </section>

      {/* 5-Column Footer */}
      <footer className="w-full pt-14 md:pt-20 pb-0 text-white overflow-hidden">
        <div className="c-footer">
          <div className="savii-footer-grid">
          {/* Column 1: Brand + Tagline + Social Circles */}
          <div className="pr-4 flex flex-col justify-between gap-8">
            <div>
              <a
                href="#downloader"
                onClick={(e) => {
                  e.preventDefault();
                  onStartSaving();
                }}
                className="savii-wordmark inline-flex items-center gap-3 text-[30px] md:text-[32px] leading-[36px] text-white"
              >
                <SaviiMark variant="white" className="w-8 h-8 shrink-0" />
                <span>savii</span>
              </a>

              <p className="mt-4 max-w-[235px] text-[16px] md:text-[18px] font-normal leading-[1.42] tracking-[-0.01em] text-white/82">
                Save every clip, frame, and carousel cleanly.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <a
                href="https://raigenlabs.vercel.app"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit Raigen Labs website"
                title="Raigen Labs"
                className="w-10 h-10 rounded-full border border-white/18 bg-white/5 hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Globe className="w-4 h-4 text-white" />
              </a>
              <button
                type="button"
                onClick={handleShare}
                aria-label={copiedShare ? 'Link copied' : 'Share savii'}
                title={copiedShare ? 'Link copied' : 'Share'}
                className="w-10 h-10 rounded-full border border-white/18 bg-white/5 hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
              >
                {copiedShare ? (
                  <Check className="w-4 h-4 text-white" />
                ) : (
                  <Share2 className="w-4 h-4 text-white" />
                )}
              </button>
              <a
                href="mailto:raignlabs@gmail.com"
                aria-label="Email raignlabs@gmail.com"
                title="raignlabs@gmail.com"
                className="w-10 h-10 rounded-full border border-white/18 bg-white/5 hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Mail className="w-4 h-4 text-white" />
              </a>
              <a
                href="https://github.com/raigenlabs/savii"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Savii on GitHub"
                title="GitHub"
                className="w-10 h-10 rounded-full border border-white/18 bg-white/5 hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Github className="w-4 h-4 text-white" />
              </a>
            </div>
          </div>

          {/* Column 2: Product */}
          <div>
            <h3 className="text-[15px] font-semibold leading-[22px] text-white mb-4">Product</h3>
            <ul className="space-y-1">
              {[
                { label: 'Downloader', action: () => onJumpToSection('downloader') },
                { label: 'Showcase', action: () => onJumpToSection('showcase') },
                { label: 'Bulk ZIP', action: () => onJumpToSection('showcase') },
                { label: 'How it works', action: () => onJumpToSection('sources') },
                { label: 'Local Archive', action: () => onJumpToSection('archive') },
              ].map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={item.action}
                    className="text-[15px] font-normal leading-[26px] text-white/85 hover:text-white transition-colors cursor-pointer text-left"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Platforms */}
          <div>
            <h3 className="text-[15px] font-semibold leading-[22px] text-white mb-4">Platforms</h3>
            <ul className="space-y-1">
              {['Instagram', 'YouTube', 'X (Twitter)', 'Pinterest', 'Direct Links'].map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    onClick={onStartSaving}
                    className="text-[15px] font-normal leading-[26px] text-white/85 hover:text-white transition-colors cursor-pointer text-left"
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: Resources */}
          <div>
            <h3 className="text-[15px] font-semibold leading-[22px] text-white mb-4">Resources</h3>
            <ul className="space-y-1">
              <li>
                <button
                  type="button"
                  onClick={onOpenPreferences}
                  className="text-[15px] font-normal leading-[26px] text-white/85 hover:text-white transition-colors cursor-pointer text-left"
                >
                  Preferences
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onJumpToSection('sources')}
                  className="text-[15px] font-normal leading-[26px] text-white/85 hover:text-white transition-colors cursor-pointer text-left"
                >
                  Supported Formats
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenPreferences}
                  className="text-[15px] font-normal leading-[26px] text-white/85 hover:text-white transition-colors cursor-pointer text-left"
                >
                  Cobalt Setup
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onJumpToSection('archive')}
                  className="text-[15px] font-normal leading-[26px] text-white/85 hover:text-white transition-colors cursor-pointer text-left"
                >
                  Saved History
                </button>
              </li>
            </ul>
          </div>

          {/* Column 5: Updates Newsletter */}
          <div>
            <h3 className="text-[15px] font-semibold leading-[22px] text-white mb-4">Updates</h3>
            <p className="text-[13px] leading-[1.5] text-white/88 mb-4">
              Occasional release notes when new extractors ship.
            </p>
            <form onSubmit={handleSubscribe} className="space-y-2.5" noValidate>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (status !== 'idle') setStatus('idle');
                }}
                placeholder="you@domain.com"
                aria-label="Email address for updates"
                className="w-full h-[39px] px-4 rounded-full bg-white/18 border border-white/35 text-[13px] text-white placeholder:text-white/80 focus:outline-none focus:bg-white/25 focus:border-white/70"
              />
              <button
                type="submit"
                className="w-full h-[39px] rounded-full bg-[#FFFFFF] text-[#111111] text-[13px] font-semibold hover:bg-white/92 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {status === 'subscribed' ? (
                  <>
                    <Check className="w-4 h-4 text-[#0777F4]" />
                    <span>Subscribed</span>
                  </>
                ) : (
                  <span>Subscribe</span>
                )}
              </button>
              {status === 'error' && (
                <p className="text-[12px] text-white pl-2">Enter a valid email address.</p>
              )}
              {status === 'subscribed' && (
                <p className="text-[12px] text-white pl-2">
                  You&apos;re on the list for Savii updates.
                </p>
              )}
            </form>
          </div>
        </div>

        {/* Quiet attribution line */}
        <div className="mt-12 pt-6 border-t border-white/18 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px] text-white/80">
          <p>For personal archiving of publicly accessible media. Respect creator copyrights.</p>
          <p>© {new Date().getFullYear()} savii</p>
        </div>
        </div>

        {/* Full-width edge-to-edge giant mega lockup, cropped slightly less than half off the bottom */}
        <div
          className="mt-12 sm:mt-16 md:mt-[92px] w-full px-[1vw] flex items-center justify-center gap-[2.2vw] select-none pointer-events-none"
          style={{ marginBottom: '-11.5vw' }}
          aria-hidden="true"
        >
          <SaviiMark
            variant="white"
            className="w-[24.8vw] h-[24.8vw] shrink-0"
          />
          <span
            className="savii-wordmark text-white leading-[0.82] tracking-[-0.045em] whitespace-nowrap -translate-y-[0.03em]"
            style={{ fontSize: '32.4vw' }}
          >
            savii
          </span>
        </div>
      </footer>
    </div>
  );
}
