import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isFirestoreOfflineError,
  OperationType,
} from '../firebase';

export type PaymentMethodKey =
  | 'bkash'
  | 'nagad'
  | 'rocket'
  | 'debit_card'
  | 'credit_card'
  | 'virtual_card';

export type DonationStatus = 'pending_verification' | 'successful' | 'failed' | 'cancelled';
export type DonationChannelMode = 'gateway' | 'manual';

export interface DonationRecord {
  donationId: string;
  invoiceNumber: string;
  transactionReference: string;
  donorName: string;
  donorEmail: string;
  paymentMethod: PaymentMethodKey;
  channelMode: DonationChannelMode;
  amount: number;
  currencyCode: string;
  currencySymbol: string;
  senderAccountMasked: string;
  trxId: string;
  status: DonationStatus;
  privacyMode: 'anonymous' | 'public';
  publicDisplayName: string;
  adminNote: string;
  reviewedBy: string;
  reviewedByEmail: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CreateDonationInput {
  invoiceNumber: string;
  transactionReference: string;
  donorName: string;
  donorEmail: string;
  paymentMethod: PaymentMethodKey;
  channelMode: DonationChannelMode;
  amount: number;
  currencyCode: string;
  currencySymbol: string;
  senderAccount: string;
  trxId: string;
  privacyMode: 'anonymous' | 'public';
  publicDisplayName: string;
}

export interface GatewayProviderInfo {
  configured: boolean;
  label: string;
  requiredEnvVars: string[];
}

export interface GatewayAvailabilityResponse {
  providers: {
    bkash: GatewayProviderInfo;
    nagad: GatewayProviderInfo;
    rocket: GatewayProviderInfo;
    card: GatewayProviderInfo;
  };
  serverTimestamp: string;
}

export interface GatewayCreateResult {
  configured: boolean;
  code?: string;
  provider: PaymentMethodKey;
  invoiceNumber: string;
  paymentId?: string;
  checkoutUrl?: string;
  message?: string;
  requiredEnvVars?: string[];
}

export interface GatewayExecuteResult {
  status: 'successful' | 'failed' | 'cancelled';
  verifiedByServer?: boolean;
  provider?: PaymentMethodKey;
  invoiceNumber?: string;
  transactionReference?: string;
  trxId?: string;
  amount?: number;
  currencyCode?: string;
  verificationToken?: string;
  donorName?: string;
  donorEmail?: string;
  payerAccountMasked?: string;
  verifiedAt?: string;
  message?: string;
  error?: string;
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethodKey, string> = {
  bkash: 'bKash',
  nagad: 'Nagad',
  rocket: 'Rocket',
  debit_card: 'Debit Card',
  credit_card: 'Credit Card',
  virtual_card: 'Virtual Card',
};

export function generateDonationInvoiceNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()
      : Math.random().toString(36).slice(2, 8).toUpperCase();
  return `RYGN-INV-${datePart}-${randPart}`;
}

export function maskAccountForLedger(raw: string): string {
  const cleaned = raw.trim();
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
  }
  return cleaned.slice(0, 36) || 'Not provided';
}

function generateDonationId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `don_${Date.now().toString(36)}_${rand}`.slice(0, 64);
}

