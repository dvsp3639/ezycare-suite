import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Pill, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ipdMonitoring } from "@/modules/ipd/monitoring";
import { istDateStr, istDisplayDateTime, istTimeStr } from "@/lib/datetime";

const fields = [ ["bp", "Blood pressure"], ["pulse", "Pulse / min"], ["temperature", "Temperature °F"], ["respiratory_rate", "Respiratory rate / min"], ["spo2", "SpO₂ %"], ["weight", "Weight kg"], ["blood_glucose", "Blood glucose mg/dL"] ];
export function IpdMonitoring({ admissionId, active }: { admissionId: string; active: boolean }) {
  const { data, error, refetch } = useQuery({ queryKey: ["ipd", "monitoring", admissionId], queryFn: () => ipdMonitoring.load(admissionId), refetchInterval: 15000 });
  const [mode, setMode] = useState<"vitals" | "mar" | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [dose, setDose] = useState({ itemId: "", date: istDateStr(), time: istTimeStr().slice(0, 5), status: "Administered", reason: "" });
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const request = useRef<string>(crypto.randomUUID());
  const items = (data?.orders || []).flatMap(o => (o.prescription_order_items || []).filter(i => i.status !== "Cancelled"));
  const open = (next: "vitals" | "mar") => { request.current = crypto.randomUUID(); setValues({}); setMode(next); };
  const save = async () => {
    if (inFlight.current) return;
    if (mode === "mar" && (!dose.itemId || !dose.time || !dose.date)) { toast.error("Select a medication and scheduled date/time"); return; }
    if (mode === "vitals" && !Object.values(values).some(v => v.trim())) { toast.error("Enter at least one observation"); return; }
    inFlight.current = true; setBusy(true);
    try {
      if (mode === "vitals") await ipdMonitoring.observation(admissionId, values, request.current);
      else await ipdMonitoring.administration(admissionId, dose.itemId, new Date(`${dose.date}T${dose.time}:00+05:30`).toISOString(), dose.status, dose.reason, request.current);
      await refetch(); setMode(null); toast.success(mode === "vitals" ? "Vitals recorded" : "Medication administration recorded");
    } catch (e: any) { toast.error(e.message || "Record could not be saved"); }
    finally { inFlight.current = false; setBusy(false); }
  };
  return <section className="space-y-3 border-t border-border pt-4">
    <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold text-sm flex items-center gap-2"><Activity className="h-4 w-4" /> Vitals &amp; Medication Administration</h3>
      {active && <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => open("vitals")}><Plus className="h-4 w-4 mr-1" /> Vitals</Button><Button size="sm" variant="outline" onClick={() => open("mar")}><Pill className="h-4 w-4 mr-1" /> Record dose</Button></div>}
    </div>
    {error && <p role="alert" className="text-destructive text-sm">Monitoring records could not be loaded. <Button variant="link" onClick={() => refetch()}>Retry</Button></p>}
    {(data?.observations || []).map(v => <p key={v.id} className="text-xs text-muted-foreground">{istDisplayDateTime(v.recorded_at)} · BP {v.bp || "—"} · Pulse {v.pulse ?? "—"} · Temp {v.temperature ?? "—"} · SpO₂ {v.spo2 ?? "—"}% · RR {v.respiratory_rate ?? "—"}{v.notes ? ` · ${v.notes}` : ""}</p>)}
    {(data?.administrations || []).map(v => <div key={v.id} className="text-xs border-b border-border py-2"><span className="font-medium">{v.prescription_order_items?.medicine_name}</span> · {v.prescription_order_items?.dosage} · {v.prescription_order_items?.route} · {v.status} · {istDisplayDateTime(v.scheduled_at)}{v.reason ? ` · ${v.reason}` : ""}</div>)}
    <Dialog open={!!mode} onOpenChange={(v) => { if (!v && !busy) setMode(null); }}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle>{mode === "vitals" ? "Record IPD vitals" : "Medication administration"}</DialogTitle></DialogHeader>
      {mode === "vitals" ? <div className="grid grid-cols-2 gap-3">{fields.map(([key, label]) => <div key={key}><Label htmlFor={`ipd-${key}`}>{label}</Label><Input id={`ipd-${key}`} type={key === "bp" ? "text" : "number"} value={values[key] || ""} onChange={e => setValues({ ...values, [key]: e.target.value })} /></div>)}<div className="col-span-2"><Label htmlFor="ipd-observation-notes">Notes</Label><Input id="ipd-observation-notes" value={values.notes || ""} onChange={e => setValues({ ...values, notes: e.target.value })} /></div></div> : <div className="space-y-3">
        <Label>Doctor medication order</Label><Select value={dose.itemId} onValueChange={itemId => setDose({ ...dose, itemId })}><SelectTrigger><SelectValue placeholder="Select medication" /></SelectTrigger><SelectContent>{items.map(i => <SelectItem key={i.id} value={i.id}>{i.medicine_name} · {i.dosage} · {i.route} · {i.frequency}</SelectItem>)}</SelectContent></Select>
        <div className="grid grid-cols-2 gap-3"><div><Label>Scheduled date</Label><DateInput value={dose.date} onChange={e => setDose({ ...dose, date: e.target.value })} /></div><div><Label>Scheduled time (IST)</Label><Input type="time" value={dose.time} onChange={e => setDose({ ...dose, time: e.target.value })} /></div></div>
        <Label>Status</Label><Select value={dose.status} onValueChange={status => setDose({ ...dose, status })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["Administered", "Missed", "Delayed", "Held"].map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select>
        <Label htmlFor="dose-reason">Reason{dose.status !== "Administered" ? " *" : ""}</Label><Input id="dose-reason" value={dose.reason} onChange={e => setDose({ ...dose, reason: e.target.value })} />
      </div>}
      <Button disabled={busy} onClick={save}>{busy ? "Saving…" : "Save record"}</Button>
    </DialogContent></Dialog>
  </section>;
}