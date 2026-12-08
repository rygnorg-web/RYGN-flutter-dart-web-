import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  Info,
  Loader2,
  Lock,
  Mail,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { useCms } from '../contexts/CmsContext';
import { useFirebase } from '../contexts/FirebaseContext';
import { useToast } from '../contexts/ToastContext';
import {
  createPendingDonation,
  downloadDonationReceipt,
  executeBkashCallback,
  fetchGatewayStatus,
  GatewayAvailabilityResponse,
  generateDonationInvoiceNumber,
  initiateGatewayPayment,
  maskAccountForLedger,
  PAYMENT_METHOD_LABELS,
  PaymentMethodKey,
} from '../services/donations';
import { EditableText } from './InlineEditable';

export interface ActivePaymentMethodMeta {
  key: PaymentMethodKey;
  label: string;
  itemId: string;
  channelType: 'manual' | 'gateway';
  value: string;
  configured: boolean;
}

interface DonationCheckoutFlowProps {
  activePaymentMethod: ActivePaymentMethodMeta | null;
  onClearPaymentMethod: () => void;
  amountValid: boolean;
  amount: number | null;
  amountError: string | null;
  currencyCode: string;
  currencySymbol: string;
  formatAmount: (amount: number) => string;
  donorPrivacyMode: 'anonymous' | 'public';
  donorDisplayName: string;
  privacyValidationError: string | null;
}

interface CompletedReceiptState {
  status: 'successful' | 'pending_verification' | 'failed' | 'cancelled';
  donorName: string;
  donorEmail: string;
  paymentMethod: PaymentMethodKey;
  paymentMethodLabel: string;
  amountFormatted: string;
  invoiceNumber: string;
  transactionReference: string;
  trxId?: string;
  dateFormatted: string;
  channelMode: 'gateway' | 'manual';
  message?: string;
}

type OverlayStage = 'form' | 'processing' | 'gateway_unconfigured' | 'error';

const PROVIDER_THEME: Record<
  PaymentMethodKey,
  {
    primaryHex: string;
    headerBg: string;
    btnBg: string;
    badgeBg: string;
    ringColor: string;
    shortBadge: string;
    logoItemId: string;
    accountItemId?: string;
    accountTypeItemId?: string;
    enabledItemId?: string;
  }
> = {
  bkash: {
    primaryHex: '#E2136F',
    headerBg: 'bg-[#E2136F]',
    btnBg: 'bg-[#E2136F] hover:bg-[#C61060]',
    badgeBg: 'bg-[#E2136F]/10 text-[#C61060] border-[#E2136F]/25',
    ringColor: 'focus:border-[#E2136F]',
    shortBadge: 'bKash',
    logoItemId: 'donate_bkash_logo',
    accountItemId: 'donate_bkash_account',
    accountTypeItemId: 'donate_bkash_account_type',
    enabledItemId: 'donate_bkash_enabled',
  },
  nagad: {
    primaryHex: '#F37021',
    headerBg: 'bg-[#F37021]',
    btnBg: 'bg-[#F37021] hover:bg-[#D95E16]',
    badgeBg: 'bg-orange-50 text-[#C2410C] border-orange-200',
    ringColor: 'focus:border-[#F37021]',
    shortBadge: 'Nagad',
    logoItemId: 'donate_nagad_logo',
    accountItemId: 'donate_nagad_account',
    accountTypeItemId: 'donate_nagad_account_type',
    enabledItemId: 'donate_nagad_enabled',
  },
  rocket: {
    primaryHex: '#8C3398',
    headerBg: 'bg-[#8C3398]',
    btnBg: 'bg-[#8C3398] hover:bg-[#752680]',
    badgeBg: 'bg-purple-50 text-[#752680] border-purple-200',
    ringColor: 'focus:border-[#8C3398]',
    shortBadge: 'Rocket',
    logoItemId: 'donate_rocket_logo',
    accountItemId: 'donate_rocket_account',
    accountTypeItemId: 'donate_rocket_account_type',
    enabledItemId: 'donate_rocket_enabled',
  },
  debit_card: {
    primaryHex: '#0D5B36',
    headerBg: 'bg-[#0D5B36]',
    btnBg: 'bg-[#0D5B36] hover:bg-[#094227]',
    badgeBg: 'bg-emerald-50 text-[#0D5B36] border-emerald-200',
    ringColor: 'focus:border-[#0D5B36]',
    shortBadge: 'DEBIT',
    logoItemId: 'donate_debit_card_logo',
  },
  credit_card: {
    primaryHex: '#1A1F71',
    headerBg: 'bg-[#1A1F71]',
    btnBg: 'bg-[#1A1F71] hover:bg-[#121654]',
    badgeBg: 'bg-indigo-50 text-[#1A1F71] border-indigo-200',
    ringColor: 'focus:border-[#1A1F71]',
    shortBadge: 'CREDIT',
    logoItemId: 'donate_credit_card_logo',
  },
  virtual_card: {
    primaryHex: '#7C3AED',
    headerBg: 'bg-[#7C3AED]',
    btnBg: 'bg-[#7C3AED] hover:bg-[#6D28D9]',
    badgeBg: 'bg-violet-50 text-[#6D28D9] border-violet-200',
    ringColor: 'focus:border-[#7C3AED]',
    shortBadge: 'VIRTUAL',
    logoItemId: 'donate_virtual_card_logo',
  },
};

