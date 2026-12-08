import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Cookie, ShieldCheck, X } from 'lucide-react';

const PRIVACY_CONSENT_STORAGE_KEY = 'rygn_privacy_consent_v1';

interface PrivacyConsentState {
  essential: true;
  statistics: boolean;
  marketing: boolean;
  updatedAt: string;
}

function readStoredConsent(): PrivacyConsentState | null {
  try {
    const raw = window.localStorage.getItem(PRIVACY_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PrivacyConsentState>;
    if (typeof parsed.statistics !== 'boolean' || typeof parsed.marketing !== 'boolean') {
      return null;
    }
    return {
      essential: true,
      statistics: parsed.statistics,
      marketing: parsed.marketing,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function writeStoredConsent(state: PrivacyConsentState): void {
  try {
    window.localStorage.setItem(PRIVACY_CONSENT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore restricted localStorage contexts
  }
}

const CookieGlyph: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5" />
    <path d="M8.5 8.5v.01" />
    <path d="M16 15.5v.01" />
    <path d="M12 12v.01" />
    <path d="M11 17v.01" />
    <path d="M7 14v.01" />
  </svg>
);

export const PrivacyPreferenceOverlay: React.FC = () => {
  const [savedConsent, setSavedConsent] = useState<PrivacyConsentState | null>(() =>
    readStoredConsent()
  );
  const [isOpen, setIsOpen] = useState<boolean>(() => readStoredConsent() === null);
  const [isClosing, setIsClosing] = useState<boolean>(false);
  const [statistics, setStatistics] = useState<boolean>(() => savedConsent?.statistics ?? false);
  const [marketing, setMarketing] = useState<boolean>(() => savedConsent?.marketing ?? false);
  const [viewMode, setViewMode] = useState<'main' | 'details' | 'policy'>('main');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && savedConsent !== null) {
        triggerClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, savedConsent, isClosing]);

  const triggerClose = (afterClosed?: () => void) => {
    if (isClosing) return;
    setIsClosing(true);
    window.setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
      setViewMode('main');
      afterClosed?.();
    }, 210);
  };

  const persistChoice = (nextStats: boolean, nextMarketing: boolean) => {
    const nextState: PrivacyConsentState = {
      essential: true,
      statistics: nextStats,
      marketing: nextMarketing,
      updatedAt: new Date().toISOString(),
    };
    writeStoredConsent(nextState);
    setSavedConsent(nextState);
    setStatistics(nextStats);
    setMarketing(nextMarketing);
    triggerClose();
  };

  const handleAcceptAll = () => {
    persistChoice(true, true);
  };

  const handleAcceptEssentialOnly = () => {
    persistChoice(false, false);
  };

  const handleSavePreferences = () => {
    persistChoice(statistics, marketing);
  };

  const handleClose = () => {
    if (savedConsent !== null) {
      triggerClose();
      return;
    }
    persistChoice(false, false);
  };

  const handleReopenSettings = () => {
    const latest = readStoredConsent();
    if (latest) {
      setStatistics(latest.statistics);
      setMarketing(latest.marketing);
    }
    setViewMode('main');
    setIsClosing(false);
    setIsOpen(true);
  };

  return (
    <>
      {/* Persistent Bottom-Left Yellow Cookie Trigger (appears after initial consent choice) */}
      {!isOpen && (
        <button
          type="button"
          onClick={handleReopenSettings}
          aria-label="Privacy Preference Settings"
          title="Privacy Preference Settings"
          className="fixed bottom-4 left-4 z-40 w-11 h-11 rounded-full bg-[#FFD600] hover:bg-amber-400 text-slate-950 shadow-lg border border-black/10 flex items-center justify-center transition duration-200 hover:scale-105 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
        >
          <CookieGlyph className="w-6 h-6" />
        </button>
      )}

      {/* Privacy Preference Modal Overlay (appears before accessing Homepage on first visit) */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="privacy-preference-title"
          className={`fixed inset-0 z-[45] bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto transition-opacity duration-200 ${
            isClosing ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div
            className={`relative bg-white text-slate-950 rounded-xl shadow-2xl max-w-[440px] w-full p-6 sm:p-7 border border-slate-200/80 my-auto max-h-[92vh] overflow-y-auto ${
              isClosing ? 'rygn-modal-out' : 'rygn-modal-in'
            }`}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close privacy preferences (essential cookies only)"
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full flex items-center justify-center text-[#C9A227] hover:text-slate-950 hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[2.2]" />
            </button>

            {/* Header Row with Yellow Cookie Circle + Title */}
            <div className="flex items-center gap-4 pb-4 border-b border-slate-200 pr-6">
              <div className="w-12 h-12 rounded-full bg-[#FFD600] text-slate-950 flex items-center justify-center shrink-0">
                <Cookie className="w-6 h-6 stroke-[1.9]" />
              </div>
              <h2
                id="privacy-preference-title"
                className="text-[20px] sm:text-[22px] font-black text-slate-950 tracking-tight leading-tight"
              >
                Privacy Preference
              </h2>
            </div>

            {viewMode === 'main' && (
              <div className="pt-4 space-y-5">
                <div className="space-y-3.5 text-[14px] leading-[1.55] text-slate-900">
                  <p>We need your consent before you can continue on our website.</p>
                  <p>
                    If you are under 16 and wish to give consent to optional services, you must ask
                    your legal guardians for permission.
                  </p>
                  <p>
                    We use cookies and other technologies on our website. Some of them are
                    essential, while others help us to improve this website and your experience.
                    Personal data may be processed (e.g. IP addresses), for example for personalized
                    ads and content or ad and content measurement. You can find more information
                    about the use of your data in our{' '}
                    <button
                      type="button"
                      onClick={() => setViewMode('policy')}
                      className="font-bold underline underline-offset-2 text-slate-950 hover:text-[#0D5B36] transition cursor-pointer"
                    >
                      privacy policy
                    </button>
                    . You can revoke or adjust your selection at any time under{' '}
                    <button
                      type="button"
                      onClick={() => setViewMode('details')}
                      className="font-bold underline underline-offset-2 text-slate-950 hover:text-[#0D5B36] transition cursor-pointer"
                    >
                      Settings
                    </button>
                    .
                  </p>
                </div>

                {/* Consent Checkboxes */}
                <div className="space-y-2.5">
                  <label className="flex items-center gap-3 select-none opacity-80">
                    <span className="w-5 h-5 rounded-[4px] bg-slate-200 border border-slate-300 text-slate-500 flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                    <span className="text-[15px] font-extrabold text-slate-950">Essential</span>
                  </label>

                  <label className="flex items-center gap-3 cursor-pointer select-none group">
                    <input
                      type="checkbox"
                      checked={statistics}
                      onChange={e => setStatistics(e.target.checked)}
                      className="sr-only"
                    />
                    <span
                      className={`w-5 h-5 rounded-[4px] border-2 flex items-center justify-center shrink-0 transition ${
                        statistics
                          ? 'bg-[#FFD600] border-[#FFD600] text-slate-950'
                          : 'bg-white border-[#FFD600] group-hover:bg-amber-50'
                      }`}
                    >
                      {statistics && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <span className="text-[15px] font-extrabold text-slate-950">Statistics</span>
                  </label>

                  <label className="flex items-center gap-3 cursor-pointer select-none group">
                    <input
                      type="checkbox"
                      checked={marketing}
                      onChange={e => setMarketing(e.target.checked)}
                      className="sr-only"
                    />
                    <span
                      className={`w-5 h-5 rounded-[4px] border-2 flex items-center justify-center shrink-0 transition ${
                        marketing
                          ? 'bg-[#FFD600] border-[#FFD600] text-slate-950'
                          : 'bg-white border-[#FFD600] group-hover:bg-amber-50'
                      }`}
                    >
                      {marketing && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <span className="text-[15px] font-extrabold text-slate-950">Marketing</span>
                  </label>
                </div>

                {/* Action Buttons */}
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleAcceptAll}
                    className="w-full min-h-[46px] py-3 px-5 rounded-full bg-[#0F0F0F] hover:bg-black text-white text-[14px] font-extrabold tracking-tight transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD600]"
                  >
                    I accept all
                  </button>
                  <button
                    type="button"
                    onClick={handleAcceptEssentialOnly}
                    className="w-full min-h-[46px] py-3 px-5 rounded-full bg-[#0F0F0F] hover:bg-black text-white text-[14px] font-extrabold tracking-tight transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD600]"
                  >
                    Accept only essential cookies
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('details')}
                    className="w-full min-h-[46px] py-3 px-5 rounded-full bg-[#0F0F0F] hover:bg-black text-white text-[14px] font-extrabold tracking-tight transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD600]"
                  >
                    Individual Privacy Preferences
                  </button>
                </div>
              </div>
            )}

            {viewMode === 'details' && (
              <div className="pt-4 space-y-4">
                <button
                  type="button"
                  onClick={() => setViewMode('main')}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-950 transition cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Overview</span>
                </button>

                <div className="space-y-3">
                  <div className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-slate-950">Essential</span>
                      <span className="text-[11px] font-bold text-[#0D5B36]">Always Active</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Required for core website navigation, session state, accessibility controls,
                      and secure page delivery.
                    </p>
                  </div>

                  <label className="block rounded-xl border border-slate-200 bg-white p-3.5 space-y-1 cursor-pointer hover:border-slate-300 transition">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-slate-950">Statistics</span>
                      <input
                        type="checkbox"
                        checked={statistics}
                        onChange={e => setStatistics(e.target.checked)}
                        className="w-4 h-4 accent-[#0D5B36] cursor-pointer"
                      />
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Helps RYGN understand how visitors browse pages, read news stories, and
                      access community programs anonymously.
                    </p>
                  </label>

                  <label className="block rounded-xl border border-slate-200 bg-white p-3.5 space-y-1 cursor-pointer hover:border-slate-300 transition">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-slate-950">Marketing</span>
                      <input
                        type="checkbox"
                        checked={marketing}
                        onChange={e => setMarketing(e.target.checked)}
                        className="w-4 h-4 accent-[#0D5B36] cursor-pointer"
                      />
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Supports campaign outreach measurement and community engagement announcements
                      when optional media embeds are enabled.
                    </p>
                  </label>
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSavePreferences}
                    className="w-full min-h-[46px] py-3 px-5 rounded-full bg-[#0F0F0F] hover:bg-black text-white text-[14px] font-extrabold transition cursor-pointer"
                  >
                    Save preferences
                  </button>
                  <button
                    type="button"
                    onClick={handleAcceptAll}
                    className="w-full min-h-[44px] py-2.5 px-5 rounded-full border border-slate-950 bg-white hover:bg-slate-50 text-slate-950 text-[13px] font-extrabold transition cursor-pointer"
                  >
                    I accept all
                  </button>
                </div>
              </div>
            )}

            {viewMode === 'policy' && (
              <div className="pt-4 space-y-4">
                <button
                  type="button"
                  onClick={() => setViewMode('main')}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-950 transition cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Privacy Preference</span>
                </button>

                <div className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-4 space-y-2.5 text-xs text-slate-700 leading-relaxed">
                  <div className="flex items-center gap-2 text-slate-950 font-black text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0D5B36]" />
                    <span>RYGN Privacy Policy Summary</span>
                  </div>
                  <p>
                    Rohingya Young Generation Network (RYGN) processes essential browser storage to
                    deliver reliable access to pages, accessibility settings, and security
                    protections.
                  </p>
                  <p>
                    Optional statistics and campaign preferences are only enabled with your consent.
                    You can update or withdraw your consent at any time using the cookie settings
                    button in the corner of the site.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setViewMode('main')}
                  className="w-full min-h-[46px] py-3 px-5 rounded-full bg-[#0F0F0F] hover:bg-black text-white text-[14px] font-extrabold transition cursor-pointer"
                >
                  Return to Privacy Preference
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