function timestampToMs(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

function parseDonationDoc(docId: string, data: Record<string, unknown>): DonationRecord | null {
  const invoiceNumber = typeof data.invoiceNumber === 'string' ? data.invoiceNumber : '';
  const donorName = typeof data.donorName === 'string' ? data.donorName : '';
  const donorEmail = typeof data.donorEmail === 'string' ? data.donorEmail : '';
  const paymentMethod = data.paymentMethod as PaymentMethodKey;
  if (!invoiceNumber || !donorName || !donorEmail || !PAYMENT_METHOD_LABELS[paymentMethod]) {
    return null;
  }

  const statusRaw = data.status;
  const status: DonationStatus =
    statusRaw === 'successful' ||
    statusRaw === 'failed' ||
    statusRaw === 'cancelled' ||
    statusRaw === 'pending_verification'
      ? statusRaw
      : 'pending_verification';

  return {
    donationId: typeof data.donationId === 'string' ? data.donationId : docId,
    invoiceNumber,
    transactionReference:
      typeof data.transactionReference === 'string' ? data.transactionReference : invoiceNumber,
    donorName,
    donorEmail,
    paymentMethod,
    channelMode: data.channelMode === 'gateway' ? 'gateway' : 'manual',
    amount: typeof data.amount === 'number' && Number.isFinite(data.amount) ? data.amount : 0,
    currencyCode: typeof data.currencyCode === 'string' ? data.currencyCode : 'BDT',
    currencySymbol: typeof data.currencySymbol === 'string' ? data.currencySymbol : '৳',
    senderAccountMasked:
      typeof data.senderAccountMasked === 'string' ? data.senderAccountMasked : '—',
    trxId: typeof data.trxId === 'string' ? data.trxId : '',
    status,
    privacyMode: data.privacyMode === 'public' ? 'public' : 'anonymous',
    publicDisplayName: typeof data.publicDisplayName === 'string' ? data.publicDisplayName : '',
    adminNote: typeof data.adminNote === 'string' ? data.adminNote : '',
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : '',
    reviewedByEmail: typeof data.reviewedByEmail === 'string' ? data.reviewedByEmail : '',
    createdAtMs: timestampToMs(data.createdAt),
    updatedAtMs: timestampToMs(data.updatedAt),
  };
}

export async function createPendingDonation(input: CreateDonationInput): Promise<DonationRecord> {
  const donationId = generateDonationId();
  const cleanName = input.donorName.trim().slice(0, 120);
  const cleanEmail = input.donorEmail.trim().toLowerCase().slice(0, 254);
  const cleanInvoice = input.invoiceNumber.trim().slice(0, 48);
  const cleanTrxId = input.trxId.trim().toUpperCase().slice(0, 64);
  const cleanRef = input.transactionReference.trim().slice(0, 128) || cleanTrxId || cleanInvoice;
  const maskedSender = maskAccountForLedger(input.senderAccount);

  const payload = {
    donationId,
    invoiceNumber: cleanInvoice,
    transactionReference: cleanRef,
    donorName: cleanName,
    donorEmail: cleanEmail,
    paymentMethod: input.paymentMethod,
    channelMode: input.channelMode,
    amount: Number(input.amount),
    currencyCode: input.currencyCode.slice(0, 8) || 'BDT',
    currencySymbol: input.currencySymbol.slice(0, 8) || '৳',
    senderAccountMasked: maskedSender,
    trxId: cleanTrxId,
    status: 'pending_verification' as const,
    privacyMode: input.privacyMode,
    publicDisplayName:
      input.privacyMode === 'public' ? input.publicDisplayName.trim().slice(0, 80) : '',
    adminNote: '',
    reviewedBy: '',
    reviewedByEmail: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'donations', donationId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `donations/${donationId}`);
  }

  const now = Date.now();
  return {
    ...payload,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export function subscribeDonations(
  onData: (records: DonationRecord[]) => void,
  onError: (err: Error) => void,
  maxRecords = 250
): () => void {
  const donationsQuery = query(
    collection(db, 'donations'),
    orderBy('createdAt', 'desc'),
    limit(maxRecords)
  );

  return onSnapshot(
    donationsQuery,
    snapshot => {
      const items: DonationRecord[] = [];
      snapshot.forEach(docSnap => {
        const parsed = parseDonationDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (parsed) items.push(parsed);
      });
      onData(items);
    },
    error => {
      if (isFirestoreOfflineError(error)) {
        onError(new Error('Donations ledger unavailable while offline.'));
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, 'donations');
      } catch (structuredErr) {
        onError(
          structuredErr instanceof Error ? structuredErr : new Error('Failed to load donations.')
        );
      }
    }
  );
}

export async function fetchDonations(maxRecords = 250): Promise<DonationRecord[]> {
  try {
    const donationsQuery = query(
      collection(db, 'donations'),
      orderBy('createdAt', 'desc'),
      limit(maxRecords)
    );
    const snap = await getDocs(donationsQuery);
    const items: DonationRecord[] = [];
    snap.forEach(docSnap => {
      const parsed = parseDonationDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
      if (parsed) items.push(parsed);
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'donations');
  }
}

export async function reviewDonationStatus(params: {
  donationId: string;
  status: DonationStatus;
  adminNote: string;
  reviewerUid: string;
  reviewerEmail: string;
}): Promise<void> {
  const path = `donations/${params.donationId}`;
  try {
    await updateDoc(doc(db, 'donations', params.donationId), {
      status: params.status,
      adminNote: params.adminNote.trim().slice(0, 240),
      reviewedBy: params.reviewerUid,
      reviewedByEmail: params.reviewerEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchGatewayStatus(): Promise<GatewayAvailabilityResponse> {
  const res = await fetch('/api/payments/gateway-status');
  if (!res.ok) {
    throw new Error('Unable to check payment gateway configuration.');
  }
  return (await res.json()) as GatewayAvailabilityResponse;
}

export async function initiateGatewayPayment(payload: {
  provider: PaymentMethodKey;
  amount: number;
  currencyCode: string;
  donorName: string;
  donorEmail: string;
  accountNumber: string;
  invoiceNumber: string;
}): Promise<GatewayCreateResult> {
  const res = await fetch('/api/payments/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as GatewayCreateResult & { error?: string };
  if (!res.ok && res.status !== 503) {
    throw new Error(data.error || data.message || 'Unable to initiate payment checkout.');
  }
  return data;
}

export async function executeBkashCallback(params: {
  paymentID: string;
  status: string;
}): Promise<GatewayExecuteResult> {
  const res = await fetch('/api/payments/bkash/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return (await res.json()) as GatewayExecuteResult;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function downloadDonationReceipt(receipt: {
  donorName: string;
  donorEmail: string;
  paymentMethodLabel: string;
  amountFormatted: string;
  invoiceNumber: string;
  transactionReference: string;
  statusLabel: string;
  dateFormatted: string;
  trxId?: string;
}): void {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>RYGN Donation Receipt - ${escapeHtml(receipt.invoiceNumber)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f6f6f3; color: #0f172a; margin: 0; padding: 32px 16px; }
    .card { max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 30px rgba(15,23,42,0.08); }
    .hdr { background: #111315; color: #ffffff; padding: 24px 28px; display: flex; justify-content: space-between; align-items: center; }
    .brand { font-size: 18px; font-weight: 900; letter-spacing: 0.04em; color: #FFD600; }
    .sub { font-size: 12px; color: #cbd5e1; margin-top: 4px; }
    .badge { background: #0D5B36; color: #ffffff; padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; }
    .body { padding: 28px; }
    .amt-box { background: #FAFAF8; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 22px; }
    .amt-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: #64748b; font-weight: 700; }
    .amt-val { font-size: 32px; font-weight: 900; color: #0f172a; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    td { padding: 11px 0; border-bottom: 1px solid #f1f5f9; }
    td.lbl { color: #64748b; font-weight: 600; width: 42%; }
    td.val { color: #0f172a; font-weight: 700; text-align: right; word-break: break-word; }
    .ftr { background: #FAFAF8; padding: 18px 28px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <div>
        <div class="brand">RYGN DONATION</div>
        <div class="sub">Rohingya Young Generation Network</div>
      </div>
      <div class="badge">${escapeHtml(receipt.statusLabel)}</div>
    </div>
    <div class="body">
      <div class="amt-box">
        <div class="amt-label">Contribution Amount</div>
        <div class="amt-val">${escapeHtml(receipt.amountFormatted)}</div>
      </div>
      <table>
        <tr><td class="lbl">Donor Name</td><td class="val">${escapeHtml(receipt.donorName)}</td></tr>
        <tr><td class="lbl">Donor Email</td><td class="val">${escapeHtml(receipt.donorEmail)}</td></tr>
        <tr><td class="lbl">Payment Method</td><td class="val">${escapeHtml(receipt.paymentMethodLabel)}</td></tr>
        <tr><td class="lbl">Invoice Number</td><td class="val">${escapeHtml(receipt.invoiceNumber)}</td></tr>
        <tr><td class="lbl">Transaction Reference</td><td class="val">${escapeHtml(receipt.transactionReference)}</td></tr>
        ${receipt.trxId ? `<tr><td class="lbl">TrxID</td><td class="val">${escapeHtml(receipt.trxId)}</td></tr>` : ''}
        <tr><td class="lbl">Payment Date</td><td class="val">${escapeHtml(receipt.dateFormatted)}</td></tr>
        <tr><td class="lbl">Status</td><td class="val">${escapeHtml(receipt.statusLabel)}</td></tr>
      </table>
    </div>
    <div class="ftr">
      Thank you for supporting Rohingya Young Generation Network (RYGN). This receipt records your donation submission and reference metadata. Card numbers, PINs, and OTPs are never collected or stored.
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `RYGN-Receipt-${receipt.invoiceNumber}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
