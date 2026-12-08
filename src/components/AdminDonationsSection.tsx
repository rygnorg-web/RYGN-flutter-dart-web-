import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  Save,
  Search,
  Server,
  ShieldCheck,
  Smartphone,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useCms } from '../contexts/CmsContext';
import { useFirebase } from '../contexts/FirebaseContext';
import { useToast } from '../contexts/ToastContext';
import {
  DonationRecord,
  DonationStatus,
  downloadDonationReceipt,
  fetchGatewayStatus,
  GatewayAvailabilityResponse,
  PAYMENT_METHOD_LABELS,
  PaymentMethodKey,
  reviewDonationStatus,
} from '../services/donations';

interface AdminDonationsSectionProps {
  donations: DonationRecord[];
  loading: boolean;
  error: string | null;
  canQueryLedger: boolean;
  onRefresh: () => void;
  onBanner?: (banner: { type: 'success' | 'error'; text: string }) => void;
}

type WalletKey = 'bkash' | 'nagad' | 'rocket';

const WALLET_CONFIG_META: {
  key: WalletKey;
  label: string;
  accentClass: string;
  accountId: string;
  typeId: string;
  infoId: string;
  enabledId: string;
}[] = [
  {
    key: 'bkash',
    label: 'bKash',
    accentClass: 'border-[#E2136F]/30 bg-[#E2136F]/5',
    accountId: 'donate_bkash_account',
    typeId: 'donate_bkash_account_type',
    infoId: 'donate_bkash_info',
    enabledId: 'donate_bkash_enabled',
  },
  {
    key: 'nagad',
    label: 'Nagad',
    accentClass: 'border-[#F37021]/30 bg-orange-50/50',
    accountId: 'donate_nagad_account',
    typeId: 'donate_nagad_account_type',
    infoId: 'donate_nagad_info',
    enabledId: 'donate_nagad_enabled',
  },
  {
    key: 'rocket',
    label: 'Rocket',
    accentClass: 'border-[#8C3398]/30 bg-purple-50/50',
    accountId: 'donate_rocket_account',
    typeId: 'donate_rocket_account_type',
    infoId: 'donate_rocket_info',
    enabledId: 'donate_rocket_enabled',
  },
];

