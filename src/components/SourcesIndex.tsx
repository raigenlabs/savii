export default function SourcesIndex() {
  const pillars = [
    {
      index: '01',
      title: 'Instant Browser Capture',
      description:
        'Paste any direct JPG, PNG, WebP, GIF, MP4, WebM, or MP3 URL. Savii probes file headers and saves directly via browser Blob with zero extra hops.',
      formats: 'JPG · PNG · GIF · WEBP · MP4 · MP3',
    },
    {
      index: '02',
      title: 'Serverless Extraction',
      description:
        'YouTube, X (Twitter), Instagram Reels & carousels, Pinterest MP4 + HLS, Reddit, and Vimeo resolve cleanly through fast serverless routes with browser fallback.',
      formats: 'YouTube · X · Instagram · Pinterest',
    },
    {
      index: '03',
      title: 'Any Webpage or Gallery',
      description:
        'Paste an article, portfolio, Giphy, Tenor, or Imgur page to uncover embedded videos, animated GIFs, and full-resolution photography in one place.',
      formats: 'OpenGraph · HTML5 Video · Galleries',
    },
  ];

  return (
    <section
      id="sources"
      className="c-card py-16 md:py-20 space-y-10"
      style={{ fontFamily: 'var(--font-mid)' }}
    >
      <div className="max-w-2xl md:pl-2">
        <p className="savii-t-eyebrow text-[#0A84D8]">How Savii works</p>
        <h2 className="mt-2 savii-t-subdisplay text-[#1D1D1F]">
          One link box for every format.
        </h2>
        <p className="mt-3 savii-t-lead text-[#6B6B6B] [text-wrap:pretty]">
          Hybrid architecture pairing direct browser downloads with lightweight serverless extraction
          across social platforms and open web pages.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6">
        {pillars.map((pillar) => (
          <article
            key={pillar.index}
            className="bg-[#FFFFFF] rounded-[24px] px-7 pb-7 md:px-8 md:pb-8 flex flex-col justify-between gap-7 overflow-hidden"
          >
            <div className="flex flex-col">
              <span
                aria-hidden="true"
                className="block -mt-[22px] md:-mt-[25px] -ml-[40px] md:-ml-[46px] mb-6 text-[88px] md:text-[100px] leading-[0.82] font-bold tracking-[-0.045em] tabular-nums text-[#0777F4] select-none"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {pillar.index}
              </span>
              <h3 className="savii-t-title text-[#1D1D1F]">
                <span className="sr-only">{pillar.index}. </span>
                {pillar.title}
              </h3>
              <p className="mt-3 text-[15px] leading-[1.58] text-[#6B6B6B] [text-wrap:pretty]">
                {pillar.description}
              </p>
            </div>
            <p className="pt-5 border-t border-[#E2E2E6] text-[12px] font-['Source_Code_Pro',ui-monospace,SFMono-Regular,Menlo,monospace] text-[#6B6B6B] whitespace-nowrap truncate">
              {pillar.formats}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
