interface SaviiMarkProps {
  variant?: 'blue' | 'white' | 'badge';
  className?: string;
}

const PLATE_DELAYS = ['0s', '-9s', '-18s', '-27s'];

/**
 * Animated concentric circular Savii brand mark.
 * Four perfectly round CSS plates drift continuously inward over a 36s loop
 * (9s per layer offset), shifting smoothly from bottom outer tint through
 * middle tone to the topmost core before vanishing and resetting behind.
 */
export function SaviiMark({ variant = 'white', className = 'w-8 h-8' }: SaviiMarkProps) {
  if (variant === 'badge') {
    return (
      <span className={`savii-logo-badge ${className}`} aria-hidden="true">
        <span className="savii-logo-wrap w-[68%] h-[68%]">
          {PLATE_DELAYS.map((delay, idx) => (
            <span
              key={idx}
              className="savii-logo-plate savii-logo-plate--white"
              style={{ animationDelay: delay }}
            />
          ))}
        </span>
      </span>
    );
  }

  const plateColorClass =
    variant === 'blue' ? 'savii-logo-plate--blue' : 'savii-logo-plate--white';

  return (
    <span className={`savii-logo-wrap ${className}`} aria-hidden="true">
      {PLATE_DELAYS.map((delay, idx) => (
        <span
          key={idx}
          className={`savii-logo-plate ${plateColorClass}`}
          style={{ animationDelay: delay }}
        />
      ))}
    </span>
  );
}

interface TileGlyphProps {
  className?: string;
}

/**
 * Minimal white geometric glyphs for the floating hero tiles.
 */
export function TilePlayGlyph({ className = 'w-1/2 h-1/2' }: TileGlyphProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <rect x="6" y="10" width="36" height="28" rx="8" stroke="white" strokeWidth="3" />
      <path d="M21 18.5L31 24L21 29.5V18.5Z" fill="white" />
    </svg>
  );
}

export function TileInstagramGlyph({ className = 'w-1/2 h-1/2' }: TileGlyphProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <rect x="9" y="9" width="30" height="30" rx="9" stroke="white" strokeWidth="3" />
      <circle cx="24" cy="24" r="7" stroke="white" strokeWidth="3" />
      <circle cx="32.5" cy="15.5" r="2.2" fill="white" />
    </svg>
  );
}

export function TileXGlyph({ className = 'w-[44%] h-[44%]' }: TileGlyphProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M35.5 9H40.8L29.1 22.3L42.8 40H32L23.5 28.9L13.8 40H8.5L21 25.8L7.8 9H18.9L26.6 19.2L35.5 9ZM33.6 36.9H36.6L17.2 12H14L33.6 36.9Z"
        fill="white"
      />
    </svg>
  );
}

export function TilePinterestGlyph({ className = 'w-[52%] h-[52%]' }: TileGlyphProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M24 6C14.06 6 6 14.06 6 24C6 31.63 10.75 38.15 17.45 40.76C17.29 39.34 17.15 37.16 17.52 35.61C17.85 34.21 19.64 26.61 19.64 26.61C19.64 26.61 19.1 25.52 19.1 23.91C19.1 21.38 20.57 19.5 22.39 19.5C23.94 19.5 24.69 20.66 24.69 22.05C24.69 23.61 23.7 25.94 23.19 28.1C22.76 29.9 24.1 31.37 25.88 31.37C29.11 31.37 31.6 27.96 31.6 23.04C31.6 18.69 28.47 15.65 24 15.65C18.83 15.65 15.79 19.53 15.79 23.54C15.79 25.1 16.39 26.78 17.14 27.69C17.29 27.87 17.31 28.03 17.27 28.21C17.13 28.78 16.82 30.01 16.76 30.26C16.68 30.59 16.49 30.67 16.15 30.51C13.86 29.44 12.43 26.1 12.43 23.4C12.43 17.61 16.64 12.29 24.56 12.29C30.93 12.29 35.88 16.83 35.88 22.9C35.88 29.22 31.9 34.31 26.37 34.31C24.51 34.31 22.76 33.34 22.17 32.21C22.17 32.21 21.25 35.71 21.03 36.57C20.62 38.16 19.5 40.15 18.75 41.35C20.43 41.87 22.18 42.15 24 42.15C33.94 42.15 42 34.09 42 24.15C42 14.06 33.94 6 24 6Z"
        fill="white"
      />
    </svg>
  );
}

export function TileDownloadGlyph({ className = 'w-1/2 h-1/2' }: TileGlyphProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M24 9V29M24 29L15.5 20.5M24 29L32.5 20.5"
        stroke="white"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11 35H37"
        stroke="white"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TileWaveGlyph({ className = 'w-1/2 h-1/2' }: TileGlyphProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <rect x="9" y="19" width="4.5" height="10" rx="2.25" fill="white" fillOpacity="0.7" />
      <rect x="17" y="12" width="4.5" height="24" rx="2.25" fill="white" />
      <rect x="25" y="16" width="4.5" height="16" rx="2.25" fill="white" fillOpacity="0.88" />
      <rect x="33" y="10" width="4.5" height="28" rx="2.25" fill="white" />
    </svg>
  );
}