export const AdminDonationsSection: React.FC<AdminDonationsSectionProps> = ({
  donations,
  loading,
  error,
  canQueryLedger,
  onRefresh,
  onBanner,
}) => {
  const { user, canPublishContent, canManageTeam } = useFirebase();
  const { getPublished, publishItem } = useCms();
  const { showToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<'all' | DonationStatus>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethodKey>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [busyDonationId, setBusyDonationId] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [gatewayStatus, setGatewayStatus] = useState<GatewayAvailabilityResponse | null>(null);
  const [savingWallet, setSavingWallet] = useState<WalletKey | null>(null);

  const [walletDrafts, setWalletDrafts] = useState<
    Record<WalletKey, { account: string; accountType: string; instructions: string; enabled: boolean }>
  >({
    bkash: { account: '', accountType: 'Merchant', instructions: '', enabled: true },
    nagad: { account: '', accountType: 'Merchant', instructions: '', enabled: true },
    rocket: { account: '', accountType: 'Merchant', instructions: '', enabled: true },
  });

  useEffect(() => {
    setWalletDrafts({
      bkash: {
        account: getPublished('donate_bkash_account'),
        accountType: getPublished('donate_bkash_account_type') || 'Merchant',
        instructions: getPublished('donate_bkash_info'),
        enabled: getPublished('donate_bkash_enabled').toLowerCase() !== 'false',
      },
      nagad: {
        account: getPublished('donate_nagad_account'),
        accountType: getPublished('donate_nagad_account_type') || 'Merchant',
        instructions: getPublished('donate_nagad_info'),
        enabled: getPublished('donate_nagad_enabled').toLowerCase() !== 'false',
      },
      rocket: {
        account: getPublished('donate_rocket_account'),
        accountType: getPublished('donate_rocket_account_type') || 'Merchant',
        instructions: getPublished('donate_rocket_info'),
        enabled: getPublished('donate_rocket_enabled').toLowerCase() !== 'false',
      },
    });
  }, [getPublished]);

  useEffect(() => {
    let active = true;
    fetchGatewayStatus()
      .then(data => {
        if (active) setGatewayStatus(data);
      })
      .catch(() => {
        // Ignore silent status fetch error
      });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => {
    let pendingCount = 0;
    let successfulCount = 0;
    let failedOrCancelledCount = 0;
    let verifiedBdtTotal = 0;

    for (const d of donations) {
      if (d.status === 'pending_verification') pendingCount++;
      else if (d.status === 'successful') {
        successfulCount++;
        if (d.currencyCode === 'BDT') verifiedBdtTotal += d.amount;
      } else {
        failedOrCancelledCount++;
      }
    }

    return {
      total: donations.length,
      pendingCount,
      successfulCount,
      failedOrCancelledCount,
      verifiedBdtTotal,
    };
  }, [donations]);

  const filteredDonations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return donations.filter(d => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (methodFilter !== 'all' && d.paymentMethod !== methodFilter) return false;
      if (q) {
        const hay = `${d.donorName} ${d.donorEmail} ${d.invoiceNumber} ${d.transactionReference} ${d.trxId} ${d.senderAccountMasked}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [donations, statusFilter, methodFilter, searchTerm]);

  const handleReviewStatus = async (record: DonationRecord, nextStatus: DonationStatus) => {
    if (!canManageTeam || !user?.uid || !user?.email) return;
    setBusyDonationId(record.donationId);
    try {
      const note =
        reviewNotes[record.donationId] ??
        (nextStatus === 'successful'
          ? 'Verified against receiving account ledger.'
          : 'Unable to match transaction ID.');

      await reviewDonationStatus({
        donationId: record.donationId,
        status: nextStatus,
        adminNote: note,
        reviewerUid: user.uid,
        reviewerEmail: user.email,
      });

      showToast({
        type: 'success',
        title: `Donation marked ${nextStatus === 'successful' ? 'Successful' : 'Failed'}`,
        message: `Invoice ${record.invoiceNumber} updated.`,
      });
    } catch (err) {
      onBanner?.({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update donation status.',
      });
    } finally {
      setBusyDonationId(null);
    }
  };

  const handleSaveWalletConfig = async (meta: (typeof WALLET_CONFIG_META)[number]) => {
    if (!canPublishContent) return;
    const draft = walletDrafts[meta.key];
    setSavingWallet(meta.key);
    try {
      const cleanAccount = draft.account.trim() || 'not_configured';
      const cleanInfo = draft.instructions.trim() || 'not_configured';
      const cleanType = draft.accountType.trim() || 'Merchant';
      const cleanEnabled = draft.enabled ? 'true' : 'false';

      await Promise.all([
        publishItem(meta.accountId, cleanAccount),
        publishItem(meta.typeId, cleanType),
        publishItem(meta.infoId, cleanInfo),
        publishItem(meta.enabledId, cleanEnabled),
      ]);

      showToast({
        type: 'success',
        title: `${meta.label} Settings Published`,
        message: 'Public Donate page payment details updated immediately.',
      });
    } catch (err) {
      onBanner?.({
        type: 'error',
        text: err instanceof Error ? err.message : `Failed to save ${meta.label} settings.`,
      });
    } finally {
      setSavingWallet(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Submissions
          </p>
          <p className="text-2xl sm:text-3xl font-black text-slate-950 mt-2 tabular-nums">
            {stats.total}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">All recorded donations</p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Pending Verification
          </p>
          <p className="text-2xl sm:text-3xl font-black text-amber-600 mt-2 tabular-nums">
            {stats.pendingCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Awaiting TrxID review</p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Verified Successful
          </p>
          <p className="text-2xl sm:text-3xl font-black text-[#0D5B36] mt-2 tabular-nums">
            {stats.successfulCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            BDT Verified: ৳{stats.verifiedBdtTotal.toLocaleString()}
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Failed / Cancelled
          </p>
          <p className="text-2xl sm:text-3xl font-black text-rose-600 mt-2 tabular-nums">
            {stats.failedOrCancelledCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Rejected or incomplete</p>
        </div>
      </div>

      {/* Donation Ledger Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-950 tracking-tight flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#0D5B36]" />
              <span>Donation History &amp; Verification Queue</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Monitor donor names, emails, payment methods, amounts, invoices, transaction references, and verify pending manual transfers.
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Ledger</span>
          </button>
        </div>

        {!canQueryLedger ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <p>
              Full donation ledger queries contain donor PII and are restricted to the Primary Organization Admin account.
            </p>
          </div>
        ) : (
          <>
            {/* Filters */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder="Search donor, email, invoice, TrxID..."
                  className="w-full rounded-xl border border-slate-300 bg-[#FAFAF8] pl-9 pr-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-[#FFD600]"
                />
              </div>

              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as 'all' | DonationStatus)}
                className="rounded-xl border border-slate-300 bg-[#FAFAF8] px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-[#FFD600]"
              >
                <option value="all">All Statuses</option>
                <option value="pending_verification">Pending Verification</option>
                <option value="successful">Successful</option>
                <option value="failed">Failed</option>
                <option value="cancelled">Cancelled</option>
              </select>

              <select
                value={methodFilter}
                onChange={e => setMethodFilter(e.target.value as 'all' | PaymentMethodKey)}
                className="rounded-xl border border-slate-300 bg-[#FAFAF8] px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-[#FFD600]"
              >
                <option value="all">All Payment Methods</option>
                <option value="bkash">bKash</option>
                <option value="nagad">Nagad</option>
                <option value="rocket">Rocket</option>
                <option value="debit_card">Debit Card</option>
                <option value="credit_card">Credit Card</option>
                <option value="virtual_card">Virtual Card</option>
              </select>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {filteredDonations.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-[#FAFAF8] p-8 text-center text-xs text-slate-500">
                No donation submissions match your current filters yet.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredDonations.map(record => {
                  const busy = busyDonationId === record.donationId;
                  const statusBadge =
                    record.status === 'successful'
                      ? 'bg-emerald-50 text-[#0D5B36] border-emerald-200'
                      : record.status === 'pending_verification'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200';
                  const statusLabel =
                    record.status === 'successful'
                      ? 'Successful'
                      : record.status === 'pending_verification'
                        ? 'Pending Verification'
                        : record.status === 'cancelled'
                          ? 'Cancelled'
                          : 'Failed';

                  return (
                    <div
                      key={record.donationId}
                      className="rounded-2xl border border-slate-200 bg-[#FAFAF8] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-black text-sm text-slate-950">
                              {record.donorName}
                            </span>
                            <span className="text-xs text-slate-600 break-all">
                              ({record.donorEmail})
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${statusBadge}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {new Date(record.createdAtMs).toLocaleString()} •{' '}
                            {PAYMENT_METHOD_LABELS[record.paymentMethod]} ({record.channelMode}) •
                            Invoice <code className="font-mono font-bold text-slate-800">{record.invoiceNumber}</code>
                          </p>
                        </div>

                        <div className="text-right">
                          <p className="text-lg font-black text-slate-950 tabular-nums">
                            {record.currencySymbol}
                            {record.amount.toLocaleString()} {record.currencyCode}
                          </p>
                          <p className="text-[11px] font-mono text-slate-600">
                            Ref: {record.transactionReference}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-white border border-slate-200/80 rounded-xl p-3">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Sender Account (Masked)
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {record.senderAccountMasked}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Transaction ID (TrxID)
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {record.trxId || '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Recognition Preference
                          </span>
                          <span className="font-semibold text-slate-800">
                            {record.privacyMode === 'public' && record.publicDisplayName
                              ? `Public: ${record.publicDisplayName}`
                              : 'Anonymous'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                          {canManageTeam && record.status === 'pending_verification' && (
                            <>
                              <input
                                type="text"
                                maxLength={240}
                                value={reviewNotes[record.donationId] ?? record.adminNote}
                                onChange={e =>
                                  setReviewNotes(prev => ({
                                    ...prev,
                                    [record.donationId]: e.target.value,
                                  }))
                                }
                                placeholder="Verification note (optional)..."
                                className="flex-1 min-w-[160px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-[#FFD600]"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleReviewStatus(record, 'successful')}
                                className="px-3 py-1.5 rounded-lg bg-[#0D5B36] hover:bg-[#094227] text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer transition"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleReviewStatus(record, 'failed')}
                                className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-extrabold flex items-center gap-1 cursor-pointer transition"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </>
                          )}
                          {record.status !== 'pending_verification' && record.reviewedByEmail && (
                            <span className="text-[11px] text-slate-500 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Reviewed by {record.reviewedByEmail}
                              {record.adminNote ? ` — "${record.adminNote}"` : ''}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            downloadDonationReceipt({
                              donorName: record.donorName,
                              donorEmail: record.donorEmail,
                              paymentMethodLabel: PAYMENT_METHOD_LABELS[record.paymentMethod],
                              amountFormatted: `${record.currencySymbol}${record.amount.toLocaleString()} ${record.currencyCode}`,
                              invoiceNumber: record.invoiceNumber,
                              transactionReference: record.transactionReference,
                              statusLabel,
                              dateFormatted: new Date(record.createdAtMs).toLocaleString(),
                              trxId: record.trxId,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Receipt</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Server Gateway API Status & Receiving Channel Controls */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
        <div>
          <h3 className="text-base font-black text-slate-950 tracking-tight flex items-center gap-2">
            <Server className="w-4 h-4 text-[#0D5B36]" />
            <span>Payment Gateway APIs &amp; Mobile Wallet Channel Controls</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Merchant gateway API credentials live strictly in server environment variables. Below, you can configure receiving account numbers, account types, instructions, and enable/disable toggles for manual fallback transfers.
          </p>
        </div>

        {/* Gateway Server Credential Readiness */}
        {gatewayStatus && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {Object.entries(gatewayStatus.providers).map(([key, info]) => (
              <div
                key={key}
                className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-3.5 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-slate-950 uppercase">{key}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                      info.configured
                        ? 'bg-emerald-50 text-[#0D5B36] border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {info.configured ? 'Configured' : 'Awaiting Keys'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">{info.label}</p>
                {!info.configured && (
                  <p className="text-[10px] font-mono text-slate-500 break-words">
                    Env: {info.requiredEnvVars.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Mobile Wallet Receiving Accounts Configuration */}
        {canPublishContent && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {WALLET_CONFIG_META.map(meta => {
              const draft = walletDrafts[meta.key];
              const isSaving = savingWallet === meta.key;

              return (
                <div
                  key={meta.key}
                  className={`rounded-2xl border p-4 space-y-3 ${meta.accentClass}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-slate-900" />
                      <h4 className="font-black text-sm text-slate-950">{meta.label}</h4>
                    </div>
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.enabled}
                        onChange={e =>
                          setWalletDrafts(prev => ({
                            ...prev,
                            [meta.key]: { ...prev[meta.key], enabled: e.target.checked },
                          }))
                        }
                        className="accent-[#0D5B36] w-3.5 h-3.5"
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-700">
                      Receiving Account Number
                    </label>
                    <input
                      type="text"
                      value={draft.account}
                      onChange={e =>
                        setWalletDrafts(prev => ({
                          ...prev,
                          [meta.key]: { ...prev[meta.key], account: e.target.value },
                        }))
                      }
                      placeholder="e.g. 017XXXXXXXX or not_configured"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono font-semibold text-slate-950 outline-none focus:ring-2 focus:ring-[#FFD600]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-700">
                      Account Type
                    </label>
                    <select
                      value={draft.accountType}
                      onChange={e =>
                        setWalletDrafts(prev => ({
                          ...prev,
                          [meta.key]: { ...prev[meta.key], accountType: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-[#FFD600]"
                    >
                      <option value="Merchant">Merchant</option>
                      <option value="Personal">Personal</option>
                      <option value="Agent">Agent</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-700">
                      Donor Payment Instructions
                    </label>
                    <textarea
                      rows={3}
                      value={draft.instructions}
                      onChange={e =>
                        setWalletDrafts(prev => ({
                          ...prev,
                          [meta.key]: { ...prev[meta.key], instructions: e.target.value },
                        }))
                      }
                      placeholder="Enter clear payment instructions or not_configured..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-[#FFD600]"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleSaveWalletConfig(meta)}
                    className="w-full py-2 rounded-xl bg-slate-950 hover:bg-slate-900 disabled:opacity-50 text-[#FFD600] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSaving ? 'Saving...' : `Save ${meta.label} Settings`}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
