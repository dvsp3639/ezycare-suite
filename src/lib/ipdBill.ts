import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { buildLetterhead } from "@/lib/letterhead";
import { escapeHtml } from "@/lib/escapeHtml";
import { istDisplayDateTime } from "@/lib/datetime";
import type { HospitalProfile } from "@/modules/diagnostics/useHospitalProfile";

export interface IpdBillLine {
  category: string;
  description: string;
  qty: number;
  unitPrice: number;
  total: number;
}

export interface IpdBillPaymentLine {
  mode: string;
  amount: number;
  referenceNo?: string | null;
  paidAt: string;
  kind: string;
}

export interface IpdBillDoc {
  billNo: string;
  billDate: string;
  status: string;
  patientName: string;
  registrationNumber: string;
  ipdNumber: string;
  ageGender: string;
  doctorName: string;
  department: string;
  ward: string;
  bed: string;
  admissionDateTime: string;
  dischargeDateTime: string;
  lengthOfStay: string;
  lines: IpdBillLine[];
  gross: number;
  discount: number;
  tax: number;
  net: number;
  advance: number;
  paid: number;
  balance: number;
  refund: number;
  payments: IpdBillPaymentLine[];
}

const e = escapeHtml;
const money = (n: number) => `₹${Number(n || 0).toFixed(2)}`;

const CATEGORY_ORDER = [
  "Ward / Bed Charges",
  "Doctor / Consultation Charges",
  "Nursing Charges",
  "Medicines",
  "Diagnostics / Laboratory",
  "Surgical / Procedure Charges",
  "Consumables",
  "Other Charges",
];

function groupLines(lines: IpdBillLine[]) {
  const map = new Map<string, IpdBillLine[]>();
  for (const l of lines) {
    const key = CATEGORY_ORDER.includes(l.category) ? l.category : "Other Charges";
    map.set(key, [...(map.get(key) || []), l]);
  }
  return CATEGORY_ORDER.filter((c) => map.has(c)).map((c) => ({ category: c, items: map.get(c)! }));
}

