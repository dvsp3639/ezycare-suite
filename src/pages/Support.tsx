import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Loader2, Plus, LifeBuoy, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { TicketThread } from "@/components/support/TicketThread";
import { TicketList, emptyFilters, type ListFilterState } from "@/components/support/TicketList";
import { useTicketList } from "@/modules/support/useTicketList";
import { createTicket } from "@/modules/support/api";
import { CATEGORIES, PRIORITIES, SUPPORT_LIMITS, PATIENT_DATA_WARNING, newRequestKey, validateTicketForm } from "@/modules/support/rules";

export default function Support() {
  const { user, roles, isSuperAdmin } = useAuth();
  const adminHospitals = useMemo(() => [...new Set(roles.filter((r) => r.role === "hospital_admin" && r.hospital_id).map((r) => r.hospital_id as string))], [roles]);
  const [hospitalId, setHospitalId] = useState<string>("");
  useEffect(() => { if (!hospitalId && adminHospitals[0]) setHospitalId(adminHospitals[0]); }, [adminHospitals, hospitalId]);
  const [filters, setFilters] = useState<ListFilterState>(emptyFilters);
  const list = useTicketList(filters, { enabled: !!hospitalId, hospitalId });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dlg, setDlg] = useState(false);
  const blank = { subject: "", description: "", category: "other", priority: "medium", contactNumber: "" };
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [defaultContact, setDefaultContact] = useState("");
  const requestKey = useRef(newRequestKey());

  useEffect(() => {
    if (!hospitalId) return;
    (async () => {
      const [{ data: hp }, { data: h }] = await Promise.all([
        supabase.from("hospital_profiles").select("contact").eq("hospital_id", hospitalId).maybeSingle(),
        supabase.from("hospitals").select("phone").eq("id", hospitalId).maybeSingle(),
      ]);
      setDefaultContact((hp?.contact as any)?.phone || h?.phone || "");
    })();
  }, [hospitalId]);

  if (!adminHospitals.length) {
    return (
      <div className="p-6 max-w-xl mx-auto text-center space-y-2">
        <ShieldAlert className="h-6 w-6 mx-auto text-muted-foreground" />
        <h1 className="text-lg font-semibold">Support is for hospital administrators</h1>
        <p className="text-sm text-muted-foreground">{isSuperAdmin ? "Platform support works from the Master Console → Support tab." : "Ask your hospital administrator to raise a ticket."}</p>
      </div>
    );
  }

  const openDialog = () => { setForm({ ...blank, contactNumber: defaultContact }); requestKey.current = newRequestKey(); setDlg(true); };

  const create = async () => {
    const err = validateTicketForm(form);
    if (err) return toast.error(err);
    if (saving) return;
    setSaving(true);
    try {
      const t = await createTicket({ hospitalId, subject: form.subject, description: form.description, category: form.category, requestedPriority: form.priority, contactNumber: form.contactNumber, requestKey: requestKey.current });
      toast.success(`Ticket ${t.ticket_no} created`);
      setDlg(false); setForm(blank); requestKey.current = newRequestKey();
      setSelectedId(t.id); list.reload();
    } catch (e: any) {
      toast.error(`Ticket not created: ${e.message}`); // same key on retry → no duplicate
    } finally { setSaving(false); }
  };

  return (
    <div className="p-3 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 md:mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center"><LifeBuoy className="h-5 w-5" /></div>
          <div>
            <h1 className="text-2xl font-display font-bold">Support</h1>
            <p className="text-sm text-muted-foreground">Raise tickets and chat with Ezy OP support</p>
          </div>
        </div>
        <div className="flex gap-2">
          {adminHospitals.length > 1 && (
            <Select value={hospitalId} onValueChange={(v) => { setHospitalId(v); setSelectedId(null); }}>
              <SelectTrigger className="w-[200px]" aria-label="Hospital"><SelectValue /></SelectTrigger>
              <SelectContent>{adminHospitals.map((h) => <SelectItem key={h} value={h}>{h.slice(0, 8)}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <Button onClick={openDialog}><Plus className="h-4 w-4 mr-1" /> New Ticket</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] xl:grid-cols-[380px_1fr] gap-4 lg:h-[calc(100vh-220px)] lg:min-h-[520px]">
        <Card className={`overflow-hidden flex-col ${selectedId ? "hidden lg:flex" : "flex"}`}>
          <TicketList rows={list.rows} total={list.total} page={list.page} loading={list.loading} error={list.error} selectedId={selectedId}
            filters={filters} onFilters={setFilters} onPage={list.setPage} onRetry={list.reload}
            onSelect={(t) => setSelectedId(t.id)} unreadField="hospital_unread_count" />
        </Card>
        <Card className={`flex-col overflow-hidden min-h-[70vh] lg:min-h-0 ${selectedId ? "flex" : "hidden lg:flex"}`}>
          {selectedId ? (
            <TicketThread ticketId={selectedId} platform={false} onBack={() => setSelectedId(null)} onChanged={list.reload} />
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Select a ticket to view the conversation</div>
          )}
        </Card>
      </div>

      <Dialog open={dlg} onOpenChange={setDlg}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Support Ticket</DialogTitle>
            <DialogDescription>{PATIENT_DATA_WARNING}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="sup-subject">Subject *</Label><Input id="sup-subject" maxLength={SUPPORT_LIMITS.subjectMax} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></div>
            <div>
              <Label htmlFor="sup-desc">Description</Label>
              <Textarea id="sup-desc" rows={4} maxLength={SUPPORT_LIMITS.descriptionMax} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              <p className="text-[11px] text-muted-foreground mt-1">{form.description.length}/{SUPPORT_LIMITS.descriptionMax} characters. Do not include patient names or health details.</p>
            </div>
            <div>
              <Label htmlFor="sup-contact">Contact Number *</Label>
              <Input id="sup-contact" value={form.contactNumber} onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} placeholder="Phone number for support callback" />
              {defaultContact && form.contactNumber === defaultContact && <p className="text-[11px] text-muted-foreground mt-1">Auto-filled from hospital profile. Edit if different.</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Category</Label>
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Requested priority</Label>
                <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">EzyOp support confirms the final priority. Files can be attached after the ticket is created.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDlg(false)}>Cancel</Button>
            <Button onClick={create} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Submit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
