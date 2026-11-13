import { useState, useMemo, useEffect } from "react";
import { flushSync } from "react-dom";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  FlaskConical, Search, ClipboardList, TestTube, FileCheck, Eye, Printer,
  AlertTriangle, CheckCircle2, Clock, Beaker, ArrowRight, IndianRupee,
  Upload, FileImage, FileText, Download, X, Plus, Trash2, Settings2, Edit, Ban,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { istDisplayDate, istDisplayDateTime } from "@/lib/datetime";
import { resolveLabReportBlob } from "@/lib/labReports";
import { generateLabReportPdfAsync } from "@/lib/labReportPdf";
import { useAuth } from "@/contexts/AuthContext";

import { loadLabReportConfig, classifyResult } from "@/lib/labReportConfig";
import { resolveReferenceRange } from "@/modules/diagnostics/rangeResolution";
import { useHospitalProfile } from "@/modules/diagnostics/useHospitalProfile";
import { labCategoryColors } from "@/data/mockDiagnosticsData";
import {
  useLabTestCatalog, useLabOrders,
  useUpdateLabOrderStatus, useUpdateLabOrderPayment, useSaveLabResults, useCancelLabOrder,
  useCreateTestCatalogItem, useUpdateTestCatalogItem, useDeleteTestCatalogItem,
} from "@/modules/diagnostics/hooks";

import type { LabTestCatalogItem } from "@/modules/diagnostics/types";
import { WalkInLabOrderDialog } from "@/components/diagnostics/WalkInLabOrderDialog";
import { DayCareCaseSearchDialog } from "@/components/diagnostics/DayCareCaseSearchDialog";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const statusColors: Record<string, string> = {
  Ordered: "bg-warning/10 text-warning border-warning/20",
  "Sample Collected": "bg-info/10 text-info border-info/20",
  "In Progress": "bg-primary/10 text-primary border-primary/20",
  Completed: "bg-success/10 text-success border-success/20",
  Cancelled: "bg-destructive/10 text-destructive border-destructive/20",

};

// Map DB lab order (snake_case via snakeToCamel) to display format
interface DisplayLabOrder {
  id: string;
  testName: string;
  category: string;
  priority: "Routine" | "Urgent";
  status: "Ordered" | "Sample Collected" | "In Progress" | "Completed" | "Cancelled";
  cancelledAt?: string | null;
  cancelledBy?: string | null;
  cancellationReason?: string | null;
  refundStatus?: string | null;

  price: number;
  paymentStatus?: string;
  paymentMode?: string | null;
  clinicalNotes?: string;
  orderedBy: string;
  orderedAt: string;
  orderedAtRaw?: string | null;
  patientName: string;
  patientRegNo: string;
  patientAge?: number | null;
  patientGender?: string | null;
  patientMobile?: string | null;
  patientAddress?: string | null;
  patientSource?: string;
  sampleId?: string;
  sampleType?: string;
  testType?: "single" | "panel";
  parameterCount?: number | null;
  reportId?: string;
  collectedBy?: string;
  sampleCollectedAt?: string | null;
  sampleCollectedAtRaw?: string | null;
  completedAt?: string | null;
  results?: { parameter: string; value: string; unit: string; normalRange: string; isAbnormal: boolean }[];
  reportNotes?: string;
  reportFileUrl?: string;
  reportFileName?: string;
}

function mapDbOrder(o: any): DisplayLabOrder {
  return {
    id: o.id,
    testName: o.testName,
    category: o.category,
    priority: o.priority,
    status: o.status,
    price: o.price,
    paymentStatus: o.paymentStatus,
    paymentMode: o.paymentMode,
    clinicalNotes: o.clinicalNotes,
    orderedBy: o.orderedBy,
    orderedAt: o.orderedAt ? new Date(o.orderedAt).toLocaleTimeString() : "",
    orderedAtRaw: o.orderedAt || null,
    patientName: o.patientName,
    patientRegNo: o.patientRegNo,
    patientAge: o.patientAge ?? null,
    patientGender: o.patientGender ?? null,
    patientMobile: o.patientMobile ?? null,
    patientAddress: o.patientAddress ?? null,
    patientSource: o.patientSource || "OPD",
    sampleId: o.sampleId || "",
    sampleType: o.sampleType || "",
    testType: o.testType === "panel" ? "panel" : "single",
    parameterCount: o.parameterCount ?? null,
    reportId: o.reportId || "",
    collectedBy: o.collectedBy || "",
    sampleCollectedAt: o.sampleCollectedAt ? new Date(o.sampleCollectedAt).toLocaleTimeString() : null,
    sampleCollectedAtRaw: o.sampleCollectedAt || null,
    completedAt: o.completedAt ? new Date(o.completedAt).toLocaleTimeString() : null,
    cancelledAt: o.cancelledAt || null,
    cancelledBy: o.cancelledBy || null,
    cancellationReason: o.cancellationReason || null,
    refundStatus: o.refundStatus || null,

    results: (o.results || []).map((r: any) => ({
      parameter: r.parameter,
      value: r.value || "",
      unit: r.unit || "",
      normalRange: r.normalRange || "",
      isAbnormal: r.isAbnormal || false,
    })),
    reportNotes: o.reportNotes,
    reportFileUrl: o.reportFileUrl || "",
    reportFileName: o.reportFileName || "",
  };
}

