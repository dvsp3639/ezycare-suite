import { useEffect, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Download, FileText } from "lucide-react";
import { resolveLabReportBlob } from "@/lib/labReports";
import { generateLabReportPdfAsync } from "@/lib/labReportPdf";
import { loadLabReportConfig } from "@/lib/labReportConfig";
import { useHospitalProfile } from "@/modules/diagnostics/useHospitalProfile";
import { istDisplayDateTime } from "@/lib/datetime";
import { useToast } from "@/hooks/use-toast";
import { PatientDetailsBar } from "@/components/common/PatientDetailsBar";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/** Renders every page of a PDF blob as images (no external navigation). */
export const PdfBlobPreview = ({ blob }: { blob: Blob }) => {
  const [pages, setPages] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const renderedUrls: string[] = [];

    (async () => {
      setLoading(true);
      setError(null);
      setPages([]);
      try {
        const data = await blob.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data }).promise;
        const nextPages: string[] = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (cancelled) return;
          const page = await pdf.getPage(pageNumber);
          const viewport = page.getViewport({ scale: 1.45 });
          const canvas = document.createElement("canvas");
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Unable to render report preview");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, canvasContext: context, viewport } as any).promise;
          const imageBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
          if (!imageBlob) throw new Error("Unable to render report preview");
          const pageUrl = URL.createObjectURL(imageBlob);
          renderedUrls.push(pageUrl);
          nextPages.push(pageUrl);
          if (!cancelled) setPages([...nextPages]);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || "Unable to render report preview");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      renderedUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [blob]);

  if (loading && pages.length === 0) {
    return <div className="h-40 grid place-items-center text-xs text-muted-foreground">Rendering report...</div>;
  }
  if (error) {
    return <div className="p-4 text-sm text-muted-foreground">{error}. Use Download to save the report.</div>;
  }
  return (
    <div className="space-y-3 p-3">
      {pages.map((pageUrl, index) => (
        <img
          key={pageUrl}
          src={pageUrl}
          alt={`Lab report page ${index + 1}`}
          loading="lazy"
          className="mx-auto w-full max-w-[760px] rounded-sm border border-border bg-background shadow-sm"
        />
      ))}
      {loading && <p className="text-center text-xs text-muted-foreground">Rendering remaining pages...</p>}
    </div>
  );
};

export interface LabReportViewerOrder {
  id: string;
  testName: string;
  testType?: "single" | "panel";
  category?: string;
  status?: string;
  price?: number;
  paymentStatus?: string;
  paymentMode?: string | null;
  orderedBy?: string;
  priority?: string;
  orderedAt?: string | null;
  completedAt?: string | null;
  sampleCollectedAt?: string | null;
  sampleId?: string | null;
  sampleType?: string | null;
  reportId?: string | null;
  collectedBy?: string | null;
  clinicalNotes?: string | null;
  reportNotes?: string | null;
  reportFileUrl?: string | null;
  reportFileName?: string | null;
  patientName?: string;
  patientRegNo?: string;
  patientAge?: number | null;
  patientGender?: string | null;
  patientMobile?: string | null;
  patientAddress?: string | null;
  patientSource?: string | null;
  results?: { parameter: string; value: string; unit?: string; normalRange?: string; isAbnormal?: boolean }[];
}

/**
 * Opens a completed lab report inline (modal). Prefers the stored report file
 * (private storage → signed download → blob preview). If no file exists but
 * results were entered, the PDF is regenerated on the fly so the user never
 * has to leave the current page.
 */
