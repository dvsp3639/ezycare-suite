import { useEffect, useState, useCallback, useRef } from "react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClipboardList, RefreshCw, Stethoscope, PackageCheck, AlertTriangle, Ban } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { istDisplayDateTime } from "@/lib/datetime";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { PatientDetailsBar } from "@/components/common/PatientDetailsBar";
import {
  prescriptionOrderService,
  lifecycleOf,
  LIFECYCLE_STATUSES,
  type OrderLifecycle,
  type PrescriptionOrder,
  type PrescriptionOrderSource,
} from "@/modules/pharmacy/prescriptionOrders";

interface Props {
  /** Live inventory used only to preview stock availability — nothing is deducted here. */
  stockByName: (name: string) => { id: string; stock: number } | null;
  onDispense: (order: PrescriptionOrder) => void;
  activeOrderId?: string;
  refreshToken?: number;
  /** Restricts the queue to one sale type — OPD, IPD or Day Care are never mixed. */
  sources: PrescriptionOrderSource[];
  title: string;
}

const TABS: (OrderLifecycle | "All")[] = ["Pending", "Dispensing", "Dispensed", "Cancelled", "All"];

export function PrescriptionOrderQueue({ stockByName, onDispense, activeOrderId, refreshToken, sources, title }: Props) {
  const [error,setError]=useState('');
  const [page,setPage]=useState(0);
  const sequence=useRef(0);
  const [orders, setOrders] = useState<PrescriptionOrder[]>([]);
  const [counts, setCounts] = useState<Record<OrderLifecycle | "All", number>>({
    Pending: 0, Dispensing: 0, Dispensed: 0, Cancelled: 0, All: 0,
  });
  const [tab, setTab] = useState<OrderLifecycle | "All">("Pending");
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<PrescriptionOrder | null>(null);
  const { toast } = useToast();
  // Out-of-stock cancellation is per medicine line — never the whole patient order.
  const [cancelTarget, setCancelTarget] = useState<{ orderId: string; itemId: string; name: string } | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const sourceKey = sources.join(",");

  const load = useCallback(async () => {
    const current=++sequence.current;
    setLoading(true);
    const srcs = sourceKey.split(",") as PrescriptionOrderSource[];
    const statuses =
      tab === "All"
        ? [...LIFECYCLE_STATUSES.Pending, ...LIFECYCLE_STATUSES.Dispensing, ...LIFECYCLE_STATUSES.Dispensed, ...LIFECYCLE_STATUSES.Cancelled]
        : LIFECYCLE_STATUSES[tab];
    try {
      const [list, c] = await Promise.all([
        prescriptionOrderService.list({ statuses, sources: srcs,limit:50,offset:page*50 }),
        prescriptionOrderService.counts(srcs),
      ]);
      if(current!==sequence.current) return;
      setError('');
      setOrders(list);
      setCounts(c);
    } catch(e:any) {
      if(current===sequence.current) setError(e?.message || 'Queue could not be loaded; previous records may be stale');
    } finally {
      if(current===sequence.current) setLoading(false);
    }
  }, [sourceKey, tab,page]);

  useEffect(() => { void load();const timer=window.setInterval(()=>void load(),15000);const focus=()=>void load();window.addEventListener('focus',focus);return ()=>{window.clearInterval(timer);window.removeEventListener('focus',focus);sequence.current++;}; }, [load, refreshToken]);

  // Keep the open preview in sync with the freshly loaded list.
  useEffect(() => {
    setPreview((p) => (p ? orders.find((o) => o.id === p.id) ?? null : p));
  }, [orders]);

  const confirmCancelItem = async () => {
    if (!cancelTarget) return;
    const reason = cancelReason.trim();
    if (!reason) {
      toast({ title: "Reason required", description: "Enter why this medicine is being cancelled.", variant: "destructive" });
      return;
    }
    setCancelling(true);
    try {
      const res = await prescriptionOrderService.cancelItem(cancelTarget.itemId, reason);
      toast({
        title: "Medicine cancelled",
        description:
          res.remaining_items === 0
            ? `${cancelTarget.name} cancelled — no medicines left, order marked Cancelled.`
            : `${cancelTarget.name} cancelled. Remaining medicines are unaffected.`,
      });
      setCancelTarget(null);
      setCancelReason("");
      await load();
    } catch (e: any) {
      toast({ title: "Cancellation failed", description: e.message, variant: "destructive" });
    } finally {
      setCancelling(false);
    }
  };

  const previewDispensable = preview
    ? lifecycleOf(preview.status) !== "Dispensed" &&
      lifecycleOf(preview.status) !== "Cancelled" &&
      !preview.items.every((i) => i.status === "Cancelled")
    : false;

  return (
    <div className="bg-card rounded-xl border border-border p-5 mb-6">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-primary" />
          <h2 className="font-semibold text-sm text-foreground">{title}</h2>
          <Badge variant="secondary" className="text-[10px]">{counts.Pending} pending</Badge>
        </div>
        <Button size="sm" variant="ghost" onClick={load} disabled={loading}>
          <RefreshCw className={cn("h-3.5 w-3.5 mr-1", loading && "animate-spin")} /> Refresh
        </Button>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-4">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => {setPage(0);setTab(t);}}
            className={cn(
              "text-xs rounded-full border px-3 py-1 transition-colors",
              tab === t
                ? "border-primary bg-primary/10 text-primary font-medium"
                : "border-border text-muted-foreground hover:border-muted-foreground/40",
            )}
          >
            {t} <span className="opacity-70">({counts[t] ?? 0})</span>
          </button>
        ))}
      </div>

      {error && <div role="alert" className="text-sm text-destructive border border-destructive rounded-lg p-3 mb-3">{error} · Records and counters are not confirmed.<Button variant="outline" size="sm" onClick={load} className="ml-2">Retry</Button></div>}
      {loading && orders.length===0 ? <p className="text-sm text-muted-foreground">Loading orders…</p> : !error && orders.length === 0 ? (
        <p className="text-xs text-muted-foreground py-4 text-center">
          No {tab === "All" ? "" : tab.toLowerCase() + " "}orders in this queue.
        </p>
      ) : (
        <div className="space-y-2">
          {orders.map((o) => {
            const stage = lifecycleOf(o.status);
            const dispensable = stage === "Pending" || stage === "Dispensing";
            return (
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
                  {o.source === "IPD" && (
                    <Badge variant="outline" className="ml-2 text-[10px] border-primary/40 text-primary">
                      IPD{o.wardBed ? ` · ${o.wardBed}` : ""}
                    </Badge>
                  )}
                </p>
                <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                  <span>{o.age != null ? `${o.age} yrs` : "—"} · {o.gender || "—"}</span>
                  <span>· {o.mobile || "—"}</span>
                  <span className="flex items-center gap-1">· <Stethoscope className="h-3 w-3" /> {o.doctorName || "—"}</span>
                  <span>· {o.prescribedAt ? format(new Date(o.prescribedAt), "dd/MM/yyyy HH:mm") : "—"}</span>
                  <span>· {o.items.filter((i) => i.status !== "Cancelled").length} medicine(s)</span>
                  {o.items.some((i) => i.status === "Cancelled") && (
                    <span className="text-destructive">· {o.items.filter((i) => i.status === "Cancelled").length} cancelled</span>
                  )}
                  {o.status === "Partially Dispensed" && (
                    <span className="text-amber-600">
                      · pending {o.items.reduce((s, i) => s + Math.max(i.quantity - i.quantityDispensed, 0), 0)} unit(s)
                    </span>
                  )}
                  {stage === "Dispensed" && (
                    <span className="text-success">
                      · dispensed {o.dispensedAt ? istDisplayDateTime(o.dispensedAt) : ""}
                      {o.dispensedByName ? ` by ${o.dispensedByName}` : ""}
                    </span>
                  )}
                </p>

              </div>
              <div className="flex items-center gap-2">
                <Badge variant={stage === "Pending" ? "secondary" : stage === "Cancelled" ? "destructive" : "default"} className="text-[10px]">
                  {o.status}
                </Badge>
                <Button size="sm" variant="outline" onClick={() => setPreview(o)}>View</Button>
                {dispensable && (
                  <Button size="sm" onClick={() => onDispense(o)}>
                    <PackageCheck className="h-3.5 w-3.5 mr-1" /> Dispense
                  </Button>
                )}
              </div>
            </div>
          );})}
        </div>
      )}


      <div className="flex items-center justify-end gap-3 mt-3"><Button variant="outline" size="sm" disabled={page===0 || loading} onClick={()=>setPage(p=>p-1)}>Previous</Button><span className="text-xs">Page {page+1}</span><Button variant="outline" size="sm" disabled={orders.length<50 || loading || !!error} onClick={()=>setPage(p=>p+1)}>Next</Button></div>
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
                    <TableHead>Route</TableHead>
                    <TableHead>Frequency</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Dispensed</TableHead>
                    <TableHead className="text-right">Stock</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.items.map((i) => {
                    const inv = stockByName(i.medicineName);
                    const stock = inv?.stock ?? 0;
                    const outOfStock = stock <= 0;
                    const short = !outOfStock && stock < i.quantity;
                    const cancelled = i.status === "Cancelled";
                    return (
                      <TableRow key={i.id} className={cn(cancelled && "opacity-60")}>
                        <TableCell className="text-xs font-medium">
                          <span className={cn(cancelled && "line-through")}>{i.medicineName}</span>
                          {i.instructions ? <span className="block text-[10px] text-muted-foreground">{i.instructions}</span> : null}
                          {cancelled && (
                            <span className="block text-[10px] text-destructive">
                              Cancelled — {i.cancelReason || "no reason"}
                              {i.cancelledByName ? ` · by ${i.cancelledByName}` : ""}
                              {i.cancelledAt ? ` · ${istDisplayDateTime(i.cancelledAt)}` : ""}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">{i.dosage || "—"}</TableCell>
                        <TableCell className="text-xs">{i.route || "—"}</TableCell>
                        <TableCell className="text-xs">{i.frequency || "—"}</TableCell>
                        <TableCell className="text-xs">{i.duration || "—"}</TableCell>
                        <TableCell className="text-xs text-right">{i.quantity}</TableCell>
                        <TableCell className="text-xs text-right">{i.quantityDispensed}</TableCell>
                        <TableCell className={cn("text-xs text-right", (short || outOfStock) && "text-destructive font-medium")}>
                          {outOfStock ? (
                            <Badge variant="destructive" className="text-[10px]">Out of Stock</Badge>
                          ) : (
                            <>
                              {stock}
                              {short && <AlertTriangle className="h-3 w-3 inline ml-1" />}
                            </>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {cancelled ? (
                            <Badge variant="outline" className="text-[10px] text-destructive border-destructive/40">Cancelled</Badge>
                          ) : i.quantityDispensed===0 && previewDispensable ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              onClick={() => { setCancelTarget({ orderId: preview.id, itemId: i.id, name: i.medicineName }); setCancelReason(outOfStock ? "Out of stock" : ""); }}
                            >
                              <Ban className="h-3.5 w-3.5 mr-1" />Cancel item
                            </Button>
                          ) : null}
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
            {previewDispensable && (
              <Button onClick={() => { if (preview) { onDispense(preview); setPreview(null); } }}>
                <PackageCheck className="h-3.5 w-3.5 mr-1" /> Dispense
              </Button>
            )}
          </DialogFooter>

        </DialogContent>
      </Dialog>

      <AlertDialog open={!!cancelTarget} onOpenChange={(v) => { if (!v && !cancelling) { setCancelTarget(null); setCancelReason(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel “{cancelTarget?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Only this medicine is cancelled — the rest of the patient's order stays active. No stock is deducted and
              no charge is created for it. Your name and the date &amp; time are recorded.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1">
            <label className="text-xs font-medium text-foreground">Cancellation reason *</label>
            <Textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Out of stock — advise doctor for alternative"
              rows={3}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>Keep item</AlertDialogCancel>
            <AlertDialogAction
              disabled={cancelling || !cancelReason.trim()}
              onClick={(e) => { e.preventDefault(); confirmCancelItem(); }}
            >
              Cancel item
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
