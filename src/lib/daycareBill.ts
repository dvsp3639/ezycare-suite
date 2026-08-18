import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { buildLetterhead } from "@/lib/letterhead";
import { opdReceiptStyles, type OpdReceiptTemplate } from "@/lib/printTemplates";
import { escapeHtml } from "@/lib/escapeHtml";
import { istDisplayDateTime } from "@/lib/datetime";
import type { HospitalProfile } from "@/modules/diagnostics/useHospitalProfile";

export interface DayCareBillLine {
  category: string;
  description: string;
  qty: number;
  unitPrice: number;
  total: number;
}

export interface DayCareBillDoc {
  billNo: string;
  billDate: string;
  patientName: string;
  registrationNumber: string;
  ageGender: string;
  mobile: string;
  doctorName: string;
  diagnosis?: string;
  sessionDate?: string;
  admissionTime?: string;
  lines: DayCareBillLine[];
  subtotal: number;
  discount: number;
  tax: number;
  grandTotal: number;
  paymentMode: string;
  paymentStatus: string;
}

const e = escapeHtml;
const money = (n: number) => `₹${Number(n || 0).toFixed(2)}`;
const pair = (k: string, v: string) =>
  `<div class="pi"><span class="k">${e(k)}</span><span class="v">${e(v || "—")}</span></div>`;

const CATEGORY_ORDER = ["Treatment", "Medicine", "Consumable", "Investigation", "Other"];

function groupLines(lines: DayCareBillLine[]) {
  const groups = new Map<string, DayCareBillLine[]>();
  for (const l of lines) {
    const key = CATEGORY_ORDER.includes(l.category) ? l.category : "Other";
    groups.set(key, [...(groups.get(key) || []), l]);
  }
  return CATEGORY_ORDER.filter((c) => groups.has(c)).map((c) => ({ category: c, items: groups.get(c)! }));
}

/**
 * Builds the printable Day Care bill using the hospital's configured Day Care
 * letterhead (logo, watermark, accent, footer) and the selected layout template.
 */