const Diagnostics = () => {
  const { data: labTestCatalog = [], isLoading: catalogLoading } = useLabTestCatalog();
  const { data: rawLabOrders = [], isLoading: ordersLoading, refetch: refetchOrders } = useLabOrders();
  const { data: hospitalProfile } = useHospitalProfile();
  const { profile, user } = useAuth();
  const signedByName = (profile?.full_name?.trim() || user?.email?.split("@")[0] || "").trim();

  const updateStatusMutation = useUpdateLabOrderStatus();
  const updatePaymentMutation = useUpdateLabOrderPayment();
  const saveResultsMutation = useSaveLabResults();
  const createTestMutation = useCreateTestCatalogItem();
  const updateTestMutation = useUpdateTestCatalogItem();
  const deleteTestMutation = useDeleteTestCatalogItem();

  const allLabOrders = useMemo(() => rawLabOrders.map(mapDbOrder), [rawLabOrders]);

  const defaultCategories = ["Blood", "Urine", "Radiology", "Serology"];
  const categoryEmojis: Record<string, string> = { Blood: "🩸", Urine: "🧪", Radiology: "📷", Serology: "🔬" };
  const allCategories = useMemo(() => {
    const fromCatalog = labTestCatalog.map((t: any) => t.category || t.category);
    const fromOrders = rawLabOrders.map((o: any) => o.category);
    const all = new Set([...defaultCategories, ...fromCatalog, ...fromOrders]);
    return Array.from(all).filter(Boolean);
  }, [labTestCatalog, rawLabOrders]);

  const [activeTab, setActiveTab] = useState("pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");

  // Result entry dialog
  const [resultOrder, setResultOrder] = useState<DisplayLabOrder | null>(null);
  const [reportNotes, setReportNotes] = useState("");
  const [reportFile, setReportFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  // Manual parameter values entered by the lab technician (non-radiology)
  const [resultValues, setResultValues] = useState<
    { parameter: string; value: string; unit: string; normalRange: string; isAbnormal: boolean }[]
  >([]);

  // Report view dialog
  const [viewOrder, setViewOrder] = useState<DisplayLabOrder | null>(null);
  const [printOrder, setPrintOrder] = useState<DisplayLabOrder | null>(null);
  const [reportPreview, setReportPreview] = useState<{ url: string; fileName: string; mimeType: string; blob: Blob } | null>(null);
  const [reportPreviewLoading, setReportPreviewLoading] = useState(false);

  // Payment dialog
  const [paymentOrder, setPaymentOrder] = useState<DisplayLabOrder | null>(null);
  const [paymentMode, setPaymentMode] = useState<"Cash" | "UPI" | "Card" | "Credit">("Cash");

  // Test catalog management
  const [catalogTab, setCatalogTab] = useState<string>("all");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [showAddTest, setShowAddTest] = useState(false);
  const [showWalkIn, setShowWalkIn] = useState(false);
  const [showDayCare, setShowDayCare] = useState(false);
  const [editTest, setEditTest] = useState<LabTestCatalogItem | null>(null);
  const [testForm, setTestForm] = useState({ name: "", category: "Blood" as string, price: "", testType: "single" as "single" | "panel", sampleType: "", tatHours: "", description: "" });
  const [testParams, setTestParams] = useState<{ name: string; unit: string; resultType: string; ranges: { normalRange: string; sex: string; minAge: number | null; maxAge: string | null }[] }[]>([]);

  const pendingOrders = useMemo(() =>
    allLabOrders.filter((o) => o.status !== "Completed" && o.status !== "Cancelled"), [allLabOrders]
  );

  const completedOrders = useMemo(() =>
    allLabOrders.filter((o) => o.status === "Completed"), [allLabOrders]
  );

  const cancelledOrders = useMemo(() =>
    allLabOrders.filter((o) => o.status === "Cancelled"), [allLabOrders]
  );


  const filterOrders = (orders: DisplayLabOrder[]) =>
    orders.filter((o) => {
      const matchSearch = !searchQuery ||
        o.patientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        o.patientRegNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
        o.testName.toLowerCase().includes(searchQuery.toLowerCase());
      const matchCategory = categoryFilter === "all" || o.category === categoryFilter;
      const matchPriority = priorityFilter === "all" || o.priority === priorityFilter;
      return matchSearch && matchCategory && matchPriority;
    });

  const filteredPending = filterOrders(pendingOrders);
  const filteredCompleted = filterOrders(completedOrders);
  const filteredCancelled = filterOrders(cancelledOrders);

  // Cancellation
  const [cancelOrder, setCancelOrder] = useState<DisplayLabOrder | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [refundStatus, setRefundStatus] = useState("Refund Pending");
  const cancelMutation = useCancelLabOrder();

  const handleOpenCancel = (order: DisplayLabOrder) => {
    setCancelReason("");
    setRefundStatus("Refund Pending");
    setCancelOrder(order);
  };

  const handleConfirmCancel = () => {
    if (!cancelOrder || !cancelReason.trim()) return;
    const paid = cancelOrder.paymentStatus === "Paid" || cancelOrder.paymentStatus === "Credit";
    cancelMutation.mutate(
      {
        id: cancelOrder.id,
        reason: cancelReason.trim(),
        cancelledBy: signedByName || "Lab Staff",
        refundStatus: paid ? refundStatus : null,
      },
      {
        onSuccess: () => {
          toast.success(`${cancelOrder.testName} cancelled for ${cancelOrder.patientName}`);
          setCancelOrder(null);
          refetchOrders();
        },
        onError: (e: any) => toast.error(e?.message || "Could not cancel this test"),
      }
    );
  };


  const orderedCount = allLabOrders.filter((o) => o.status === "Ordered").length;
  const sampleCollectedCount = allLabOrders.filter((o) => o.status === "Sample Collected").length;
  const inProgressCount = allLabOrders.filter((o) => o.status === "In Progress").length;
  const completedCount = completedOrders.length;

  // Payment: show payment dialog before accepting (collecting sample)
  // Falls back to the catalog price when the order was created before pricing existed
  const resolvePrice = (order: DisplayLabOrder): number => {
    const stored = Number(order.price) || 0;
    if (stored > 0) return stored;
    const match = (labTestCatalog as any[]).find(
      (t) => (t.name || "").toLowerCase() === (order.testName || "").toLowerCase()
    );
    return Number(match?.price) || 0;
  };

  const handleAcceptOrder = (order: DisplayLabOrder) => {
    if (order.paymentStatus === "Paid" || order.paymentStatus === "Credit") {
      updateStatusMutation.mutate({ id: order.id, status: "Sample Collected", extraFields: { collected_by: signedByName || "Lab Staff" } }, {
        onSuccess: () => { toast.success(`Sample collected for ${order.testName} — ${order.patientName}`); refetchOrders(); },
      });
    } else {
      setPaymentOrder(order);
      setPaymentMode("Cash");
    }
  };

  const handleConfirmPayment = () => {
    if (!paymentOrder) return;
    const amount = resolvePrice(paymentOrder);
    updatePaymentMutation.mutate({ id: paymentOrder.id, paymentMode, price: amount }, {
      onSuccess: () => {
        toast.success(
          paymentMode === "Credit"
            ? `₹${amount} booked to credit for ${paymentOrder.patientName}`
            : `Payment ₹${amount} received via ${paymentMode}`
        );
        updateStatusMutation.mutate({ id: paymentOrder.id, status: "Sample Collected", extraFields: { collected_by: signedByName || "Lab Staff" } }, {
          onSuccess: () => { toast.success(`Sample collected for ${paymentOrder.testName}`); refetchOrders(); },
        });
      },
    });
    setPaymentOrder(null);
  };

  const handleStartProcessing = (order: DisplayLabOrder) => {
    updateStatusMutation.mutate({ id: order.id, status: "In Progress" }, {
      onSuccess: () => { toast.success(`Processing started for ${order.testName}`); refetchOrders(); },
    });
  };

  const handleOpenResultEntry = (order: DisplayLabOrder) => {
    try {
      if (order.category !== "Radiology") {
        const test = (labTestCatalog as any[]).find((t) => t.name?.toLowerCase() === order.testName.toLowerCase());
        for (const parameter of test?.parameters || []) resolveReferenceRange(parameter.ranges || [], order.patientAge, order.patientGender);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Reference ranges require laboratory review");
      return;
    }
    setResultOrder(order);
    setReportNotes("");
    setReportFile(null);
    // Pre-fill parameter rows from the test catalog (skip for Radiology — file upload only)
    if (order.category !== "Radiology") {
      const match = (labTestCatalog as any[]).find(
        (t) => t.name?.toLowerCase() === order.testName.toLowerCase()
      );
      const params = (match?.parameters || []) as any[];
      setResultValues(
        params.length
          ? params.map((p) => ({
              parameter: p.name,
              value: "",
              unit: p.unit || "",
              normalRange: resolveReferenceRange(p.ranges || [], order.patientAge, order.patientGender),
              isAbnormal: false,
            }))
          : [{ parameter: "", value: "", unit: "", normalRange: "", isAbnormal: false }]
      );
    } else {
      setResultValues([]);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setReportFile(file);
    e.target.value = "";
  };

  const handleSaveResults = async () => {
    if (!resultOrder) return;
    const isRadiology = resultOrder.category === "Radiology";

    if (isRadiology && !reportFile) {
      toast.error("Please upload a report file");
      return;
    }

    const filledResults = resultValues.filter((r) => r.parameter.trim() && r.value.trim());
    if (!isRadiology && filledResults.length === 0 && !reportFile) {
      toast.error("Enter at least one parameter value or upload a report file");
      return;
    }

    setUploading(true);
    try {
      // Upload to private storage; path begins with lab order id so the
      // storage RLS policy can join lab_orders to enforce hospital isolation.
      let filePath: string | undefined;
      let fileLabel: string | undefined;

      if (reportFile) {
        const safeName = reportFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        filePath = `${resultOrder.id}/${Date.now()}-${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from("lab-reports")
          .upload(filePath, reportFile);
        if (uploadError) throw uploadError;
        fileLabel = reportFile.name;
      } else if (!isRadiology && filledResults.length > 0) {
        // Resolve the signer name — prefer profile.full_name, then session
        // user metadata, then email local-part. Guarantees a non-empty value
        // so the digital signature always renders on the PDF.
        let resolvedSigner = signedByName;
        if (!resolvedSigner) {
          const { data: sess } = await supabase.auth.getUser();
          const meta = (sess?.user?.user_metadata ?? {}) as Record<string, any>;
          resolvedSigner =
            (meta.full_name as string) ||
            (meta.name as string) ||
            (sess?.user?.email ? sess.user.email.split("@")[0] : "") ||
            "Lab Technician";
        }
        // Auto-generate a PDF report from the entered parameter values
        const pdfBlob = await generateLabReportPdfAsync({
          testName: resultOrder.testName,
          testType: resultOrder.testType,
          category: resultOrder.category,
          hospital: hospitalProfile,
          config: { ...loadLabReportConfig(), ...(hospitalProfile?.reportConfig || {}) },
          patientName: resultOrder.patientName,
          patientRegNo: resultOrder.patientRegNo,
          patientAge: resultOrder.patientAge != null ? String(resultOrder.patientAge) : "—",
          patientGender: resultOrder.patientGender || "—",
          patientMobile: resultOrder.patientMobile || "—",
          patientAddress: resultOrder.patientAddress || "—",
          uhid: resultOrder.patientRegNo,
          sampleId: resultOrder.sampleId,
          sampleType: resultOrder.sampleType,
          sampleCollectedAt: resultOrder.sampleCollectedAtRaw ? istDisplayDateTime(resultOrder.sampleCollectedAtRaw) : undefined,
          registeredAt: resultOrder.orderedAtRaw ? istDisplayDateTime(resultOrder.orderedAtRaw) : resultOrder.orderedAt,
          collectedBy: resultOrder.collectedBy || resolvedSigner,
          collectionLocation: hospitalProfile?.name,
          patientSource: resultOrder.patientSource || "OPD",
          opIpNumber: `${resultOrder.patientSource || "OPD"} · ${resultOrder.patientRegNo}`,
          reportId: resultOrder.reportId || resultOrder.sampleId,
          orderedBy: resultOrder.orderedBy,
          priority: resultOrder.priority,
          orderedAt: resultOrder.orderedAtRaw ? istDisplayDateTime(resultOrder.orderedAtRaw) : resultOrder.orderedAt,
          completedAt: istDisplayDateTime(),
          price: resultOrder.price,
          paymentStatus: resultOrder.paymentStatus,
          paymentMode: resultOrder.paymentMode,
          department: resultOrder.category,
          reportNotes,
          clinicalNotes: resultOrder.clinicalNotes,
          results: filledResults,
          signedByName: resolvedSigner,
          signedByRole: "Lab Technician",
        });
        const fileName = `lab-report-${resultOrder.patientRegNo || resultOrder.id}-${Date.now()}.pdf`;
        filePath = `${resultOrder.id}/${fileName}`;
        const { error: uploadError } = await supabase.storage
          .from("lab-reports")
          .upload(filePath, pdfBlob, { contentType: "application/pdf" });
        if (uploadError) throw uploadError;
        fileLabel = fileName;
      }

      // Persist the storage path (not a public URL); viewers create
      // short-lived signed URLs on demand.
      const resultRows = isRadiology
        ? []
        : filledResults.map((r) => ({
            parameter: r.parameter,
            value: r.value,
            unit: r.unit,
            normal_range: r.normalRange,
            is_abnormal: r.isAbnormal || classifyResult(r.value, r.normalRange, r.isAbnormal).isAbnormal,
          }));


      saveResultsMutation.mutate({
        labOrderId: resultOrder.id,
        results: resultRows as any,
        reportNotes: reportNotes ?? "",
        reportFileUrl: filePath,
        reportFileName: fileLabel,
      }, {
        onSuccess: () => {
          toast.success(`Report completed for ${resultOrder.testName} — ${resultOrder.patientName}`);
          setResultOrder(null);
          refetchOrders();
        },
      });
    } catch (err: any) {
      toast.error(err.message || "Failed to upload report file");
    } finally {
      setUploading(false);
    }
  };

  const handlePrintReport = (order: DisplayLabOrder) => {
    if ((!order.results || order.results.length === 0) && !order.reportNotes) {
      toast.error("No printable lab results available");
      return;
    }

    const clearPrintReport = () => setPrintOrder(null);
    window.addEventListener("afterprint", clearPrintReport, { once: true });

    try {
      flushSync(() => setPrintOrder(order));
      window.print();
    } catch (err: any) {
      window.removeEventListener("afterprint", clearPrintReport);
      clearPrintReport();
      toast.error(err.message || "Unable to open print preview");
    }
  };

  useEffect(() => {
    if (!viewOrder?.reportFileUrl) {
      setReportPreview(null);
      setReportPreviewLoading(false);
      return;
    }

    let active = true;
    let objectUrl: string | null = null;

    setReportPreview(null);
    setReportPreviewLoading(true);

    resolveLabReportBlob(viewOrder.reportFileUrl)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setReportPreview({
          url: objectUrl,
          fileName: viewOrder.reportFileName || "lab-report.pdf",
          mimeType: blob.type || "application/octet-stream",
          blob,
        });
      })
      .catch((err: any) => {
        if (active) toast.error(err.message || "Unable to load report");
      })
      .finally(() => {
        if (active) setReportPreviewLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [viewOrder?.id, viewOrder?.reportFileUrl, viewOrder?.reportFileName]);

  const getFileIcon = (type: string) => {
    if (type.startsWith("image/")) return <FileImage className="h-4 w-4 text-info" />;
    return <FileText className="h-4 w-4 text-warning" />;
  };

  // ─── Test Catalog CRUD ───
  const filteredCatalog = labTestCatalog.filter((t: any) => {
    const matchCat = catalogTab === "all" || t.category === catalogTab;
    const matchSearch = !catalogSearch || t.name.toLowerCase().includes(catalogSearch.toLowerCase());
    return matchCat && matchSearch;
  });

  const emptyParam = () => ({ name: "", unit: "", resultType: "numeric", ranges: [{ normalRange: "", sex: "any", minAge: null as number | null, maxAge: null as string | null }] });

  const openAddTest = () => {
    setTestForm({ name: "", category: "Blood", price: "", testType: "single", sampleType: "", tatHours: "", description: "" });
    setTestParams([emptyParam()]);
    setEditTest(null);
    setShowAddTest(true);
  };

  const openEditTest = (test: LabTestCatalogItem) => {
    setTestForm({
      name: test.name,
      category: test.category,
      price: String(test.price),
      testType: (test as any).testType === "panel" ? "panel" : "single",
      sampleType: (test as any).sampleType || "",
      tatHours: (test as any).tatHours != null ? String((test as any).tatHours) : "",
      description: (test as any).description || "",
    });
    setTestParams(
      (test.parameters || []).length > 0
        ? (test.parameters || []).map((p: any) => ({
            name: p.name, unit: p.unit || "", resultType: p.resultType || "numeric",
            ranges: (p.ranges || []).map((r: any) => ({
              normalRange: r.normalRange || r.normal_range || "", sex: r.sex || "any", minAge: r.minAge ?? null, maxAge: r.maxAge ?? null,
            })),
          }))
        : [emptyParam()]
    );
    setEditTest(test);
    setShowAddTest(true);
  };

  const addParamRow = () => setTestParams((prev) => [...prev, emptyParam()]);
  const removeParamRow = (idx: number) => setTestParams((prev) => prev.filter((_, i) => i !== idx));
  const updateParamRow = (idx: number, field: string, value: string) => {
    setTestParams((prev) => prev.map((p, i) => i === idx ? { ...p, [field]: value } : p));
  };
  const moveParamRow = (idx: number, dir: -1 | 1) => {
    setTestParams((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleSaveTest = () => {
    if (!testForm.name.trim()) { toast.error("Test name is required"); return; }
    if (!testForm.price || Number(testForm.price) <= 0) { toast.error("Valid price is required"); return; }
    const validParams = testParams.filter((p) => p.name.trim());
    if (testForm.testType === "panel" && validParams.length === 0) {
      toast.error("A panel/profile needs at least one parameter"); return;
    }
    const paramsSave = validParams.map((p, pi) => ({
      name: p.name, unit: p.unit,
      result_type: (p.resultType || "numeric") as any,
      display_order: pi,
      ranges: p.ranges.filter((r) => r.normalRange.trim()).map((r) => ({
        normal_range: r.normalRange, sex: r.sex || "any", min_age: r.minAge ?? null, max_age: r.maxAge ?? null,
      })),
    }));

    const base = {
      name: testForm.name,
      category: testForm.category as any,
      price: Number(testForm.price),
      testType: testForm.testType,
      sampleType: testForm.sampleType || null,
      tatHours: testForm.tatHours ? Number(testForm.tatHours) : null,
      description: testForm.description || null,
    } as any;

    if (editTest) {
      updateTestMutation.mutate({
        id: editTest.id,
        updates: base,
        parameters: paramsSave,
      }, {
        onSuccess: () => { toast.success(`Test "${testForm.name}" updated`); setShowAddTest(false); },
        onError: (err: any) => toast.error(err.message || "Failed to update test"),
      });
    } else {
      createTestMutation.mutate({
        item: base,
        parameters: paramsSave,
      }, {
        onSuccess: () => { toast.success(`Test "${testForm.name}" added to catalog`); setShowAddTest(false); },
        onError: (err: any) => toast.error(err.message || "Failed to add test"),
      });
    }
  };

  const handleDeleteTest = (test: LabTestCatalogItem) => {
    if (!confirm(`Delete "${test.name}" from catalog?`)) return;
    deleteTestMutation.mutate(test.id, {
      onSuccess: () => toast.success(`"${test.name}" deleted`),
      onError: (err: any) => toast.error(err.message || "Failed to delete test"),
    });
  };

  if (ordersLoading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto animate-fade-in">
        <div className="text-center py-16 text-muted-foreground">
          <FlaskConical className="h-12 w-12 mx-auto mb-3 opacity-30 animate-pulse" />
          <p className="text-sm">Loading diagnostics data...</p>
        </div>
      </div>
    );
  }

  return (
    <>
    {printOrder && <PrintableLabReport order={printOrder} />}
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto animate-fade-in">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-display font-bold text-foreground">Diagnostics</h1>
          <p className="text-sm text-muted-foreground">Lab workflow — Doctor prescribes → Lab executes → Report returns</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setShowDayCare(true)}>
            <Search className="h-4 w-4 mr-1.5" /> Day Care case
          </Button>
          <Button onClick={() => setShowWalkIn(true)}>
            <Plus className="h-4 w-4 mr-1.5" /> Walk-in Lab Test
          </Button>
        </div>
      </div>

      <DayCareCaseSearchDialog open={showDayCare} onOpenChange={setShowDayCare} />

      <WalkInLabOrderDialog
        open={showWalkIn}
        onOpenChange={setShowWalkIn}
        catalog={labTestCatalog as LabTestCatalogItem[]}
        onCreated={() => { refetchOrders(); setActiveTab("pending"); }}
      />

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <SummaryCard label="Ordered" value={orderedCount} icon={<ClipboardList className="h-4 w-4" />} accent="text-warning" />
        <SummaryCard label="Sample Collected" value={sampleCollectedCount} icon={<TestTube className="h-4 w-4" />} accent="text-info" />
        <SummaryCard label="In Progress" value={inProgressCount} icon={<Beaker className="h-4 w-4" />} accent="text-primary" />
        <SummaryCard label="Reports Ready" value={completedCount} icon={<FileCheck className="h-4 w-4" />} accent="text-success" />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search patient, reg no, test..." className="pl-9 h-10" />
        </div>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-[150px]"><SelectValue placeholder="Category" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {allCategories.map((cat) => (
              <SelectItem key={cat} value={cat}>{categoryEmojis[cat] ? `${categoryEmojis[cat]} ` : ""}{cat}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="w-[130px]"><SelectValue placeholder="Priority" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Priority</SelectItem>
            <SelectItem value="Routine">Routine</SelectItem>
            <SelectItem value="Urgent">Urgent</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-4 flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="pending"><Clock className="h-4 w-4 mr-1.5" /> Pending ({pendingOrders.length})</TabsTrigger>
          <TabsTrigger value="completed"><CheckCircle2 className="h-4 w-4 mr-1.5" /> Completed ({completedOrders.length})</TabsTrigger>
          <TabsTrigger value="cancelled"><Ban className="h-4 w-4 mr-1.5" /> Cancelled ({cancelledOrders.length})</TabsTrigger>
          <TabsTrigger value="catalog"><Settings2 className="h-4 w-4 mr-1.5" /> Test Catalog ({labTestCatalog.length})</TabsTrigger>

        </TabsList>

        {/* Pending Orders */}
        <TabsContent value="pending">
          {filteredPending.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <FlaskConical className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No pending lab orders</p>
              <p className="text-xs mt-1">Orders from doctor consultations will appear here</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPending.map((order) => (
                <div key={order.id} className="bg-card rounded-xl border border-border p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1.5">
                        <h3 className="text-sm font-semibold text-foreground">{order.testName}</h3>
                        <Badge variant="outline" className={cn("text-[10px]", labCategoryColors[order.category])}>{order.category}</Badge>
                        {order.priority === "Urgent" && (
                          <Badge variant="outline" className="text-[10px] text-destructive border-destructive/30 bg-destructive/10">
                            <AlertTriangle className="h-3 w-3 mr-0.5" /> Urgent
                          </Badge>
                        )}
                        <Badge variant="outline" className={cn("text-[10px]", statusColors[order.status])}>{order.status}</Badge>
                        <Badge variant="outline" className="text-[10px] text-info border-info/20 bg-info/10">
                          {order.patientSource || "OPD"}
                        </Badge>
                        {order.sampleId && (
                          <Badge variant="outline" className="text-[10px] font-mono text-foreground">
                            {order.sampleId}
                          </Badge>
                        )}
                        {order.sampleType && (
                          <Badge variant="outline" className="text-[10px] text-muted-foreground">
                            {order.sampleType}
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[10px] text-foreground">
                          <IndianRupee className="h-3 w-3 mr-0.5" /> ₹{resolvePrice(order).toLocaleString("en-IN")}
                        </Badge>
                        {order.paymentStatus === "Paid" && (
                          <Badge variant="outline" className="text-[10px] text-success border-success/20 bg-success/10">
                            <CheckCircle2 className="h-3 w-3 mr-0.5" /> Paid ({order.paymentMode})
                          </Badge>
                        )}
                        {order.paymentStatus === "Credit" && (
                          <Badge variant="outline" className="text-[10px] text-warning border-warning/20 bg-warning/10">
                            Credit ({order.paymentMode})
                          </Badge>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span><strong className="text-foreground">Patient:</strong> {order.patientName}</span>
                        <span><strong className="text-foreground">Reg:</strong> {order.patientRegNo}</span>
                        <span><strong className="text-foreground">Doctor:</strong> {order.orderedBy}</span>
                        <span><strong className="text-foreground">Ordered:</strong> {order.orderedAt}</span>
                        <span><strong className="text-foreground">Sample ID:</strong> <span className="font-mono">{order.sampleId || "—"}</span></span>
                        <span><strong className="text-foreground">Sample Type:</strong> {order.sampleType || "—"}</span>
                        <span><strong className="text-foreground">Source:</strong> {order.patientSource || "OPD"}</span>
                        <span><strong className="text-foreground">Collected:</strong> {order.sampleCollectedAt ? `${order.sampleCollectedAt}${order.collectedBy ? ` · ${order.collectedBy}` : ""}` : "Pending"}</span>
                      </div>
                      {order.clinicalNotes && (
                        <p className="text-xs text-muted-foreground mt-1.5 bg-muted/50 rounded px-2 py-1">
                          📋 {order.clinicalNotes}
                        </p>
                      )}
                      {order.sampleCollectedAt && (
                        <p className="text-xs text-info mt-1">Sample collected at {order.sampleCollectedAt}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {order.status === "Ordered" && (
                        <Button size="sm" variant="outline" onClick={() => handleAcceptOrder(order)}>
                          <IndianRupee className="h-3.5 w-3.5 mr-1" /> Accept & Collect
                        </Button>
                      )}
                      {order.status === "Sample Collected" && (
                        <Button size="sm" variant="outline" onClick={() => handleStartProcessing(order)}>
                          <Beaker className="h-3.5 w-3.5 mr-1" /> Start Processing
                        </Button>
                      )}
                      {order.status === "In Progress" && (
                        <Button size="sm" onClick={() => handleOpenResultEntry(order)}>
                          <ArrowRight className="h-3.5 w-3.5 mr-1" /> Enter Results
                        </Button>
                      )}
                      {(order.status === "Ordered" || order.status === "Sample Collected") && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleOpenCancel(order)}
                        >
                          <Ban className="h-3.5 w-3.5 mr-1" /> Cancel Test
                        </Button>
                      )}
                    </div>

                  </div>
                  {/* Visual workflow stepper */}
                  <div className="flex items-center gap-1 mt-3 pt-3 border-t border-border">
                    <StepIndicator label="Ordered" active={true} done={order.status !== "Ordered"} />
                    <div className={cn("flex-1 h-0.5", order.status !== "Ordered" ? "bg-success" : "bg-border")} />
                    <StepIndicator label="Payment" active={order.paymentStatus === "Paid"} done={order.paymentStatus === "Paid"} />
                    <div className={cn("flex-1 h-0.5", order.status !== "Ordered" ? "bg-success" : "bg-border")} />
                    <StepIndicator label="Sample" active={order.status === "Sample Collected" || order.status === "In Progress"} done={order.status === "In Progress"} />
                    <div className={cn("flex-1 h-0.5", order.status === "In Progress" ? "bg-success" : "bg-border")} />
                    <StepIndicator label="Processing" active={order.status === "In Progress"} done={false} />
                    <div className="flex-1 h-0.5 bg-border" />
                    <StepIndicator label="Report" active={false} done={false} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Completed Reports */}
        <TabsContent value="completed">
          {filteredCompleted.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <FileCheck className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No completed reports yet</p>
            </div>
          ) : (
            <div className="bg-card rounded-xl border border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Test</TableHead>
                    <TableHead>Sample ID</TableHead>
                    <TableHead>Report ID</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Patient</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Ordered By</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Completed</TableHead>
                    <TableHead>Abnormal</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCompleted.map((order) => {
                    const hasAbnormal = order.results?.some((r) => r.isAbnormal);
                    return (
                      <TableRow key={order.id}>
                        <TableCell className="font-medium text-foreground text-sm">{order.testName}</TableCell>
                        <TableCell className="text-xs font-mono">{order.sampleId || "—"}</TableCell>
                        <TableCell className="text-xs font-mono">{order.reportId || "—"}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={cn("text-[10px]", labCategoryColors[order.category])}>{order.category}</Badge>
                        </TableCell>
                        <TableCell>
                          <p className="text-sm text-foreground">{order.patientName}</p>
                          <p className="text-xs text-muted-foreground font-mono">{order.patientRegNo}</p>
                        </TableCell>
                        <TableCell className="text-xs">{order.patientSource || "OPD"}</TableCell>
                        <TableCell className="text-sm">{order.orderedBy}</TableCell>
                        <TableCell className="text-sm font-medium">₹{order.price}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={cn("text-[10px]", order.priority === "Urgent" ? "text-destructive border-destructive/30" : "text-muted-foreground")}>{order.priority}</Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{order.completedAt}</TableCell>
                        <TableCell>
                          {hasAbnormal ? (
                            <Badge variant="outline" className="text-[10px] text-destructive border-destructive/30 bg-destructive/10">
                              <AlertTriangle className="h-3 w-3 mr-0.5" /> Yes
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-success border-success/20">Normal</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right space-x-1">
                          <Button size="sm" variant="ghost" onClick={() => setViewOrder(order)}>
                            <Eye className="h-3.5 w-3.5 mr-1" /> View
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => handlePrintReport(order)}>
                            <Printer className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {/* ─── Test Catalog Management ─── */}
        <TabsContent value="catalog">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={catalogSearch} onChange={(e) => setCatalogSearch(e.target.value)} placeholder="Search tests..." className="pl-9 h-10" />
            </div>
            <Select value={catalogTab} onValueChange={setCatalogTab}>
              <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {allCategories.map((cat) => (
                  <SelectItem key={cat} value={cat}>{categoryEmojis[cat] ? `${categoryEmojis[cat]} ` : ""}{cat}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" onClick={openAddTest}><Plus className="h-3.5 w-3.5 mr-1" /> Add Test</Button>
          </div>

          {catalogLoading ? (
            <div className="text-center py-12 text-muted-foreground text-sm">Loading catalog...</div>
          ) : filteredCatalog.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <FlaskConical className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No tests in catalog</p>
              <p className="text-xs mt-1">Add tests to make them available for ordering in consultations</p>
            </div>
          ) : (
            <div className="bg-card rounded-xl border border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Test Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Price (₹)</TableHead>
                    <TableHead>Parameters</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCatalog.map((test: any) => (
                    <TableRow key={test.id}>
                      <TableCell className="font-medium text-foreground">
                        <div className="flex items-center gap-2">
                          <span>{test.name}</span>
                          {test.testType === "panel" && (
                            <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/20">
                              Panel · {(test.parameters || []).length}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn("text-[10px]", labCategoryColors[test.category])}>{test.category}</Badge>
                      </TableCell>
                      <TableCell className="font-mono">₹{test.price}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {(test.parameters || []).length > 0
                          ? (test.parameters || []).map((p: any) => p.name).join(", ")
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right space-x-1">
                        <Button size="sm" variant="ghost" onClick={() => openEditTest(test)}>
                          <Edit className="h-3.5 w-3.5 mr-1" /> Edit
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDeleteTest(test)}>
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {/* Cancelled Orders — audit history */}
        <TabsContent value="cancelled">
          {filteredCancelled.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <Ban className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No cancelled tests</p>
            </div>
          ) : (
            <div className="bg-card rounded-xl border border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Test</TableHead>
                    <TableHead>Sample ID</TableHead>
                    <TableHead>Patient</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Payment / Refund</TableHead>
                    <TableHead>Cancelled By</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Cancelled At</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCancelled.map((order) => (
                    <TableRow key={order.id}>
                      <TableCell className="text-xs font-medium">{order.testName}</TableCell>
                      <TableCell className="text-xs font-mono">{order.sampleId || "—"}</TableCell>
                      <TableCell className="text-xs">{order.patientName} <span className="text-muted-foreground">({order.patientRegNo})</span></TableCell>
                      <TableCell className="text-xs">{order.patientSource || "OPD"}</TableCell>
                      <TableCell className="text-xs">₹{resolvePrice(order).toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-xs">
                        {order.paymentStatus === "Paid" || order.paymentStatus === "Credit" ? (
                          <Badge variant="outline" className="text-[10px] text-warning border-warning/20 bg-warning/10">
                            {order.refundStatus || "Refund Pending"}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">No payment</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">{order.cancelledBy || "—"}</TableCell>
                      <TableCell className="text-xs max-w-[220px] truncate" title={order.cancellationReason || ""}>{order.cancellationReason || "—"}</TableCell>
                      <TableCell className="text-xs">{order.cancelledAt ? istDisplayDateTime(order.cancelledAt) : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Cancel Test Confirmation */}
      <Dialog open={!!cancelOrder} onOpenChange={(v) => !v && setCancelOrder(null)}>
        <DialogContent className="max-w-md">
          {cancelOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Ban className="h-4 w-4 text-destructive" /> Cancel Lab Test
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-1 text-xs">
                  <div><strong className="text-foreground">Test:</strong> {cancelOrder.testName}</div>
                  <div><strong className="text-foreground">Patient:</strong> {cancelOrder.patientName} ({cancelOrder.patientRegNo})</div>
                  <div><strong className="text-foreground">Status:</strong> {cancelOrder.status}</div>
                  <div><strong className="text-foreground">Cancelled by:</strong> {signedByName || "Lab Staff"}</div>
                </div>
                {(cancelOrder.paymentStatus === "Paid" || cancelOrder.paymentStatus === "Credit") && (
                  <div className="space-y-1.5">
                    <Label className="text-xs">Refund / Adjustment Status</Label>
                    <Select value={refundStatus} onValueChange={setRefundStatus}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Refund Pending">Refund Pending</SelectItem>
                        <SelectItem value="Refunded">Refunded</SelectItem>
                        <SelectItem value="Adjusted to Next Bill">Adjusted to Next Bill</SelectItem>
                        <SelectItem value="No Refund">No Refund</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground">
                      ₹{resolvePrice(cancelOrder).toLocaleString("en-IN")} was already collected ({cancelOrder.paymentMode || cancelOrder.paymentStatus}).
                    </p>
                  </div>
                )}
                {cancelOrder.status === "Sample Collected" && (
                  <p className="text-xs text-warning bg-warning/10 border border-warning/20 rounded px-2 py-1.5">
                    Sample {cancelOrder.sampleId || ""} is already collected — it will be marked cancelled and blocked from further processing.
                  </p>
                )}
                <div className="space-y-1.5">
                  <Label className="text-xs">Cancellation Reason <span className="text-destructive">*</span></Label>
                  <Textarea
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Why is this test being cancelled?"
                    rows={3}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setCancelOrder(null)}>Keep Test</Button>
                <Button
                  variant="destructive"
                  disabled={!cancelReason.trim() || cancelMutation.isPending}
                  onClick={handleConfirmCancel}
                >
                  Confirm Cancellation
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Payment Summary Dialog */}

      <Dialog open={!!paymentOrder} onOpenChange={(v) => !v && setPaymentOrder(null)}>
        <DialogContent className="max-w-md">
          {paymentOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display flex items-center gap-2">
                  <IndianRupee className="h-5 w-5 text-primary" /> Payment Summary
                </DialogTitle>
              </DialogHeader>

              <div className="bg-muted/50 rounded-lg p-4 space-y-3">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div><span className="text-muted-foreground">Patient:</span> <strong className="text-foreground">{paymentOrder.patientName}</strong></div>
                  <div><span className="text-muted-foreground">Reg No:</span> <strong className="text-foreground font-mono">{paymentOrder.patientRegNo}</strong></div>
                  <div><span className="text-muted-foreground">Source:</span> <strong className="text-foreground">{paymentOrder.patientSource || "OPD"}</strong></div>
                  <div><span className="text-muted-foreground">Test:</span> <strong className="text-foreground">{paymentOrder.testName}</strong></div>
                  <div><span className="text-muted-foreground">Category:</span> <strong className="text-foreground">{paymentOrder.category}</strong></div>
                  <div><span className="text-muted-foreground">Priority:</span> <strong className={paymentOrder.priority === "Urgent" ? "text-destructive" : "text-foreground"}>{paymentOrder.priority}</strong></div>
                  <div><span className="text-muted-foreground">Ordered By:</span> <strong className="text-foreground">{paymentOrder.orderedBy}</strong></div>
                </div>

                <div className="border-t border-border pt-3 mt-3">
                  <div className="flex items-center justify-between text-lg font-bold">
                    <span className="text-foreground">Total Amount</span>
                    <span className="text-primary">₹{resolvePrice(paymentOrder).toLocaleString("en-IN")}</span>
                  </div>
                  {resolvePrice(paymentOrder) === 0 && (
                    <p className="text-xs text-warning mt-1">No price configured for this test in the catalog.</p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-medium">Payment Mode</Label>
                <div className="grid grid-cols-4 gap-2">
                  {([
                    { mode: "Cash", label: "💵 Cash" },
                    { mode: "UPI", label: "📱 UPI" },
                    { mode: "Card", label: "💳 Card" },
                    { mode: "Credit", label: "🧾 Credit" },
                  ] as const).map((m) => (
                    <Button
                      key={m.mode}
                      variant={paymentMode === m.mode ? "default" : "outline"}
                      className="w-full text-xs px-1"
                      onClick={() => setPaymentMode(m.mode)}
                    >
                      {m.label}
                    </Button>
                  ))}
                </div>
                {paymentMode === "Credit" && (
                  <p className="text-xs text-muted-foreground">Credit: amount will be billed later; sample collection proceeds.</p>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setPaymentOrder(null)}>Cancel</Button>
                <Button onClick={handleConfirmPayment}>
                  <CheckCircle2 className="h-4 w-4 mr-1.5" />
                  {paymentMode === "Credit"
                    ? `Bill ₹${resolvePrice(paymentOrder).toLocaleString("en-IN")} to Credit & Collect`
                    : `Confirm ₹${resolvePrice(paymentOrder).toLocaleString("en-IN")} & Collect Sample`}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Result Entry Dialog with File Upload */}
      <Dialog open={!!resultOrder} onOpenChange={(v) => !v && setResultOrder(null)}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          {resultOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display flex items-center gap-2">
                  <Beaker className="h-5 w-5 text-primary" /> Enter Results
                </DialogTitle>
                <div className="flex flex-wrap gap-2 mt-1">
                  <Badge variant="outline" className="text-xs">{resultOrder.testName}</Badge>
                  <Badge variant="outline" className={cn("text-xs", labCategoryColors[resultOrder.category])}>{resultOrder.category}</Badge>
                  <Badge variant="outline" className="text-xs">{resultOrder.patientName}</Badge>
                  <Badge variant="outline" className="text-xs font-mono">{resultOrder.patientRegNo}</Badge>
                  <Badge variant="outline" className="text-xs font-mono">Sample: {resultOrder.sampleId || "—"}</Badge>
                  <Badge variant="outline" className="text-xs">{resultOrder.patientSource || "OPD"} · {resultOrder.sampleType || "—"}</Badge>
                  {(resultOrder as any).testType === "panel" && (
                    <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/20">
                      Panel{(resultOrder as any).parameterCount ? ` · ${(resultOrder as any).parameterCount} parameters` : ""}
                    </Badge>
                  )}
                </div>
              </DialogHeader>

              {resultOrder.clinicalNotes && (
                <div className="bg-muted/50 rounded-lg p-3 text-xs text-muted-foreground">
                  <strong className="text-foreground">Doctor's Clinical Notes:</strong> {resultOrder.clinicalNotes}
                </div>
              )}

              {/* File Upload Section */}
              <div className="space-y-3 border border-border rounded-lg p-4 bg-muted/30">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-semibold flex items-center gap-1.5">
                    <Upload className="h-4 w-4" /> {resultOrder.category === "Radiology" ? "Upload Report File" : "Upload Report File (optional)"}
                  </Label>
                  <label className="cursor-pointer">
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={handleFileUpload}
                    />
                    <Button size="sm" variant="outline" asChild>
                      <span><Upload className="h-3.5 w-3.5 mr-1" /> Choose File</span>
                    </Button>
                  </label>
                </div>
                <p className="text-xs text-muted-foreground">Accepts PDF, DOC, DOCX, JPG, PNG, WEBP</p>
                {reportFile && (
                  <div className="flex items-center justify-between bg-card border border-border rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {getFileIcon(reportFile.type)}
                      <span className="text-sm text-foreground truncate">{reportFile.name}</span>
                    </div>
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setReportFile(null)}>
                      <X className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                )}
              </div>

              {/* Manual parameter entry (skipped for Radiology) */}
              {resultOrder.category !== "Radiology" && (
                <div className="space-y-2 border border-border rounded-lg p-4">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-semibold flex items-center gap-1.5">
                      <Beaker className="h-4 w-4" /> Test Parameters
                      {(resultOrder as any).testType === "panel" && (
                        <span className="text-[11px] font-normal text-muted-foreground">
                          {resultOrder.testName} · {resultValues.length} parameters
                        </span>
                      )}
                    </Label>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() =>
                        setResultValues((prev) => [...prev, { parameter: "", value: "", unit: "", normalRange: "", isAbnormal: false }])
                      }
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" /> Add Parameter
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Enter values for the predefined parameters — a PDF report will be generated automatically on save.
                  </p>
                  <div className="grid grid-cols-[1fr_90px_70px_110px_60px_28px] gap-1.5 text-[10px] font-medium text-muted-foreground px-1">
                    <span>Parameter</span><span>Result</span><span>Unit</span><span>Reference Range</span><span>Flag</span><span />
                  </div>
                  <div className="space-y-1.5 max-h-[260px] overflow-y-auto">
                    {resultValues.map((r, idx) => {
                      const cls = classifyResult(r.value, r.normalRange, r.isAbnormal);
                      return (
                      <div key={idx} className="grid grid-cols-[1fr_90px_70px_110px_60px_28px] gap-1.5 items-center">
                        <Input
                          className="h-8 text-xs"
                          placeholder="Parameter"
                          value={r.parameter}
                          onChange={(e) =>
                            setResultValues((prev) => prev.map((p, i) => (i === idx ? { ...p, parameter: e.target.value } : p)))
                          }
                        />
                        <Input
                          className="h-8 text-xs"
                          placeholder="Value"
                          value={r.value}
                          onChange={(e) =>
                            setResultValues((prev) => prev.map((p, i) => (i === idx ? { ...p, value: e.target.value } : p)))
                          }
                        />
                        <Input
                          className="h-8 text-xs"
                          placeholder="Unit"
                          value={r.unit}
                          onChange={(e) =>
                            setResultValues((prev) => prev.map((p, i) => (i === idx ? { ...p, unit: e.target.value } : p)))
                          }
                        />
                        <Input
                          className="h-8 text-xs"
                          placeholder="e.g. 12-17"
                          value={r.normalRange}
                          onChange={(e) =>
                            setResultValues((prev) => prev.map((p, i) => (i === idx ? { ...p, normalRange: e.target.value } : p)))
                          }
                        />
                        <div className="flex items-center justify-center gap-1">
                          <Switch
                            checked={r.isAbnormal || cls.isAbnormal}
                            onCheckedChange={(v) =>
                              setResultValues((prev) => prev.map((p, i) => (i === idx ? { ...p, isAbnormal: v } : p)))
                            }
                          />
                          {cls.isAbnormal && (
                            <span className={cn("text-[10px] font-semibold", cls.status === "low" ? "text-blue-600" : "text-destructive")}>
                              {cls.status === "high" ? "H" : cls.status === "low" ? "L" : "A"}
                            </span>
                          )}
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          onClick={() => setResultValues((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                      );
                    })}
                  </div>
                </div>

              )}

              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Report Remarks (optional)</Label>
                <Textarea
                  value={reportNotes}
                  onChange={(e) => setReportNotes(e.target.value)}
                  placeholder="Additional findings, observations, recommendations..."
                  rows={3}
                />
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setResultOrder(null)}>Cancel</Button>
                <Button onClick={handleSaveResults} disabled={saveResultsMutation.isPending || uploading}>
                  <CheckCircle2 className="h-4 w-4 mr-1.5" /> {uploading ? "Uploading..." : "Save & Complete Report"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Report View Dialog */}
      <Dialog open={!!viewOrder} onOpenChange={(v) => !v && setViewOrder(null)}>
        <DialogContent
          className="max-w-[95vw] w-[95vw] h-[95vh] p-0 gap-0 overflow-hidden flex flex-col [&>button]:hidden"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Lab Report Preview</DialogTitle>
          </DialogHeader>
          {viewOrder && (
            <>
              <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
                {reportPreview && (
                  <a
                    href={reportPreview.url}
                    download={reportPreview.fileName}
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-xs font-medium shadow hover:opacity-90"
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </a>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-8 px-3 text-xs shadow"
                  onClick={() => setViewOrder(null)}
                >
                  Close
                </Button>
              </div>

              <div className="flex-1 overflow-auto bg-muted/30">
                {reportPreviewLoading ? (
                  <div className="h-full grid place-items-center text-sm text-muted-foreground">
                    Loading report preview...
                  </div>
                ) : reportPreview ? (
                  reportPreview.mimeType.includes("pdf") || reportPreview.fileName.toLowerCase().endsWith(".pdf") ? (
                    <PdfBlobPreview blob={reportPreview.blob} />
                  ) : reportPreview.mimeType.startsWith("image/") ? (
                    <img
                      src={reportPreview.url}
                      alt="Lab report preview"
                      className="mx-auto max-h-full object-contain"
                    />
                  ) : (
                    <div className="h-full grid place-items-center text-sm text-muted-foreground">
                      Preview is not available for this file type. Use Download to save the report.
                    </div>
                  )
                ) : (
                  <div className="h-full grid place-items-center text-sm text-muted-foreground">
                    Report preview is unavailable.
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── Add/Edit Test Dialog ─── */}
      <Dialog open={showAddTest} onOpenChange={setShowAddTest}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display flex items-center gap-2">
              <FlaskConical className="h-5 w-5 text-primary" />
              {editTest ? "Edit Test" : "Add New Test"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-medium">Test Name *</Label>
              <Input value={testForm.name} onChange={(e) => setTestForm({ ...testForm, name: e.target.value })} placeholder="e.g. Complete Blood Count (CBC)" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-medium">Category *</Label>
                <Select value={testForm.category} onValueChange={(v) => setTestForm({ ...testForm, category: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {allCategories.map((cat) => (
                      <SelectItem key={cat} value={cat}>{categoryEmojis[cat] ? `${categoryEmojis[cat]} ` : ""}{cat}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium">Price (₹) *</Label>
                <Input type="number" value={testForm.price} onChange={(e) => setTestForm({ ...testForm, price: e.target.value })} placeholder="350" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-medium">Type *</Label>
                <Select value={testForm.testType} onValueChange={(v) => setTestForm({ ...testForm, testType: v as "single" | "panel" })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="single">Individual Test</SelectItem>
                    <SelectItem value="panel">Panel / Profile</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium">Sample Type</Label>
                <Input value={testForm.sampleType} onChange={(e) => setTestForm({ ...testForm, sampleType: e.target.value })} placeholder="e.g. EDTA Whole Blood" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-medium">TAT (hours)</Label>
                <Input type="number" value={testForm.tatHours} onChange={(e) => setTestForm({ ...testForm, tatHours: e.target.value })} placeholder="24" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium">Description</Label>
                <Input value={testForm.description} onChange={(e) => setTestForm({ ...testForm, description: e.target.value })} placeholder="Optional note" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">
                  Parameters {testForm.testType === "panel" ? "*" : ""}
                  <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                    {testForm.testType === "panel" ? "(billed as one panel)" : "(optional)"}
                  </span>
                </Label>
                <Button size="sm" variant="outline" onClick={addParamRow}><Plus className="h-3.5 w-3.5 mr-1" /> Add</Button>
              </div>
              <div className="space-y-3 max-h-[300px] overflow-y-auto">
                {testParams.map((p, idx) => (
                  <div key={idx} className="border border-border rounded-md p-2 space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="flex flex-col">
                        <button type="button" className="text-muted-foreground hover:text-foreground text-[10px] leading-none" onClick={() => moveParamRow(idx, -1)} disabled={idx === 0}>▲</button>
                        <button type="button" className="text-muted-foreground hover:text-foreground text-[10px] leading-none" onClick={() => moveParamRow(idx, 1)} disabled={idx === testParams.length - 1}>▼</button>
                      </div>
                      <Input value={p.name} onChange={(e) => updateParamRow(idx, "name", e.target.value)} placeholder="Parameter name" className="text-sm flex-1" />
                      <Input value={p.unit} onChange={(e) => updateParamRow(idx, "unit", e.target.value)} placeholder="Unit" className="text-sm w-20" />
                      <select
                        className="h-9 text-xs border border-input rounded bg-background px-1"
                        value={p.resultType}
                        onChange={(e) => updateParamRow(idx, "resultType", e.target.value)}
                      >
                        <option value="numeric">Numeric</option>
                        <option value="text">Text</option>
                        <option value="positive-negative">Pos/Neg</option>
                      </select>
                      {testParams.length > 1 && (
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => removeParamRow(idx)}>
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      )}
                    </div>
                    <div className="pl-2 border-l-2 border-primary/20 space-y-1">
                      <div className="grid grid-cols-[1fr_70px_55px_55px_24px] gap-1 text-[10px] font-medium text-muted-foreground">
                        <span>Normal Range</span><span>Sex</span><span>Min Age</span><span>Max Age</span><span></span>
                      </div>
                      {p.ranges.map((r, ri) => (
                        <div key={ri} className="grid grid-cols-[1fr_70px_55px_55px_24px] gap-1 items-center">
                          <Input className="h-6 text-xs" placeholder="e.g. 12-17" value={r.normalRange} onChange={(e) => {
                            const next = [...testParams]; const ranges = [...next[idx].ranges]; ranges[ri] = { ...ranges[ri], normalRange: e.target.value }; next[idx] = { ...next[idx], ranges }; setTestParams(next);
                          }} />
                          <select className="h-6 text-xs border border-input rounded bg-background px-1" value={r.sex} onChange={(e) => {
                            const next = [...testParams]; const ranges = [...next[idx].ranges]; ranges[ri] = { ...ranges[ri], sex: e.target.value }; next[idx] = { ...next[idx], ranges }; setTestParams(next);
                          }}>
                            <option value="any">Any</option><option value="male">Male</option><option value="female">Female</option>
                          </select>
                          <Input className="h-6 text-xs" type="number" placeholder="Min" value={r.minAge ?? ""} onChange={(e) => {
                            const next = [...testParams]; const ranges = [...next[idx].ranges]; ranges[ri] = { ...ranges[ri], minAge: e.target.value ? Number(e.target.value) : null }; next[idx] = { ...next[idx], ranges }; setTestParams(next);
                          }} />
                          <Input className="h-6 text-xs" placeholder="Max" value={r.maxAge ?? ""} onChange={(e) => {
                            const next = [...testParams]; const ranges = [...next[idx].ranges]; ranges[ri] = { ...ranges[ri], maxAge: e.target.value || null }; next[idx] = { ...next[idx], ranges }; setTestParams(next);
                          }} />
                          {p.ranges.length > 1 && (
                            <button type="button" onClick={() => { const next = [...testParams]; next[idx] = { ...next[idx], ranges: next[idx].ranges.filter((_, j) => j !== ri) }; setTestParams(next); }} className="text-destructive/60 hover:text-destructive"><X className="h-3 w-3" /></button>
                          )}
                        </div>
                      ))}
                      <button type="button" className="text-[10px] text-primary hover:underline" onClick={() => {
                        const next = [...testParams]; next[idx] = { ...next[idx], ranges: [...next[idx].ranges, { normalRange: "", sex: "any", minAge: null, maxAge: null }] }; setTestParams(next);
                      }}>+ Add Range</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddTest(false)}>Cancel</Button>
            <Button onClick={handleSaveTest} disabled={createTestMutation.isPending || updateTestMutation.isPending}>
              <CheckCircle2 className="h-4 w-4 mr-1.5" /> {editTest ? "Update Test" : "Add Test"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </>
  );
};

const SummaryCard = ({ label, value, icon, accent }: { label: string; value: number; icon: React.ReactNode; accent: string }) => (
  <div className="bg-card rounded-xl border border-border p-4">
    <div className="flex items-center gap-2 mb-2">
      <span className={accent}>{icon}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
    <p className="text-2xl font-bold text-foreground">{value}</p>
  </div>
);

const StepIndicator = ({ label, active, done }: { label: string; active: boolean; done: boolean }) => (
  <div className="flex flex-col items-center gap-0.5">
    <div className={cn(
      "w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold border-2 transition-all",
      done ? "bg-success border-success text-success-foreground" :
      active ? "bg-primary border-primary text-primary-foreground" :
      "bg-muted border-border text-muted-foreground"
    )}>
      {done ? "✓" : ""}
    </div>
    <span className={cn("text-[9px]", active || done ? "text-foreground font-medium" : "text-muted-foreground")}>{label}</span>
  </div>
);

const PdfBlobPreview = ({ blob }: { blob: Blob }) => {
  const [pages, setPages] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const renderedUrls: string[] = [];

    const renderPdf = async () => {
      setLoading(true);
      setError(null);
      setPages([]);

      try {
        const data = await blob.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data }).promise;
        const nextPages: string[] = [];

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (cancelled) return;

          const page = await pdf.getPage(pageNumber);
          const viewport = page.getViewport({ scale: 1.45 });
          const canvas = document.createElement("canvas");
          const context = canvas.getContext("2d");

          if (!context) throw new Error("Unable to render report preview");

          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);

          await page.render({ canvas, canvasContext: context, viewport }).promise;

          const imageBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
          if (!imageBlob) throw new Error("Unable to render report preview");

          const pageUrl = URL.createObjectURL(imageBlob);
          renderedUrls.push(pageUrl);
          nextPages.push(pageUrl);
          if (!cancelled) setPages([...nextPages]);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || "Unable to render report preview");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    renderPdf();

    return () => {
      cancelled = true;
      renderedUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [blob]);

  if (loading && pages.length === 0) {
    return (
      <div className="h-40 rounded-md border border-border bg-muted/40 grid place-items-center text-xs text-muted-foreground">
        Rendering PDF preview...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-md border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
        {error}. Use Download to save the report.
      </div>
    );
  }

  return (
    <div className="max-h-[520px] overflow-y-auto rounded-md border border-border bg-muted/40 p-3 space-y-3">
      {pages.map((pageUrl, index) => (
        <img
          key={pageUrl}
          src={pageUrl}
          alt={`Lab report page ${index + 1}`}
          loading="lazy"
          className="mx-auto w-full max-w-[760px] rounded-sm border border-border bg-background shadow-sm"
        />
      ))}
      {loading && <p className="text-center text-xs text-muted-foreground">Rendering remaining pages...</p>}
    </div>
  );
};

const PrintableLabReport = ({ order }: { order: DisplayLabOrder }) => (
  <section className="diagnostics-print-root" aria-hidden="true">
    <header className="diagnostics-print-header">
      <h1>EzyOp Diagnostics</h1>
      <p>Laboratory Report</p>
    </header>

    <div className="diagnostics-print-meta">
      <div><span>Patient</span><strong>{order.patientName}</strong></div>
      <div><span>Reg No</span><strong>{order.patientRegNo}</strong></div>
      <div><span>Sample ID</span><strong>{order.sampleId || "—"}</strong></div>
      <div><span>Report ID</span><strong>{order.reportId || "—"}</strong></div>
      <div><span>Source</span><strong>{order.patientSource || "OPD"}</strong></div>
      <div><span>Sample Type</span><strong>{order.sampleType || "—"}</strong></div>
      <div><span>Collected At</span><strong>{order.sampleCollectedAt || "—"}</strong></div>
      <div><span>Age / Gender</span><strong>{order.patientAge != null ? `${order.patientAge} / ${order.patientGender || "—"}` : order.patientGender || "—"}</strong></div>
      <div><span>Mobile</span><strong>{order.patientMobile || "—"}</strong></div>
      <div><span>Address</span><strong>{order.patientAddress || "—"}</strong></div>
      <div><span>Test</span><strong>{order.testName}</strong></div>
      <div><span>Category</span><strong>{order.category}</strong></div>
      <div><span>Ordered By</span><strong>{order.orderedBy}</strong></div>
      <div><span>Priority</span><strong>{order.priority}</strong></div>
      <div><span>Ordered At</span><strong>{order.orderedAt || "—"}</strong></div>
      <div><span>Completed At</span><strong>{order.completedAt || "—"}</strong></div>
      <div><span>Amount</span><strong>₹{order.price}</strong></div>
      <div><span>Payment</span><strong>{order.paymentStatus || "—"}{order.paymentMode ? ` (${order.paymentMode})` : ""}</strong></div>
    </div>

    {order.results && order.results.length > 0 && (
      <table className="diagnostics-print-table">
        <thead>
          <tr>
            <th>Parameter</th>
            <th>Value</th>
            <th>Unit</th>
            <th>Normal Range</th>
          </tr>
        </thead>
        <tbody>
          {order.results.map((result, index) => (
            <tr key={`${result.parameter}-${index}`}>
              <td>{result.parameter}</td>
              <td className={result.isAbnormal ? "diagnostics-print-abnormal" : undefined}>{result.value}</td>
              <td>{result.unit || "—"}</td>
              <td>{result.normalRange || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )}

    {order.reportNotes && (
      <div className="diagnostics-print-note">
        <h2>Remarks</h2>
        <p>{order.reportNotes}</p>
      </div>
    )}

    {order.clinicalNotes && (
      <div className="diagnostics-print-note">
        <h2>Clinical Notes</h2>
        <p>{order.clinicalNotes}</p>
      </div>
    )}

    <footer className="diagnostics-print-footer">
      <span>Lab Technician: ___________________</span>
      <span>Date: {istDisplayDate()}</span>
    </footer>
  </section>
);

export default Diagnostics;
