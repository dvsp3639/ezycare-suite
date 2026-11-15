import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Upload, Save, Building2, Palette, FileSignature, ShieldCheck, Image as ImageIcon, Trash2, Settings2, IndianRupee } from "lucide-react";
import HospitalSettings from "@/pages/HospitalSettings";
import { LETTERHEAD_MODULES, type LetterheadModuleConfig } from "@/lib/letterhead";
import { OPD_RECEIPT_TEMPLATES, type OpdReceiptTemplate } from "@/lib/printTemplates";
import { OpdTemplatePreview } from "@/components/hospital/OpdTemplatePreview";
import { ProfileSections, GalleryPreview } from "@/components/hospital/ProfileSections";
import { asObject, validateProfile } from "@/modules/hospital/validation";
import { saveHospitalProfile, publishHospitalProfile, uploadHospitalFile } from "@/modules/hospital/services";
import type { ProfileDraft } from "@/modules/hospital/types";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { istDisplayDateTime } from "@/lib/datetime";
import { BillingMasterTab } from "@/components/hospital/BillingMasterTab";

interface Branding {
  coverId?: string;
  displayName?: string;
  tagline?: string;
  accentColor?: string;
  logoPath?: string;
  watermarkText?: string;
  letterheadPath?: string;
  letterhead?: { showHeader?: boolean; showFooter?: boolean; footerNote?: string };
  letterheadModules?: Record<string, LetterheadModuleConfig>;
}
interface Contact { address?: string; city?: string; state?: string; pincode?: string; phone?: string; email?: string; website?: string; supportEmail?: string; }
interface Compliance { licenseNumber?: string; gstin?: string; accreditation?: string[]; }
interface Signatures { pathologistName?: string; pathologistReg?: string; digitalSignatureUrl?: string; digitalSignaturePath?: string; }

const ACCREDITATIONS = ["NABL", "NABH", "ISO", "JCI", "CAP"];

