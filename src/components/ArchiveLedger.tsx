import { useState } from 'react';
import { ArrowUpRight, Film, Image as ImageIcon, Music, Trash2 } from 'lucide-react';
import type { ArchiveEntry, MediaKind } from '../types/media';

interface ArchiveLedgerProps {
  entries: ArchiveEntry[];
  onReloadUrl: (url: string) => void;
  onRemoveEntry: (id: string) => void;
  onClearAll: () => void;
}

const FILTER_OPTIONS: Array<{ id: 'all' | MediaKind; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'video', label: 'Video' },
  { id: 'image', label: 'Image' },
  { id: 'gif', label: 'GIF' },
  { id: 'audio', label: 'Audio' },
];

export default function ArchiveLedger({
  entries,
  onReloadUrl,
  onRemoveEntry,
  onClearAll,
}: ArchiveLedgerProps) {
  const [filter, setFilter] = useState<'all' | MediaKind>('all');

  const filtered =
    filter === 'all' ? entries : entries.filter((entry) => entry.kind === filter);

  return (
    <section
      id="archive"
      className="c-card py-10 md:py-16 space-y-6"
      style={{ fontFamily: 'var(--font-mid)' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 md:pl-2">
        <div>
          <p className="savii-t-eyebrow text-[#0A84D8]">Local archive</p>
          <h2 className="mt-2 savii-t-subdisplay text-[#1D1D1F]">
            Saved in this browser
          </h2>
          <p className="text-[15px] leading-[1.55] text-[#6B6B6B] mt-2">
            Recent media captured with Savii. Stored privately on your device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 min-w-0 max-w-full">
          <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] border border-[#E2E2E6] rounded-full max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-3.5 py-1.5 text-[13px] font-medium rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === opt.id
                    ? 'bg-[#0777F4] text-white'
                    : 'text-[#6B6B6B] hover:text-[#1D1D1F]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {entries.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="px-3 py-1.5 text-[13px] font-medium text-[#6B6B6B] hover:text-[#B91C1C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Clear Archive
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#FFFFFF] rounded-[24px] p-10 text-center">
          <p className="text-[15px] text-[#1D1D1F] font-semibold">
            {entries.length === 0
              ? 'No saved media recorded yet.'
              : 'No items match this media filter.'}
          </p>
          <p className="text-[13px] text-[#6B6B6B] mt-1.5">
            {entries.length === 0
              ? 'Paste a link above and save a file to keep it in your local archive.'
              : 'Switch the filter above to view your other saved downloads.'}
          </p>
        </div>
      ) : (
        <div className="bg-[#FFFFFF] rounded-[24px] divide-y divide-[#E2E2E6] overflow-hidden">
          {filtered.map((entry) => {
            const dateStr = new Date(entry.savedAt).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div
                key={entry.id}
                className="px-4 sm:px-5 md:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 hover:bg-[#F4F4F4]/60 transition-colors"
              >
                <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
                  <div className="w-14 h-12 sm:w-12 sm:h-10 rounded-[12px] sm:rounded-[10px] bg-[#F4F4F4] border border-[#E2E2E6] overflow-hidden shrink-0 flex items-center justify-center">
                    {entry.thumbnailUrl ? (
                      <img
                        src={entry.thumbnailUrl}
                        alt={entry.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : entry.kind === 'video' ? (
                      <Film className="w-4 h-4 text-[#6B6B6B]" />
                    ) : entry.kind === 'audio' ? (
                      <Music className="w-4 h-4 text-[#6B6B6B]" />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-[#6B6B6B]" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] leading-[1.35] font-semibold sm:font-medium text-[#1D1D1F] line-clamp-2 sm:truncate">
                      {entry.title}
                    </p>
                    <p className="mt-1 text-[11.5px] sm:text-[12px] leading-[1.45] text-[#6B6B6B] font-['Source_Code_Pro',ui-monospace,SFMono-Regular,Menlo,monospace]">
                      <span>{entry.platformLabel}</span>
                      {' '}
                      <span className="whitespace-nowrap">
                        <span aria-hidden="true" className="text-[#6B6B6B]/60">· </span>
                        <span className="uppercase">{entry.format}</span>
                      </span>
                      {entry.quality && (
                        <>
                          {' '}
                          <span className="whitespace-nowrap">
                            <span aria-hidden="true" className="text-[#6B6B6B]/60">· </span>
                            <span>{entry.quality}</span>
                          </span>
                        </>
                      )}
                      <span className="hidden sm:inline">
                        {' '}
                        <span className="whitespace-nowrap">
                          <span aria-hidden="true" className="text-[#6B6B6B]/60">· </span>
                          <span className="tabular-nums">{dateStr}</span>
                        </span>
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-2 shrink-0">
                  <span className="sm:hidden text-[11.5px] tabular-nums text-[#6B6B6B] font-['Source_Code_Pro',ui-monospace,SFMono-Regular,Menlo,monospace] whitespace-nowrap">
                    {dateStr}
                  </span>

                  <div className="flex items-center gap-1.5 sm:gap-2 ml-auto sm:ml-0">
                    {entry.sourceUrl.startsWith('http') && (
                      <button
                        type="button"
                        onClick={() => onReloadUrl(entry.sourceUrl)}
                        className="inline-flex items-center justify-center gap-1 px-3.5 h-9 sm:h-8 text-[13px] font-medium text-[#0777F4] rounded-full bg-[#CFDAFB]/45 hover:bg-[#CFDAFB]/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Load</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveEntry(entry.id)}
                      aria-label={`Remove ${entry.title} from archive`}
                      className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-full text-[#6B6B6B] hover:text-[#B91C1C] hover:bg-[#F4F4F4] transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
