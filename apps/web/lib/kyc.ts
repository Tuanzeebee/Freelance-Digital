import { api, ApiError, fetchRaw } from './api';

/** Bump together with entity.KYCConsentVersion whenever the consent text changes. */
export const KYC_CONSENT_VERSION = '2026-10-30';

export type KycDocType = 'cccd' | 'cmnd' | 'passport';
export type KycSide = 'front' | 'back' | 'selfie';
export type KycDocSide = Exclude<KycSide, 'selfie'>;

export interface KycSubmission {
  submission_id: string;
  doc_type: KycDocType;
  status: 'pending' | 'ai_passed' | 'ai_flagged' | 'approved' | 'rejected';
  reject_code?: string;
  reject_reason?: string;
  submitted_at: string;
  reviewed_at?: string;
  verified_name?: string;
  doc_expires_on?: string;
  cooldown_until?: string;
}

export interface KycReviewData {
  declared_name: string;
  declared_dob: string;
  /** Empty on submissions made before these were asked for. */
  declared_number?: string;
  declared_expiry?: string;
  declared_no_expiry?: boolean;
  read_name?: string;
  read_dob?: string;
  read_last4?: string;
}

/** A verified account this submission collides with. `flag` says how. */
export interface KycRelatedAccount {
  account_id: string;
  username?: string;
  display_name?: string;
  flag: 'doc_number_reused' | 'same_person';
}

export interface KycQueueItem extends KycSubmission {
  account_id: string;
  username?: string;
  display_name?: string;
  sides: KycSide[];
  challenge_code?: string;
  flags: string[];
  related?: KycRelatedAccount[];
  review?: KycReviewData;
  name_consistent?: boolean;
  dob_consistent?: boolean;
  needs_doc_number: boolean;
}

export type KycReview =
  | { approved: true; full_name: string; doc_expires_on?: string; doc_number?: string; old_doc_number?: string; checks_confirmed: true }
  | { approved: false; reject_code: string; reason?: string };

export interface KycChallenge {
  challenge_id: string;
  code: string;
  expires_at: string;
  handoff_url: string;
  qr_png_base64: string;
}

export interface KycChallengeState {
  code: string;
  captured: boolean;
  expires_at: string;
}

/** A passport has no back side. The selfie is taken separately. */
export const documentSides = (doc: KycDocType): KycDocSide[] => (doc === 'passport' ? ['front'] : ['front', 'back']);

const DOC_NUMBERS: Record<KycDocType, RegExp> = { cccd: /^\d{12}$/, cmnd: /^(\d{9}|\d{12})$/, passport: /^[A-Z0-9]{6,12}$/ };

export const cleanDocNumber = (number: string) => number.replace(/\s/g, '').toUpperCase();

/** The server's normalizeDocNumber, so a wrong length is reported while typing. */
export const validDocNumber = (doc: KycDocType, number: string) => DOC_NUMBERS[doc].test(cleanDocNumber(number));

/** null when the account has never submitted. */
export async function ownKyc(): Promise<KycSubmission | null> {
  try {
    return await api<KycSubmission>('/profiles/me/kyc');
  } catch (e) {
    if (e instanceof ApiError && e.code === 'KYC_NOT_FOUND') return null;
    throw e;
  }
}

export const startKycChallenge = () => api<KycChallenge>('/profiles/me/kyc/challenge', { body: { consent_version: KYC_CONSENT_VERSION } });

export const kycChallengeState = (id: string) => api<KycChallengeState>(`/profiles/me/kyc/challenge/${id}`);

const selfieForm = (selfie: Blob) => {
  const form = new FormData();
  form.set('selfie', selfie, 'selfie.jpg');
  return form;
};

export const uploadKycSelfie = (id: string, selfie: Blob) => api(`/profiles/me/kyc/challenge/${id}/selfie`, { body: selfieForm(selfie) });

// The phone link has no session: the token in the path is the credential, so a 401 must not try to refresh one.
export const kycHandoffState = (token: string) => api<KycChallengeState>(`/kyc/handoff/${encodeURIComponent(token)}`, { noRefresh: true });

export const uploadKycHandoffSelfie = (token: string, selfie: Blob) =>
  api(`/kyc/handoff/${encodeURIComponent(token)}/selfie`, { body: selfieForm(selfie), noRefresh: true });

export interface KycDeclaration {
  name: string;
  /** YYYY-MM-DD */
  dob: string;
  number: string;
  /** YYYY-MM-DD. Left out when `noExpiry` is set. */
  expiry?: string;
  noExpiry: boolean;
  /** The user says their card has no QR. The server still looks for one. */
  noQr?: boolean;
}

export async function submitKyc(doc: KycDocType, declared: KycDeclaration, challengeId: string, files: Partial<Record<KycDocSide, Blob>>): Promise<void> {
  const form = new FormData();
  form.set('doc_type', doc);
  form.set('declared_name', declared.name);
  form.set('declared_dob', declared.dob);
  form.set('declared_number', declared.number);
  if (declared.expiry) form.set('declared_expiry', declared.expiry);
  if (declared.noExpiry) form.set('declared_no_expiry', 'true');
  form.set('challenge_id', challengeId);
  if (declared.noQr) form.set('no_qr', 'true');
  for (const [side, blob] of Object.entries(files)) form.set(side, blob, `${side}.jpg`);
  await api('/profiles/me/kyc', { body: form });
}

export const kycQueue = async () => (await api<{ pending: KycQueueItem[] | null }>('/admin/kyc?limit=50')).pending ?? [];

export const reviewKyc = (id: string, review: KycReview) => api(`/admin/kyc/${id}/review`, { body: review });

/** Document images need the access token, so an <img src> cannot load them directly. */
export async function kycImage(id: string, side: KycSide): Promise<Blob> {
  return (await fetchRaw(`/admin/kyc/${id}/image?side=${side}`)).blob();
}

// The gateway accepts 4 MB per request and a phone photo alone can be larger.
const SIZES = [{ edge: 2000, quality: 0.85 }, { edge: 1600, quality: 0.75 }];
const MAX_BYTES = 1.8 * 1024 * 1024;

/** Downscales a photo so all sides fit one request; the server must still be able to read its QR. */
export async function prepareKycImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  let out: Blob | null = null;
  for (const { edge, quality } of SIZES) {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (out && out.size <= MAX_BYTES) break;
  }
  bitmap.close();
  if (!out) throw new Error('image could not be encoded');
  return out;
}
