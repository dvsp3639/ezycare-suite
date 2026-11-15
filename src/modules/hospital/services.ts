import { supabase } from '@/integrations/supabase/client';
import { validateUpload, validateProfile } from './validation';
import type { ProfileDraft } from './types';
export async function saveHospitalProfile(hospitalId: string, draft: ProfileDraft, expectedUpdatedAt: string | null) {
  const errors = validateProfile(draft); if (errors.length) throw new Error(errors.join('; '));
  const { data, error } = await (supabase as any).rpc('save_hospital_setup', { _hospital_id: hospitalId, _payload: { ...draft, patient_app: draft.patientApp }, _expected_updated_at: expectedUpdatedAt });
  if (error) throw error; if (!data?.id) throw new Error('Save was not confirmed'); return data;
}
export async function publishHospitalProfile(hospitalId: string, expectedUpdatedAt: string, publish: boolean) {
  const { data, error } = await (supabase as any).rpc('publish_hospital_setup', { _hospital_id: hospitalId, _expected_updated_at: expectedUpdatedAt, _publish: publish });
  if (error) throw error; if (!data?.id || data.published !== publish) throw new Error('Publishing was not confirmed'); return data;
}
export async function uploadHospitalFile(file: File, hospitalId: string, kind: string, document = false) {
  validateUpload(file, document);
  let upload = file;
  if (!document && file.type !== 'image/png') {
    const bitmap = await createImageBitmap(file);
    try { const ratio = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height)); const canvas = documentCanvas(Math.round(bitmap.width * ratio), Math.round(bitmap.height * ratio)); const context = canvas.getContext('2d'); if (!context) throw new Error('Image optimization unavailable'); context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Image optimization failed')), 'image/jpeg', 0.9)); upload = new File([blob], 'image.jpg', { type: 'image/jpeg' }); } finally { bitmap.close(); }
  } else if (!document) { const bitmap = await createImageBitmap(file); if (bitmap.width > 10000 || bitmap.height > 10000) { bitmap.close(); throw new Error('Image dimensions exceed 10,000 pixels'); } bitmap.close(); }
  const extension = upload.type === 'application/pdf' ? 'pdf' : upload.type === 'image/png' ? 'png' : upload.type === 'image/webp' ? 'webp' : 'jpg';
  const bucket = document ? 'hospital-private' : 'hospital-assets';
  const path = `${hospitalId}/${kind}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(bucket).upload(path, upload, { upsert: false, contentType: upload.type }); if (error) throw error;
  const { data, error: previewError } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  if (previewError || !data?.signedUrl) throw previewError || new Error('Upload preview could not be confirmed');
  return { path, url: data.signedUrl };
}
function documentCanvas(width: number, height: number) { const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; return canvas; }