function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim()) && raw.trim().length <= 254;
}

function isValidBdMobileNumber(raw: string): boolean {
  const cleaned = raw.trim().replace(/[\s-]/g, '');
  return /^(?:\+?88)?01[3-9]\d{8,9}$/.test(cleaned);
}

const ProviderEmblem: React.FC<{
  methodKey: PaymentMethodKey;
  customLogoUrl?: string;
  size?: 'md' | 'lg';
}> = ({ methodKey, customLogoUrl, size = 'md' }) => {
  const theme = PROVIDER_THEME[methodKey];
  const dims = size === 'lg' ? 'w-14 h-14 rounded-2xl' : 'w-10 h-10 rounded-xl';

  if (customLogoUrl && customLogoUrl.trim()) {
    return (
      <img
        src={customLogoUrl}
        alt={PAYMENT_METHOD_LABELS[methodKey]}
        className={`${dims} object-cover bg-white border-2 border-white shadow-md shrink-0`}
      />
    );
  }

  return (
    <div
      style={{ backgroundColor: theme.primaryHex }}
      className={`${dims} text-white font-black flex items-center justify-center shadow-md border-2 border-white shrink-0 tracking-tighter ${
        size === 'lg' ? 'text-xs' : 'text-[10px]'
      }`}
    >
      {theme.shortBadge}
    </div>
  );
};

