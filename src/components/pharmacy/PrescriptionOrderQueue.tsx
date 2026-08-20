import { useEffect, useState, useCallback } from "react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClipboardList, RefreshCw, Stethoscope, PackageCheck, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { PatientDetailsBar } from "@/components/common/PatientDetailsBar";
import {
  prescriptionOrderService,
  type PrescriptionOrder,
} from "@/modules/pharmacy/prescriptionOrders";

interface Props {
  /** Live inventory used only to preview stock availability — nothing is deducted here. */
  stockByName: (name: string) => { id: string; stock: number } | null;
  onDispense: (order: PrescriptionOrder) => void;
  activeOrderId?: string;
  refreshToken?: number;
}

export function PrescriptionOrderQueue({ stockByName, onDispense, activeOrderId, refreshToken }: Props) {
  const [orders, setOrders] = useState<PrescriptionOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<PrescriptionOrder | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setOrders(await prescriptionOrderService.list(["Pending", "Dispensed"]));
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, refreshToken]);

  return (
    <div className="bg-card rounded-xl border border-border p-5 mb-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-primary" />
          <h2 className="font-semibold text-sm text-foreground">Prescription &amp; Day Care Orders</h2>
          <Badge variant="secondary" className="text-[10px]">{orders.length} pending</Badge>
        </div>
        <Button size="sm" variant="ghost" onClick={load} disabled={loading}>
          <RefreshCw className={cn("h-3.5 w-3.5 mr-1", loading && "animate-spin")} /> Refresh
        </Button>
      </div>

      {orders.length === 0 ? (
        <p className="text-xs text-muted-foreground py-4 text-center">
          No prescription orders waiting. Orders appear here as soon as a doctor saves a prescription.
        </p>
      ) : (
        <div className="space-y-2">
          {orders.map((o) => (
            <div
              key={o.id}
              className={cn(
                "border rounded-lg p-3 flex flex-wrap items-center justify-between gap-3",
                activeOrderId === o.id ? "border-primary bg-primary/5" : "border-border",
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground truncate">
                  {o.patientName} <span className="text-muted-foreground font-normal">· {o.registrationNumber}</span>
                  {o.source === "Day Care" && (
                    <Badge variant="outline" className="ml-2 text-[10px] border-info/40 text-info">Day Care</Badge>
                  )}
                </p>
                <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                  <span>{o.age != null ? `${o.age} yrs` : "—"} · {o.gender || "—"}</span>
                  <span>· {o.mobile || "—"}</span>
                  <span className="flex items-center gap-1">· <Stethoscope className="h-3 w-3" /> {o.doctorName || "—"}</span>
                  <span>· {o.prescribedAt ? format(new Date(o.prescribedAt), "dd/MM/yyyy HH:mm") : "—"}</span>
                  <span>· {o.items.length} medicine(s)</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={o.status === "Pending" ? "secondary" : "default"} className="text-[10px]">{o.status}</Badge>
                <Button size="sm" variant="outline" onClick={() => setPreview(o)}>View</Button>
                <Button size="sm" onClick={() => onDispense(o)}>
                  <PackageCheck className="h-3.5 w-3.5 mr-1" /> Dispense
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base">
              Prescription — {preview?.patientName} ({preview?.registrationNumber})
            </DialogTitle>
          </DialogHeader>
          {preview && (
            <div className="space-y-3">
              <PatientDetailsBar
                compact
                name={preview.patientName}
                regNo={preview.registrationNumber}
                age={preview.age}
                gender={preview.gender}
                mobile={preview.mobile}
                doctor={preview.doctorName}
                status={preview.status}
                extra={[
                  { label: "Prescribed", value: preview.prescribedAt ? format(new Date(preview.prescribedAt), "dd/MM/yyyy HH:mm") : "" },
                  { label: "Diagnosis", value: preview.diagnosis },
                ]}
              />
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Medicine</TableHead>
                    <TableHead>Dosage</TableHead>
                    <TableHead>Frequency</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Stock</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.items.map((i) => {
                    const inv = stockByName(i.medicineName);
                    const short = !inv || inv.stock < i.quantity;
                    return (
                      <TableRow key={i.id}>
                        <TableCell className="text-xs font-medium">
                          {i.medicineName}
                          {i.instructions ? <span className="block text-[10px] text-muted-foreground">{i.instructions}</span> : null}
                        </TableCell>
                        <TableCell className="text-xs">{i.dosage || "—"}</TableCell>
                        <TableCell className="text-xs">{i.frequency || "—"}</TableCell>
                        <TableCell className="text-xs">{i.duration || "—"}</TableCell>
                        <TableCell className="text-xs text-right">{i.quantity}</TableCell>
                        <TableCell className={cn("text-xs text-right", short && "text-destructive font-medium")}>
                          {inv ? inv.stock : "Not in stock"}
                          {short && <AlertTriangle className="h-3 w-3 inline ml-1" />}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>Close</Button>
            <Button onClick={() => { if (preview) { onDispense(preview); setPreview(null); } }}>
              <PackageCheck className="h-3.5 w-3.5 mr-1" /> Dispense
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
