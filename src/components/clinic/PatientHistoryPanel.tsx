import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Loader2, FileText, Pill, FlaskConical, Activity, Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { patientService } from "@/modules/patients/services";
import { formatHeightFtIn } from "@/lib/utils";

interface Props {
  registrationNumber: string;
  currentAppointmentId?: string;
}

export function PatientHistoryPanel({ registrationNumber, currentAppointmentId }: Props) {
  const [loading, setLoading] = useState(true);
  const [visits, setVisits] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<any | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    patientService
      .getHistory({ registrationNumber })
      .then((rows) => {
        if (!active) return;
        setVisits((rows || []).filter((r) => r.id !== currentAppointmentId));
      })
      .catch((e) => active && setError(e.message || "Could not load history"))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [registrationNumber, currentAppointmentId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-muted-foreground text-sm">
        <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Loading patient history…
      </div>
    );
  }
  if (error) return <p className="text-sm text-destructive py-6 text-center">{error}</p>;
  if (visits.length === 0)
    return <p className="text-sm text-muted-foreground py-10 text-center">No previous visits recorded for this patient.</p>;

  return (
    <>
    <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
      {visits.map((v) => {
        const vit = (v.vitals || [])[0];
        const rx = v.prescriptions || [];
        const labs = v.labOrders || v.lab_orders || [];
        return (
          <div key={v.id} className="border border-border rounded-lg p-3 bg-muted/20 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-xs">
                {v.appointmentDate ? format(new Date(v.appointmentDate), "dd/MM/yyyy") : "—"}
              </Badge>
              <span className="text-xs font-medium">{v.doctorName}</span>
              <Badge variant="outline" className="text-xs">{v.opdType}</Badge>
              <Badge variant="outline" className="text-xs">{v.status}</Badge>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-xs ml-auto"
                onClick={() => setSelected(v)}
              >
                <Eye className="h-3 w-3 mr-1" /> View
              </Button>
            </div>

            {v.chiefComplaint && (
              <p className="text-sm"><span className="text-muted-foreground text-xs">Patient problem: </span>{v.chiefComplaint}</p>
            )}
            {v.diagnosis && (
              <p className="text-sm"><span className="text-muted-foreground text-xs">Diagnosis: </span>{v.diagnosis}</p>
            )}
            {v.doctorNotes && (
              <p className="text-xs text-muted-foreground flex gap-1"><FileText className="h-3 w-3 mt-0.5 shrink-0" />{v.doctorNotes}</p>
            )}

            {vit && (
              <p className="text-xs text-muted-foreground flex items-center gap-1 flex-wrap">
                <Activity className="h-3 w-3" />
                {[vit.bp && `BP ${vit.bp}`, vit.pulse && `Pulse ${vit.pulse}`, vit.temperature && `Temp ${vit.temperature}`,
                  vit.spo2 && `SpO2 ${vit.spo2}`, vit.weight && `Wt ${vit.weight}kg`].filter(Boolean).join(" · ")}
              </p>
            )}

            {rx.length > 0 && (
              <div className="space-y-0.5">
                <p className="text-xs font-semibold flex items-center gap-1"><Pill className="h-3 w-3" /> Prescription</p>
                {rx.map((p: any, i: number) => (
                  <p key={i} className="text-xs text-muted-foreground pl-4">
                    {p.medicine} {p.dosage} – {p.frequency}{p.duration ? ` for ${p.duration}` : ""}{p.instructions ? ` (${p.instructions})` : ""}
                  </p>
                ))}
              </div>
            )}

            {labs.length > 0 && (
              <div className="space-y-0.5">
                <p className="text-xs font-semibold flex items-center gap-1"><FlaskConical className="h-3 w-3" /> Lab Orders</p>
                {labs.map((l: any, i: number) => (
                  <p key={i} className="text-xs text-muted-foreground pl-4">{l.testName || l.test_name} — {l.status}</p>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>

    <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            Visit on {selected?.appointmentDate ? format(new Date(selected.appointmentDate), "dd/MM/yyyy") : "—"}
          </DialogTitle>
        </DialogHeader>
        {selected && <VisitDetail v={selected} />}
      </DialogContent>
    </Dialog>
    </>
  );
}

function Row({ label, value }: { label: string; value?: any }) {
  return (
    <div className="flex gap-2 text-sm">
      <span className="text-muted-foreground min-w-32">{label}</span>
      <span className="font-medium">{value || "—"}</span>
    </div>
  );
}

function VisitDetail({ v }: { v: any }) {
  const vit = (v.vitals || [])[0];
  const rx = v.prescriptions || [];
  const labs = v.labOrders || v.lab_orders || [];
  return (
    <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
      <section className="space-y-1">
        <h4 className="text-sm font-semibold">Visit</h4>
        <Row label="Doctor" value={v.doctorName} />
        <Row label="OPD Type" value={v.opdType} />
        <Row label="Token" value={v.tokenNo} />
        <Row label="Time slot" value={v.timeSlot} />
        <Row label="Status" value={v.status} />
        <Row label="Consultation fee" value={v.consultationFee != null ? `₹${v.consultationFee}` : ""} />
        <Row label="Payment" value={[v.paymentMode, v.paymentStatus].filter(Boolean).join(" · ")} />
        <Row
          label="Follow-up date"
          value={v.followUpDate ? format(new Date(v.followUpDate), "dd/MM/yyyy") : ""}
        />
      </section>

      <section className="space-y-1">
        <h4 className="text-sm font-semibold flex items-center gap-1"><FileText className="h-3.5 w-3.5" /> Clinical</h4>
        <Row label="Patient problem" value={v.chiefComplaint} />
        <Row label="Diagnosis" value={v.diagnosis} />
        <Row label="Doctor notes" value={v.doctorNotes} />
      </section>

      <section className="space-y-1">
        <h4 className="text-sm font-semibold flex items-center gap-1"><Activity className="h-3.5 w-3.5" /> Vitals</h4>
        {vit ? (
          <div className="grid grid-cols-2 gap-x-4">
            <Row label="BP" value={vit.bp} />
            <Row label="Pulse" value={vit.pulse} />
            <Row label="Temperature" value={vit.temperature} />
            <Row label="SpO2" value={vit.spo2} />
            <Row label="Weight" value={vit.weight} />
            <Row label="Height" value={vit.height ? formatHeightFtIn(vit.height) : vit.height} />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No vitals recorded.</p>
        )}
      </section>

      <section className="space-y-1">
        <h4 className="text-sm font-semibold flex items-center gap-1"><Pill className="h-3.5 w-3.5" /> Medicines</h4>
        {rx.length ? (
          <table className="w-full text-xs">
            <thead className="text-muted-foreground">
              <tr className="text-left">
                <th className="py-1">Medicine</th><th>Dosage</th><th>Frequency</th><th>Duration</th><th>Instructions</th>
              </tr>
            </thead>
            <tbody>
              {rx.map((p: any, i: number) => (
                <tr key={i} className="border-t border-border">
                  <td className="py-1 font-medium">{p.medicine}</td>
                  <td>{p.dosage || "—"}</td>
                  <td>{p.frequency || "—"}</td>
                  <td>{p.duration || "—"}</td>
                  <td>{p.instructions || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">No medicines prescribed.</p>
        )}
      </section>

      <section className="space-y-1">
        <h4 className="text-sm font-semibold flex items-center gap-1"><FlaskConical className="h-3.5 w-3.5" /> Lab / Diagnostics</h4>
        {labs.length ? (
          <table className="w-full text-xs">
            <thead className="text-muted-foreground">
              <tr className="text-left"><th className="py-1">Test</th><th>Category</th><th>Status</th></tr>
            </thead>
            <tbody>
              {labs.map((l: any, i: number) => (
                <tr key={i} className="border-t border-border">
                  <td className="py-1 font-medium">{l.testName || l.test_name}</td>
                  <td>{l.category || "—"}</td>
                  <td>{l.status || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">No lab orders.</p>
        )}
      </section>
    </div>
  );
}
