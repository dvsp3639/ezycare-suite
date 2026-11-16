import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { AlertTriangle, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { istDisplayDateTime } from "@/lib/datetime";
import { useAuth } from "@/contexts/AuthContext";
import {
  useReviewStockAdjustment, useStockAdjustments, type StockAdjustment,
} from "@/modules/inventory/stockAdjustments";

const statusColor: Record<string, string> = {
  Pending: "text-warning bg-warning/10",
  Approved: "text-success bg-success/10",
  Rejected: "text-destructive bg-destructive/10",
};

export function StockAdjustmentsTab() {
  const { roles } = useAuth();
  const canReview = (a: StockAdjustment) => roles.some(r => r.hospital_id === a.hospitalId && ["hospital_admin", "super_admin"].includes(r.role));
  const isAdmin = roles.some(r => !!r.hospital_id && ["hospital_admin", "super_admin"].includes(r.role));
  const { data: adjustments = [], isLoading, isError, refetch } = useStockAdjustments();
  const review = useReviewStockAdjustment();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [reviewTarget, setReviewTarget] = useState<{ adj: StockAdjustment; approve: boolean } | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");

  const pending = adjustments.filter((a) => a.status === "Pending");

  const rows = useMemo(() => {
    const q = search.toLowerCase();
    return adjustments.filter((a) => {
      const matchQ = !q || a.itemName.toLowerCase().includes(q) || a.batchNo.toLowerCase().includes(q) || a.reason.toLowerCase().includes(q);
      const matchS = statusFilter === "all" || a.status === statusFilter;
      return matchQ && matchS;
    });
  }, [adjustments, search, statusFilter]);

  const submitReview = async () => {
    if (!reviewTarget || review.isPending) return;
    try {
      await review.mutateAsync({ id: reviewTarget.adj.id, approve: reviewTarget.approve, notes: reviewNotes });
      toast.success(reviewTarget.approve ? "Adjustment approved — stock updated" : "Adjustment rejected — stock unchanged");
      setReviewTarget(null);
      setReviewNotes("");
    } catch (e: any) {
      toast.error(e?.message || "Could not complete review");
    }
  };

  return (
    <div className="space-y-4">
      {pending.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2">
          <AlertTriangle className="h-4 w-4 text-warning" />
          <p className="text-sm">
            <b>{pending.length}</b> stock adjustment{pending.length > 1 ? "s" : ""} awaiting admin approval.
            {!isAdmin && " Only an administrator can approve or reject."}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9 h-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search item, batch, reason..." />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[160px] h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="Pending">Pending Approval</SelectItem>
            <SelectItem value="Approved">Approved</SelectItem>
            <SelectItem value="Rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date / Time</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>Batch</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Requested By</TableHead>
                <TableHead>Reviewed By</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isError ? (
                <TableRow><TableCell colSpan={9} role="alert">Could not load stock adjustments. <Button variant="outline" onClick={() => refetch()}>Retry</Button></TableCell></TableRow>
              ) : isLoading ? (
                <TableRow><TableCell colSpan={9} className="text-center py-12 text-muted-foreground">Loading...</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={9} className="text-center py-12 text-muted-foreground">No stock adjustments</TableCell></TableRow>
              ) : rows.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="text-xs text-muted-foreground">{istDisplayDateTime(a.createdAt)}</TableCell>
                  <TableCell className="text-sm font-medium">{a.itemName}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{a.batchNo || "—"}</TableCell>
                  <TableCell className={cn("text-right text-sm font-medium", a.direction === "decrease" ? "text-destructive" : "text-success")}>
                    {a.direction === "decrease" ? "−" : "+"}{a.quantity}
                  </TableCell>
                  <TableCell className="text-xs">
                    {a.reason}
                    {a.notes && <p className="text-[11px] text-muted-foreground">{a.notes}</p>}
                  </TableCell>
                  <TableCell className="text-xs">{a.requestedByName || "—"}</TableCell>
                  <TableCell className="text-xs">
                    {a.reviewedByName || "—"}
                    {a.reviewedAt && <p className="text-[11px] text-muted-foreground">{istDisplayDateTime(a.reviewedAt)}</p>}
                  </TableCell>
                  <TableCell>
                    <span className={cn("text-xs px-1.5 py-0.5 rounded font-medium", statusColor[a.status])}>{a.status}</span>
                    {a.status === "Approved" && a.stockAfter !== null && (
                      <p className="text-[11px] text-muted-foreground">{a.stockBefore} → {a.stockAfter}</p>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {a.status === "Pending" && canReview(a) ? (
                      <div className="flex items-center justify-end gap-1">
                        <Button size="sm" className="h-7 text-xs" onClick={() => { setReviewNotes(""); setReviewTarget({ adj: a, approve: true }); }}>Approve</Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs text-destructive" onClick={() => { setReviewNotes(""); setReviewTarget({ adj: a, approve: false }); }}>Reject</Button>
                      </div>
                    ) : a.status === "Pending" ? (
                      <Badge variant="outline" className="text-[10px]">Awaiting admin</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={!!reviewTarget} onOpenChange={(o) => { if (!o) setReviewTarget(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{reviewTarget?.approve ? "Approve" : "Reject"} Stock Adjustment</DialogTitle>
          </DialogHeader>
          {reviewTarget && (
            <div className="space-y-3 text-sm">
              <div className="rounded-lg border border-border p-3 space-y-1 text-xs">
                <p><b>{reviewTarget.adj.itemName}</b> · Batch {reviewTarget.adj.batchNo || "—"}</p>
                <p>Quantity: {reviewTarget.adj.direction === "decrease" ? "−" : "+"}{reviewTarget.adj.quantity}</p>
                <p>Reason: {reviewTarget.adj.reason}</p>
                <p>Requested by: {reviewTarget.adj.requestedByName || "—"} · {istDisplayDateTime(reviewTarget.adj.createdAt)}</p>
              </div>
              <p className="text-xs text-muted-foreground">
                {reviewTarget.approve
                  ? "Approving will update inventory stock immediately. This cannot be repeated."
                  : "Rejecting will not change stock."}
              </p>
              <div>
                <Label className="text-xs">Review notes (optional)</Label>
                <Textarea rows={3} value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewTarget(null)}>Cancel</Button>
            <Button
              variant={reviewTarget?.approve ? "default" : "destructive"}
              disabled={review.isPending}
              onClick={submitReview}
            >
              {review.isPending ? "Processing..." : reviewTarget?.approve ? "Approve & Update Stock" : "Reject"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
