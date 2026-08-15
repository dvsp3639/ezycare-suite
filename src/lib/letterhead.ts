import type { HospitalProfile } from "@/modules/diagnostics/useHospitalProfile";
import { escapeHtml } from "@/lib/escapeHtml";

/** Document families that can carry their own letterhead overrides. */
export type LetterheadModule =
  | "opd"
  | "diagnostics"
  | "pharmacy"
  | "ipd"
  | "daycare"
  | "accounts";

export const LETTERHEAD_MODULES: { key: LetterheadModule; label: string; hint: string }[] = [
  { key: "opd", label: "OP / Prescriptions", hint: "Consultation prescriptions & OP receipts" },
  { key: "diagnostics", label: "Diagnostics", hint: "Lab & radiology reports" },
  { key: "pharmacy", label: "Pharmacy", hint: "Pharmacy bills, receipts & returns" },
  { key: "ipd", label: "IPD", hint: "Admission & discharge summaries" },
  { key: "daycare", label: "Day Care", hint: "Day care session bills" },
  { key: "accounts", label: "Accounts", hint: "Financial statements & reports" },
];

export interface LetterheadModuleConfig {
  showHeader?: boolean;
  showFooter?: boolean;
  footerNote?: string;
  accentColor?: string;
  titleOverride?: string;
  /** Storage path (hospital-assets bucket) of a module-specific letterhead image. */
  letterheadPath?: string;
  /** Resolved signed URL for the module-specific letterhead image (runtime only). */
  letterheadUrl?: string;
  /** Selected print layout template for this document family (see printTemplates.ts). */
  templateId?: string;
  /** Print the hospital logo as a faint watermark behind the document body. */
  watermark?: boolean;
  /** Watermark opacity, 0.02 – 0.5 (default 0.08). */
  watermarkOpacity?: number;
}

/**
 * Builds a branded HTML header + footer + shared print styles based on the
 * hospital profile. If the admin has uploaded a letterhead image, it is used
 * as the header (edge-to-edge). Otherwise, a textual header composed from the
 * logo, hospital name, tagline and contact details is rendered.
 *
 * Per-module overrides (configured in Hospital Profile → Branding) let admins
 * tune the header/footer independently for OP, Diagnostics, Pharmacy, IPD, etc.
 *
 * Consumed by receipts / prescriptions / discharge summaries across modules.
 */