export const DonationCheckoutFlow: React.FC<DonationCheckoutFlowProps> = ({
  activePaymentMethod,
  onClearPaymentMethod,
  amountValid,
  amount,
  amountError,
  currencyCode,
  currencySymbol,
  formatAmount,
  donorPrivacyMode,
  donorDisplayName,
  privacyValidationError,
}) => {
  const { user, authReady, isAdmin } = useFirebase();
  const { editMode, getEffectiveValue } = useCms();
  const { showToast } = useToast();

  const canEdit = Boolean(authReady && isAdmin && user?.emailVerified && editMode);
  const useDraftPreview = canEdit;

  const confirmationRef = useRef<HTMLDivElement | null>(null);

  // Step 1: Donor Info State
  const [donorFullName, setDonorFullName] = useState('');
  const [donorEmail, setDonorEmail] = useState('');
  const [donorFormTouched, setDonorFormTouched] = useState(false);

  // Step 2 & 3: Dynamic Overlay & Payment State
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [overlayStage, setOverlayStage] = useState<OverlayStage>('form');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [accountNumberInput, setAccountNumberInput] = useState('');
  const [accountTouched, setAccountTouched] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [gatewayStatusMap, setGatewayStatusMap] = useState<GatewayAvailabilityResponse | null>(null);
  const [gatewayMessage, setGatewayMessage] = useState('');
  const [missingEnvVars, setMissingEnvVars] = useState<string[]>([]);
  const [manualTrxId, setManualTrxId] = useState('');
  const [manualTrxTouched, setManualTrxTouched] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Step 4: Completed Confirmation / Receipt State
  const [completedReceipt, setCompletedReceipt] = useState<CompletedReceiptState | null>(null);

  // Fetch gateway config availability once
  useEffect(() => {
    let active = true;
    fetchGatewayStatus()
      .then(data => {
        if (active) setGatewayStatusMap(data);
      })
      .catch(() => {
        // Non-fatal: create endpoint handles availability too
      });
    return () => {
      active = false;
    };
  }, []);

  // Pre-fill display name when donor picks public recognition
  useEffect(() => {
    if (!donorFullName && donorPrivacyMode === 'public' && donorDisplayName.trim()) {
      setDonorFullName(donorDisplayName.trim());
    }
  }, [donorFullName, donorPrivacyMode, donorDisplayName]);

  // Handle gateway callback redirect query parameters (e.g., from bKash Checkout)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const callbackProvider = params.get('rygn_payment_provider') as PaymentMethodKey | null;
    const paymentID = params.get('paymentID');
    const callbackStatus = params.get('status') || '';
    const callbackInvoice = params.get('rygn_invoice') || '';

    if (callbackProvider === 'bkash' && paymentID) {
      // Clean URL params immediately so refresh does not replay execute
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, document.title, cleanUrl);

      setOverlayOpen(true);
      setOverlayStage('processing');

      executeBkashCallback({ paymentID, status: callbackStatus })
        .then(result => {
          setOverlayOpen(false);
          const nowStr = new Date(result.verifiedAt || Date.now()).toLocaleString();
          if (result.status === 'successful' && result.verifiedByServer) {
            setCompletedReceipt({
              status: 'successful',
              donorName: result.donorName || 'Verified Donor',
              donorEmail: result.donorEmail || 'Recorded on Gateway',
              paymentMethod: 'bkash',
              paymentMethodLabel: 'bKash',
              amountFormatted: result.amount
                ? `৳${result.amount.toLocaleString()}`
                : formatAmount(amount || 0),
              invoiceNumber: result.invoiceNumber || callbackInvoice || paymentID,
              transactionReference: result.transactionReference || result.trxId || paymentID,
              trxId: result.trxId,
              dateFormatted: nowStr,
              channelMode: 'gateway',
              message: 'Your bKash contribution was authorized and verified server-side.',
            });
            showToast({
              type: 'success',
              title: 'Donation Successful',
              message: `Verified bKash payment Ref: ${result.transactionReference || paymentID}`,
            });
          } else {
            setCompletedReceipt({
              status: result.status === 'cancelled' ? 'cancelled' : 'failed',
              donorName: result.donorName || donorFullName || 'Donor',
              donorEmail: result.donorEmail || donorEmail || '—',
              paymentMethod: 'bkash',
              paymentMethodLabel: 'bKash',
              amountFormatted: formatAmount(amount || 0),
              invoiceNumber: result.invoiceNumber || callbackInvoice || paymentID,
              transactionReference: paymentID,
              dateFormatted: nowStr,
              channelMode: 'gateway',
              message: result.message || result.error || 'bKash transaction was not completed.',
            });
          }
        })
        .catch(() => {
          setOverlayOpen(false);
          setCompletedReceipt({
            status: 'failed',
            donorName: donorFullName || 'Donor',
            donorEmail: donorEmail || '—',
            paymentMethod: 'bkash',
            paymentMethodLabel: 'bKash',
            amountFormatted: formatAmount(amount || 0),
            invoiceNumber: callbackInvoice || paymentID,
            transactionReference: paymentID,
            dateFormatted: new Date().toLocaleString(),
            channelMode: 'gateway',
            message: 'Unable to verify payment status with bKash server.',
          });
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scroll smoothly to confirmation receipt when ready
  useEffect(() => {
    if (completedReceipt) {
      window.setTimeout(() => {
        confirmationRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
    }
  }, [completedReceipt]);

  const donorNameError = useMemo(() => {
    const trimmed = donorFullName.trim();
    if (!trimmed) return 'Full Name is required.';
    if (trimmed.length < 2) return 'Enter at least 2 characters for your full name.';
    if (trimmed.length > 120) return 'Full name must be under 120 characters.';
    return null;
  }, [donorFullName]);

  const donorEmailError = useMemo(() => {
    const trimmed = donorEmail.trim();
    if (!trimmed) return 'Gmail / Email Address is required.';
    if (!isValidEmail(trimmed)) return 'Please enter a valid Gmail or email address.';
    return null;
  }, [donorEmail]);

  const isMobileWallet = Boolean(
    activePaymentMethod && ['bkash', 'nagad', 'rocket'].includes(activePaymentMethod.key)
  );

  const accountNumberError = useMemo(() => {
    if (!isMobileWallet || !activePaymentMethod) return null;
    if (!accountNumberInput.trim()) {
      return `Please enter your ${activePaymentMethod.label} account number.`;
    }
    if (!isValidBdMobileNumber(accountNumberInput)) {
      return `Enter a valid 11-digit ${activePaymentMethod.label} number (e.g. 01XXXXXXXXX).`;
    }
    return null;
  }, [isMobileWallet, activePaymentMethod, accountNumberInput]);

  const trxIdError = useMemo(() => {
    const trimmed = manualTrxId.trim();
    if (!trimmed) return 'Transaction ID (TrxID) is required for manual verification.';
    if (trimmed.length < 4 || trimmed.length > 64) {
      return 'Transaction ID must be between 4 and 64 characters.';
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
      return 'Transaction ID may contain letters, numbers, hyphens, and underscores only.';
    }
    return null;
  }, [manualTrxId]);

  const activeTheme = activePaymentMethod ? PROVIDER_THEME[activePaymentMethod.key] : null;

  const activeLogoUrl = useMemo(() => {
    if (!activeTheme) return '';
    return getEffectiveValue(activeTheme.logoItemId, useDraftPreview) || '';
  }, [activeTheme, getEffectiveValue, useDraftPreview]);

  const orgReceivingAccount = useMemo(() => {
    if (!activeTheme?.accountItemId) return '';
    const raw = (getEffectiveValue(activeTheme.accountItemId, useDraftPreview) || '').trim();
    return raw && raw.toLowerCase() !== 'not_configured' ? raw : '';
  }, [activeTheme, getEffectiveValue, useDraftPreview]);

  const orgReceivingAccountType = useMemo(() => {
    if (!activeTheme?.accountTypeItemId) return 'Merchant';
    return (getEffectiveValue(activeTheme.accountTypeItemId, useDraftPreview) || 'Merchant').trim();
  }, [activeTheme, getEffectiveValue, useDraftPreview]);

  const methodEnabledInCms = useMemo(() => {
    if (!activeTheme?.enabledItemId) return true;
    const raw = (getEffectiveValue(activeTheme.enabledItemId, useDraftPreview) || 'true').trim().toLowerCase();
    return raw !== 'false';
  }, [activeTheme, getEffectiveValue, useDraftPreview]);

  const serverGatewayConfigured = useMemo(() => {
    if (!activePaymentMethod || !gatewayStatusMap) return false;
    if (activePaymentMethod.key === 'bkash') return gatewayStatusMap.providers.bkash.configured;
    if (activePaymentMethod.key === 'nagad') return gatewayStatusMap.providers.nagad.configured;
    if (activePaymentMethod.key === 'rocket') return gatewayStatusMap.providers.rocket.configured;
    return gatewayStatusMap.providers.card.configured;
  }, [activePaymentMethod, gatewayStatusMap]);

  const handleOpenPaymentOverlay = (e: React.FormEvent) => {
    e.preventDefault();
    setDonorFormTouched(true);

    if (!activePaymentMethod) return;
    if (!amountValid || amount === null || amountError) {
      showToast({
        type: 'error',
        title: 'Invalid Donation Amount',
        message: amountError || 'Please select or enter a valid donation amount above.',
      });
      return;
    }
    if (privacyValidationError) {
      showToast({
        type: 'error',
        title: 'Privacy Preference Incomplete',
        message: privacyValidationError,
      });
      return;
    }
    if (donorNameError || donorEmailError) {
      return;
    }

    setInvoiceNumber(generateDonationInvoiceNumber());
    setOverlayStage('form');
    setAccountTouched(false);
    setManualTrxTouched(false);
    setShowTermsModal(false);
    setGatewayMessage('');
    setMissingEnvVars([]);
    setOverlayOpen(true);
  };

  const handleConfirmGateway = async () => {
    if (!activePaymentMethod || !amountValid || amount === null || isSubmitting) return;
    setAccountTouched(true);
    if (accountNumberError) return;

    setIsSubmitting(true);
    setOverlayStage('processing');
    setGatewayMessage('');

    try {
      const result = await initiateGatewayPayment({
        provider: activePaymentMethod.key,
        amount,
        currencyCode: currencyCode === 'CUSTOM' ? 'BDT' : currencyCode,
        donorName: donorFullName.trim(),
        donorEmail: donorEmail.trim().toLowerCase(),
        accountNumber: isMobileWallet ? accountNumberInput.trim() : '',
        invoiceNumber,
      });

      if (result.configured && result.checkoutUrl) {
        // Redirect to official external gateway payment page
        window.location.assign(result.checkoutUrl);
        return;
      }

      // Gateway merchant credentials are not configured on server -> Honest Configuration State
      setGatewayMessage(
        result.message ||
          `Official ${activePaymentMethod.label} Gateway API requires merchant server credentials before automated checkout can run.`
      );
      setMissingEnvVars(result.requiredEnvVars || []);
      setOverlayStage('gateway_unconfigured');
    } catch (err) {
      setGatewayMessage(
        err instanceof Error ? err.message : 'Unable to initiate payment checkout.'
      );
      setOverlayStage('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitManualFallback = async () => {
    if (!activePaymentMethod || !amountValid || amount === null || isSubmitting) return;
    setAccountTouched(true);
    setManualTrxTouched(true);
    if (accountNumberError || trxIdError) return;

    setIsSubmitting(true);
    setOverlayStage('processing');

    try {
      const created = await createPendingDonation({
        invoiceNumber,
        transactionReference: manualTrxId.trim().toUpperCase(),
        donorName: donorFullName.trim(),
        donorEmail: donorEmail.trim().toLowerCase(),
        paymentMethod: activePaymentMethod.key,
        channelMode: 'manual',
        amount,
        currencyCode: currencyCode === 'CUSTOM' ? 'BDT' : currencyCode,
        currencySymbol,
        senderAccount: isMobileWallet ? accountNumberInput.trim() : activePaymentMethod.label,
        trxId: manualTrxId.trim().toUpperCase(),
        privacyMode: donorPrivacyMode,
        publicDisplayName: donorPrivacyMode === 'public' ? donorDisplayName.trim() : '',
      });

      setOverlayOpen(false);
      setManualTrxId('');
      setCompletedReceipt({
        status: 'pending_verification',
        donorName: created.donorName,
        donorEmail: created.donorEmail,
        paymentMethod: created.paymentMethod,
        paymentMethodLabel: PAYMENT_METHOD_LABELS[created.paymentMethod],
        amountFormatted: formatAmount(created.amount),
        invoiceNumber: created.invoiceNumber,
        transactionReference: created.transactionReference,
        trxId: created.trxId,
        dateFormatted: new Date(created.createdAtMs).toLocaleString(),
        channelMode: 'manual',
        message:
          'Your manual transfer details have been saved in RYGN’s verification ledger. An administrator will verify your Transaction ID shortly.',
      });

      showToast({
        type: 'success',
        title: 'Payment Verification Pending',
        message: `Invoice ${created.invoiceNumber} saved for verification.`,
      });
    } catch (err) {
      setGatewayMessage(
        err instanceof Error
          ? err.message
          : 'Failed to save your transfer submission. Please verify details and try again.'
      );
      setOverlayStage('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetAfterReceipt = () => {
    setCompletedReceipt(null);
    setAccountNumberInput('');
    setManualTrxId('');
    setOverlayOpen(false);
    setOverlayStage('form');
  };

  // STEP 4: Confirmation / Receipt View (persists even if payment method changes or after callback redirect)
  if (completedReceipt) {
    const isSuccess = completedReceipt.status === 'successful';
    const isPending = completedReceipt.status === 'pending_verification';
    const statusLabel = isSuccess
      ? 'Donation Successful'
      : isPending
        ? 'Payment Verification Pending'
        : completedReceipt.status === 'cancelled'
          ? 'Payment Cancelled'
          : 'Payment Failed';

    return (
      <div
        ref={confirmationRef}
        className="rounded-2xl border border-slate-300 bg-white shadow-md overflow-hidden rygn-media-fade-in"
      >
        <div
          className={`px-5 py-5 text-white flex items-center justify-between gap-3 ${
            isSuccess
              ? 'bg-[#0D5B36]'
              : isPending
                ? 'bg-slate-950'
                : 'bg-rose-700'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                isSuccess
                  ? 'bg-white/20 text-white'
                  : isPending
                    ? 'bg-[#FFD600] text-slate-950'
                    : 'bg-white/20 text-white'
              }`}
            >
              {isSuccess ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : isPending ? (
                <Clock className="w-6 h-6" />
              ) : (
                <XCircle className="w-6 h-6" />
              )}
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest opacity-85">
                RYGN Donation Receipt
              </p>
              <h3 className="text-lg font-black leading-tight">{statusLabel}</h3>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full text-[11px] font-black bg-white/15 border border-white/20">
            {completedReceipt.paymentMethodLabel}
          </span>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            {isSuccess
              ? `Thank you, ${completedReceipt.donorName}. Your generous contribution to Rohingya Young Generation Network (RYGN) has been verified and confirmed.`
              : isPending
                ? `Thank you, ${completedReceipt.donorName}. ${completedReceipt.message}`
                : completedReceipt.message || 'Your payment did not complete. No funds were recorded.'}
          </p>

          <div className="rounded-xl border border-slate-200 bg-[#FAFAF8] divide-y divide-slate-200/80 text-xs">
            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="text-slate-500 font-semibold">Donor Name</span>
              <span className="font-bold text-slate-950 text-right">{completedReceipt.donorName}</span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="text-slate-500 font-semibold">Donor Email</span>
              <span className="font-bold text-slate-950 text-right break-all">
                {completedReceipt.donorEmail}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="text-slate-500 font-semibold">Payment Method</span>
              <span className="font-bold text-slate-950 text-right">
                {completedReceipt.paymentMethodLabel} (
                {completedReceipt.channelMode === 'gateway' ? 'Automated Gateway' : 'Manual Transfer'})
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="text-slate-500 font-semibold">Donation Amount</span>
              <span className="text-base font-black text-slate-950 tabular-nums">
                {completedReceipt.amountFormatted}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="text-slate-500 font-semibold">Invoice Number</span>
              <span className="font-mono font-bold text-slate-950 text-right">
                {completedReceipt.invoiceNumber}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="text-slate-500 font-semibold">Transaction Reference</span>
              <span className="font-mono font-bold text-slate-950 text-right">
                {completedReceipt.transactionReference}
              </span>
            </div>
            {completedReceipt.trxId && (
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500 font-semibold">TrxID</span>
                <span className="font-mono font-bold text-slate-950 text-right">
                  {completedReceipt.trxId}
                </span>
              </div>
            )}
            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="text-slate-500 font-semibold">Payment Date</span>
              <span className="font-bold text-slate-900 text-right">
                {completedReceipt.dateFormatted}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            {(isSuccess || isPending) && (
              <button
                type="button"
                onClick={() =>
                  downloadDonationReceipt({
                    donorName: completedReceipt.donorName,
                    donorEmail: completedReceipt.donorEmail,
                    paymentMethodLabel: completedReceipt.paymentMethodLabel,
                    amountFormatted: completedReceipt.amountFormatted,
                    invoiceNumber: completedReceipt.invoiceNumber,
                    transactionReference: completedReceipt.transactionReference,
                    statusLabel,
                    dateFormatted: completedReceipt.dateFormatted,
                    trxId: completedReceipt.trxId,
                  })
                }
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-900 text-[#FFD600] text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
              >
                <Download className="w-4 h-4" />
                <span>Download Receipt</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleResetAfterReceipt}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#FFD600] hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isSuccess || isPending ? 'Make Another Donation' : 'Try Again'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Waiting for Donor to pick an existing payment method
  if (!activePaymentMethod || !activeTheme) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
        <Info className="w-4 h-4 text-[#0D5B36] shrink-0 mt-0.5" />
        <div>
          <p className="font-bold text-slate-900">Select a Payment Method Above</p>
          <p className="mt-0.5 text-slate-600">
            Choose Mobile Wallet (bKash, Nagad, Rocket) or Card Payment (Debit, Credit, Virtual) above to enter your donor details and proceed to checkout.
          </p>
        </div>
      </div>
    );
  }

  // Display formatting for BDT amount inside mobile banking overlay
  const bdtOverlayDisplay =
    amount !== null
      ? currencyCode === 'BDT'
        ? `৳${amount.toLocaleString()}`
        : `${formatAmount(amount)} (BDT ৳)`
      : '৳0';

  return (
    <>
      {/* Selected Payment Details & STEP 1: Donor Information Form */}
      <div className="rounded-2xl border border-slate-950/20 bg-white p-5 sm:p-6 shadow-sm space-y-5 rygn-media-fade-in">
        {/* Payment Method Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <ProviderEmblem methodKey={activePaymentMethod.key} customLogoUrl={activeLogoUrl} />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-black text-slate-950">
                  {activePaymentMethod.label} Payment Details
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${activeTheme.badgeBg}`}
                >
                  {serverGatewayConfigured ? 'Gateway Active' : isMobileWallet ? 'Checkout & Manual Fallback' : 'Gateway Checkout'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Selected contribution:{' '}
                <span className="font-extrabold text-slate-900 tabular-nums">
                  {amountValid && amount !== null ? formatAmount(amount) : 'Select a valid amount'}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClearPaymentMethod}
            className="text-xs font-bold text-slate-500 hover:text-slate-950 cursor-pointer underline underline-offset-2"
          >
            Change Method
          </button>
        </div>

        {/* Dynamic Payment Account Details & Instructions (if configured by Admin) */}
        {(orgReceivingAccount || activePaymentMethod.configured || canEdit) && (
          <div className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-4 space-y-2 text-xs">
            {isMobileWallet && orgReceivingAccount && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                    RYGN {activePaymentMethod.label} Account ({orgReceivingAccountType})
                  </span>
                  <span className="text-sm font-mono font-black text-slate-950">
                    {orgReceivingAccount}
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700">
                  {orgReceivingAccountType}
                </span>
              </div>
            )}

            {activePaymentMethod.configured && (
              <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                <EditableText itemId={activePaymentMethod.itemId} as="div" />
              </div>
            )}

            {!activePaymentMethod.configured && canEdit && (
              <div className="space-y-1 text-xs text-slate-600">
                <span className="font-bold text-[#0D5B36] block">
                  Admin Edit Mode (Edit instructions below or manage in Admin → Donations):
                </span>
                <EditableText itemId={activePaymentMethod.itemId} as="div" />
              </div>
            )}
          </div>
        )}

        {!methodEnabledInCms && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span>
              {activePaymentMethod.label} is currently marked disabled by the organization administrator. Please choose another active payment method.
            </span>
          </div>
        )}

        {/* STEP 1: Donor Information Form */}
        <form onSubmit={handleOpenPaymentOverlay} noValidate className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#0D5B36]">
                Step 1 · Donor Information
              </p>
              <h4 className="text-sm font-black text-slate-950 mt-0.5">
                Enter your details to continue to {activePaymentMethod.label}
              </h4>
            </div>
            <ShieldCheck className="w-5 h-5 text-[#0D5B36] shrink-0" />
          </div>

          <div className="grid grid-cols-1 @[500px]:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="donor-checkout-full-name"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-800"
              >
                <User className="w-3.5 h-3.5 text-slate-500" />
                <span>Full Name *</span>
              </label>
              <input
                id="donor-checkout-full-name"
                type="text"
                required
                maxLength={120}
                value={donorFullName}
                onChange={e => setDonorFullName(e.target.value)}
                placeholder="e.g. Ayesha Rahman"
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium text-slate-950 bg-white outline-none transition ${
                  donorFormTouched && donorNameError
                    ? 'border-rose-500 bg-rose-50/30'
                    : 'border-slate-300 focus:border-slate-950'
                }`}
              />
              {donorFormTouched && donorNameError && (
                <p role="alert" className="text-[11px] font-semibold text-rose-700 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  <span>{donorNameError}</span>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="donor-checkout-email"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-800"
              >
                <Mail className="w-3.5 h-3.5 text-slate-500" />
                <span>Gmail / Email Address *</span>
              </label>
              <input
                id="donor-checkout-email"
                type="email"
                required
                maxLength={254}
                value={donorEmail}
                onChange={e => setDonorEmail(e.target.value)}
                placeholder="e.g. donor@gmail.com"
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium text-slate-950 bg-white outline-none transition ${
                  donorFormTouched && donorEmailError
                    ? 'border-rose-500 bg-rose-50/30'
                    : 'border-slate-300 focus:border-slate-950'
                }`}
              />
              {donorFormTouched && donorEmailError && (
                <p role="alert" className="text-[11px] font-semibold text-rose-700 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  <span>{donorEmailError}</span>
                </p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={!methodEnabledInCms}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-slate-950 hover:bg-slate-900 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-[#FFD600] text-sm font-extrabold transition flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            {isMobileWallet ? <Smartphone className="w-4 h-4" /> : <CreditCard className="w-4 h-4" />}
            <span>
              Continue to Payment (
              {amountValid && amount !== null ? formatAmount(amount) : activePaymentMethod.label})
            </span>
          </button>

          <p className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1.5">
            <Lock className="w-3 h-3 shrink-0 text-[#0D5B36]" />
            <span>
              {isMobileWallet
                ? `Your ${activePaymentMethod.label} PIN and OTP are never collected in RYGN.`
                : 'Card numbers, CVV, PIN, and OTP are never collected or stored in RYGN.'}
            </span>
          </p>
        </form>
      </div>

      {/* STEP 2 & 3: Dynamic Branded Payment Overlay */}
      {overlayOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activePaymentMethod.label} Payment Checkout`}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 rygn-media-fade-in overflow-y-auto"
        >
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200 my-auto">
            {/* Official Branded Top Bar (Matches official bKash / Nagad / Rocket / Card checkout modal) */}
            <div className={`${activeTheme.headerBg} px-5 py-5 text-white relative`}>
              <button
                type="button"
                aria-label="Close payment overlay"
                onClick={() => {
                  if (!isSubmitting) setOverlayOpen(false);
                }}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3.5">
                <ProviderEmblem
                  methodKey={activePaymentMethod.key}
                  customLogoUrl={activeLogoUrl}
                  size="lg"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-white/85">
                    {activePaymentMethod.label} Checkout
                  </p>
                  <h3 className="text-lg font-black tracking-tight">RYGN Donation</h3>
                  <p className="text-[11px] font-mono text-white/90 truncate mt-0.5">
                    Invoice: {invoiceNumber}
                  </p>
                </div>
              </div>
            </div>

            {/* Amount & Donor Summary Strip */}
            <div className="bg-[#FAFAF8] border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  Donation Amount
                </p>
                <p className="text-xl font-black text-slate-950 tabular-nums">
                  {bdtOverlayDisplay}
                </p>
              </div>
              <div className="text-right min-w-0">
                <p className="text-[11px] font-bold text-slate-900 truncate">{donorFullName.trim()}</p>
                <p className="text-[10px] text-slate-500 truncate">{donorEmail.trim()}</p>
              </div>
            </div>

            {/* Overlay Body */}
            <div className="p-5 sm:p-6 space-y-4">
              {overlayStage === 'processing' && (
                <div className="py-10 text-center space-y-3">
                  <Loader2
                    style={{ color: activeTheme.primaryHex }}
                    className="w-10 h-10 animate-spin mx-auto"
                  />
                  <h4 className="text-sm font-black text-slate-950">
                    Connecting to {activePaymentMethod.label} Gateway...
                  </h4>
                  <p className="text-xs text-slate-600 max-w-xs mx-auto leading-relaxed">
                    Please wait while RYGN securely prepares and verifies invoice{' '}
                    <span className="font-mono font-bold text-slate-900">{invoiceNumber}</span>. Do not close this window.
                  </p>
                </div>
              )}

              {overlayStage === 'form' && (
                <div className="space-y-4">
                  {isMobileWallet ? (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="overlay-wallet-account-number"
                        className="block text-xs font-extrabold text-slate-900"
                      >
                        Your {activePaymentMethod.label} Account Number
                      </label>
                      <input
                        id="overlay-wallet-account-number"
                        type="tel"
                        inputMode="tel"
                        value={accountNumberInput}
                        onChange={e => setAccountNumberInput(e.target.value)}
                        placeholder="e.g. 017XXXXXXXX"
                        className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border-2 text-sm font-bold tracking-wide text-slate-950 outline-none transition ${
                          accountTouched && accountNumberError
                            ? 'border-rose-500 bg-rose-50/30'
                            : `border-slate-300 ${activeTheme.ringColor}`
                        }`}
                      />
                      {accountTouched && accountNumberError && (
                        <p role="alert" className="text-[11px] font-semibold text-rose-700 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{accountNumberError}</span>
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500">
                        You will authorize this payment only on the official {activePaymentMethod.label} interface or via verified manual transfer. RYGN never asks for your PIN or OTP.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-xs text-slate-700">
                      <div className="flex items-center gap-2 font-bold text-slate-950">
                        <Lock className="w-4 h-4 text-[#0D5B36]" />
                        <span>Hosted PCI-Compliant {activePaymentMethod.label} Checkout</span>
                      </div>
                      <p className="leading-relaxed text-slate-600">
                        Confirming below connects to our backend checkout session. Card numbers, CVV, PIN, and OTP are never entered or stored in RYGN.
                      </p>
                    </div>
                  )}

                  {/* Terms & Conditions Toggle */}
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => setShowTermsModal(prev => !prev)}
                      className="text-[11px] font-bold text-slate-600 hover:text-slate-950 underline underline-offset-2 cursor-pointer"
                    >
                      {showTermsModal ? 'Hide Terms and Conditions' : 'Terms and Conditions'}
                    </button>
                  </div>

                  {showTermsModal && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 space-y-1 leading-relaxed">
                      <p className="font-bold text-slate-900">RYGN Donation Checkout Terms</p>
                      <p>
                        1. Voluntary humanitarian contributions support Rohingya Young Generation Network programs.
                      </p>
                      <p>
                        2. Official {activePaymentMethod.label} API authorization occurs externally or via verified Transaction ID review. RYGN never collects or stores PINs, OTPs, CVVs, or card numbers.
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setOverlayOpen(false)}
                      className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-extrabold transition cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleConfirmGateway()}
                      className={`min-h-[46px] px-4 py-2.5 rounded-xl text-white text-xs font-extrabold transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer ${activeTheme.btnBg}`}
                    >
                      <span>Confirm</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* HONEST INTEGRATION CONFIGURATION STATE + APPROVED MANUAL FALLBACK */}
              {overlayStage === 'gateway_unconfigured' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-1.5 text-xs text-amber-950">
                    <div className="flex items-center gap-2 font-black">
                      <Info className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>Integration Configuration Required</span>
                    </div>
                    <p className="leading-relaxed text-amber-900">
                      {gatewayMessage}
                    </p>
                    {missingEnvVars.length > 0 && (
                      <p className="text-[10px] font-mono text-amber-800 pt-1">
                        Server env vars needed: {missingEnvVars.join(', ')}
                      </p>
                    )}
                  </div>

                  {isMobileWallet ? (
                    <div className="space-y-3 pt-1 border-t border-slate-200">
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D5B36]">
                          Approved Manual Transfer Fallback
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                          {orgReceivingAccount
                            ? `Send ${bdtOverlayDisplay} to RYGN ${activePaymentMethod.label} (${orgReceivingAccountType}): ${orgReceivingAccount}, then submit your Transaction ID below.`
                            : `If you already completed a ${activePaymentMethod.label} transfer to RYGN's approved account, submit your Transaction ID (TrxID) below for admin verification.`}
                        </p>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs flex items-center justify-between">
                        <span className="text-slate-500 font-semibold">Sender Number</span>
                        <span className="font-mono font-bold text-slate-900">
                          {maskAccountForLedger(accountNumberInput)}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="overlay-manual-trxid"
                          className="block text-xs font-extrabold text-slate-900"
                        >
                          Transaction ID (TrxID) *
                        </label>
                        <input
                          id="overlay-manual-trxid"
                          type="text"
                          maxLength={64}
                          value={manualTrxId}
                          onChange={e => setManualTrxId(e.target.value)}
                          placeholder="e.g. 9G8H7F6E5D"
                          className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-mono font-bold uppercase text-slate-950 outline-none ${
                            manualTrxTouched && trxIdError
                              ? 'border-rose-500 bg-rose-50/30'
                              : 'border-slate-300 focus:border-slate-950'
                          }`}
                        />
                        {manualTrxTouched && trxIdError && (
                          <p role="alert" className="text-[11px] font-semibold text-rose-700 flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{trxIdError}</span>
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => setOverlayOpen(false)}
                          className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-extrabold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => void handleSubmitManualFallback()}
                          className={`min-h-[44px] px-4 py-2 rounded-xl text-white text-xs font-extrabold transition cursor-pointer ${activeTheme.btnBg}`}
                        >
                          Submit Donation
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setOverlayOpen(false)}
                      className="w-full min-h-[44px] rounded-xl bg-slate-950 text-[#FFD600] text-xs font-extrabold cursor-pointer"
                    >
                      Close &amp; Choose Another Method
                    </button>
                  )}
                </div>
              )}

              {overlayStage === 'error' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 space-y-1">
                    <div className="flex items-center gap-2 font-black text-rose-800">
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>Payment Processing Error</span>
                    </div>
                    <p className="leading-relaxed">{gatewayMessage}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setOverlayOpen(false)}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-extrabold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => setOverlayStage('form')}
                      className={`min-h-[44px] px-4 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer ${activeTheme.btnBg}`}
                    >
                      Try Again
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