/** Printable A4 IPD final bill using the hospital's configured IPD letterhead. */
export function buildIpdBillHtml(profile: HospitalProfile | null | undefined, d: IpdBillDoc): string {
  const lh = buildLetterhead(profile as any, { title: "IPD Final Bill", module: "ipd" });
  const accent = (profile?.letterheadModules?.ipd as any)?.accentColor || profile?.accentColor || "#0d9488";

  const pair = (k: string, v: string) =>
    `<div class="pi"><span class="k">${e(k)}</span><span class="v">${e(v || "—")}</span></div>`;

  const info = `
    <div class="info">
      <div>
        ${pair("Patient", d.patientName)}
        ${pair("UHID", d.registrationNumber)}
        ${pair("IPD No.", d.ipdNumber)}
        ${pair("Age / Gender", d.ageGender)}
        ${pair("Doctor", d.doctorName)}
        ${pair("Department", d.department)}
      </div>
      <div>
        ${pair("Bill No.", d.billNo)}
        ${pair("Bill Date", d.billDate)}
        ${pair("Ward / Bed", [d.ward, d.bed].filter(Boolean).join(" / "))}
        ${pair("Admitted", d.admissionDateTime)}
        ${pair("Discharged", d.dischargeDateTime)}
        ${pair("Length of stay", d.lengthOfStay)}
      </div>
    </div>`;

  let idx = 0;
  const rows = groupLines(d.lines)
    .map(
      ({ category, items }) => `
        <tr class="cat"><td colspan="5">${e(category)}</td></tr>
        ${items
          .map(
            (i) =>
              `<tr><td>${++idx}</td><td>${e(i.description)}</td><td class="r">${i.qty}</td><td class="r">${money(i.unitPrice)}</td><td class="r">${money(i.total)}</td></tr>`,
          )
          .join("")}
        <tr class="sub"><td colspan="4" class="r">${e(category)} subtotal</td><td class="r">${money(items.reduce((s, i) => s + i.total, 0))}</td></tr>`,
    )
    .join("");

  const payRows = d.payments
    .map(
      (p) =>
        `<tr><td>${e(p.kind === "advance" ? "Advance" : "Payment")}</td><td>${e(p.mode)}</td><td>${e(p.referenceNo || "—")}</td><td>${e(p.paidAt)}</td><td class="r">${money(p.amount)}</td></tr>`,
    )
    .join("");

  return `<!doctype html><html><head><meta charset="utf-8"/><title>IPD Bill ${e(d.billNo)}</title><style>
    ${lh.styles}
    .info { display:grid; grid-template-columns:1fr 1fr; gap:4px 24px; margin-bottom:14px; font-size:12px; }
    .pi { display:flex; gap:6px; padding:2px 0; border-bottom:1px dotted #e2e2e2; }
    .pi .k { color:#666; min-width:96px; }
    .pi .v { font-weight:600; }
    table { width:100%; border-collapse:collapse; font-size:12px; }
    th { background:${accent}; color:#fff; padding:6px; text-align:left; font-size:11px; }
    td { padding:5px 6px; border-bottom:1px solid #eee; }
    td.r, th.r { text-align:right; }
    tr.cat td { background:#f4f4f4; font-weight:700; text-transform:uppercase; font-size:11px; }
    tr.sub td { font-size:11px; color:#555; }
    .sum { margin-top:14px; margin-left:auto; width:290px; font-size:12px; }
    .sum div { display:flex; justify-content:space-between; padding:3px 0; }
    .sum .tot { border-top:2px solid ${accent}; margin-top:4px; padding-top:6px; font-weight:800; font-size:14px; }
    .status { margin-top:10px; text-align:right; font-weight:800; letter-spacing:1px; color:${accent}; }
    .sign { margin-top:52px; display:flex; justify-content:space-between; font-size:11px; color:#555; }
    .sign span { border-top:1px solid #999; padding-top:4px; min-width:180px; text-align:center; }
    h4 { margin:18px 0 6px; font-size:12px; }
  </style></head><body><div class="lh-doc">
  ${lh.header}
  ${info}
  <table>
    <thead><tr><th style="width:30px">#</th><th>Description</th><th class="r" style="width:50px">Qty</th><th class="r" style="width:80px">Rate</th><th class="r" style="width:90px">Amount</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="5" style="text-align:center;color:#777">No charges recorded</td></tr>`}</tbody>
  </table>
  <div class="sum">
    <div><span>Gross Total</span><span>${money(d.gross)}</span></div>
    <div><span>Discount</span><span>- ${money(d.discount)}</span></div>
    ${d.tax ? `<div><span>Tax</span><span>${money(d.tax)}</span></div>` : ""}
    <div class="tot"><span>Net Bill</span><span>${money(d.net)}</span></div>
    <div><span>Advance Adjusted</span><span>${money(d.advance)}</span></div>
    <div><span>Total Paid</span><span>${money(d.paid)}</span></div>
    <div class="tot"><span>${d.refund > 0 ? "Refund Due" : "Balance Due"}</span><span>${money(d.refund > 0 ? d.refund : d.balance)}</span></div>
  </div>
  ${payRows ? `<h4>Payment details</h4><table><thead><tr><th>Type</th><th>Mode</th><th>Reference</th><th>Date</th><th class="r">Amount</th></tr></thead><tbody>${payRows}</tbody></table>` : ""}
  <div class="status">${e(d.status)}</div>
  <div class="sign"><span>Billing Executive</span><span>Authorized Signatory</span></div>
  ${lh.footer}
  </div></body></html>`;
}

async function toDataUrl(url?: string): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => resolve(null);
      fr.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Generates and downloads the IPD final bill as a branded A4 PDF (with watermark). */
export async function downloadIpdBillPdf(profile: HospitalProfile | null | undefined, d: IpdBillDoc): Promise<void> {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const mod: any = profile?.letterheadModules?.ipd || {};
  const accent = mod.accentColor || profile?.accentColor || "#0d9488";
  const rgb = (hex: string): [number, number, number] => {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
  };
  const [ar, ag, ab] = rgb(accent);
  const logo = await toDataUrl(profile?.logoUrl);

  // Subtle hospital watermark (never dark enough to hurt readability).
  const wmOn = (mod.watermark ?? true) && !!logo;
  if (wmOn) {
    const opacity = Math.min(0.14, Math.max(0.02, Number(mod.watermarkOpacity ?? 0.07)));
    try {
      const gs = (doc as any).GState({ opacity });
      (doc as any).saveGraphicsState();
      (doc as any).setGState(gs);
      const size = 300;
      doc.addImage(logo!, "PNG", (W - size) / 2, (H - size) / 2, size, size);
      (doc as any).restoreGraphicsState();
    } catch { /* watermark is decorative only */ }
  }


  let y = 42;
  if (logo) {
    try { doc.addImage(logo, "PNG", 40, y - 12, 46, 46); } catch { /* ignore */ }
  }
  const textX = logo ? 96 : 40;
  doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(ar, ag, ab);
  doc.text(profile?.name || "Hospital", textX, y + 6);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(90);
  const addr = [profile?.address, profile?.city, profile?.state].filter(Boolean).join(", ");
  if (addr) doc.text(addr, textX, y + 19);
  const comm = [profile?.phone ? `Tel: ${profile.phone}` : "", profile?.email || ""].filter(Boolean).join("  •  ");
  if (comm) doc.text(comm, textX, y + 30);
  y += 44;
  doc.setDrawColor(ar, ag, ab).setLineWidth(2).line(40, y, W - 40, y);
  y += 22;

  doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(40);
  doc.text("IPD FINAL BILL", W / 2, y, { align: "center" });
  y += 18;

  doc.setFontSize(9).setFont("helvetica", "normal");
  const left: [string, string][] = [
    ["Patient", d.patientName],
    ["UHID", d.registrationNumber],
    ["IPD No.", d.ipdNumber],
    ["Age / Gender", d.ageGender],
    ["Doctor", d.doctorName],
    ["Department", d.department],
  ];
  const right: [string, string][] = [
    ["Bill No.", d.billNo],
    ["Bill Date", d.billDate],
    ["Ward / Bed", [d.ward, d.bed].filter(Boolean).join(" / ")],
    ["Admitted", d.admissionDateTime],
    ["Discharged", d.dischargeDateTime],
    ["Stay", d.lengthOfStay],
  ];
  left.forEach(([k, v], i) => {
    doc.setTextColor(120).text(`${k}:`, 40, y + i * 13);
    doc.setTextColor(30).text(String(v || "—").slice(0, 40), 118, y + i * 13);
  });
  right.forEach(([k, v], i) => {
    doc.setTextColor(120).text(`${k}:`, W / 2 + 10, y + i * 13);
    doc.setTextColor(30).text(String(v || "—").slice(0, 34), W / 2 + 92, y + i * 13);
  });
  y += left.length * 13 + 12;

  const body: any[] = [];
  let n = 0;
  groupLines(d.lines).forEach(({ category, items }) => {
    body.push([{ content: category.toUpperCase(), colSpan: 5, styles: { fontStyle: "bold", fillColor: [244, 244, 244] } }]);
    items.forEach((i) => body.push([++n, i.description, i.qty, money(i.unitPrice), money(i.total)]));
    body.push([
      { content: `${category} subtotal`, colSpan: 4, styles: { halign: "right", textColor: 90, fontSize: 8 } },
      { content: money(items.reduce((s, i) => s + i.total, 0)), styles: { halign: "right", fontStyle: "bold", fontSize: 8 } },
    ]);
  });

  autoTable(doc, {
    startY: y,
    head: [["#", "Description", "Qty", "Rate", "Amount"]],
    body: body.length ? body : [[{ content: "No charges recorded", colSpan: 5, styles: { halign: "center" } }]],
    theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 3.5, textColor: 40 },
    headStyles: { fillColor: [ar, ag, ab], textColor: 255, fontSize: 8.5 },
    columnStyles: {
      0: { cellWidth: 24, halign: "right" },
      2: { cellWidth: 38, halign: "right" },
      3: { cellWidth: 66, halign: "right" },
      4: { cellWidth: 76, halign: "right" },
    },
    margin: { left: 40, right: 40 },
  });

  let cy = (doc as any).lastAutoTable.finalY + 16;
  const sum: [string, string, boolean?][] = [
    ["Gross Total", money(d.gross)],
    ["Discount", `- ${money(d.discount)}`],
    ...(d.tax ? ([["Tax", money(d.tax)]] as [string, string][]) : []),
    ["Net Bill", money(d.net), true],
    ["Advance Adjusted", money(d.advance)],
    ["Total Paid", money(d.paid)],
    [d.refund > 0 ? "Refund Due" : "Balance Due", money(d.refund > 0 ? d.refund : d.balance), true],
  ];
  sum.forEach(([k, v, bold]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(bold ? 10 : 9).setTextColor(bold ? 20 : 70);
    doc.text(k, W - 250, cy);
    doc.text(v, W - 40, cy, { align: "right" });
    cy += bold ? 16 : 13;
  });

  if (d.payments.length) {
    autoTable(doc, {
      startY: cy + 8,
      head: [["Type", "Mode", "Reference", "Date", "Amount"]],
      body: d.payments.map((p) => [
        p.kind === "advance" ? "Advance" : "Payment",
        p.mode,
        p.referenceNo || "—",
        p.paidAt,
        money(p.amount),
      ]),
      theme: "striped",
      styles: { fontSize: 8, cellPadding: 3 },
      headStyles: { fillColor: [ar, ag, ab], textColor: 255, fontSize: 8 },
      columnStyles: { 4: { halign: "right" } },
      margin: { left: 40, right: 40 },
    });
    cy = (doc as any).lastAutoTable.finalY + 14;
  }

  doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(ar, ag, ab);
  doc.text(d.status, W - 40, cy, { align: "right" });

  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(90);
  doc.text("Billing Executive", 60, H - 70);
  doc.text("Authorized Signatory", W - 150, H - 70);
  doc.setDrawColor(150).setLineWidth(0.5).line(40, H - 82, 170, H - 82).line(W - 180, H - 82, W - 40, H - 82);
  doc.setFontSize(7.5).setTextColor(130);
  doc.text(`Generated ${istDisplayDateTime(new Date())}`, W / 2, H - 40, { align: "center" });

  doc.save(`IPD-Bill-${d.billNo || d.registrationNumber}.pdf`);
}
