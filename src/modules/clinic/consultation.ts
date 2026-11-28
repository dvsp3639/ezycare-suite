/** Ordered consultation save: every clinical write must succeed before the status changes. */
export interface ConsultationWrites {
  saveVitals?: () => Promise<unknown>;
  saveLabOrders?: () => Promise<unknown>;
  saveFollowUp?: () => Promise<unknown>;
  syncPrescription: () => Promise<unknown>;
  saveConsultation: (complete: boolean) => Promise<unknown>;
}

export async function persistConsultationInOrder(w: ConsultationWrites, complete: boolean): Promise<void> {
  if (w.saveVitals) await w.saveVitals();
  if (w.saveLabOrders) await w.saveLabOrders();
  if (w.saveFollowUp) await w.saveFollowUp();
  await w.syncPrescription();
  // Status flips to Completed last, only after everything above is confirmed.
  await w.saveConsultation(complete);
}