const HospitalProfilePage = () => {
  const { user, roles, isSuperAdmin } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const logoInputRef = useRef<HTMLInputElement>(null);
  const signInputRef = useRef<HTMLInputElement>(null);
  const letterheadInputRef = useRef<HTMLInputElement>(null);

  const [saving, setSaving] = useState(false);
  const [extraBusy, setExtraBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [extra, setExtra] = useState<any>({ basic: {}, gallery: [], facilities: [], departments: [], doctors: [], patientApp: {}, documents: {} });
  const [selectedHospital, setSelectedHospital] = useState('');
  const inFlight = useRef(false);
  const changeDraft = (patch: Partial<ProfileDraft>) => {
    setDirty(true);
    if (patch.branding) setBranding(patch.branding);
    if (patch.contact) setContact(patch.contact);
    if (patch.compliance) setCompliance(patch.compliance);
    if (patch.signatures) setSignatures(patch.signatures);
    const { branding: _b, contact: _c, compliance: _co, signatures: _s, ...rest } = patch;
    setExtra((previous: any) => ({ ...previous, ...rest }));
  };
  const { data: hospitalChoices = [], isError: choicesError, isLoading: choicesLoading } = useQuery({
    queryKey: ['hospital-setup-choices', user?.id, roles], refetchOnWindowFocus: false,
    enabled: !!user,
    queryFn: async () => {
      const ids = Array.from(new Set(roles.filter(r => r.role === 'hospital_admin').map(r => r.hospital_id).filter((id): id is string => !!id)));
      if (!isSuperAdmin && !ids.length) return [];
      let query = supabase.from('hospitals').select('id,name').order('name');
      if (!isSuperAdmin) query = query.in('id', ids);
      const { data, error } = await query; if (error) throw error; return data || [];
    }
  });
  const effectiveHospital = (hospitalChoices.some(h => h.id === selectedHospital) ? selectedHospital : '') || (hospitalChoices.length === 1 ? hospitalChoices[0].id : '');
  const { data: linkedDoctors = [], isError: doctorsError } = useQuery({
    queryKey: ['hospital-setup-doctors', user?.id, effectiveHospital], enabled: !!effectiveHospital,
    queryFn: async () => { const { data, error } = await supabase.from('staff_members').select('id,name,specialization,department').eq('hospital_id', effectiveHospital).eq('role', 'Doctor'); if (error) throw error; return data || []; }
  });
  const [uploading, setUploading] = useState<"logo" | "signature" | "letterhead" | null>(null);
  const [hospitalId, setHospitalId] = useState<string | null>(null);
  const [hospitalName, setHospitalName] = useState("");
  const [branding, setBrandingState] = useState<Branding>({ accentColor: "#0d9488", letterhead: { showHeader: true, showFooter: true } });
  const setBranding: typeof setBrandingState = (value) => { setDirty(true); setBrandingState(value); };
  const [contact, setContact] = useState<Contact>({});
  const [compliance, setCompliance] = useState<Compliance>({ accreditation: [] });
  const [signatures, setSignatures] = useState<Signatures>({});
  const [published, setPublished] = useState(false);
  const [logoPreview, setLogoPreview] = useState<string>("");
  const [signaturePreview, setSignaturePreview] = useState<string>("");
  const [letterheadPreview, setLetterheadPreview] = useState<string>("");
  const [modulePreviews, setModulePreviews] = useState<Record<string, string>>({});
  const [uploadingModule, setUploadingModule] = useState<string | null>(null);
  const moduleInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const draft: ProfileDraft = { ...extra, branding, contact, compliance, signatures };

  const { data, isLoading, isError, error: loadError, refetch } = useQuery({
    queryKey: ["hospital-profile-editor", user?.id, effectiveHospital],
    queryFn: async () => {
      if (!user || !effectiveHospital) throw new Error('Select a hospital');
      const [hospital, profile] = await Promise.all([
        supabase.from('hospitals').select('id,name,address,city,state,phone,email,license_number').eq('id', effectiveHospital).single(),
        supabase.from('hospital_profiles').select('*').eq('hospital_id', effectiveHospital).maybeSingle(),
      ]);
      if (hospital.error) throw hospital.error; if (profile.error) throw profile.error;
      return { hospital: hospital.data, profile: profile.data, hospitalId: effectiveHospital };
    }, enabled: !!user && !!effectiveHospital, refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!data || dirty) return;
    setHospitalId(data.hospitalId);
    setHospitalName(data.hospital?.name || "");
    const p: any = data.profile || {};
    const b: Branding = p.branding || {};
    setBrandingState({
      accentColor: "#0d9488",
      letterhead: { showHeader: true, showFooter: true },
      ...b,
      displayName: b.displayName || data.hospital?.name || "",
    });
    setContact({
      address: data.hospital?.address || "",
      city: data.hospital?.city || "",
      state: data.hospital?.state || "",
      phone: data.hospital?.phone || "",
      email: data.hospital?.email || "",
      ...(p.contact || {}),
    });
    setCompliance({
      licenseNumber: data.hospital?.license_number || "",
      accreditation: [],
      ...asObject(p.compliance),
      ...(Array.isArray(p.compliance) ? { legacyEntries: p.compliance } : {}),
    });
    setSignatures(p.signatures || {});
    setExtra({ basic: asObject(p.basic), gallery: Array.isArray(p.gallery) ? p.gallery : [], facilities: Array.isArray(p.facilities) ? p.facilities : [], departments: Array.isArray(p.departments) ? p.departments : [], doctors: Array.isArray(p.doctors) ? p.doctors : [], patientApp: asObject(p.patient_app), documents: asObject(p.documents) });
    setPublished(!!p.published);

    (async () => {
      if (b.logoPath) {
        const { data: s } = await supabase.storage.from("hospital-assets").createSignedUrl(b.logoPath, 3600);
        setLogoPreview(s?.signedUrl || "");
      }
      if (b.letterheadPath) {
        const { data: s } = await supabase.storage.from("hospital-assets").createSignedUrl(b.letterheadPath, 3600);
        setLetterheadPreview(s?.signedUrl || "");
      }
      const sigPath = (p.signatures || {}).digitalSignaturePath;
      if (sigPath) {
        const { data: s } = await supabase.storage.from("hospital-assets").createSignedUrl(sigPath, 3600);
        setSignaturePreview(s?.signedUrl || "");
      }
      const mods = b.letterheadModules || {};
      const previews: Record<string, string> = {};
      await Promise.all(
        Object.entries(mods).map(async ([key, cfg]: [string, any]) => {
          if (!cfg?.letterheadPath) return;
          const { data: s } = await supabase.storage.from("hospital-assets").createSignedUrl(cfg.letterheadPath, 3600);
          if (s?.signedUrl) previews[key] = s.signedUrl;
        }),
      );
      setModulePreviews(previews);
    })();
  }, [data, dirty]);

  const uploadAsset = async (file: File, kind: "logo" | "signature") => {
    if (!hospitalId) return null;
    setUploading(kind);
    try {
      const result = await uploadHospitalFile(file, hospitalId, kind); setDirty(true); return result;
    } catch (e: any) {
      toast({ title: "Upload failed", description: e.message, variant: "destructive" });
      return null;
    } finally { setUploading(null); }
  };

  const uploadLetterhead = async (file: File) => {
    if (!hospitalId) return null;
    setUploading("letterhead");
    try {
      const result = await uploadHospitalFile(file, hospitalId, 'letterhead'); setDirty(true); return result;
    } catch (e: any) {
      toast({ title: "Upload failed", description: e.message, variant: "destructive" });
      return null;
    } finally { setUploading(null); }
  };

  const onLetterheadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    const res = await uploadLetterhead(f);
    if (res) { setBranding((b) => ({ ...b, letterheadPath: res.path })); setLetterheadPreview(res.url); }
  };

  const onModuleLetterheadChange = async (moduleKey: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || !hospitalId) return;
    setUploadingModule(moduleKey);
    try {
      const result = await uploadHospitalFile(f, hospitalId, `letterhead-${moduleKey}`);
      const path = result.path; const signed = { signedUrl: result.url }; setDirty(true);
      setBranding((b) => ({
        ...b,
        letterheadModules: {
          ...(b.letterheadModules || {}),
          [moduleKey]: { ...(b.letterheadModules?.[moduleKey] || {}), letterheadPath: path },
        },
      }));
      setModulePreviews((p) => ({ ...p, [moduleKey]: signed?.signedUrl || "" }));
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setUploadingModule(null);
    }
  };

  const onLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    const res = await uploadAsset(f, "logo");
    if (res) { setBranding((b) => ({ ...b, logoPath: res.path })); setLogoPreview(res.url); }
  };
  const onSignatureChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    const res = await uploadAsset(f, "signature");
    if (res) { setSignatures((s) => ({ ...s, digitalSignaturePath: res.path })); setSignaturePreview(res.url); }
  };

  const toggleAccreditation = (label: string) => {
    setDirty(true);
    setCompliance((c) => {
      const list = new Set(c.accreditation || []);
      list.has(label) ? list.delete(label) : list.add(label);
      return { ...c, accreditation: Array.from(list) };
    });
  };

  const handleSave = async () => {
    if (!effectiveHospital || inFlight.current || extraBusy || uploading || uploadingModule || doctorsError) return;
    const errors = validateProfile(draft); setValidationErrors(errors); if (errors.length) return;
    inFlight.current = true; setSaving(true);
    try {
      const saved = await saveHospitalProfile(effectiveHospital, draft, data?.profile?.updated_at || null);
      qc.setQueryData(['hospital-profile-editor', user?.id, effectiveHospital], { ...data, profile: saved });
      setDirty(false);
      const refreshed = await refetch();
      if (refreshed.error) throw new Error('Save confirmed, but reloading failed. Retry loading before further edits.');
      await qc.invalidateQueries({ queryKey: ['hospital-profile'] });
      toast({ title: 'Hospital profile saved' });
    } catch (e: any) { toast({ title: 'Save failed', description: e.message, variant: 'destructive' }); }
    finally { inFlight.current = false; setSaving(false); }
  };
  const handlePublish = async (publish: boolean) => {
    if (!data?.profile || inFlight.current || dirty) return;
    const errors = publish ? validateProfile(draft, true) : []; setValidationErrors(errors); if (errors.length) return;
    inFlight.current = true; setSaving(true);
    try { const saved = await publishHospitalProfile(effectiveHospital, data.profile.updated_at, publish); qc.setQueryData(['hospital-profile-editor', user?.id, effectiveHospital], { ...data, profile: saved }); const refreshed = await refetch(); if (refreshed.error) throw new Error('Publication confirmed, but reloading failed. Retry loading.'); toast({ title: publish ? 'Hospital profile published' : 'Hospital profile unpublished' }); }
    catch (e: any) { toast({ title: 'Publishing failed', description: e.message, variant: 'destructive' }); }
    finally { inFlight.current = false; setSaving(false); }
  };
  const section = (name: 'basic' | 'branding' | 'configuration' | 'compliance' | 'signatures') => <ProfileSections section={name} draft={draft} change={changeDraft} hospitalId={effectiveHospital} doctors={linkedDoctors.map(d => ({ ...d, specialization: d.specialization || undefined, department: d.department || undefined }))} onBusy={setExtraBusy} />;
  if (choicesError || isError) return <div role="alert" className="p-6 space-y-3 text-destructive">{loadError instanceof Error ? loadError.message : 'Hospital information could not be loaded'}<Button variant="outline" onClick={() => { void qc.invalidateQueries({ queryKey: ['hospital-setup-choices'] }); void refetch(); }}>Retry</Button></div>;
  const hospitalSelector = <Select value={effectiveHospital} onValueChange={id => { if (saving || extraBusy || uploading || uploadingModule) return; if (dirty && !window.confirm('Discard unsaved changes?')) return; setDirty(false); setHospitalId(null); setSelectedHospital(id); }}><SelectTrigger aria-label="Hospital" className="w-full sm:w-72"><SelectValue placeholder="Select hospital" /></SelectTrigger><SelectContent>{hospitalChoices.map(h => <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>)}</SelectContent></Select>;
  if (choicesLoading) return <div role="status" className="p-6">Loading hospitals…</div>;
  if (!effectiveHospital) return <div className="p-6 space-y-3"><h1 className="text-2xl font-display font-bold">Hospital Setup</h1>{hospitalChoices.length ? hospitalSelector : <p>No authorized hospital is linked to this account.</p>}</div>;

  if (isLoading) return <div className="flex items-center justify-center h-64"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (!hospitalId) return <div className="p-8 text-muted-foreground">No hospital associated with this admin account.</div>;

  return (
    <div className="p-4 lg:p-6 max-w-6xl mx-auto space-y-4 animate-fade-in" onChangeCapture={() => setDirty(true)}>
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-display font-bold flex items-center gap-2"><Building2 className="h-6 w-6 text-primary" /> Hospital Setup</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Basic details, branding, configuration, compliance & signatures — applied across reports, receipts and dashboards.</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Button variant="outline" onClick={() => setPreviewOpen(true)}>Public preview</Button>
          <Button variant="outline" disabled={saving || dirty || extraBusy || !data?.profile} onClick={() => handlePublish(true)}>Publish profile</Button>
          {published && (data?.profile as any)?.published_snapshot && <Button variant="outline" disabled={saving || dirty || extraBusy} onClick={() => handlePublish(false)}>Unpublish</Button>}
          <Button onClick={handleSave} disabled={saving || extraBusy || !!uploading || !!uploadingModule || doctorsError} className="gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save Changes
          </Button>
        </div>
      </div>

      {hospitalSelector}
      <div className="flex flex-wrap gap-2"><Badge variant="outline">{dirty ? 'Unsaved changes' : 'Saved profile'}</Badge><Badge variant="outline">{(data?.profile as any)?.published_snapshot && published ? `Published version ${(data?.profile as any).published_version}` : 'No approved public version'}</Badge>{(data?.profile as any)?.last_published_at && <span className="text-xs text-muted-foreground">Last published {istDisplayDateTime((data?.profile as any).last_published_at)}</span>}</div>
      {doctorsError && <div role="alert" className="text-destructive">Doctor links could not be loaded. Saving is unavailable until the read succeeds.</div>}
      {validationErrors.length > 0 && <div role="alert" className="border border-destructive rounded-md p-3 text-sm text-destructive"><ul className="list-disc pl-4">{validationErrors.map((message, i) => <li key={i}>{message}</li>)}</ul></div>}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}><DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Public profile preview · unpublished changes</DialogTitle></DialogHeader><h2 className="text-xl font-semibold break-words">{branding.displayName}</h2><p>{branding.tagline}</p><p className="break-words">{String(extra.basic.description || '')}</p>{draft.gallery.find(x => x.id === branding.coverId) && <GalleryPreview path={draft.gallery.find(x => x.id === branding.coverId)?.path || ''} />}<p className="break-words">{[contact.address, contact.city, contact.state, contact.pincode].filter(Boolean).join(', ')}</p><p>{contact.phone} · {contact.email}</p><div className="flex flex-wrap gap-2">{draft.facilities.map(f => <Badge key={f} variant="outline">{f}</Badge>)}</div><p className="text-sm text-muted-foreground">Hospital supplied information. Confirm insurance coverage with the hospital and insurer.</p></DialogContent></Dialog>
      <Tabs defaultValue="basic">
        <TabsList className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 h-auto w-full gap-1">
          <TabsTrigger value="basic"><Building2 className="h-4 w-4 mr-1" /> Basic</TabsTrigger>
          <TabsTrigger value="branding"><Palette className="h-4 w-4 mr-1" /> Branding</TabsTrigger>
          <TabsTrigger value="configuration"><Settings2 className="h-4 w-4 mr-1" /> Configuration</TabsTrigger>
          <TabsTrigger value="billing"><IndianRupee className="h-4 w-4 mr-1" /> Billing Master</TabsTrigger>
          <TabsTrigger value="compliance"><ShieldCheck className="h-4 w-4 mr-1" /> Compliance</TabsTrigger>
          <TabsTrigger value="signatures"><FileSignature className="h-4 w-4 mr-1" /> Signatures</TabsTrigger>
        </TabsList>

        <TabsContent value="configuration" className="mt-4 space-y-4">
          {hospitalChoices.length === 1 && <HospitalSettings embedded />}
          {section("configuration")}
        </TabsContent>

        <TabsContent value="billing" className="mt-4 space-y-4">
          <BillingMasterTab hospitalId={effectiveHospital} />
        </TabsContent>



        <TabsContent value="basic" className="mt-4 space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Hospital Information</CardTitle></CardHeader>
            <CardContent className="grid md:grid-cols-2 gap-4">
              <div><Label>Display Name *</Label><Input value={branding.displayName || ""} onChange={(e) => setBranding({ ...branding, displayName: e.target.value })} /></div>
              <div><Label>Tagline</Label><Input placeholder="e.g. Care that heals" value={branding.tagline || ""} onChange={(e) => setBranding({ ...branding, tagline: e.target.value })} /></div>
              <div className="md:col-span-2"><Label>Address</Label><Textarea rows={2} value={contact.address || ""} onChange={(e) => setContact({ ...contact, address: e.target.value })} /></div>
              <div><Label>City</Label><Input value={contact.city || ""} onChange={(e) => setContact({ ...contact, city: e.target.value })} /></div>
              <div><Label>State</Label><Input value={contact.state || ""} onChange={(e) => setContact({ ...contact, state: e.target.value })} /></div>
              <div><Label>Pincode</Label><Input value={contact.pincode || ""} onChange={(e) => setContact({ ...contact, pincode: e.target.value })} /></div>
              <div><Label>Phone</Label><Input value={contact.phone || ""} onChange={(e) => setContact({ ...contact, phone: e.target.value })} /></div>
              <div><Label>Email</Label><Input type="email" value={contact.email || ""} onChange={(e) => setContact({ ...contact, email: e.target.value })} /></div>
              <div><Label>Website</Label><Input value={contact.website || ""} onChange={(e) => setContact({ ...contact, website: e.target.value })} /></div>
              <div><Label>Patient Support Email</Label><Input value={contact.supportEmail || ""} onChange={(e) => setContact({ ...contact, supportEmail: e.target.value })} /></div>
            </CardContent>
          </Card>
          {section("basic")}
        </TabsContent>

        <TabsContent value="branding" className="mt-4 space-y-4">
          {section("branding")}
          <Card>
            <CardHeader><CardTitle className="text-base">Logo & Colors</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-6 flex-wrap">
                <div className="w-32 h-32 rounded-xl border-2 border-dashed border-border flex items-center justify-center bg-muted/30 overflow-hidden">
                  {logoPreview ? <img src={logoPreview} alt="Hospital logo" className="max-w-full max-h-full object-contain" /> : <ImageIcon className="h-8 w-8 text-muted-foreground" />}
                </div>
                <div className="space-y-2">
                  <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={onLogoChange} />
                  <Button variant="outline" onClick={() => logoInputRef.current?.click()} disabled={uploading === "logo"} className="gap-2">
                    {uploading === "logo" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Upload Logo
                  </Button>
                  {branding.logoPath && (
                    <Button variant="ghost" size="sm" onClick={() => { setBranding({ ...branding, logoPath: undefined }); setLogoPreview(""); }} className="gap-1 text-destructive">
                      <Trash2 className="h-3 w-3" /> Remove
                    </Button>
                  )}
                  <p className="text-xs text-muted-foreground">Recommended: 512×512 PNG, transparent background.</p>
                </div>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <Label>Accent Color</Label>
                  <div className="flex gap-2 items-center">
                    <input type="color" value={branding.accentColor || "#0d9488"} onChange={(e) => setBranding({ ...branding, accentColor: e.target.value })} className="h-10 w-16 rounded border" />
                    <Input value={branding.accentColor || ""} onChange={(e) => setBranding({ ...branding, accentColor: e.target.value })} />
                  </div>
                </div>
                <div>
                  <Label>Watermark Text (reports)</Label>
                  <Input placeholder="e.g. ORIGINAL" value={branding.watermarkText || ""} onChange={(e) => setBranding({ ...branding, watermarkText: e.target.value })} />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Letterhead</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Pre-designed Letterhead Image (optional)</Label>
                <p className="text-xs text-muted-foreground mb-2">If uploaded, it will replace the text-based header on OP receipts, prescriptions, pharmacy bills, diagnostic reports and discharge summaries. Recommended: 1240 × 260 PNG/JPG.</p>
                <div className="flex items-start gap-4 flex-wrap">
                  <div className="w-64 h-24 rounded-lg border-2 border-dashed border-border flex items-center justify-center bg-muted/30 overflow-hidden">
                    {letterheadPreview ? <img src={letterheadPreview} alt="Letterhead" className="max-w-full max-h-full object-contain" /> : <ImageIcon className="h-6 w-6 text-muted-foreground" />}
                  </div>
                  <div className="space-y-2">
                    <input ref={letterheadInputRef} type="file" accept="image/*" className="hidden" onChange={onLetterheadChange} />
                    <Button variant="outline" onClick={() => letterheadInputRef.current?.click()} disabled={uploading === "letterhead"} className="gap-2">
                      {uploading === "letterhead" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Upload Letterhead
                    </Button>
                    {branding.letterheadPath && (
                      <Button variant="ghost" size="sm" onClick={() => { setBranding({ ...branding, letterheadPath: undefined }); setLetterheadPreview(""); }} className="gap-1 text-destructive">
                        <Trash2 className="h-3 w-3" /> Remove
                      </Button>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between"><Label>Show branded header on reports</Label>
                <Switch checked={!!branding.letterhead?.showHeader} onCheckedChange={(v) => setBranding({ ...branding, letterhead: { ...branding.letterhead, showHeader: v } })} />
              </div>
              <div className="flex items-center justify-between"><Label>Show footer on reports & receipts</Label>
                <Switch checked={!!branding.letterhead?.showFooter} onCheckedChange={(v) => setBranding({ ...branding, letterhead: { ...branding.letterhead, showFooter: v } })} />
              </div>
              <div><Label>Footer note</Label><Textarea rows={2} placeholder="This is a computer-generated document…" value={branding.letterhead?.footerNote || ""} onChange={(e) => setBranding({ ...branding, letterhead: { ...branding.letterhead, footerNote: e.target.value } })} /></div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Module-wise Letterhead Customization</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground">
                Override the global letterhead for individual document families. Leave a field empty to inherit the settings above.
              </p>
              {LETTERHEAD_MODULES.map((m) => {
                const cfg: LetterheadModuleConfig = branding.letterheadModules?.[m.key] || {};
                const setCfg = (patch: Partial<LetterheadModuleConfig>) =>
                  setBranding({
                    ...branding,
                    letterheadModules: { ...(branding.letterheadModules || {}), [m.key]: { ...cfg, ...patch } },
                  });
                return (
                  <div key={m.key} className="rounded-lg border border-border p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <p className="text-sm font-medium text-foreground">{m.label}</p>
                        <p className="text-xs text-muted-foreground">{m.hint}</p>
                      </div>
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          Header
                          <Switch
                            checked={cfg.showHeader ?? branding.letterhead?.showHeader !== false}
                            onCheckedChange={(v) => setCfg({ showHeader: v })}
                          />
                        </label>
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          Footer
                          <Switch
                            checked={cfg.showFooter ?? branding.letterhead?.showFooter !== false}
                            onCheckedChange={(v) => setCfg({ showFooter: v })}
                          />
                        </label>
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          Logo watermark
                          <Switch
                            checked={cfg.watermark ?? true}
                            onCheckedChange={(v) => setCfg({ watermark: v })}
                          />
                        </label>
                      </div>
                    </div>
                    {(cfg.watermark ?? true) && (
                      <div className="rounded-md bg-muted/40 px-3 py-2">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>Watermark transparency</span>
                          <span className="font-medium text-foreground">{Math.round((cfg.watermarkOpacity ?? 0.08) * 100)}%</span>
                        </div>
                        <Slider
                          className="mt-2"
                          min={2}
                          max={50}
                          step={1}
                          value={[Math.round((cfg.watermarkOpacity ?? 0.08) * 100)]}
                          onValueChange={(v) => setCfg({ watermarkOpacity: (v[0] || 8) / 100 })}
                        />
                        <p className="text-[11px] text-muted-foreground mt-1">
                          Uses the hospital logo, printed faintly behind the bill content.
                        </p>
                      </div>
                    )}
                    <div className="grid md:grid-cols-3 gap-3">
                      <div>
                        <Label className="text-xs">Document title override</Label>
                        <Input value={cfg.titleOverride || ""} placeholder="Default" onChange={(e) => setCfg({ titleOverride: e.target.value })} />
                      </div>
                      <div>
                        <Label className="text-xs">Accent colour</Label>
                        <div className="flex gap-2">
                          <input
                            type="color"
                            value={cfg.accentColor || branding.accentColor || "#0d9488"}
                            onChange={(e) => setCfg({ accentColor: e.target.value })}
                            className="h-10 w-14 rounded border"
                          />
                          {cfg.accentColor && (
                            <Button variant="ghost" size="sm" onClick={() => setCfg({ accentColor: undefined })}>Reset</Button>
                          )}
                        </div>
                      </div>
                      <div>
                        <Label className="text-xs">Footer note</Label>
                        <Input value={cfg.footerNote || ""} placeholder="Inherit global footer" onChange={(e) => setCfg({ footerNote: e.target.value })} />
                      </div>
                    </div>
                    {m.key === "opd" && (
                      <div>
                        <Label className="text-xs">Prescription / bill layout template</Label>
                        <p className="text-[11px] text-muted-foreground mb-2">Choose how patient information is placed on the printed OP bill. Previews use sample data.</p>
                        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          {OPD_RECEIPT_TEMPLATES.map((t) => {
                            const active = (cfg.templateId || "classic") === t.id;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => setCfg({ templateId: t.id })}
                                className={`text-left rounded-lg border p-2 transition-colors ${active ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:bg-muted/50"}`}
                              >
                                <div className="overflow-hidden rounded-md border mb-2">
                                  <OpdTemplatePreview
                                    template={t.id}
                                    accent={cfg.accentColor || branding.accentColor || "#0d9488"}
                                    title={cfg.titleOverride?.trim() || "OP Consultation Receipt"}
                                    scale={0.3}
                                    height={170}
                                  />
                                </div>
                                <p className="text-sm font-medium text-foreground">{t.label}</p>
                                <p className="text-[11px] text-muted-foreground mt-0.5">{t.hint}</p>
                              </button>
                            );
                          })}
                        </div>
                        <div className="mt-4">
                          <Label className="text-xs">Selected template preview</Label>
                          <div className="mt-2 rounded-lg border bg-muted/30 p-3 overflow-hidden">
                            <OpdTemplatePreview
                              template={(cfg.templateId || "classic") as OpdReceiptTemplate}
                              accent={cfg.accentColor || branding.accentColor || "#0d9488"}
                              title={cfg.titleOverride?.trim() || "OP Consultation Receipt"}
                              scale={0.62}
                              height={420}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                    <div>
                      <Label className="text-xs">Module letterhead image</Label>
                      <p className="text-[11px] text-muted-foreground mb-2">Used on this module's bills, receipts and reports. Falls back to the global letterhead when empty.</p>
                      <div className="flex items-start gap-3 flex-wrap">
                        <div className="w-56 h-20 rounded-lg border-2 border-dashed border-border flex items-center justify-center bg-muted/30 overflow-hidden">
                          {modulePreviews[m.key]
                            ? <img src={modulePreviews[m.key]} alt={`${m.label} letterhead`} className="max-w-full max-h-full object-contain" />
                            : <ImageIcon className="h-5 w-5 text-muted-foreground" />}
                        </div>
                        <div className="space-y-2">
                          <input
                            ref={(el) => { moduleInputRefs.current[m.key] = el; }}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => onModuleLetterheadChange(m.key, e)}
                          />
                          <Button variant="outline" size="sm" className="gap-2" disabled={uploadingModule === m.key} onClick={() => moduleInputRefs.current[m.key]?.click()}>
                            {uploadingModule === m.key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Upload
                          </Button>
                          {cfg.letterheadPath && (
                            <Button variant="ghost" size="sm" className="gap-1 text-destructive" onClick={() => { setCfg({ letterheadPath: undefined }); setModulePreviews((p) => ({ ...p, [m.key]: "" })); }}>
                              <Trash2 className="h-3 w-3" /> Remove
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="compliance" className="mt-4 space-y-4">
          {section("compliance")}
          <Badge variant="outline">Legacy accreditation declarations are not verified certifications</Badge>
          <Card>
            <CardHeader><CardTitle className="text-base">License & Tax</CardTitle></CardHeader>
            <CardContent className="grid md:grid-cols-2 gap-4">
              <div><Label>Hospital License Number</Label><Input value={compliance.licenseNumber || ""} onChange={(e) => setCompliance({ ...compliance, licenseNumber: e.target.value })} /></div>
              <div><Label>GSTIN</Label><Input value={compliance.gstin || ""} onChange={(e) => setCompliance({ ...compliance, gstin: e.target.value })} /></div>
              <div className="md:col-span-2">
                <Label>Accreditations</Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {ACCREDITATIONS.map((a) => {
                    const active = compliance.accreditation?.includes(a);
                    return (
                      <Badge key={a} variant={active ? "default" : "outline"} className="cursor-pointer" onClick={() => toggleAccreditation(a)}>{a}</Badge>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="signatures" className="mt-4 space-y-4">
          {section("signatures")}
          <Card>
            <CardHeader><CardTitle className="text-base">Pathologist / Authorized Signatory</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <div><Label>Name</Label><Input value={signatures.pathologistName || ""} onChange={(e) => setSignatures({ ...signatures, pathologistName: e.target.value })} /></div>
                <div><Label>Registration No.</Label><Input value={signatures.pathologistReg || ""} onChange={(e) => setSignatures({ ...signatures, pathologistReg: e.target.value })} /></div>
              </div>
              <div className="flex items-center gap-6">
                <div className="w-40 h-24 rounded-lg border-2 border-dashed flex items-center justify-center bg-muted/30 overflow-hidden">
                  {signaturePreview ? <img src={signaturePreview} alt="Signature" className="max-w-full max-h-full object-contain" /> : <span className="text-xs text-muted-foreground">No signature</span>}
                </div>
                <div className="space-y-2">
                  <input ref={signInputRef} type="file" accept="image/*" className="hidden" onChange={onSignatureChange} />
                  <Button variant="outline" onClick={() => signInputRef.current?.click()} disabled={uploading === "signature"} className="gap-2">
                    {uploading === "signature" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Upload Signature
                  </Button>
                  <p className="text-xs text-muted-foreground">Transparent PNG preferred.</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default HospitalProfilePage;