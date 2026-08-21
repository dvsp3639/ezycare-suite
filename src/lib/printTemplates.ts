import { escapeHtml } from "@/lib/escapeHtml";

/** Selectable layouts — they differ in WHERE the patient info sits on the bill. */
export const OPD_RECEIPT_TEMPLATES = [
  { id: "classic", label: "Stacked (default)", hint: "Patient info stacked full-width, top to bottom" },
  { id: "topband", label: "Top band", hint: "Patient info in a wide strip across the top" },
  { id: "left", label: "Left oriented", hint: "Patient info in the left column, visit details right" },
  { id: "sidebar", label: "Left sidebar", hint: "Tinted patient panel down the left edge" },
  { id: "rightpanel", label: "Right oriented", hint: "Visit details left, patient card on the right" },
  { id: "inline", label: "Inline header", hint: "Patient info as one condensed line under the title" },
  { id: "token", label: "Token slip (80mm)", hint: "Thermal slip with a large token number" },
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
  /** Patient-reported problem (chief complaint) — not a diagnosis. */
  problem?: string;
}

const e = escapeHtml;
const row = (k: string, v: string) => `<tr><td class="k">${e(k)}</td><td class="v">${e(v || "—")}</td></tr>`;
const pair = (k: string, v: string) =>
  `<div class="pi"><span class="k">${e(k)}</span><span class="v">${e(v || "—")}</span></div>`;

const SHARED = `
  .pi { display:flex; justify-content:space-between; gap:12px; padding:4px 0; border-bottom:1px dotted #d5d5d5; font-size:12.5px; }
  .pi .k { color:#666; text-transform:uppercase; font-size:10px; letter-spacing:.5px; }
  .pi .v { font-weight:700; text-align:right; }
  .blk h4 { margin:0 0 6px; font-size:10.5px; text-transform:uppercase; letter-spacing:1px; color:#555; }
  .cols { display:flex; gap:18px; margin-top:10px; align-items:flex-start; }
  .cols > div { flex:1; }
  .tk-badge { border:1px solid #333; border-radius:6px; padding:6px 12px; text-align:center; display:inline-block; }
  .tk-badge .lbl { font-size:9px; text-transform:uppercase; letter-spacing:1px; color:#555; }
  .tk-badge .num { font-size:24px; font-weight:800; line-height:1; }
  .pay { margin-top:14px; border:1px solid #333; padding:8px 12px; display:flex; justify-content:space-between; font-size:14px; font-weight:700; }
`;

