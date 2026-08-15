import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Loader2, FileText, Pill, FlaskConical, Activity } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { patientService } from "@/modules/patients/services";

interface Props {
  registrationNumber: string;
  currentAppointmentId?: string;
}

export function PatientHistoryPanel({ registrationNumber, currentAppointmentId }: Props) {
  const [loading, setLoading] = useState(true);
  const [visits, setVisits] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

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
            </div>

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
  );
}
