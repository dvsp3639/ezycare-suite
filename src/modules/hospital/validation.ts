import type { ProfileDraft } from './types';
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const asObject = (value: unknown): Record<string, any> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
export function validIndianPhone(value: string) { return /^(?:\+91[ -]?|91[ -]?)?[6-9]\d{9}$/.test(value.trim().replace(/[ -]/g, '')); }
export function validDate(value: string) { return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value; }
export function validateProfile(draft: ProfileDraft, publish = false): string[] {
  const errors: string[] = [];
  const { basic, contact, branding } = draft;
  const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  if (!text(branding.displayName)) errors.push('Hospital display name is required');
  for (const key of ['phone', 'secondaryPhone', 'bookingPhone', 'receptionPhone', 'emergencyPhone', 'whatsapp', 'supportPhone']) {
    if (text(contact[key]) && !validIndianPhone(text(contact[key]))) errors.push(`${key}: enter a valid Indian mobile number`);
  }
  for (const key of ['email', 'supportEmail']) if (text(contact[key]) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(contact[key]))) errors.push(`${key}: enter a valid email`);
  if (text(contact.pincode) && !/^[1-9]\d{5}$/.test(text(contact.pincode))) errors.push('PIN code must contain six digits and not start with zero');
  if (text(contact.website)) { try { if (!['http:', 'https:'].includes(new URL(text(contact.website)).protocol)) errors.push('Website must use https:// or http://'); } catch { errors.push('Website must be a complete https:// or http:// address'); } }
  for (const [key, bound] of [['latitude', 90], ['longitude', 180]] as const) if (contact[key] !== '' && contact[key] != null && (!Number.isFinite(Number(contact[key])) || Math.abs(Number(contact[key])) > bound)) errors.push(`${key} is out of range`);
  if ((text(contact.latitude) || text(contact.longitude)) && (!text(contact.latitude) || !text(contact.longitude))) errors.push('Provide both latitude and longitude');
  for (const key of ['accentColor', 'secondaryColor']) if (text(branding[key]) && !/^#[0-9a-f]{6}$/i.test(text(branding[key]))) errors.push(`${key}: use a six-digit colour code`);
  if (text(basic.yearEstablished) && (!/^\d{4}$/.test(text(basic.yearEstablished)) || Number(basic.yearEstablished) < 1800 || Number(basic.yearEstablished) > new Date().getFullYear())) errors.push('Year established must be a valid past or current year');
  for (const day of Array.isArray(basic.openingHours) ? basic.openingHours : []) if (!day.closed && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(day.opens) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(day.closes) || day.opens >= day.closes)) errors.push(`${day.day}: closing time must follow opening time; overnight hours require review`);
  for (const date of Array.isArray(basic.holidayClosures) ? basic.holidayClosures : []) if (!validDate(date)) errors.push('Holiday closure dates must be valid calendar dates');
  for (const cert of Array.isArray(draft.compliance.certificates) ? draft.compliance.certificates : []) {
    if (!cert.type || !cert.number || !cert.authority) errors.push('Certificates need type, number and issuing authority');
    for (const key of ['issueDate', 'expiryDate']) if (cert[key] && !validDate(cert[key])) errors.push('Certificate dates must be valid calendar dates');
    if (cert.issueDate && cert.expiryDate && cert.issueDate > cert.expiryDate) errors.push('Certificate expiry must not precede issue date');
  }
  const insurers = Array.isArray(draft.patientApp.insurance) ? draft.patientApp.insurance : [];
  for (const insurer of insurers) { if (!insurer.name?.trim()) errors.push('Insurance company name is required'); if (insurer.validUntil && !validDate(insurer.validUntil)) errors.push('Insurance validity must be a valid calendar date'); }
  if (draft.gallery.length > 30) errors.push('Gallery supports at most 30 images');
  const coverId = draft.branding.coverId;
  if (coverId && !draft.gallery.some(image => image.id === coverId)) errors.push('Select a cover from the current gallery');
  if (publish) {
    for (const key of ['address', 'city', 'state', 'pincode', 'phone', 'email']) if (!text(contact[key])) errors.push(`${key} is required for publishing`);
    for (const key of ['legalName', 'hospitalType', 'operatingStatus']) if (!text(basic[key])) errors.push(`${key} is required for publishing`);
    if (basic.operatingStatus !== 'Operating') errors.push('Only operating hospitals can publish');
    if (!coverId || !draft.gallery.some(image => image.id === coverId)) errors.push('An uploaded cover image is required for publishing');
    if (!Array.isArray(basic.openingHours) || basic.openingHours.length !== 7) errors.push('Configure all seven days of hospital opening hours');
  }
  return errors;
}
export function validateUpload(file: Pick<File, 'size' | 'type'>, document = false) {
  if (![...imageTypes, ...(document ? ['application/pdf'] : [])].includes(file.type)) throw new Error(document ? 'Use PDF, JPEG, PNG or WebP' : 'Use JPEG, PNG or WebP images');
  if (!file.size || file.size > (document ? MAX_DOCUMENT_BYTES : MAX_IMAGE_BYTES)) throw new Error(document ? 'Document must be between 1 byte and 10 MB' : 'Image must be between 1 byte and 8 MB');
}
export function approvedInsurance(entries: any[], today: string) { return entries.filter(entry => entry.approved === true && !!entry.name?.trim() && (!entry.validUntil || (validDate(entry.validUntil) && entry.validUntil >= today))).map(({ documentPath, verified, ...entry }) => ({ ...entry, verificationStatus: 'Hospital supplied — not EzyOp verified' })); }