/** Extra CSS required by the chosen template (appended after letterhead styles). */
export function opdReceiptStyles(template: OpdReceiptTemplate): string {
  const base = `
    table { width:100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
    td { border: 1px solid #ddd; padding: 7px 10px; }
    td.k { width: 38%; color:#555; font-size:12px; text-transform:uppercase; letter-spacing:.4px; }
    td.v { font-weight:600; }
  `;
  if (template === "topband") {
    return base + SHARED + `
      .band { border:1px solid #ccc; background:#f6f6f6; border-radius:6px; padding:10px 14px; display:grid;
              grid-template-columns: repeat(4, 1fr); gap:4px 18px; }
      .band .pi { border-bottom:none; flex-direction:column; gap:2px; }
      .band .pi .v { text-align:left; font-size:13px; }
    `;
  }
  if (template === "left") {
    return base + SHARED + `
      .cols > .left { flex:0 0 46%; border-right:1px solid #e0e0e0; padding-right:16px; }
    `;
  }
  if (template === "sidebar") {
    return base + SHARED + `
      .cols > .side { flex:0 0 38%; background:#f4f4f4; border:1px solid #e0e0e0; border-radius:6px; padding:10px 12px; }
      .cols > .side .pi { border-bottom:1px solid #e6e6e6; }
    `;
  }
  if (template === "rightpanel") {
    return base + SHARED + `
      .cols > .right { flex:0 0 40%; border:1px solid #ccc; border-radius:6px; padding:10px 12px; }
    `;
  }
  if (template === "inline") {
    return base + SHARED + `
      .strip { border-top:2px solid #333; border-bottom:1px solid #333; padding:7px 0; margin-bottom:6px;
               display:flex; flex-wrap:wrap; gap:4px 22px; font-size:12px; }
      .strip span b { font-weight:700; }
      .strip span { color:#555; }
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
  return base + SHARED;
}

/** Renders only the body (between letterhead header and footer). */
export function renderOpdReceiptBody(template: OpdReceiptTemplate, d: OpdReceiptData): string {
  const patientPairs = () =>
    pair("Patient", d.patient) + pair("Reg. No.", d.regNo) + pair("Age / Gender", d.ageGender) + pair("Mobile", d.mobile);
  const visitPairs = () =>
    pair("Doctor", d.doctor) + pair("Date", d.date) + pair("Time Slot", d.timeSlot) +
    pair("Token No.", d.tokenNo) + pair("OPD Type", d.opdType) +
    (d.problem ? pair("Patient Problem", d.problem) : "") + pair("Payment Mode", d.paymentMode);
  const total = () => `<div class="pay"><span>Consultation Fee</span><span>${e(d.fee)}</span></div>`;

  if (template === "topband") {
    return `<div class="band">
        ${pair("Patient", d.patient)}${pair("Reg. No.", d.regNo)}${pair("Age / Gender", d.ageGender)}${pair("Mobile", d.mobile)}
      </div>
      <div class="blk" style="margin-top:14px"><h4>Visit details</h4>${visitPairs()}</div>
      ${total()}`;
  }

  if (template === "left") {
    return `<div class="cols">
        <div class="left blk"><h4>Patient</h4>${patientPairs()}</div>
        <div class="blk"><h4>Visit details</h4>${visitPairs()}</div>
      </div>${total()}`;
  }

  if (template === "sidebar") {
    return `<div class="cols">
        <div class="side blk"><h4>Patient</h4>${patientPairs()}
          <div style="margin-top:10px" class="tk-badge"><div class="lbl">Token</div><div class="num">${e(d.tokenNo)}</div></div>
        </div>
        <div class="blk"><h4>Visit details</h4>${visitPairs()}</div>
      </div>${total()}`;
  }

  if (template === "rightpanel") {
    return `<div class="cols">
        <div class="blk"><h4>Visit details</h4>${visitPairs()}</div>
        <div class="right blk"><h4>Patient</h4>${patientPairs()}</div>
      </div>${total()}`;
  }

  if (template === "inline") {
    const chip = (k: string, v: string) => `<span>${e(k)}: <b>${e(v || "—")}</b></span>`;
    return `<div class="strip">
        ${chip("Patient", d.patient)}${chip("Reg. No.", d.regNo)}${chip("Age / Gender", d.ageGender)}${chip("Mobile", d.mobile)}
      </div>
      <div class="blk" style="margin-top:10px"><h4>Visit details</h4>${visitPairs()}</div>
      ${total()}`;
  }

  if (template === "token") {
    const lines: [string, string][] = [
      ["Patient", d.patient], ["Reg. No.", d.regNo], ["Age / Gender", d.ageGender],
      ["Doctor", d.doctor], ["Date", d.date], ["Slot", d.timeSlot],
      ["Type", d.opdType], ["Payment", d.paymentMode], ["Fee", d.fee],
    ];
    if (d.problem) lines.splice(6, 0, ["Problem", d.problem]);
    return `<div class="tk-box"><div class="lbl">Token</div><div class="num">${e(d.tokenNo)}</div></div>
      ${lines.map(([k, v]) => `<div class="tk-line"><span>${e(k)}</span><b>${e(v || "—")}</b></div>`).join("")}`;
  }

  return `<table>
    ${row("Patient", d.patient)}${row("Reg. No.", d.regNo)}${row("Age / Gender", d.ageGender)}
    ${row("Mobile", d.mobile)}${row("Doctor", d.doctor)}${row("Date", d.date)}
    ${row("Time Slot", d.timeSlot)}${row("Token No.", d.tokenNo)}${row("OPD Type", d.opdType)}
    ${d.problem ? row("Patient Problem", d.problem) : ""}
    ${row("Payment Mode", d.paymentMode)}${row("Consultation Fee", d.fee)}
  </table>`;
}
