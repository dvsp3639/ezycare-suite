import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, Download, Loader2 } from "lucide-react";
import { printHtmlDocument } from "@/lib/letterhead";
import { buildDayCareBillHtml, downloadDayCareBillPdf, type DayCareBillDoc } from "@/lib/daycareBill";
import { useHospitalProfile } from "@/modules/diagnostics/useHospitalProfile";
import { useToast } from "@/hooks/use-toast";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  doc: DayCareBillDoc | null;
}

/** Shows the final Day Care bill using the hospital's Day Care template, with print + PDF download. */
export function DayCareBillDialog({ open, onOpenChange, doc }: Props) {
  const { data: profile } = useHospitalProfile();
  const { toast } = useToast();
  const [downloading, setDownloading] = useState(false);

  const html = useMemo(() => (doc ? buildDayCareBillHtml(profile, doc) : ""), [doc, profile]);

  const handleDownload = async () => {
    if (!doc) return;
    setDownloading(true);
    try {
      await downloadDayCareBillPdf(profile, doc);
    } catch (e: any) {
      toast({ title: "Could not download PDF", description: e.message, variant: "destructive" });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-3 pr-6">
            <span>Day Care Bill</span>
            <span className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => printHtmlDocument(html, { title: "Day Care Bill" })} disabled={!doc}>
                <Printer className="h-4 w-4 mr-1" />Print
              </Button>
              <Button size="sm" onClick={handleDownload} disabled={!doc || downloading}>
                {downloading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Download className="h-4 w-4 mr-1" />}
                Download PDF
              </Button>
            </span>
          </DialogTitle>
        </DialogHeader>
        <iframe
          title="Day Care bill preview"
          srcDoc={html}
          className="w-full rounded-md border bg-white"
          style={{ height: "70vh" }}
        />
      </DialogContent>
    </Dialog>
  );
}

export default DayCareBillDialog;