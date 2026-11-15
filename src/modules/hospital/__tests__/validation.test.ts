import { describe, it, expect } from 'vitest';
import { approvedInsurance, validDate, validIndianPhone, validateProfile, validateUpload, MAX_IMAGE_BYTES } from '../validation';
import type { ProfileDraft } from '../types';
const draft = (): ProfileDraft => ({ basic: {}, contact: {}, branding: { displayName: 'Synthetic Hospital' }, compliance: {}, signatures: {}, gallery: [], facilities: [], departments: [], doctors: [], patientApp: {}, documents: {} });
describe('Hospital profile rules', () => {
 it('requires display name', () => { const d = draft(); d.branding.displayName = ''; expect(validateProfile(d)).toContain('Hospital display name is required'); });
 it('validates Indian mobile numbers', () => { expect(validIndianPhone('+91 9876543210')).toBe(true); expect(validIndianPhone('1234567890')).toBe(false); expect(validIndianPhone('987654321')).toBe(false); });
 it('rejects invalid Indian PIN codes', () => { const d = draft(); d.contact.pincode = '012345'; expect(validateProfile(d)).toContain('PIN code must contain six digits and not start with zero'); });
 it('rejects invalid emails', () => { const d = draft(); d.contact.supportEmail = 'invalid'; expect(validateProfile(d)).toContain('supportEmail: enter a valid email'); });
 it('rejects executable website URLs', () => { const d = draft(); d.contact.website = 'javascript:alert(1)'; expect(validateProfile(d)).toContain('Website must use https:// or http://'); });
 it('bounds map coordinates', () => { const d = draft(); d.contact.latitude = '91'; expect(validateProfile(d)).toContain('latitude is out of range'); });
 it('requires complete public contact and cover', () => { expect(validateProfile(draft(), true)).toContain('An uploaded cover image is required for publishing'); expect(validateProfile(draft(), true)).toContain('address is required for publishing'); });
 it('cannot use a removed image as cover', () => { const d = draft(); d.branding.coverId = 'missing'; expect(validateProfile(d)).toContain('Select a cover from the current gallery'); });
 it('does not interpret overnight hours as daytime availability', () => { const d = draft(); d.basic.openingHours = [{ day: 'Monday', opens: '20:00', closes: '08:00', closed: false }]; expect(validateProfile(d)).toContain('Monday: closing time must follow opening time; overnight hours require review'); });
 it('rejects impossible certificate dates', () => { expect(validDate('2026-02-30')).toBe(false); expect(validDate('2024-02-29')).toBe(true); });
 it('does not publish unapproved or expired insurers or private evidence', () => { expect(approvedInsurance([{name:'A',approved:false},{name:'B',approved:true,validUntil:'2025-01-01'},{name:'C',approved:true,documentPath:'private',verified:true}], '2026-11-15')).toEqual([{name:'C',approved:true,verificationStatus:'Hospital supplied — not EzyOp verified'}]); });
 it('validates image type and 8 MB limit', () => { expect(() => validateUpload({type:'image/svg+xml',size:50})).toThrow(); expect(() => validateUpload({type:'image/jpeg',size:MAX_IMAGE_BYTES+1})).toThrow(); expect(() => validateUpload({type:'image/png',size:MAX_IMAGE_BYTES})).not.toThrow(); });
 it('keeps private documents to PDF or safe raster and 10 MB', () => { expect(() => validateUpload({type:'application/pdf',size:10*1024*1024}, true)).not.toThrow(); expect(() => validateUpload({type:'application/pdf',size:10*1024*1024+1}, true)).toThrow(); });
});