export function buildDayCareBillHtml(profile: HospitalProfile | null | undefined, d: DayCareBillDoc): string {
  const template = ((profile?.letterheadModules?.daycare as any)?.templateId || "classic") as OpdReceiptTemplate;
  const lh = buildLetterhead(profile as any, { title: "Day Care Bill", module: "daycare" });

  const patientPairs =
    pair("Patient", d.patientName) + pair("Reg. No.", d.registrationNumber) +
    pair("Age / Gender", d.ageGender) + pair("Mobile", d.mobile);
  const visitPairs =
    pair("Bill No.", d.billNo) + pair("Bill Date", d.billDate) + pair("Doctor", d.doctorName) +
    pair("Session Date", d.sessionDate || "—") + pair("Admitted", d.admissionTime || "—") +
    (d.diagnosis ? pair("Diagnosis", d.diagnosis) : "");

  let infoBlock: string;
  if (template === "topband") {
    infoBlock = `<div class="band">${patientPairs}</div><div class="blk" style="margin-top:12px"><h4>Case details</h4>${visitPairs}</div>`;
  } else if (template === "left") {
    infoBlock = `<div class="cols"><div class="left blk"><h4>Patient</h4>${patientPairs}</div><div class="blk"><h4>Case details</h4>${visitPairs}</div></div>`;
  } else if (template === "sidebar") {
    infoBlock = `<div class="cols"><div class="side blk"><h4>Patient</h4>${patientPairs}</div><div class="blk"><h4>Case details</h4>${visitPairs}</div></div>`;
  } else if (template === "rightpanel") {
    infoBlock = `<div class="cols"><div class="blk"><h4>Case details</h4>${visitPairs}</div><div class="right blk"><h4>Patient</h4>${patientPairs}</div></div>`;
  } else if (template === "inline" || template === "token") {
    const chip = (k: string, v: string) => `<span>${e(k)}: <b>${e(v || "—")}</b></span>`;
    infoBlock = `<div class="strip">${chip("Patient", d.patientName)}${chip("Reg. No.", d.registrationNumber)}${chip("Age / Gender", d.ageGender)}${chip("Mobile", d.mobile)}</div>
      <div class="blk" style="margin-top:10px"><h4>Case details</h4>${visitPairs}</div>`;
  } else {
    infoBlock = `<div class="cols"><div class="blk"><h4>Patient</h4>${patientPairs}</div><div class="blk"><h4>Case details</h4>${visitPairs}</div></div>`;
  }

  const rows = groupLines(d.lines)
    .map(({ category, items }) => {
      const head = `<tr class="grp"><td colspan="5">${e(category)}</td></tr>`;
      const body = items
        .map(
          (i, idx) => `<tr>
            <td class="num">${idx + 1}</td>
            <td>${e(i.description)}</td>
            <td class="num">${Number(i.qty) || 0}</td>
            <td class="num">${money(i.unitPrice)}</td>
            <td class="num">${money(i.total)}</td>
          </tr>`,
        )
        .join("");
      return head + body;
    })
    .join("");

  const paidBadge = d.paymentStatus === "Paid" ? "PAID" : d.paymentStatus?.toUpperCase() || "PENDING";

  return `<html><head><meta charset="utf-8"/><title>Day Care Bill – ${e(d.patientName)}</title>
  <style>
    ${lh.styles}
    ${opdReceiptStyles(template === "token" ? "inline" : template)}
    .bill-table { width:100%; border-collapse:collapse; margin-top:14px; font-size:12.5px; }
    .bill-table th { background:#f4f4f4; border:1px solid #ddd; padding:6px 8px; font-size:11px; text-transform:uppercase; letter-spacing:.4px; text-align:left; }
    .bill-table td { border:1px solid #e2e2e2; padding:6px 8px; }
    .bill-table td.num { text-align:right; }
    .bill-table tr.grp td { background:#fafafa; font-weight:700; font-size:11px; text-transform:uppercase; letter-spacing:.6px; }
    .sum { margin-top:12px; margin-left:auto; width:280px; font-size:13px; }
    .sum div { display:flex; justify-content:space-between; padding:3px 0; }
    .sum .tot { border-top:2px solid #333; margin-top:4px; padding-top:6px; font-size:15px; font-weight:800; }
    .paybar { margin-top:14px; display:flex; justify-content:space-between; align-items:center; border:1px solid #333; padding:8px 12px; font-size:13px; }
    .paybar .st { font-weight:800; letter-spacing:1px; }
  </style></head><body><div class="lh-doc">
  ${lh.header}
  ${infoBlock}
  <table class="bill-table">
    <thead><tr><th style="width:34px">#</th><th>Description</th><th style="width:60px;text-align:right">Qty</th><th style="width:90px;text-align:right">Rate</th><th style="width:100px;text-align:right">Amount</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="5" style="text-align:center;color:#777">No billable items</td></tr>`}</tbody>
  </table>
  <div class="sum">
    <div><span>Subtotal</span><span>${money(d.subtotal)}</span></div>
    ${d.discount ? `<div><span>Discount</span><span>- ${money(d.discount)}</span></div>` : ""}
    ${d.tax ? `<div><span>GST / Tax</span><span>${money(d.tax)}</span></div>` : ""}
    <div class="tot"><span>Grand total</span><span>${money(d.grandTotal)}</span></div>
  </div>
  <div class="paybar">
    <span>Payment mode: <b>${e(d.paymentMode || "—")}</b></span>
    <span class="st">${e(paidBadge)}</span>
  </div>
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