export const LabReportViewerDialog = ({
  order,
  onClose,
}: {
  order: LabReportViewerOrder | null;
  onClose: () => void;
}) => {
  const { toast } = useToast();
  const { data: hospitalProfile } = useHospitalProfile();
  const [preview, setPreview] = useState<{ url: string; fileName: string; mimeType: string; blob: Blob } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!order) {
      setPreview(null);
      setLoading(false);
      return;
    }

    let active = true;
    let objectUrl: string | null = null;
    setPreview(null);
    setLoading(true);

    const load = async () => {
      try {
        let blob: Blob | null = null;
        let fileName = order.reportFileName || `lab-report-${order.testName}.pdf`;

        if (order.reportFileUrl) {
          blob = await resolveLabReportBlob(order.reportFileUrl);
        } else if ((order.results || []).length > 0) {
          blob = await generateLabReportPdfAsync({
            testName: order.testName,
            testType: (order as any).testType,
            category: order.category || "Blood",
            hospital: hospitalProfile,
            config: { ...loadLabReportConfig(), ...((hospitalProfile as any)?.reportConfig || {}) },
            patientName: order.patientName || "",
            patientRegNo: order.patientRegNo || "",
            patientAge: order.patientAge != null ? String(order.patientAge) : "—",
            patientGender: order.patientGender || "—",
            patientMobile: order.patientMobile || "—",
            patientAddress: order.patientAddress || "—",
            uhid: order.patientRegNo || "",
            sampleId: order.sampleId || undefined,
            sampleType: order.sampleType || undefined,
            sampleCollectedAt: order.sampleCollectedAt ? istDisplayDateTime(order.sampleCollectedAt) : undefined,
            registeredAt: order.orderedAt ? istDisplayDateTime(order.orderedAt) : undefined,
            collectedBy: order.collectedBy || undefined,
            collectionLocation: (hospitalProfile as any)?.name,
            patientSource: order.patientSource || "Day Care",
            reportId: order.reportId || order.sampleId || undefined,
            orderedBy: order.orderedBy || "",
            priority: order.priority || "Routine",
            orderedAt: order.orderedAt ? istDisplayDateTime(order.orderedAt) : "",
            completedAt: order.completedAt ? istDisplayDateTime(order.completedAt) : undefined,
            price: Number(order.price || 0),
            paymentStatus: order.paymentStatus,
            paymentMode: order.paymentMode,
            department: order.category,
            reportNotes: order.reportNotes || "",
            clinicalNotes: order.clinicalNotes || "",
            results: (order.results || []).map((r) => ({
              parameter: r.parameter,
              value: r.value || "",
              unit: r.unit || "",
              normalRange: r.normalRange || "",
              isAbnormal: !!r.isAbnormal,
            })),
          });
          fileName = `lab-report-${order.patientRegNo || order.id}.pdf`;
        }

        if (!active) return;
        if (blob) {
          objectUrl = URL.createObjectURL(blob);
          setPreview({ url: objectUrl, fileName, mimeType: blob.type || "application/pdf", blob });
        }
      } catch (err: any) {
        if (active) toast({ title: "Unable to load report", description: err.message, variant: "destructive" });
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id, order?.reportFileUrl, hospitalProfile]);

  const isPdf = preview && (preview.mimeType.includes("pdf") || preview.fileName.toLowerCase().endsWith(".pdf"));

  return (
    <Dialog open={!!order} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[95vw] w-[95vw] h-[92vh] p-0 gap-0 overflow-hidden flex flex-col">
        <DialogHeader className="px-4 py-3 border-b border-border">
          <DialogTitle className="text-sm flex flex-wrap items-center gap-2">
            <FileText className="h-4 w-4 text-primary" />
            {order?.testName} — Lab Report
            {order?.reportId && <Badge variant="outline" className="text-[10px]">{order.reportId}</Badge>}
            {order?.completedAt && (
              <span className="text-[11px] font-normal text-muted-foreground">
                Completed {istDisplayDateTime(order.completedAt)}
              </span>
            )}
            {preview && (
              <a
                href={preview.url}
                download={preview.fileName}
                className="ml-auto mr-6 inline-flex items-center gap-1.5 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-xs font-medium hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" /> Download
              </a>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-auto bg-muted/30">
          {order && (
            <div className="p-3 pb-0">
              <PatientDetailsBar
                compact
                name={order.patientName}
                regNo={order.patientRegNo}
                age={order.patientAge}
                gender={order.patientGender}
                mobile={order.patientMobile}
                doctor={order.orderedBy}
                status={order.status}
                source={order.patientSource || "Day Care"}
                extra={[{ label: "Sample ID", value: order.sampleId }, { label: "Sample Type", value: order.sampleType }]}
              />
            </div>
          )}
          {loading ? (
            <div className="h-full grid place-items-center text-sm text-muted-foreground">Loading report...</div>
          ) : preview ? (
            isPdf ? (
              <PdfBlobPreview blob={preview.blob} />
            ) : preview.mimeType.startsWith("image/") ? (
              <img src={preview.url} alt="Lab report" className="mx-auto max-h-full object-contain" />
            ) : (
              <div className="h-full grid place-items-center text-sm text-muted-foreground">
                Preview unavailable for this file type — use Download.
              </div>
            )
          ) : (
            <div className="p-6 space-y-3">
              <p className="text-sm text-muted-foreground">No report file attached.</p>
              {order?.reportNotes && <p className="text-sm whitespace-pre-wrap">{order.reportNotes}</p>}
              <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default LabReportViewerDialog;