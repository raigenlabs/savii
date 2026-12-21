import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface PreferencesModalProps {
  isOpen: boolean;
  cobaltApiUrl: string;
  autoSaveArchive: boolean;
  onClose: () => void;
  onSave: (cobaltUrl: string, autoSave: boolean) => void;
}

export default function PreferencesModal({
  isOpen,
  cobaltApiUrl,
  autoSaveArchive,
  onClose,
  onSave,
}: PreferencesModalProps) {
  const [urlInput, setUrlInput] = useState(cobaltApiUrl);
  const [autoSave, setAutoSave] = useState(autoSaveArchive);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(urlInput.trim(), autoSave);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="preferences-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D1D1F]/35 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg bg-[#FFFFFF] rounded-[24px] shadow-[0_24px_60px_rgb(0_0_0/0.16)] overflow-hidden">
        <div className="px-6 py-5 border-b border-[#E2E2E6] flex items-center justify-between">
          <h2
            id="preferences-heading"
            className="savii-t-title text-[#1D1D1F]"
          >
            Extraction Preferences
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preferences"
            className="p-2 rounded-full text-[#6B6B6B] hover:text-[#1D1D1F] hover:bg-[#F4F4F4] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-2">
            <label
              htmlFor="cobalt-endpoint"
              className="block text-[14px] font-semibold text-[#1D1D1F]"
            >
              Optional Cobalt API Endpoint
            </label>
            <input
              id="cobalt-endpoint"
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://your-cobalt-instance.example.com"
              className="w-full px-4 py-2.5 text-[14px] bg-[#F4F4F4] border border-[#E2E2E6] rounded-[12px] text-[#1D1D1F] placeholder:text-[#6B6B6B]/70 focus:outline-none focus:border-[#0777F4] focus:bg-[#FFFFFF] transition-colors"
            />
            <p className="text-[13px] leading-[1.55] text-[#6B6B6B]">
              For age-restricted or heavily rate-limited YouTube and Instagram links, you can point
              Savii to your own self-hosted Cobalt instance or set{' '}
              <code className="font-mono text-[#1D1D1F] bg-[#F4F4F4] px-1.5 py-0.5 rounded">
                COBALT_API_URL
              </code>{' '}
              in your environment settings.
            </p>
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-[14px] bg-[#F4F4F4] cursor-pointer">
            <input
              type="checkbox"
              checked={autoSave}
              onChange={(e) => setAutoSave(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#0777F4] cursor-pointer"
            />
            <span className="text-[14px] font-medium text-[#1D1D1F] leading-snug">
              Record downloaded files in the Local Archive
              <span className="block text-[12px] font-normal text-[#6B6B6B] mt-0.5">
                Stored only in your browser&apos;s localStorage.
              </span>
            </span>
          </label>

          <div className="pt-4 border-t border-[#E2E2E6] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-[14px] font-medium text-[#6B6B6B] hover:text-[#1D1D1F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="savii-hero-btn px-5 py-2.5 text-[14px] font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer"
            >
              Save Preferences
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
