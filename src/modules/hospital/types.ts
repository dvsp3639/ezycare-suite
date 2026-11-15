export type Details = Record<string, unknown>;
export interface GalleryImage { id: string; path: string; category: string; caption: string; description?: string; }
export interface InsuranceEntry { id: string; name: string; tpa?: string; plans?: string; services?: string; validUntil?: string; approved: boolean; cashless: boolean; reimbursement: boolean; documentPath?: string; }
export interface Certificate { id: string; type: string; number: string; authority: string; issueDate?: string; expiryDate?: string; documentPath?: string; }
export interface Signatory { id: string; name: string; designation: string; role: string; active: boolean; authorizationDeclared: boolean; path?: string; }
export interface OpeningDay { day: string; closed: boolean; opens: string; closes: string; }
export interface ProfileDraft {
  basic: Details; branding: Details; contact: Details; compliance: Details;
  signatures: Details; gallery: GalleryImage[]; facilities: string[]; departments: string[];
  doctors: string[]; patientApp: Details; documents: Details;
}
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const FACILITIES = ['Emergency', 'ICU', 'Pharmacy', 'Laboratory', 'Radiology', 'X-ray', 'Ultrasound', 'CT', 'MRI', 'Ambulance', 'Parking', 'Wheelchair access', 'Waiting area', 'In-patient services', 'Day-care services'];
export const IMAGE_CATEGORIES = ['Exterior', 'Reception', 'Waiting area', 'Consultation room', 'Patient room', 'Operation theatre', 'Laboratory', 'Pharmacy', 'Diagnostic facilities', 'Other'];
