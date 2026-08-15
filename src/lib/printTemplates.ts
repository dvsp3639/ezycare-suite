import { escapeHtml } from "@/lib/escapeHtml";

/** Selectable layouts for the OP consultation / prescription bill. */
export const OPD_RECEIPT_TEMPLATES = [
  { id: "classic", label: "Classic table", hint: "Full-width label/value table (default)" },
  { id: "compact", label: "Compact two-column", hint: "Dense card layout, saves paper" },
  { id: "token", label: "Token slip (80mm)", hint: "Thermal printer slip with large token" },
  { id: "detailed", label: "Detailed sections", hint: "Patient / appointment / payment sections" },
] as const;

export type OpdReceiptTemplate = (typeof OPD_RECEIPT_TEMPLATES)[number]["id"];

export interface OpdReceiptData {
  patient: string;
  regNo: string;
  ageGender: string;
  mobile: string;
  doctor: string;
  date: string;
  timeSlot: string;
  tokenNo: string;
  opdType: string;
  paymentMode: string;
  fee: string;
}

const e = escapeHtml;
const row = (k: string, v: string) => `<tr><td class="k">${e(k)}</td><td class="v">${e(v || "—")}</td></tr>`;

/** Extra CSS required by the chosen template (appended after letterhead styles). */
export function opdReceiptStyles(template: OpdReceiptTemplate): string {
  const base = `
    table { width:100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
    td { border: 1px solid #ddd; padding: 7px 10px; }
    td.k { width: 38%; color:#555; font-size:12px; text-transform:uppercase; letter-spacing:.4px; }
    td.v { font-weight:600; }
  `;
  if (template === "compact") {
    return base + `
      .rc-grid { display:grid; grid-template-columns: 1fr 1fr; gap:6px 18px; margin-top:6px; }
      .rc-cell { border-bottom:1px dotted #ccc; padding:5px 2px; font-size:12.5px; display:flex; justify-content:space-between; gap:10px; }
      .rc-cell span.k { color:#666; text-transform:uppercase; font-size:10.5px; letter-spacing:.4px; }
      .rc-cell span.v { font-weight:700; }
      .rc-total { margin-top:12px; padding:8px 10px; border:1px solid #999; display:flex; justify-content:space-between; font-weight:700; font-size:14px; }
    `;
  }
  if (template === "token") {
    return `
      @page { size: 80mm auto; margin: 4mm; }
      body { font-family: 'Segoe UI', Arial, sans-serif; color:#000; }
      .lh-doc { max-width: 80mm; padding: 0; margin:0 auto; }
      .lh-header-img { width:100%; }
      .lh-title { text-align:center; font-size:12px; font-weight:700; text-transform:uppercase; margin:6px 0; }
      .tk-box { text-align:center; border:2px solid #000; border-radius:6px; padding:8px; margin:8px 0; }
      .tk-box .lbl { font-size:10px; letter-spacing:2px; text-transform:uppercase; }
      .tk-box .num { font-size:40px; font-weight:800; line-height:1; }
      .tk-line { display:flex; justify-content:space-between; font-size:11.5px; padding:3px 0; border-bottom:1px dotted #bbb; }
      .tk-line b { font-weight:700; text-align:right; }
      .lh-footer { margin-top:10px; font-size:10px; text-align:center; }
    `;
  }
  if (template === "detailed") {
    return base + `
      .sec { margin-top:14px; }
      .sec h4 { margin:0 0 6px; font-size:12px; text-transform:uppercase; letter-spacing:1px; color:#444; border-left:4px solid #999; padding-left:8px; }
      .tk-badge { float:right; border:1px solid #333; border-radius:6px; padding:6px 14px; text-align:center; }
      .tk-badge .lbl { font-size:9px; text-transform:uppercase; letter-spacing:1px; color:#555; }
      .tk-badge .num { font-size:26px; font-weight:800; line-height:1; }
      .pay { margin-top:14px; border:1px solid #333; padding:8px 12px; display:flex; justify-content:space-between; font-size:14px; font-weight:700; }
    `;
  }
  return base;
}

/** Renders only the body (between letterhead header and footer). */
export function renderOpdReceiptBody(template: OpdReceiptTemplate, d: OpdReceiptData): string {
  if (template === "compact") {
    const cells: [string, string][] = [
      ["Patient", d.patient], ["Reg. No.", d.regNo],
      ["Age / Gender", d.ageGender], ["Mobile", d.mobile],
      ["Doctor", d.doctor], ["Token No.", d.tokenNo],
      ["Date", d.date], ["Time Slot", d.timeSlot],
      ["OPD Type", d.opdType], ["Payment Mode", d.paymentMode],
    ];
    return `<div class="rc-grid">${cells
      .map(([k, v]) => `<div class="rc-cell"><span class="k">${e(k)}</span><span class="v">${e(v || "—")}</span></div>`)
      .join("")}</div>
      <div class="rc-total"><span>Consultation Fee</span><span>${e(d.fee)}</span></div>`;
  }

  if (template === "token") {
    const lines: [string, string][] = [
      ["Patient", d.patient], ["Reg. No.", d.regNo], ["Age / Gender", d.ageGender],
      ["Doctor", d.doctor], ["Date", d.date], ["Slot", d.timeSlot],
      ["Type", d.opdType], ["Payment", d.paymentMode], ["Fee", d.fee],
    ];
    return `<div class="tk-box"><div class="lbl">Token</div><div class="num">${e(d.tokenNo)}</div></div>
      ${lines.map(([k, v]) => `<div class="tk-line"><span>${e(k)}</span><b>${e(v || "—")}</b></div>`).join("")}`;
  }

  if (template === "detailed") {
    return `
      <div class="tk-badge"><div class="lbl">Token</div><div class="num">${e(d.tokenNo)}</div></div>
      <div class="sec"><h4>Patient</h4><table>
        ${row("Name", d.patient)}${row("Reg. No.", d.regNo)}${row("Age / Gender", d.ageGender)}${row("Mobile", d.mobile)}
      </table></div>
      <div class="sec"><h4>Appointment</h4><table>
        ${row("Doctor", d.doctor)}${row("Date", d.date)}${row("Time Slot", d.timeSlot)}${row("OPD Type", d.opdType)}
      </table></div>
      <div class="sec"><h4>Payment</h4><table>
        ${row("Payment Mode", d.paymentMode)}
      </table></div>
      <div class="pay"><span>Total Payable</span><span>${e(d.fee)}</span></div>`;
  }

  return `<table>
    ${row("Patient", d.patient)}${row("Reg. No.", d.regNo)}${row("Age / Gender", d.ageGender)}
    ${row("Mobile", d.mobile)}${row("Doctor", d.doctor)}${row("Date", d.date)}
    ${row("Time Slot", d.timeSlot)}${row("Token No.", d.tokenNo)}${row("OPD Type", d.opdType)}
    ${row("Payment Mode", d.paymentMode)}${row("Consultation Fee", d.fee)}
  </table>`;
}
