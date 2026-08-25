import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import {
  externalPractitionerService, externalLabel, type ExternalPractitioner,
} from "@/modules/ipd/externalPractitioners";

interface DoctorOption { id: string; name: string; specialization?: string }

const ADD_NEW = "__add_external__";

/**
 * Anaesthetist picker: hospital doctors + reusable external/visiting practitioner directory.
 * The selected value is the stored display name, so existing/historic cases keep working.
 */
export function AnaesthetistSelect({
  value, onChange, doctors, label = "Anaesthetist", placeholder = "Search / select doctor",
}: {
  value: string;
  onChange: (name: string) => void;
  doctors: DoctorOption[];
  label?: string;
  placeholder?: string;
}) {
  const [externals, setExternals] = useState<ExternalPractitioner[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({ fullName: "", qualification: "", registrationNo: "", mobile: "", organization: "", notes: "" });

  const load = async () => {
    try { setExternals(await externalPractitionerService.list()); } catch { /* directory optional */ }
  };
  useEffect(() => { load(); }, []);

  const known = new Set<string>([...doctors.map((d) => d.name), ...externals.map(externalLabel)]);
  const isLegacy = !!value && !known.has(value);

  const openAdd = () => {
    setF({ fullName: "", qualification: "", registrationNo: "", mobile: "", organization: "", notes: "" });
    setAddOpen(true);
  };

  const saveExternal = async () => {
    if (!f.fullName.trim()) return toast.error("Full name is required");
    setSaving(true);
    try {
      const rec = await externalPractitionerService.create(f);
      await load();
      onChange(externalLabel(rec));
      toast.success("External anaesthetist selected");
      setAddOpen(false);
    } catch (e: any) {
      toast.error(e.message || "Failed to save external anaesthetist");
    } finally { setSaving(false); }
  };

  return (
    <div>
      <Label>{label}</Label>
      <Select
        value={value || "none"}
        onValueChange={(v) => {
          if (v === ADD_NEW) { openAdd(); return; }
          onChange(v === "none" ? "" : v);
        }}
      >
        <SelectTrigger><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent>
          <SelectItem value="none">None</SelectItem>
          {isLegacy && (
            <SelectGroup>
              <SelectLabel>Recorded on this case</SelectLabel>
              <SelectItem value={value}>{value}</SelectItem>
            </SelectGroup>
          )}
          {doctors.length > 0 && (
            <SelectGroup>
              <SelectLabel>Hospital Doctors</SelectLabel>
              {doctors.map((d) => (
                <SelectItem key={d.id} value={d.name}>
                  {d.name}{d.specialization ? ` — ${d.specialization}` : ""}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          {externals.length > 0 && (
            <SelectGroup>
              <SelectLabel>External / Visiting</SelectLabel>
              {externals.map((p) => (
                <SelectItem key={p.id} value={externalLabel(p)}>
                  {externalLabel(p)}{p.organization ? ` — ${p.organization}` : ""}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          <SelectSeparator />
          <SelectItem value={ADD_NEW}>+ Add External Anaesthetist</SelectItem>
        </SelectContent>
      </Select>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-primary" /> Add External Anaesthetist
            </DialogTitle>
            <DialogDescription>
              Saved to the visiting practitioner directory for reuse. No hospital employee record or login account is created.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label>Full Name *</Label>
              <Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} placeholder="e.g. Dr. R Kumar" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Qualification / Specialty</Label>
                <Input value={f.qualification} onChange={(e) => setF({ ...f, qualification: e.target.value })} placeholder="e.g. MD Anaesthesiology" />
              </div>
              <div>
                <Label>Medical Registration No.</Label>
                <Input value={f.registrationNo} onChange={(e) => setF({ ...f, registrationNo: e.target.value })} />
              </div>
              <div>
                <Label>Mobile Number</Label>
                <Input value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} inputMode="tel" />
              </div>
              <div>
                <Label>Hospital / Clinic</Label>
                <Input value={f.organization} onChange={(e) => setF({ ...f, organization: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={saveExternal} disabled={saving}>{saving ? "Saving…" : "Save & Select"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