/** Generates and downloads the Day Care bill as a PDF with the same branding. */
export async function downloadDayCareBillPdf(
  profile: HospitalProfile | null | undefined,
  d: DayCareBillDoc,
): Promise<void> {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const mod: any = profile?.letterheadModules?.daycare || {};
  const accent = mod.accentColor || profile?.accentColor || "#0d9488";
  const rgb = (hex: string): [number, number, number] => {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
  };
  const [ar, ag, ab] = rgb(accent);

  const logo = await toDataUrl(profile?.logoUrl);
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
  doc.text("DAY CARE BILL", W / 2, y, { align: "center" });
  y += 18;

  doc.setFontSize(9).setFont("helvetica", "normal").setTextColor(60);
  const left: [string, string][] = [
    ["Patient", d.patientName],
    ["Reg. No.", d.registrationNumber],
    ["Age / Gender", d.ageGender],
    ["Mobile", d.mobile || "—"],
  ];
  const right: [string, string][] = [
    ["Bill No.", d.billNo],
    ["Bill Date", d.billDate],
    ["Doctor", d.doctorName || "—"],
    ["Session Date", d.sessionDate || "—"],
  ];
  left.forEach(([k, v], i) => {
    doc.setTextColor(120).text(`${k}:`, 40, y + i * 13);
    doc.setTextColor(30).text(String(v || "—"), 120, y + i * 13);
  });
  right.forEach(([k, v], i) => {
    doc.setTextColor(120).text(`${k}:`, W / 2 + 10, y + i * 13);
    doc.setTextColor(30).text(String(v || "—"), W / 2 + 90, y + i * 13);
  });
  y += left.length * 13 + 10;

  const body: any[] = [];
  groupLines(d.lines).forEach(({ category, items }) => {
    body.push([{ content: category.toUpperCase(), colSpan: 5, styles: { fontStyle: "bold", fillColor: [245, 245, 245] } }]);
    items.forEach((i, idx) =>
      body.push([idx + 1, i.description, Number(i.qty) || 0, money(i.unitPrice), money(i.total)]),
    );
  });

  autoTable(doc, {
    startY: y,
    head: [["#", "Description", "Qty", "Rate", "Amount"]],
    body: body.length ? body : [[{ content: "No billable items", colSpan: 5, styles: { halign: "center" } }]],
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 4, textColor: 40 },
    headStyles: { fillColor: [ar, ag, ab], textColor: 255, fontSize: 8.5 },
    columnStyles: {
      0: { cellWidth: 26, halign: "right" },
      2: { cellWidth: 44, halign: "right" },
      3: { cellWidth: 70, halign: "right" },
      4: { cellWidth: 80, halign: "right" },
    },
    margin: { left: 40, right: 40 },
  });

  let ty = (doc as any).lastAutoTable.finalY + 18;
  const sumRow = (k: string, v: string, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(bold ? 11 : 9.5).setTextColor(bold ? 20 : 70);
    doc.text(k, W - 220, ty);
    doc.text(v, W - 40, ty, { align: "right" });
    ty += bold ? 18 : 14;
  };
  sumRow("Subtotal", money(d.subtotal));
  if (d.discount) sumRow("Discount", `- ${money(d.discount)}`);
  if (d.tax) sumRow("GST / Tax", money(d.tax));
  doc.setDrawColor(60).setLineWidth(1).line(W - 220, ty - 8, W - 40, ty - 8);
  sumRow("Grand Total", money(d.grandTotal), true);

  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(60);
  doc.text(`Payment mode: ${d.paymentMode || "—"}`, 40, ty);
  doc.setFont("helvetica", "bold").setTextColor(ar, ag, ab);
  doc.text((d.paymentStatus || "Pending").toUpperCase(), W - 40, ty, { align: "right" });

  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(130);
  const footerNote = mod.footerNote || profile?.footerNote || "This is a computer-generated document.";
  doc.text(footerNote, W / 2, doc.internal.pageSize.getHeight() - 30, { align: "center" });
  doc.text(`Generated ${istDisplayDateTime(new Date())}`, W / 2, doc.internal.pageSize.getHeight() - 18, { align: "center" });

  doc.save(`DayCare-Bill-${d.registrationNumber || d.billNo}.pdf`);
}