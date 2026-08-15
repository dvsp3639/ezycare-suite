import { useMemo } from "react";
import { opdReceiptStyles, renderOpdReceiptBody, type OpdReceiptTemplate, type OpdReceiptData } from "@/lib/printTemplates";

const SAMPLE: OpdReceiptData = {
  patient: "Ramesh Kumar",
  regNo: "REG-2026-0148",
  ageGender: "42 Y / Male",
  mobile: "98765 43210",
  doctor: "Dr. A. Sharma",
  date: "15/08/2026",
  timeSlot: "10:30 AM - 11:00 AM",
  tokenNo: "12",
  opdType: "Normal OPD",
  paymentMode: "Cash",
  fee: "Rs. 500.00",
};

interface Props {
  template: OpdReceiptTemplate;
  accent?: string;
  title?: string;
  /** Scale of the rendered preview (0-1). */
  scale?: number;
  height?: number;
}

/** Live, non-interactive preview of how patient info is laid out on the OP bill. */
export function OpdTemplatePreview({ template, accent = "#0d9488", title = "OP Consultation Receipt", scale = 0.62, height = 300 }: Props) {
  const srcDoc = useMemo(() => {
    const body = renderOpdReceiptBody(template, SAMPLE);
    const width = template === "token" ? "300px" : "780px";
    return `<!doctype html><html><head><meta charset="utf-8"/><style>
      body { font-family: 'Segoe UI', Arial, sans-serif; color:#1a1a1a; margin:0; background:#fff; }
      .wrap { transform: scale(${scale}); transform-origin: top left; width: ${width}; padding: 14px 18px; }
      .hd { border-bottom: 3px solid ${accent}; padding-bottom: 8px; margin-bottom: 10px; }
      .hd .nm { font-size: 18px; font-weight: 800; color: ${accent}; margin: 0; }
      .hd .mt { font-size: 11px; color:#666; margin: 2px 0 0; }
      .ti { text-align:center; font-size:13px; font-weight:700; text-transform:uppercase; letter-spacing:1px; margin: 6px 0 12px; color:#333; }
      .ft { margin-top: 18px; padding-top: 8px; border-top: 1px dashed #bbb; text-align:center; font-size:10px; color:#777; }
      ${opdReceiptStyles(template)}
    </style></head><body><div class="wrap">
      <div class="hd"><p class="nm">Sample Hospital</p><p class="mt">Main Road, Bengaluru • Tel: 080-1234 5678</p></div>
      <div class="ti">${title}</div>
      ${body}
      <div class="ft">This is a computer-generated document.</div>
    </div></body></html>`;
  }, [template, accent, title, scale]);

  return (
    <iframe
      title={`Preview of ${template} layout`}
      srcDoc={srcDoc}
      sandbox=""
      scrolling="no"
      className="w-full rounded-md border bg-white pointer-events-none"
      style={{ height }}
    />
  );
}

export default OpdTemplatePreview;
