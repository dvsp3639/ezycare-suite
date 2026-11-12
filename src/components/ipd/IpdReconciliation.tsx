import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
export function IpdReconciliation({ onOpenAdmission }: { onOpenAdmission: (id: string) => void }) {
  const { data = [], error, refetch } = useQuery({ queryKey: ["ipd", "reconciliation"], queryFn: async () => {
    const { data, error } = await supabase.rpc("get_ipd_reconciliation");
    if (error) throw error;
    return data as any[];
  } });
  const [target, setTarget] = useState("");
  const [decision, setDecision] = useState("Investigate");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const review = async () => {
    if (busy || !target || !reason.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("review_ipd_reconciliation", { _admission_id: target, _decision: decision, _reason: reason.trim() });
      if (error) throw error;
      toast.success("Administrator review recorded; historical records remain unchanged"); setTarget(""); setReason(""); await refetch();
    } catch (e: any) { toast.error(e.message || "Review could not be saved"); }
    finally { setBusy(false); }
  };
  return <section className="border-t border-border pt-4 space-y-3"><h3 className="font-semibold">Admission integrity review ({data.length})</h3>
    {error && <p role="alert" className="text-destructive">Review could not be loaded. <Button variant="link" onClick={() => refetch()}>Retry</Button></p>}
    {data.map(r => <div key={r.admission.id} className="border-b border-border py-3 flex flex-wrap justify-between gap-2"><div><p className="text-sm font-medium">{r.admission.patient_name} · {r.admission.admission_number || `Legacy ${r.admission.id.slice(0, 8)}`}</p><p className="text-xs text-destructive">{[r.duplicate_patient && "Duplicate active patient",r.duplicate_bed && "Shared bed",r.bed_conflict && "Bed occupancy mismatch",r.missing_bill && "No bill",r.discharged_draft && "Discharged without final bill",r.outstanding > 0 && `Outstanding ₹${r.outstanding}`].filter(Boolean).join(" · ")}</p></div><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => onOpenAdmission(r.admission.id)}>History &amp; bill</Button><Button size="sm" variant="outline" onClick={() => setTarget(r.admission.id)}>Review</Button></div></div>)}
    {target && <div className="space-y-2"><Select value={decision} onValueChange={setDecision}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["Investigate","Isolate pending correction","Reviewed - no correction"].map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent></Select><Input aria-label="Reconciliation reason" placeholder="Review reason and proposed safe correction" value={reason} onChange={e => setReason(e.target.value)} /><Button disabled={busy || !reason.trim()} onClick={review}>Record authorized review</Button></div>}
  </section>;
}