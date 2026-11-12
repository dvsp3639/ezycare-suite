import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Microscope, Search, X, FileText, Check } from "lucide-react";
import { useLabTestCatalog } from "@/modules/diagnostics/hooks";
import { ipdLabService, type IpdLabOrderContext } from "@/modules/ipd/labs";
import { LabReportViewerDialog } from "@/components/diagnostics/LabReportViewerDialog";
import { istDisplayDateTime } from "@/lib/datetime";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type PickedTest = { id?: string | null; name: string; price: number; category?: string };

/**
 * IPD test-selection dialog. Mirrors the Day Care diagnostics experience:
 * one shared catalog, category + price shown, multiple tests per order,
 * optional clinical notes, then "Save & Send" into the Diagnostics module.
 */
export const IpdLabOrderDialog = ({
  open,
  onOpenChange,
  ctx,
  actorName,
  alreadyOrdered,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  ctx: IpdLabOrderContext;
  actorName?: string;
  alreadyOrdered: Set<string>;
  onSaved: () => void;
}) => {
  const qc = useQueryClient();
  const { data: catalog = [] } = useLabTestCatalog();
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<PickedTest[]>([]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const cartNames = useMemo(() => new Set(cart.map((c) => c.name.toLowerCase())), [cart]);

  const options = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (catalog as any[])
      .filter((t) => !alreadyOrdered.has((t.name || "").toLowerCase()))
      .filter((t) => !q || (t.name || "").toLowerCase().includes(q) || (t.category || "").toLowerCase().includes(q))
      .slice(0, 40)
      .map((t) => ({ id: t.id, name: t.name, price: Number(t.price) || 0, category: t.category }));
  }, [catalog, search, alreadyOrdered]);

  const toggle = (t: PickedTest) => {
    setCart((prev) =>
      prev.some((c) => c.name.toLowerCase() === t.name.toLowerCase())
        ? prev.filter((c) => c.name.toLowerCase() !== t.name.toLowerCase())
        : [...prev, t],
    );
  };

  const reset = () => { setCart([]); setSearch(""); setNotes(""); };

  const submit = async () => {
    if (cart.length === 0) return;
    setBusy(true);
    try {
      await ipdLabService.addLabTests({
        ctx,
        tests: cart,
        clinicalNotes: notes.trim(),
        orderedBy: ctx.doctorName || actorName || "IPD",
        orderSource: `IPD · ${ctx.wardName || ""}${ctx.bedNumber ? ` / Bed ${ctx.bedNumber}` : ""} · ${actorName || "Staff"}`.trim(),
      });
      qc.invalidateQueries({ queryKey: ["diagnostics"] });
      toast.success(`${cart.length} test(s) sent to Diagnostics`);
      reset();
      onOpenChange(false);
      onSaved();
    } catch (e: any) {
      toast.error(e.message || "Could not send order");
    } finally {
      setBusy(false);
    }
  };

  const total = cart.reduce((s, c) => s + (Number(c.price) || 0), 0);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Microscope className="h-4 w-4 text-primary" /> Order Diagnostic Tests
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            {ctx.patientName} • {ctx.registrationNumber}
            {ctx.wardName ? ` • ${ctx.wardName}` : ""}{ctx.bedNumber ? ` / Bed ${ctx.bedNumber}` : ""}
          </p>

          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              autoFocus
              placeholder="Search test name or category (e.g. CBC, Biochemistry)"
              className="pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="max-h-64 overflow-auto rounded-md border border-border divide-y divide-border">
            {options.length === 0 && (
              <p className="p-3 text-sm text-muted-foreground">No matching tests in the catalog.</p>
            )}
            {options.map((t) => {
              const picked = cartNames.has(t.name.toLowerCase());
              return (
                <button
                  key={t.id || t.name}
                  type="button"
                  onClick={() => toggle(t)}
                  className={cn(
                    "w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted/50",
                    picked && "bg-primary/5",
                  )}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {picked && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                    <span className="text-sm truncate">{t.name}</span>
                    {t.category && <Badge variant="outline" className="text-[10px]">{t.category}</Badge>}
                  </span>
                  <span className="text-xs text-muted-foreground shrink-0">₹{t.price.toLocaleString()}</span>
                </button>
              );
            })}
          </div>

          {cart.length > 0 && (
            <div className="rounded-md border border-border p-2 space-y-1">
              <p className="text-xs font-medium">Selected ({cart.length}) — ₹{total.toLocaleString()}</p>
              <div className="flex flex-wrap gap-1.5">
                {cart.map((c) => (
                  <Badge key={c.name} variant="secondary" className="text-[11px] gap-1">
                    {c.name}
                    <X className="h-3 w-3 cursor-pointer" onClick={() => toggle(c)} />
                  </Badge>
                ))}
              </div>
            </div>
          )}

          <div>
            <Label className="text-xs">Clinical notes (optional)</Label>
            <Textarea
              rows={2}
              placeholder="e.g. Fasting sample, suspected typhoid, check Hb level"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <p className="text-[11px] text-muted-foreground">
            Lab charges are billed and collected in Diagnostics — they are not added to the IPD bill here.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={busy || cart.length === 0}>
            {busy ? "Sending..." : `Save & Send${cart.length ? ` (${cart.length})` : ""}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/** Diagnostic history for an admission with in-place report viewing. */
export const IpdLabOrdersCard = ({
  admissionId,
  refreshToken,
}: {
  admissionId: string;
  refreshToken?: number;
}) => {
  const [reportOrder, setReportOrder] = useState<any | null>(null);
  const { data: orders = [], error, refetch } = useQuery({
    queryKey: ["ipd", "lab-orders", admissionId, refreshToken],
    queryFn: () => ipdLabService.getAdmissionLabOrders(admissionId),
    enabled: !!admissionId,
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  });

  return (
    <Card className="border border-border">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Microscope className="h-4 w-4 text-warning" /> Diagnostics / Labs ({(orders as any[]).length})
        </CardTitle>
      </CardHeader>
      <CardContent>
        {error && <p role="alert" className="text-sm text-destructive">Diagnostic orders could not be loaded. <Button variant="link" onClick={() => refetch()}>Retry</Button></p>}
        {(orders as any[]).length === 0 ? (
          <p className="text-sm text-muted-foreground">No diagnostic tests ordered for this admission.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead>Test</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Ordered</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Report</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(orders as any[]).map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="text-sm font-medium">{o.testName}</TableCell>
                  <TableCell className="text-xs">{o.category}</TableCell>
                  <TableCell className="text-xs">{o.orderedAt ? istDisplayDateTime(o.orderedAt) : "—"}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-[10px]">
                      {o.status === "Completed" ? "Report Ready" : o.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {o.status === "Completed" ? (
                      <Button size="sm" variant="ghost" onClick={() => setReportOrder({ ...o, patientSource: "IPD" })}>
                        <FileText className="h-3.5 w-3.5 mr-1" /> View Report
                      </Button>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">Awaiting</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      <LabReportViewerDialog order={reportOrder} onClose={() => setReportOrder(null)} />
    </Card>
  );
};