export function buildLetterhead(
  profile: HospitalProfile | null | undefined,
  opts: { title?: string; showFooter?: boolean; module?: LetterheadModule } = {}
) {
  const e = escapeHtml;
  const mod: LetterheadModuleConfig =
    (opts.module && profile?.letterheadModules?.[opts.module]) || {};
  const accent = mod.accentColor || profile?.accentColor || "#0d9488";
  const showHeader = mod.showHeader ?? profile?.showLetterheadHeader !== false;
  const showFooter =
    opts.showFooter !== false && (mod.showFooter ?? profile?.showLetterheadFooter !== false);

  const watermarkUrl = profile?.logoUrl || "";
  const watermarkOn = (mod.watermark ?? true) && !!watermarkUrl;
  const wmOpacity = Math.min(0.5, Math.max(0.02, mod.watermarkOpacity ?? 0.08));

  const styles = `
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1a1a1a; }
    .lh-doc { max-width: 780px; margin: 0 auto; padding: 24px 32px; }
    .lh-header { border-bottom: 3px solid ${accent}; padding-bottom: 14px; margin-bottom: 20px; }
    .lh-header-img { width: 100%; display: block; }
    .lh-header-text { display:flex; align-items:center; gap:16px; }
    .lh-header-text img { height:56px; object-contain; }
    .lh-header-text .lh-name { font-size: 20px; font-weight: 800; color: ${accent}; margin:0; }
    .lh-header-text .lh-tag { font-size: 12px; color: #555; margin:2px 0; }
    .lh-header-text .lh-meta { font-size: 11px; color: #666; }
    .lh-title { text-align:center; font-size:15px; font-weight:700; text-transform:uppercase; letter-spacing:1px; margin: 8px 0 18px; color:#333; }
    .lh-footer { margin-top: 28px; padding-top: 10px; border-top: 1px dashed #bbb; text-align: center; font-size: 11px; color: #666; }
    .lh-watermark { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
      width: 60%; max-width: 420px; opacity: ${wmOpacity}; z-index: 0; pointer-events: none; }
    .lh-doc { position: relative; z-index: 1; }
    @media print { .lh-doc { padding: 12px 16px; } }
    @media print { .lh-watermark { position: fixed; -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  `;

  let header = watermarkOn
    ? `<img src="${e(watermarkUrl)}" class="lh-watermark" alt="" aria-hidden="true"/>`
    : "";
  if (showHeader) {
    const headerImg = mod.letterheadUrl || profile?.letterheadUrl;
    if (headerImg) {
      header += `<div class="lh-header"><img src="${e(headerImg)}" class="lh-header-img" alt="Letterhead"/></div>`;
    } else if (profile) {
      const contactLine = [profile.address, profile.city, profile.state].filter(Boolean).map(e).join(", ");
      const commLine = [profile.phone ? `Tel: ${e(profile.phone)}` : "", profile.email ? e(profile.email) : "", profile.website ? e(profile.website) : ""].filter(Boolean).join(" • ");
      header += `
        <div class="lh-header lh-header-text">
          ${profile.logoUrl ? `<img src="${e(profile.logoUrl)}" alt="Logo"/>` : ""}
          <div>
            <p class="lh-name">${e(profile.name || "")}</p>
            ${profile.tagline ? `<p class="lh-tag">${e(profile.tagline)}</p>` : ""}
            ${contactLine ? `<p class="lh-meta">${contactLine}</p>` : ""}
            ${commLine ? `<p class="lh-meta">${commLine}</p>` : ""}
          </div>
        </div>`;
    }
  }

  const titleText = mod.titleOverride?.trim() || opts.title;
  const title = titleText ? `<div class="lh-title">${e(titleText)}</div>` : "";

  const footerNoteRaw = (mod.footerNote?.trim() || profile?.footerNote?.trim()) || "";
  const legal = [
    profile?.licenseNumber ? `Lic: ${e(profile.licenseNumber)}` : "",
    profile?.gstin ? `GSTIN: ${e(profile.gstin)}` : "",
  ].filter(Boolean).join(" • ");
  const footer = showFooter
    ? `<div class="lh-footer">${footerNoteRaw ? `<p>${e(footerNoteRaw)}</p>` : ""}${legal ? `<p>${legal}</p>` : ""}${!footerNoteRaw && !legal ? "<p>This is a computer-generated document.</p>" : ""}</div>`
    : "";

  return { styles, header: header + title, footer };
}

/**
 * Opens a print window and waits for every image (letterhead, logo, signature)
 * to finish loading before invoking print. Calling window.print() immediately
 * after document.write() prints before remote images resolve, which is why
 * uploaded letterheads were missing from receipts.
 */
export function printHtmlDocument(html: string, opts: { title?: string; closeAfter?: boolean } = {}) {
  const pw = window.open("", "_blank");
  if (!pw) return null;
  pw.document.write(html);
  pw.document.close();

  const doPrint = () => {
    try {
      pw.focus();
      pw.print();
      if (opts.closeAfter) setTimeout(() => pw.close(), 300);
    } catch {
      /* ignore */
    }
  };

  const waitForImages = () => {
    const imgs = Array.from(pw.document.images || []);
    const pending = imgs.filter((i) => !i.complete);
    if (!pending.length) { doPrint(); return; }
    let done = 0;
    const settle = () => { if (++done >= pending.length) doPrint(); };
    pending.forEach((i) => {
      i.addEventListener("load", settle, { once: true });
      i.addEventListener("error", settle, { once: true });
    });
    // Safety net: never block printing for more than 5s.
    setTimeout(() => { if (done < pending.length) { done = pending.length; doPrint(); } }, 5000);
  };

  if (pw.document.readyState === "complete") waitForImages();
  else pw.addEventListener("load", waitForImages, { once: true });
  return pw;
}