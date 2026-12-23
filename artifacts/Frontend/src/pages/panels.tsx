import { useState, useEffect, useMemo } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetMe, getGetMeQueryKey,
  useLogout,
  useListPanels, getListPanelsQueryKey,
  useGetPanelStats, getGetPanelStatsQueryKey,
  useCreatePanel, useUpdatePanel, useDeletePanel,
  useUpdateMe,
} from "@workspace/api-client-react";
import type { PanelRecord } from "@workspace/api-client-react";
import {
  Zap, LogOut, Plus, Search, Edit2, Trash2,
  TrendingUp, Database, X, ChevronDown, Truck,
  ExternalLink, RefreshCw, Lock, Eye, EyeOff,
  Download, Printer, Home, Users, Bell,
  Calendar, Clock, Layers, Sliders,
  ChevronLeft, ChevronRight, ArrowUpDown, ArrowUp, ArrowDown,
  Table as TableIcon, LayoutGrid, SlidersHorizontal, Cpu, Activity
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { motion, AnimatePresence } from "framer-motion";
import { ProfileModal } from "@/components/profile-modal";
import { useToast } from "@/hooks/use-toast";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { MdHome, MdAccountCircle, MdAdd, MdPeopleAlt, MdFileDownload } from "react-icons/md";

const formSchema = z.object({
  tDate: z.string().min(1, "Date is required"),
  orderNo: z.string().optional().nullable(),
  serialNo: z.string().optional().nullable(),
  model: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  amps: z.string().optional().nullable(),
  notification: z.string().optional().nullable(),
  smuHrs: z.coerce.number().optional().nullable(),
  remarks: z.string().optional().nullable(),
});

type FormValues = z.infer<typeof formSchema>;

const PANEL_STATUS_CONFIG: Record<string, { bg: string; text: string; dot: string; border: string }> = {
  "Ready": { bg: "#ecfdf5", text: "#059669", dot: "#10b981", border: "#a7f3d0" },
  "Under Readiness": { bg: "#eff6ff", text: "#2563eb", dot: "#3b82f6", border: "#bfdbfe" },
  "Under Repair": { bg: "#fef2f2", text: "#dc2626", dot: "#ef4444", border: "#fecaca" },
  // Backward compatibility
  "Small": { bg: "#ecfdf5", text: "#059669", dot: "#10b981", border: "#a7f3d0" },
  "Medium": { bg: "#fffbeb", text: "#d97706", dot: "#f59e0b", border: "#fde68a" },
  "Large": { bg: "#faf5ff", text: "#7c3aed", dot: "#8b5cf6", border: "#ddd6fe" },
  "Other": { bg: "#f3f4f6", text: "#4b5563", dot: "#6b7280", border: "#e5e7eb" },
};

const CATEGORY_CONFIG = PANEL_STATUS_CONFIG;

const PANEL_STATUSES = ["Ready", "Under Readiness", "Under Repair"];
const CATEGORIES = PANEL_STATUSES;

const DEFAULT_PANEL_MODELS = [
  "Single Panel",
  "Double Panel",
  "Triple Panel",
  "MTS",
  "ATS",
  "Synch Panel",
  "Distribution Board Panel",
  "Transformer",
  "RMU",
];

function StatusBadge({ status }: { status?: string | null }) {
  const currentStatus = status || "Ready";
  const cfg = PANEL_STATUS_CONFIG[currentStatus] ?? PANEL_STATUS_CONFIG["Other"];
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap"
      style={{ color: cfg.text, backgroundColor: cfg.bg, borderColor: cfg.border }}
    >
      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: cfg.dot }} />
      <span>{currentStatus}</span>
    </span>
  );
}

function CategoryBadge({ category }: { category: string }) {
  return <StatusBadge status={category} />;
}

function NotificationBadge({ notification }: { notification?: string | null }) {
  if (!notification || !notification.trim()) {
    return <span className="text-gray-400 font-mono text-xs">—</span>;
  }
  const notif = notification.trim();
  const isOk = /pass|ready|done|approved|ok|complete|success/i.test(notif);
  const isWarn = /pending|wait|hold|progress|delay/i.test(notif);
  const isAlert = /repair|issue|fault|defect|fail|reject|urgent/i.test(notif);

  let bg = "bg-purple-50 text-purple-700 border-purple-200/80";
  let dot = "bg-purple-500";
  if (isOk) {
    bg = "bg-emerald-50 text-emerald-700 border-emerald-200/80";
    dot = "bg-emerald-500";
  } else if (isWarn) {
    bg = "bg-amber-50 text-amber-700 border-amber-200/80";
    dot = "bg-amber-500";
  } else if (isAlert) {
    bg = "bg-rose-50 text-rose-700 border-rose-200/80";
    dot = "bg-rose-500";
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-md border ${bg} whitespace-nowrap`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot} shrink-0`} />
      <span className="truncate max-w-[150px]">{notif}</span>
    </span>
  );
}

function getRgba(color: string, opacity: number): string {
  if (color.startsWith("rgb(")) {
    return color.replace("rgb(", "rgba(").replace(")", `, ${opacity})`);
  }
  if (color.startsWith("#")) {
    const hex = color.replace("#", "");
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  }
  return color;
}

function StatCard({
  icon,
  label,
  value,
  accent = "rgb(255, 108, 0)",
  onClick,
  isActive,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  accent?: string;
  onClick?: () => void;
  isActive?: boolean;
}) {
  const accentColor = accent;
  const bgTint12 = getRgba(accentColor, 0.12);

  return (
    <div
      onClick={onClick}
      className={`relative flex items-center justify-between gap-2.5 sm:gap-3 rounded-xl border p-2.5 sm:p-3 overflow-hidden transition-all duration-200 ${
        onClick ? "cursor-pointer hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98]" : ""
      }`}
      style={{
        background: `linear-gradient(145deg, #ffffff 40%, ${getRgba(accentColor, 0.05)} 75%, ${getRgba(accentColor, 0.15)} 100%)`,
        borderColor: isActive ? accentColor : "#e5e7eb",
        boxShadow: isActive
          ? `0 0 0 1.5px ${accentColor}, 0 2px 10px ${getRgba(accentColor, 0.12)}`
          : "0 1px 2px rgba(0,0,0,0.03)",
      }}
    >
      {/* Left + Middle: Icon inside box + Text */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        <div
          className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center flex-shrink-0 transition-transform duration-200"
          style={{ background: bgTint12 }}
        >
          <span style={{ color: accentColor }}>{icon}</span>
        </div>

        {/* Middle: Label on top, Value below */}
        <div className="min-w-0 flex-1">
          <p
            className="text-[9.5px] sm:text-[10.5px] uppercase tracking-wider font-semibold truncate"
            style={{
              color: "#8A8A8A",
              fontFamily: "Google_Sans, 'Google Sans', 'Plus Jakarta Sans', 'Inter', sans-serif",
            }}
          >
            {label}
          </p>
          <p
            className="text-lg sm:text-xl font-bold mt-0.5 leading-none tracking-tight truncate"
            style={{
              color: "#111827",
              fontFamily: "Google_Sans_Medium, 'Google Sans Medium', 'Google Sans', 'Plus Jakarta Sans', 'Inter', sans-serif",
            }}
          >
            {value}
          </p>
        </div>
      </div>

      {/* Right: Small Chevron */}
      <ChevronDown
        className="w-3.5 h-3.5 transition-transform duration-200 flex-shrink-0 mr-0.5"
        style={{
          transform: isActive ? "rotate(180deg)" : "rotate(0deg)",
          color: isActive ? accentColor : "#9ca3af",
        }}
      />
    </div>
  );
}

const TODAY = new Date().toISOString().split("T")[0];

function formatDate(dateStr: string): string {
  if (!dateStr) return "-";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    const [year, month, day] = parts;
    return `${day}-${month}-${year}`;
  }
  return dateStr;
}

interface FormattedRemarks {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
}

function parseRemarks(remarksStr: string | null | undefined): FormattedRemarks {
  if (!remarksStr) return { text: "", bold: false, italic: false, underline: false, color: "" };
  try {
    if (remarksStr.startsWith("{") && remarksStr.endsWith("}")) {
      const parsed = JSON.parse(remarksStr);
      if (typeof parsed === "object" && parsed !== null && "text" in parsed) {
        return {
          text: parsed.text || "",
          bold: !!parsed.bold,
          italic: !!parsed.italic,
          underline: !!parsed.underline,
          color: parsed.color || "",
        };
      }
    }
  } catch (e) { }
  return { text: remarksStr, bold: false, italic: false, underline: false, color: "" };
}

function stringifyRemarks(text: string, bold: boolean, italic: boolean, underline: boolean, color: string): string {
  if (!bold && !italic && !underline && !color) {
    return text;
  }
  return JSON.stringify({ text, bold, italic, underline, color });
}

function getColorCode(color: string, isDarkBg = false): string | undefined {
  switch (color) {
    case "red": return isDarkBg ? "#f87171" : "#dc2626";
    case "yellow": return isDarkBg ? "#fbbf24" : "#b45309";
    case "green": return isDarkBg ? "#4ade80" : "#16a34a";
    case "blue": return isDarkBg ? "#60a5fa" : "#2563eb";
    case "pink": return isDarkBg ? "#f472b6" : "#db2777";
    default: return undefined;
  }
}

function RemarksCell({ record }: { record: PanelRecord }) {
  const [open, setOpen] = useState(false);
  const [isClicked, setIsClicked] = useState(false);

  if (!record.remarks) return <span>-</span>;

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsClicked(!isClicked);
    setOpen(!open);
  };

  const parsed = parseRemarks(record.remarks);
  const rawText = parsed.text || "-";
  const isTruncated = rawText.length > 28;

  const formattedContent = (
    <span
      style={{
        fontWeight: parsed.bold ? "bold" : "normal",
        fontStyle: parsed.italic ? "italic" : "normal",
        textDecoration: parsed.underline ? "underline" : "none",
        color: parsed.color ? getColorCode(parsed.color) : undefined,
      }}
    >
      {rawText}
    </span>
  );

  if (!isTruncated && !parsed.bold && !parsed.italic && !parsed.underline && !parsed.color) {
    return <span className="text-xs text-gray-700">{rawText}</span>;
  }

  return (
    <Tooltip open={open} onOpenChange={(v) => { if (!isClicked) setOpen(v); }}>
      <TooltipTrigger asChild>
        <span
          onClick={handleToggle}
          className="inline-block max-w-[200px] truncate text-xs cursor-pointer hover:underline text-gray-700"
        >
          {formattedContent}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs p-2 text-xs bg-gray-900 text-white rounded shadow-lg whitespace-normal break-words">
        <span
          style={{
            fontWeight: parsed.bold ? "bold" : "normal",
            fontStyle: parsed.italic ? "italic" : "normal",
            textDecoration: parsed.underline ? "underline" : "none",
            color: parsed.color ? getColorCode(parsed.color, true) : undefined,
          }}
        >
          {rawText}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}

function MobileRemarksView({ remarks }: { remarks?: string | null }) {
  const [expanded, setExpanded] = useState(false);
  if (!remarks) return <span className="text-gray-400">—</span>;
  const parsed = parseRemarks(remarks);
  const isLong = (parsed.text || "").length > 45;

  return (
    <div>
      <p
        className={`leading-relaxed text-xs transition-all ${expanded ? "whitespace-pre-wrap break-words" : "line-clamp-2"}`}
        style={{
          fontWeight: parsed.bold ? "bold" : "normal",
          fontStyle: parsed.italic ? "italic" : "normal",
          textDecoration: parsed.underline ? "underline" : "none",
          color: parsed.color ? getColorCode(parsed.color) : undefined,
        }}
      >
        {parsed.text}
      </p>
      {isLong && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded(!expanded);
          }}
          className="text-[11px] font-bold text-orange-600 hover:text-orange-700 mt-1 inline-flex items-center gap-0.5 cursor-pointer"
        >
          {expanded ? "Show less ▲" : "Read more ▼"}
        </button>
      )}
    </div>
  );
}

export default function PanelsDashboard() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: user, isLoading: isLoadingUser } = useGetMe({
    query: { queryKey: getGetMeQueryKey(), retry: false },
  });
  const logoutMutation = useLogout();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const categoryFilter = statusFilter;
  const setCategoryFilter = setStatusFilter;
  const [modelFilter, setModelFilter] = useState("all");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PanelRecord | null>(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const isReadOnly = !!(user as any)?.isDemoUser && (user as any)?.permissions === "view";
  const [showModelsPanel, setShowModelsPanel] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);

  // Delivery states
  const [viewMode, setViewMode] = useState<"main" | "delivery" | "previous">("main");
  const [deliveryModalRecord, setDeliveryModalRecord] = useState<PanelRecord | null>(null);
  const [receiverName, setReceiverName] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(TODAY);
  const [returnModalRecord, setReturnModalRecord] = useState<PanelRecord | null>(null);
  const [returnStatus, setReturnStatus] = useState("");
  const [returnDate, setReturnDate] = useState(TODAY);

  // Download & Print states
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<number>>(new Set());
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [downloadFilterScope, setDownloadFilterScope] = useState<"filtered" | "selected">("filtered");
  const [downloadFilterDateType, setDownloadFilterDateType] = useState<"all" | "today" | "range">("all");
  const [downloadStartDate, setDownloadStartDate] = useState("");
  const [downloadEndDate, setDownloadEndDate] = useState("");

  // Table sorting & pagination states
  const [sortField, setSortField] = useState<"tDate" | "orderNo" | "serialNo" | "amps" | "notification" | "model" | "category" | "smuHrs">("tDate");
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [mobileView, setMobileView] = useState<"table" | "cards">("table");
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Remarks formatting inside form modal
  const [remarkText, setRemarkText] = useState("");
  const [remarkBold, setRemarkBold] = useState(false);
  const [remarkItalic, setRemarkItalic] = useState(false);
  const [remarkUnderline, setRemarkUnderline] = useState(false);
  const [remarkColor, setRemarkColor] = useState("");

  // Delete modal state
  const [deleteConfirmModal, setDeleteConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "",
    description: "",
    onConfirm: () => {},
  });

  // Queries
  const { data: stats } = useGetPanelStats({
    query: { queryKey: getGetPanelStatsQueryKey() },
  });

  const { data: allPanels, isLoading: isLoadingPanels } = useListPanels(
    {},
    { query: { queryKey: getListPanelsQueryKey({}) } }
  );

  const createMutation = useCreatePanel();
  const updateMutation = useUpdatePanel();
  const deleteMutation = useDeletePanel();

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      tDate: TODAY,
      orderNo: "",
      serialNo: "",
      model: "Single Panel",
      category: "Ready",
      amps: "",
      notification: "",
      smuHrs: null,
      remarks: "",
    },
  });

  const openAdd = () => {
    form.reset({
      tDate: TODAY,
      orderNo: "",
      serialNo: "",
      model: modelFilter !== "all" ? modelFilter : "Single Panel",
      category: statusFilter !== "all" ? statusFilter : "Ready",
      amps: "",
      notification: "",
      smuHrs: null,
      remarks: "",
    });
    setRemarkText("");
    setRemarkBold(false);
    setRemarkItalic(false);
    setRemarkUnderline(false);
    setRemarkColor("");
    setEditingRecord(null);
    setIsFormOpen(true);
  };

  const openEdit = (record: PanelRecord) => {
    const parsed = parseRemarks(record.remarks);
    setRemarkText(parsed.text);
    setRemarkBold(parsed.bold);
    setRemarkItalic(parsed.italic);
    setRemarkUnderline(parsed.underline);
    setRemarkColor(parsed.color);

    form.reset({
      tDate: record.tDate,
      orderNo: record.orderNo ?? "",
      serialNo: record.serialNo ?? "",
      model: record.model,
      category: record.category,
      amps: record.amps ?? "",
      notification: record.notification ?? "",
      smuHrs: record.smuHrs ?? null,
      remarks: record.remarks ?? "",
    });
    setEditingRecord(record);
    setIsFormOpen(true);
  };

  const handleDelete = (id: number) => {
    setDeleteConfirmModal({
      isOpen: true,
      title: "Delete Panel Record",
      description: "You are deleting this panel record. This action is permanent and cannot be undone. Are you sure you want to proceed?",
      onConfirm: () => {
        deleteMutation.mutate({ id }, {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getListPanelsQueryKey() });
            queryClient.invalidateQueries({ queryKey: getGetPanelStatsQueryKey() });
            setDeleteConfirmModal((prev) => ({ ...prev, isOpen: false }));
          },
        });
      },
    });
  };

  const openDeliveryModal = (record: PanelRecord) => {
    if (record.deliveryStatus === "current" || (record.category || "") !== "Ready") return;
    setDeliveryModalRecord(record);
    setReceiverName("");
    setDeliveryDate(TODAY);
  };

  const submitDelivery = () => {
    if (!deliveryModalRecord || !receiverName.trim()) return;
    updateMutation.mutate(
      {
        id: deliveryModalRecord.id,
        data: {
          deliveryStatus: "current",
          deliveryTo: receiverName.trim(),
          tDate: deliveryDate,
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPanelsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetPanelStatsQueryKey() });
          setDeliveryModalRecord(null);
        },
      }
    );
  };

  const openReturnModal = (record: PanelRecord) => {
    setReturnModalRecord(record);
    setReturnStatus(record.category && PANEL_STATUSES.includes(record.category) ? record.category : "");
    setReturnDate(TODAY);
  };

  const submitReturn = () => {
    if (!returnModalRecord || !returnStatus) return;
    updateMutation.mutate(
      {
        id: returnModalRecord.id,
        data: {
          category: returnStatus,
          deliveryStatus: "previous",
          tDate: returnDate,
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPanelsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetPanelStatsQueryKey() });
          setReturnModalRecord(null);
        },
      }
    );
  };

  const handleLogout = () => {
    logoutMutation.mutate(undefined, {
      onSuccess: () => { queryClient.clear(); setLocation("/login"); },
    });
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getListPanelsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetPanelStatsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() }),
    ]);
    setTimeout(() => setIsRefreshing(false), 700);
  };

  const onSubmit = (values: FormValues) => {
    const trimmedSerial = values.serialNo?.trim() || "";

    // Client-side duplicate check (only when serial number is provided)
    const isDuplicate = trimmedSerial
      ? allPanels?.some((r) => {
          if (editingRecord && r.id === editingRecord.id) return false;
          return (r.serialNo || "").toLowerCase().trim() === trimmedSerial.toLowerCase();
        })
      : false;

    if (isDuplicate) {
      toast({
        title: "Duplicate Serial Number",
        description: "This serial number already exists",
        variant: "destructive",
      });
      return;
    }

    const remarksPayload = stringifyRemarks(
      remarkText.trim(),
      remarkBold,
      remarkItalic,
      remarkUnderline,
      remarkColor
    );

    const payload = {
      ...values,
      serialNo: trimmedSerial || (editingRecord ? null : undefined),
      orderNo: values.orderNo?.trim() || undefined,
      amps: values.amps?.trim() || undefined,
      notification: values.notification?.trim() || undefined,
      model: values.model || "Single Panel",
      category: values.category || "Ready",
      smuHrs: values.smuHrs !== undefined && values.smuHrs !== null && !isNaN(Number(values.smuHrs)) ? Number(values.smuHrs) : undefined,
      remarks: remarksPayload || undefined,
    };

    const invalidate = () => {
      queryClient.invalidateQueries({ queryKey: getListPanelsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetPanelStatsQueryKey() });
      setIsFormOpen(false);
      setEditingRecord(null);
    };

    if (editingRecord) {
      updateMutation.mutate(
        { id: editingRecord.id, data: payload },
        {
          onSuccess: invalidate,
          onError: (err: any) => {
            toast({
              title: "Error",
              description: err?.data?.error || err?.message || "Failed to update panel",
              variant: "destructive",
            });
          },
        }
      );
    } else {
      createMutation.mutate(
        { data: payload },
        {
          onSuccess: invalidate,
          onError: (err: any) => {
            toast({
              title: "Error",
              description: err?.data?.error || err?.message || "Failed to create panel",
              variant: "destructive",
            });
          },
        }
      );
    }
  };

  // Filtered panels
  const filteredPanels = useMemo(() => {
    if (!allPanels) return [];
    return allPanels.filter((r) => {
      // View mode filter
      if (viewMode === "main") {
        if (r.deliveryStatus === "current") return false;
      } else if (viewMode === "delivery") {
        if (r.deliveryStatus !== "current") return false;
      } else if (viewMode === "previous") {
        if (r.deliveryStatus !== "previous") return false;
      }

      // Category filter
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;

      // Model filter (Single, Double, Triple Panel)
      if (modelFilter !== "all" && r.model !== modelFilter) return false;

      // Search filter
      if (search) {
        const q = search.toLowerCase().trim();
        const serialMatch = (r.serialNo || "").toLowerCase().includes(q);
        const orderMatch = (r.orderNo || "").toLowerCase().includes(q);
        const notifMatch = (r.notification || "").toLowerCase().includes(q);
        const dateMatch = r.tDate.toLowerCase().includes(q);
        const remarksMatch = (r.remarks || "").toLowerCase().includes(q);
        const modelMatch = (r.model || "").toLowerCase().includes(q);
        const categoryMatch = (r.category || "").toLowerCase().includes(q);
        const ampsMatch = (r.amps || "").toLowerCase().includes(q);
        const deliveryMatch = (r.deliveryTo || "").toLowerCase().includes(q);
        if (!serialMatch && !orderMatch && !notifMatch && !dateMatch && !remarksMatch && !modelMatch && !categoryMatch && !ampsMatch && !deliveryMatch) {
          return false;
        }
      }

      return true;
    });
  }, [allPanels, viewMode, categoryFilter, modelFilter, search]);

  // Sorted panels
  const sortedPanels = useMemo(() => {
    return [...filteredPanels].sort((a, b) => {
      let aVal: any = a[sortField];
      let bVal: any = b[sortField];
      if (aVal == null) aVal = "";
      if (bVal == null) bVal = "";
      if (typeof aVal === "string") {
        return sortAsc ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return sortAsc ? aVal - bVal : bVal - aVal;
    });
  }, [filteredPanels, sortField, sortAsc]);

  // Model counts breakdown for ALL MODEL stat card
  const modelStats = useMemo(() => {
    const counts: Record<string, number> = {};
    if (allPanels) {
      for (const p of allPanels) {
        if (p.deliveryStatus === "current") continue;
        const m = p.model || "Single Panel";
        counts[m] = (counts[m] ?? 0) + 1;
      }
    }
    return counts;
  }, [allPanels]);

  const handleSort = (field: typeof sortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  // Export & Print handler
  const getExportData = () => {
    if (downloadFilterScope === "selected") {
      return sortedPanels.filter((r) => selectedRecordIds.has(r.id));
    }
    let data = sortedPanels;
    if (downloadFilterDateType === "today") {
      data = data.filter((r) => r.tDate === TODAY);
    } else if (downloadFilterDateType === "range" && downloadStartDate && downloadEndDate) {
      data = data.filter((r) => r.tDate >= downloadStartDate && r.tDate <= downloadEndDate);
    }
    return data;
  };

  const handleDownloadPdf = () => {
    const records = getExportData();
    if (records.length === 0) {
      toast({
        title: "No data found",
        description: "There are no panel records matching the selected export filters.",
        variant: "destructive",
      });
      return;
    }

    const doc = new jsPDF();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(31, 31, 46);
    doc.text("GenOps - Panel Records Report", 14, 15);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(107, 114, 128);
    doc.text(`Generated: ${new Date().toLocaleString()} | Total: ${records.length} records`, 14, 21);

    autoTable(doc, {
      startY: 26,
      head: [["DATE", "ORDER NO.", "SERIAL NO.", "MODEL", "STATUS", "AMPS", "NOTIFICATION", "REMARKS", "DELIVERED TO"]],
      body: records.map((r) => {
        const parsedR = parseRemarks(r.remarks);
        return [
          formatDate(r.tDate),
          r.orderNo || "—",
          r.serialNo || "—",
          r.model || "—",
          r.category || "Ready",
          r.amps || "—",
          r.notification || "—",
          parsedR.text || "—",
          r.deliveryTo || "—",
        ];
      }),
      headStyles: {
        fillColor: [31, 31, 46],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: "bold",
      },
      styles: {
        fontSize: 8,
        lineColor: [229, 231, 235],
        lineWidth: 0.1,
      },
      margin: { top: 10, right: 10, bottom: 15, left: 10 },
    });

    doc.save(`panel_records_${TODAY}.pdf`);
    setIsDownloadModalOpen(false);
    toast({
      title: "Success",
      description: `Downloaded ${records.length} panel records as PDF.`,
    });
  };

  const handlePrint = () => {
    const records = getExportData();
    if (records.length === 0) {
      toast({
        title: "No data found",
        description: "There are no panel records matching the selected filters.",
        variant: "destructive",
      });
      return;
    }

    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const title = `Panel Records Report - ${new Date().toLocaleDateString()}`;
    const rowsHtml = records.map((r) => {
      const parsedR = parseRemarks(r.remarks);
      return `
        <tr>
          <td>${formatDate(r.tDate)}</td>
          <td><strong>${r.serialNo || "—"}</strong></td>
          <td>${r.model}</td>
          <td><strong>${r.category || "Ready"}</strong></td>
          <td>${r.amps || "—"}</td>
          <td>${parsedR.text || "—"}</td>
          <td>${r.deliveryTo || "—"}</td>
        </tr>
      `;
    }).join("");

    printWindow.document.write(`
      <html>
        <head>
          <title>${title}</title>
          <style>
            body { font-family: sans-serif; color: #111827; padding: 20px; font-size: 11px; }
            .header { border-bottom: 2px solid #ff6c00; padding-bottom: 10px; margin-bottom: 15px; }
            .title { font-size: 20px; font-weight: bold; color: #1f1f2e; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            th { background: #1f1f2e; color: #fff; padding: 6px 8px; text-align: left; font-size: 10px; }
            td { padding: 5px 8px; border: 1px solid #e5e7eb; }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="title">GenOps - Panel Records Report</div>
            <div>Date: ${new Date().toLocaleString()} | Total: ${records.length}</div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Serial No</th>
                <th>Model</th>
                <th>Status</th>
                <th>AMPS</th>
                <th>Remarks</th>
                <th>Delivered To</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <script>window.onload = function() { window.print(); window.close(); }</script>
        </body>
      </html>
    `);
    printWindow.document.close();
    setIsDownloadModalOpen(false);
  };

  if (isLoadingUser || !user) return null;

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "#efebe4" }}>

      {/* Top navigation bar */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-20 shadow-sm relative">
        <div className="w-full px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          {/* Left side: Logo & Navigation Switcher */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            <img src="/genops-logo.png" alt="GenOps.Live" className="h-8 sm:h-9 w-auto object-contain rounded-[10%]" />
            
            {/* Interactive Dashboard / Page Switcher Pill */}
            <div className="flex items-center gap-1.5 bg-gray-100 p-0.5 rounded-lg border border-gray-200">
              <button
                type="button"
                onClick={() => setLocation("/dashboard")}
                className="px-2.5 py-1 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 text-gray-600 hover:text-gray-900"
                title="Switch to Generator Records"
              >
                <Zap className="w-3.5 h-3.5 text-orange-500" />
                <span className="hidden sm:inline">Generators</span>
              </button>

              <button
                type="button"
                onClick={() => setLocation("/panels")}
                className="px-2.5 py-1 text-xs font-bold rounded-md bg-white text-purple-700 shadow-xs border border-purple-200/60 flex items-center gap-1.5"
                title="Active: Panels Records"
              >
                <Cpu className="w-3.5 h-3.5 text-purple-600" />
                <span>Panels</span>
              </button>
            </div>
          </div>

          {/* Right side: Action Buttons + Profile + Logout */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Action buttons - desktop */}
            <div className="hidden md:flex items-center gap-2 mr-2 pr-3 border-r border-gray-200">
              <button
                id="nav-button-refresh-data"
                onClick={handleRefresh}
                disabled={isRefreshing}
                title="Refresh panel data"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-all shadow-sm disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
              <button
                id="nav-button-download-data"
                onClick={() => setIsDownloadModalOpen(true)}
                title="Download or Print Panel Data"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-all shadow-sm active:scale-95"
              >
                <Download className="w-3.5 h-3.5 text-gray-600" />
                <span>Download</span>
              </button>
            </div>

            <button
              onClick={() => setIsProfileOpen(true)}
              className="hidden md:flex items-center gap-2 text-sm hover:opacity-85 transition-opacity cursor-pointer border border-transparent p-1 rounded-lg hover:bg-gray-50"
              title="Open Profile Settings"
            >
              <div className="w-7 h-7 rounded-full flex items-center justify-center font-semibold text-white text-xs bg-purple-600 shadow-sm shadow-purple-600/10">
                {user.username[0].toUpperCase()}
              </div>
              <span className="font-semibold text-gray-700">{user.username}</span>
              {user.isDemoUser && (
                <span className="text-[10px] font-bold px-1.5 py-0.25 bg-blue-50 text-blue-600 rounded border border-blue-100 uppercase">
                  Guest
                </span>
              )}
            </button>

            {/* Desktop Logout Button */}
            <button
              onClick={handleLogout}
              className="hidden md:flex items-center gap-1.5 text-sm px-2.5 sm:px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors"
              style={{ color: "#6b7280" }}
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>

            {/* Mobile Search Icon Toggle */}
            <button
              type="button"
              onClick={() => setIsMobileSearchOpen((prev) => !prev)}
              className={`md:hidden flex items-center justify-center w-8 h-8 rounded-full border transition-all cursor-pointer ${
                isMobileSearchOpen || search
                  ? "bg-purple-50 border-purple-200 text-purple-600 shadow-xs"
                  : "bg-gray-50 border-gray-200 text-gray-600 hover:text-gray-900 hover:bg-gray-100"
              }`}
              title="Search records"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Search Bar */}
        <AnimatePresence>
          {isMobileSearchOpen && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
              className="absolute inset-0 bg-white z-30 px-3 flex items-center gap-2 md:hidden"
            >
              <div className="relative flex-1 flex items-center">
                <Search className="w-4 h-4 absolute left-3 text-gray-400 pointer-events-none" />
                <Input
                  autoFocus
                  placeholder="Search by Order No, Serial No, Date, AMPS, Notification, Remarks..."
                  className="pl-9 pr-8 h-9 text-xs bg-gray-50 border-gray-200 rounded-full w-full focus:bg-white focus:border-purple-400 transition-colors shadow-xs placeholder:text-gray-400/70 placeholder:font-light font-normal text-gray-700"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute right-2.5 p-1 rounded-full text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsMobileSearchOpen(false)}
                className="text-xs font-bold text-gray-600 hover:text-gray-900 px-2.5 py-1.5 rounded-lg hover:bg-gray-100 transition-colors shrink-0"
              >
                Cancel
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="flex-1 w-full px-3.5 sm:px-6 lg:px-8 py-3.5 sm:py-8 pb-24 md:pb-8 flex flex-col gap-3.5 sm:gap-6">

        {/* Stat cards */}
        {stats && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 w-full">
            <StatCard
              icon={<Database className="w-4 h-4 sm:w-5 sm:h-5" />}
              accent="rgb(124, 58, 237)"
              label="TOTAL PANEL"
              value={allPanels ? allPanels.filter((r) => r.deliveryStatus !== "current").length : (stats?.total ?? 0)}
              onClick={() => setViewMode("main")}
              isActive={viewMode === "main"}
            />
            <StatCard
              icon={<Layers className="w-4 h-4 sm:w-5 sm:h-5" />}
              accent="rgb(255, 108, 0)"
              label="ALL MODEL"
              value={Object.keys(modelStats).length}
              onClick={() => setShowModelsPanel((v) => !v)}
              isActive={showModelsPanel}
            />
            <StatCard
              icon={<Truck className="w-4 h-4 sm:w-5 sm:h-5" />}
              accent="rgb(8, 145, 178)"
              label="CURRENT DELIVERY"
              value={stats.currentDelivery}
              onClick={() => setViewMode("delivery")}
              isActive={viewMode === "delivery"}
            />
            <StatCard
              icon={<Truck className="w-4 h-4 sm:w-5 sm:h-5" />}
              accent="rgb(30, 58, 95)"
              label="PREVIOUS DELIVERY"
              value={stats.previousDelivery}
              onClick={() => setViewMode("previous")}
              isActive={viewMode === "previous"}
            />
          </div>
        )}

        {/* Expandable Model breakdown section */}
        <AnimatePresence>
          {showModelsPanel && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="bg-white rounded-xl border border-orange-200 shadow-xs overflow-hidden"
            >
              <div className="px-3.5 py-2.5 sm:px-4 sm:py-2.5 border-b bg-orange-50/50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-orange-600" />
                  <h3 className="text-xs sm:text-sm font-bold text-gray-900">Panel Models Breakdown</h3>
                </div>
                {modelFilter !== "all" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setModelFilter("all")}
                    className="h-6 px-2 text-xs text-orange-600"
                  >
                    Clear Filter
                  </Button>
                )}
              </div>
              <div className="p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                {DEFAULT_PANEL_MODELS.map((modelName) => {
                  const count = modelStats[modelName] ?? 0;
                  const isSelected = modelFilter === modelName;
                  return (
                    <div
                      key={modelName}
                      onClick={() => setModelFilter(isSelected ? "all" : modelName)}
                      className={`p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between ${
                        isSelected
                          ? "bg-orange-50 border-orange-500 shadow-xs"
                          : "bg-white border-gray-200 hover:border-orange-300"
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold text-gray-900">{modelName}</p>
                        <p className="text-[10px] text-gray-500">Filter inventory</p>
                      </div>
                      <span className="text-sm font-extrabold text-orange-600 px-2 py-0.5 rounded-full bg-orange-100">
                        {count}
                      </span>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Status breakdown pills */}
        {stats && stats.byCategory.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1.5 pt-0.5 flex-nowrap sm:flex-wrap w-full">
            {modelFilter !== "all" && (
              <button
                onClick={() => setModelFilter("all")}
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border transition-all shrink-0 shadow-xs"
                style={{ background: "#f5f3ff", color: "#7c3aed", borderColor: "#7c3aed" }}
              >
                Model: {modelFilter} <X className="w-3 h-3 ml-1" />
              </button>
            )}
            {stats.byCategory.map((c) => {
              const cfg = PANEL_STATUS_CONFIG[c.category] ?? PANEL_STATUS_CONFIG["Other"];
              const isActive = statusFilter === c.category;
              return (
                <button
                  key={c.category}
                  onClick={() => setStatusFilter(isActive ? "all" : c.category)}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all shrink-0 shadow-xs active:scale-95"
                  style={{
                    background: isActive ? cfg.bg : "#fff",
                    color: cfg.text,
                    borderColor: isActive ? cfg.dot : "#e5e7eb",
                  }}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: cfg.dot }} />
                  {c.category}: {c.count}
                </button>
              );
            })}
          </div>
        )}

        {/* Main Table Card */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          {/* Toolbar */}
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between px-4 sm:px-5 py-3 border-b border-gray-200 bg-white">
            <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 flex-1 items-stretch sm:items-center">
              {/* Search input */}
              <div className="relative w-full sm:w-[35%] min-w-[220px] max-w-md">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <Input
                  placeholder="Search by Order No, Serial No, Date, AMPS, Notification, Remarks..."
                  className="pl-9 h-9 text-xs sm:text-sm bg-white border-gray-300 rounded-lg w-full focus:border-purple-500 focus:ring-1 focus:ring-purple-500 shadow-2xs placeholder:text-gray-400/70 placeholder:font-light font-normal text-gray-700"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              {/* Status Filter Dropdown */}
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full sm:w-40 h-9 text-xs sm:text-sm bg-white border-gray-300 rounded-lg shadow-2xs">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  {PANEL_STATUSES.map((st) => (
                    <SelectItem key={st} value={st}>{st}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Model Filter Dropdown */}
              <Select value={modelFilter} onValueChange={setModelFilter}>
                <SelectTrigger className="w-full sm:w-44 h-9 text-xs sm:text-sm bg-white border-gray-300 rounded-lg shadow-2xs">
                  <SelectValue placeholder="All Models" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Models</SelectItem>
                  {DEFAULT_PANEL_MODELS.map((m) => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* View Mode Segmented Tabs */}
              <div className="hidden md:flex rounded-lg border border-gray-200 p-0.5 bg-gray-100/80 h-9 overflow-x-auto no-scrollbar whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => setViewMode("main")}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                    viewMode === "main" ? "bg-white text-gray-900 shadow-xs" : "text-gray-500 hover:text-gray-900"
                  }`}
                >
                  Total Panels
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("delivery")}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                    viewMode === "delivery" ? "bg-white text-gray-900 shadow-xs" : "text-gray-500 hover:text-gray-900"
                  }`}
                >
                  Current Delivery
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("previous")}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                    viewMode === "previous" ? "bg-white text-gray-900 shadow-xs" : "text-gray-500 hover:text-gray-900"
                  }`}
                >
                  Previous Delivery
                </button>
              </div>

              {/* Mobile View Mode Tabs */}
              <div className="flex md:hidden w-full bg-white border border-gray-200/90 rounded-full p-1 shadow-xs items-center justify-between gap-1 relative">
                {(
                  [
                    { id: "main", label: "Total Panels" },
                    { id: "delivery", label: "Current Delivery" },
                    { id: "previous", label: "Previous Delivery" },
                  ] as const
                ).map((tab) => {
                  const isActive = viewMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setViewMode(tab.id)}
                      className={`relative flex-1 min-w-0 py-1.5 px-2 text-xs rounded-full text-center truncate cursor-pointer select-none transition-colors duration-200 z-10 ${
                        isActive
                          ? "text-white font-bold"
                          : "text-gray-500 hover:text-gray-900 font-semibold"
                      }`}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="mobilePanelTabIndicator"
                          className="absolute inset-0 rounded-full bg-[#111827] shadow-md shadow-gray-900/20"
                          transition={{ type: "spring", stiffness: 420, damping: 32, mass: 0.8 }}
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary "+ Add Record" button */}
            <Button
              onClick={openAdd}
              disabled={isReadOnly}
              className="h-9 px-4 text-xs sm:text-sm font-semibold text-white rounded-lg flex items-center justify-center gap-1.5 w-full sm:w-auto whitespace-nowrap transition-all active:scale-95 shadow-xs disabled:opacity-40 disabled:cursor-not-allowed"
              style={{ background: "#7c3aed" }}
            >
              <Plus className="w-4 h-4" />
              <span>Add Record</span>
            </Button>
          </div>

          {/* Mobile View Toggle */}
          <div className="flex md:hidden items-center justify-between px-3.5 py-2.5 bg-gray-50 border-b border-gray-200">
            <div className="flex items-center gap-1.5 text-gray-600 text-xs font-semibold">
              <SlidersHorizontal className="w-3.5 h-3.5 text-purple-600" />
              <span>Mobile Layout:</span>
            </div>
            <div className="flex items-center gap-1 bg-gray-200/80 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setMobileView("table")}
                className={`px-3 py-1 text-xs font-bold rounded-md flex items-center gap-1.5 transition-all ${
                  mobileView === "table"
                    ? "bg-white text-purple-700 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>Table (Slide)</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileView("cards")}
                className={`px-3 py-1 text-xs font-bold rounded-md flex items-center gap-1.5 transition-all ${
                  mobileView === "cards"
                    ? "bg-white text-purple-700 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Cards</span>
              </button>
            </div>
          </div>

          {/* Mobile Card List View */}
          <div className={`block md:hidden space-y-3.5 p-3.5 bg-gray-100/60 ${mobileView === "cards" ? "" : "hidden"}`}>
            {isLoadingPanels ? (
              <div className="p-8 text-center text-sm text-gray-400 bg-white rounded-2xl border border-gray-100 shadow-sm">
                <div className="w-6 h-6 border-2 border-purple-200 border-t-purple-600 rounded-full animate-spin mx-auto mb-2" />
                Loading panels...
              </div>
            ) : sortedPanels.length > 0 ? (
              <>
                {sortedPanels.map((record) => {
                  const isDeliverable =
                    record.deliveryStatus !== "current" &&
                    (record.category || "") === "Ready" &&
                    !isReadOnly;
                  const cfg = CATEGORY_CONFIG[record.category || "Other"] ?? CATEGORY_CONFIG["Other"];

                  return (
                    <div
                      key={record.id}
                      className="bg-white rounded-2xl border border-gray-200/90 shadow-md hover:shadow-lg transition-all overflow-hidden flex flex-col"
                      style={{ borderLeft: `5px solid ${cfg.dot}` }}
                    >
                      {/* Card Header Row */}
                      <div className="p-3.5 pb-3 border-b border-gray-100 bg-gradient-to-r from-gray-50/80 via-white to-gray-50/30 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={selectedRecordIds.has(record.id)}
                            onChange={(e) => {
                              const newIds = new Set(selectedRecordIds);
                              if (e.target.checked) newIds.add(record.id);
                              else newIds.delete(record.id);
                              setSelectedRecordIds(newIds);
                            }}
                            className="rounded border-gray-300 text-purple-600 focus:ring-purple-500 h-4.5 w-4.5 cursor-pointer flex-shrink-0"
                          />
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span className="font-semibold text-sm text-[#111827] tracking-tight truncate">
                              {record.serialNo || "—"}
                            </span>
                            {record.orderNo && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-gray-100 text-gray-800 border border-gray-200">
                                {record.orderNo}
                              </span>
                            )}
                          </div>
                        </div>
                        <NotificationBadge notification={record.notification} />
                      </div>

                      {/* Card Body Grid */}
                      <div className="p-3.5 space-y-3">
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          {/* Date */}
                          <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-100 flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-lg bg-emerald-100/80 text-emerald-600 flex items-center justify-center font-bold flex-shrink-0">
                              <Calendar className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Date</span>
                              <span className="font-extrabold text-gray-900 text-xs truncate block">{formatDate(record.tDate)}</span>
                            </div>
                          </div>

                          {/* Order No. */}
                          <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-100 flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-lg bg-blue-100/80 text-blue-600 flex items-center justify-center font-bold flex-shrink-0">
                              <Layers className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Order No.</span>
                              <span className="font-semibold text-[#111827] text-xs truncate block">{record.orderNo || "—"}</span>
                            </div>
                          </div>

                          {/* AMPS */}
                          <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-100 flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-lg bg-amber-100/80 text-amber-600 flex items-center justify-center font-bold flex-shrink-0">
                              <Zap className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">AMPS</span>
                              <span className="font-extrabold text-gray-900 text-xs truncate block">{record.amps || "—"}</span>
                            </div>
                          </div>

                          {/* Model */}
                          <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-100 flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-lg bg-purple-100/80 text-purple-600 flex items-center justify-center font-bold flex-shrink-0">
                              <Cpu className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Model</span>
                              <span className="font-extrabold text-gray-900 text-xs truncate block">{record.model || "—"}</span>
                            </div>
                          </div>

                          {/* Status */}
                          <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-100 flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-lg bg-emerald-100/80 text-emerald-600 flex items-center justify-center font-bold flex-shrink-0">
                              <Activity className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Status</span>
                              <StatusBadge status={record.category || "Ready"} />
                            </div>
                          </div>

                          {(viewMode === "delivery" || viewMode === "previous") && (
                            <div className="col-span-2 p-2.5 rounded-xl bg-teal-50/60 border border-teal-100 flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center font-bold flex-shrink-0">
                                <Truck className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0">
                                <span className="text-[10px] font-bold text-teal-700 uppercase tracking-wider block">Delivered To</span>
                                <span className="font-extrabold text-gray-900 text-xs truncate block">{record.deliveryTo || "—"}</span>
                              </div>
                            </div>
                          )}
                        </div>

                        {record.remarks && (
                          <div className="p-2.5 rounded-xl bg-amber-50/40 border border-amber-100 text-xs">
                            <span className="text-[10px] font-extrabold text-amber-700 uppercase tracking-wider block mb-1">
                              Remark
                            </span>
                            <div className="text-gray-800 leading-relaxed font-medium">
                              <MobileRemarksView remarks={record.remarks} />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Card Action Footer */}
                      <div className="p-3 bg-gray-50/90 border-t border-gray-100 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {viewMode === "main" && (
                            <button
                              type="button"
                              onClick={() => openDeliveryModal(record)}
                              disabled={!isDeliverable}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 shadow-xs ${
                                isDeliverable
                                  ? "text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 cursor-pointer"
                                  : "text-gray-400 bg-gray-100 border border-gray-200 cursor-not-allowed"
                              }`}
                              title={
                                isReadOnly
                                  ? "Disabled in view-only session"
                                  : isDeliverable
                                    ? "Deliver panel"
                                    : "Only 'Ready' panels can be delivered"
                              }
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>Delivery</span>
                            </button>
                          )}
                          {viewMode === "delivery" && !isReadOnly && (
                            <button
                              type="button"
                              onClick={() => openReturnModal(record)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 active:scale-95 transition-all flex items-center gap-1 shadow-xs"
                              title="Return panel"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>Return</span>
                            </button>
                          )}
                        </div>

                        {!isReadOnly && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(record)}
                              className="p-1.5 text-gray-600 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors"
                              title="Edit record"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(record.id)}
                              className="p-1.5 text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Delete record"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </>
            ) : (
              <div className="px-4 py-12 text-center text-sm text-gray-500 bg-white rounded-2xl border border-gray-100">
                <div className="flex flex-col items-center gap-2">
                  <Cpu className="w-6 h-6 text-purple-600" />
                  <p className="font-medium text-gray-700">No panel records found</p>
                </div>
              </div>
            )}
          </div>

          {/* Desktop Table View */}
          <div className={`${mobileView === "table" ? "block" : "hidden md:block"} border-t border-gray-200`}>
            <div className="overflow-x-auto overflow-y-auto max-h-[65vh] scrollbar-thin scrollbar-thumb-gray-300">
              <table className="min-w-[1100px] w-full text-sm border-collapse table-fixed">
                <thead className="sticky top-0 z-20 bg-gray-50/95 backdrop-blur-xs shadow-[0_1px_0_0_rgba(229,231,235,1)]">
                  <tr className="border-b border-gray-200 text-left">
                    {/* Checkbox */}
                    <th className="w-[40px] min-w-[40px] max-w-[40px] px-2.5 py-2.5 text-center sticky left-0 z-30 bg-gray-50 border-r border-gray-200">
                      <input
                        type="checkbox"
                        checked={sortedPanels.length > 0 && sortedPanels.every((r) => selectedRecordIds.has(r.id))}
                        onChange={(e) => {
                          const newIds = new Set(selectedRecordIds);
                          if (e.target.checked) {
                            sortedPanels.forEach((r) => newIds.add(r.id));
                          } else {
                            sortedPanels.forEach((r) => newIds.delete(r.id));
                          }
                          setSelectedRecordIds(newIds);
                        }}
                        className="rounded border-gray-300 text-purple-600 focus:ring-purple-500 h-4 w-4 cursor-pointer"
                      />
                    </th>

                    {/* DATE */}
                    <th
                      onClick={() => handleSort("tDate")}
                      className="w-[110px] min-w-[110px] max-w-[110px] px-2.5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#6B7280] cursor-pointer hover:text-gray-900"
                    >
                      <div className="flex items-center gap-1">
                        <span>DATE</span>
                        {sortField === "tDate" ? (
                          sortAsc ? <ArrowUp className="w-3.5 h-3.5 text-purple-600" /> : <ArrowDown className="w-3.5 h-3.5 text-purple-600" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-30" />
                        )}
                      </div>
                    </th>

                    {/* ORDER NO */}
                    <th
                      onClick={() => handleSort("orderNo")}
                      className="w-[130px] min-w-[130px] max-w-[130px] px-2.5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#6B7280] cursor-pointer hover:text-gray-900"
                    >
                      <div className="flex items-center gap-1">
                        <span>ORDER NO.</span>
                        {sortField === "orderNo" ? (
                          sortAsc ? <ArrowUp className="w-3.5 h-3.5 text-purple-600" /> : <ArrowDown className="w-3.5 h-3.5 text-purple-600" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-30" />
                        )}
                      </div>
                    </th>

                    {/* SERIAL NO */}
                    <th
                      onClick={() => handleSort("serialNo")}
                      className="w-[130px] min-w-[130px] max-w-[130px] px-2.5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#6B7280] cursor-pointer hover:text-gray-900"
                    >
                      <div className="flex items-center gap-1">
                        <span>SERIAL NO.</span>
                        {sortField === "serialNo" ? (
                          sortAsc ? <ArrowUp className="w-3.5 h-3.5 text-purple-600" /> : <ArrowDown className="w-3.5 h-3.5 text-purple-600" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-30" />
                        )}
                      </div>
                    </th>

                    {/* AMPS */}
                    <th
                      onClick={() => handleSort("amps")}
                      className="w-[100px] min-w-[100px] max-w-[100px] px-2.5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#6B7280] cursor-pointer hover:text-gray-900"
                    >
                      <div className="flex items-center gap-1">
                        <span>AMPS</span>
                        {sortField === "amps" ? (
                          sortAsc ? <ArrowUp className="w-3.5 h-3.5 text-purple-600" /> : <ArrowDown className="w-3.5 h-3.5 text-purple-600" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-30" />
                        )}
                      </div>
                    </th>

                    {/* STATUS */}
                    <th
                      onClick={() => handleSort("category")}
                      className="w-[130px] min-w-[130px] max-w-[130px] px-2.5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#6B7280] cursor-pointer hover:text-gray-900"
                    >
                      <div className="flex items-center gap-1">
                        <span>STATUS</span>
                        {sortField === "category" ? (
                          sortAsc ? <ArrowUp className="w-3.5 h-3.5 text-purple-600" /> : <ArrowDown className="w-3.5 h-3.5 text-purple-600" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-30" />
                        )}
                      </div>
                    </th>

                    {/* NOTIFICATION */}
                    <th
                      onClick={() => handleSort("notification")}
                      className="w-[150px] min-w-[150px] max-w-[150px] px-2.5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#6B7280] cursor-pointer hover:text-gray-900"
                    >
                      <div className="flex items-center gap-1">
                        <span>NOTIFICATION</span>
                        {sortField === "notification" ? (
                          sortAsc ? <ArrowUp className="w-3.5 h-3.5 text-purple-600" /> : <ArrowDown className="w-3.5 h-3.5 text-purple-600" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-30" />
                        )}
                      </div>
                    </th>

                    {/* REMARKS */}
                    <th className="w-[220px] min-w-[220px] max-w-[220px] px-2.5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                      REMARK
                    </th>

                    {/* DELIVERY TO (conditional for delivery/previous view) */}
                    {(viewMode === "delivery" || viewMode === "previous") && (
                      <th className="w-[130px] min-w-[130px] max-w-[130px] px-2.5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                        DELIVERY TO
                      </th>
                    )}

                    {/* ACTIONS */}
                    <th className="w-[170px] min-w-[170px] max-w-[170px] pl-3 pr-3 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#6B7280] text-right sticky right-0 z-30 bg-gray-50 border-l border-gray-200">
                      ACTIONS
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-200 bg-white">
                  {isLoadingPanels ? (
                    <tr>
                      <td colSpan={viewMode === "main" ? 9 : 10} className="px-4 py-12 text-center text-sm text-gray-400">
                        <div className="w-6 h-6 border-2 border-purple-200 border-t-purple-600 rounded-full animate-spin mx-auto mb-2" />
                        Loading panel records...
                      </td>
                    </tr>
                  ) : sortedPanels.length === 0 ? (
                    <tr>
                      <td colSpan={viewMode === "main" ? 9 : 10} className="px-4 py-12 text-center text-sm text-gray-500">
                        No panel records found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    sortedPanels.map((record) => {
                      const isDeliverable =
                        record.deliveryStatus !== "current" &&
                        (record.category || "") === "Ready" &&
                        !isReadOnly;
                      return (
                        <tr
                          key={record.id}
                          className="hover:bg-purple-50/20 transition-colors group"
                        >
                          {/* Checkbox */}
                          <td className="px-2.5 py-2.5 text-center sticky left-0 z-10 bg-white group-hover:bg-purple-50/20 border-r border-gray-100">
                            <input
                              type="checkbox"
                              checked={selectedRecordIds.has(record.id)}
                              onChange={(e) => {
                                const newIds = new Set(selectedRecordIds);
                                if (e.target.checked) newIds.add(record.id);
                                else newIds.delete(record.id);
                                setSelectedRecordIds(newIds);
                              }}
                              className="rounded border-gray-300 text-purple-600 focus:ring-purple-500 h-4 w-4 cursor-pointer"
                            />
                          </td>

                          {/* DATE */}
                          <td className="px-2.5 py-2.5 text-xs text-gray-700 whitespace-nowrap">
                            {formatDate(record.tDate)}
                          </td>

                          {/* ORDER NO */}
                          <td className="px-2.5 py-2.5 text-xs whitespace-nowrap">
                            {record.orderNo ? (
                              <span className="font-semibold text-xs" style={{ color: "#111827" }}>
                                {record.orderNo}
                              </span>
                            ) : (
                              <span className="text-xs" style={{ color: "#d1d5db" }}>—</span>
                            )}
                          </td>

                          {/* SERIAL NO */}
                          <td className="px-2.5 py-2.5 whitespace-nowrap">
                            <span className="font-semibold text-xs" style={{ color: "#111827" }}>
                              {record.serialNo || "—"}
                            </span>
                          </td>

                          {/* AMPS */}
                          <td className="px-2.5 py-2.5 text-xs whitespace-nowrap">
                            {record.amps ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200/60 text-xs">
                                <Zap className="w-3 h-3 text-amber-600" />
                                {record.amps}
                              </span>
                            ) : (
                              <span className="text-gray-400 text-xs">—</span>
                            )}
                          </td>

                          {/* STATUS */}
                          <td className="px-2.5 py-2.5 text-xs whitespace-nowrap">
                            <StatusBadge status={record.category || "Ready"} />
                          </td>

                          {/* NOTIFICATION */}
                          <td className="px-2.5 py-2.5 text-xs whitespace-nowrap">
                            <NotificationBadge notification={record.notification} />
                          </td>

                          {/* REMARKS */}
                          <td className="px-2.5 py-2.5 text-xs text-gray-700">
                            <RemarksCell record={record} />
                          </td>

                          {/* DELIVERY */}
                          {(viewMode === "delivery" || viewMode === "previous") && (
                            <td className="px-2.5 py-2.5 text-xs text-gray-700 whitespace-nowrap">
                              <span className="font-semibold text-gray-900">{record.deliveryTo || "—"}</span>
                            </td>
                          )}

                          {/* ACTIONS */}
                          <td className="pl-3 pr-2.5 py-2.5 text-xs text-right whitespace-nowrap sticky right-0 z-10 bg-white group-hover:bg-purple-50/20 border-l border-gray-100">
                            <div className="flex items-center justify-end gap-1.5">
                              {/* Delivery Action Button */}
                              {viewMode === "main" && (
                                <button
                                  type="button"
                                  onClick={() => openDeliveryModal(record)}
                                  disabled={!isDeliverable}
                                  className={`mr-auto inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg transition-all shadow-xs ${
                                    isDeliverable
                                      ? "text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 cursor-pointer"
                                      : "text-gray-400 bg-gray-100 border border-gray-200 cursor-not-allowed"
                                  }`}
                                  title={
                                    isReadOnly
                                      ? "Disabled in view-only session"
                                      : isDeliverable
                                        ? "Deliver panel"
                                        : "Only 'Ready' panels can be delivered"
                                  }
                                >
                                  <Truck className="w-3.5 h-3.5" />
                                  <span>Delivery</span>
                                </button>
                              )}
                              {viewMode === "delivery" && !isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() => openReturnModal(record)}
                                  className="mr-auto inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg text-white bg-blue-600 hover:bg-blue-700 active:scale-95 transition-all shadow-xs cursor-pointer"
                                  title="Return panel"
                                >
                                  <Truck className="w-3.5 h-3.5" />
                                  <span>Return</span>
                                </button>
                              )}

                              {!isReadOnly && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEdit(record)}
                                    className="p-1.5 text-gray-600 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors cursor-pointer"
                                    title="Edit panel"
                                  >
                                    <Edit2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(record.id)}
                                    className="p-1.5 text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                    title="Delete panel"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {sortedPanels.length > 0 && (
              <div className="px-4 py-2 border-t border-gray-100 text-xs flex items-center justify-between" style={{ color: "#9ca3af" }}>
                <span>
                  Showing {sortedPanels.length} record{sortedPanels.length !== 1 ? "s" : ""}
                  {modelFilter !== "all" && ` in ${modelFilter}`}
                </span>
                {selectedRecordIds.size > 0 && (
                  <span className="font-semibold text-purple-600">
                    • {selectedRecordIds.size} selected
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

      </main>

      {/* Add / Edit Record Slide-Over Drawer */}
      <AnimatePresence>
        {isFormOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[45]"
              style={{ background: "rgba(0,0,0,0.35)" }}
              onClick={() => setIsFormOpen(false)}
            />
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="fixed right-0 top-0 h-full w-full sm:w-[460px] z-50 flex flex-col shadow-2xl bg-white"
            >
              {/* Drawer header */}
              <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
                <div>
                  <h2 className="text-lg font-bold" style={{ color: "#111827" }}>
                    {editingRecord ? "Edit Record" : "New Panel Record"}
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: "#9ca3af" }}>
                    {editingRecord ? "Update the record details below" : "Fill in the details and save to sync with Google Sheets"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="p-2 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                  data-testid="button-close-panel-form"
                >
                  <X className="w-5 h-5" style={{ color: "#6b7280" }} />
                </button>
              </div>

              {/* Drawer body */}
              <div className="flex-1 overflow-y-auto px-6 py-6">
                <Form {...form}>
                  <form id="panel-form" onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    {/* Row 1: Date & Serial No */}
                    <div className="grid grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="tDate"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-medium" style={{ color: "#374151" }}>Date</FormLabel>
                            <FormControl>
                              <Input type="date" className="h-10 bg-gray-50 border-gray-200" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="serialNo"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-medium" style={{ color: "#374151" }}>Serial.No</FormLabel>
                            <FormControl>
                              <Input placeholder="e.g. SP-0100" className="h-10 bg-gray-50 border-gray-200 uppercase font-mono" {...field} value={field.value ?? ""} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    {/* Row 2: Status & Order No */}
                    <div className="grid grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="category"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-medium" style={{ color: "#374151" }}>Status</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value || "Ready"}>
                              <FormControl>
                                <SelectTrigger className="h-10 bg-gray-50 border-gray-200">
                                  <SelectValue placeholder="Select Status" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {PANEL_STATUSES.map((st) => (
                                  <SelectItem key={st} value={st}>{st}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="orderNo"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-medium" style={{ color: "#374151" }}>Order No.</FormLabel>
                            <FormControl>
                              <Input placeholder="e.g. ORD-1029" className="h-10 bg-gray-50 border-gray-200 font-mono" {...field} value={field.value ?? ""} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    {/* Row 3: Model & AMPS */}
                    <div className="grid grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="model"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-medium" style={{ color: "#374151" }}>Model</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value || "Single Panel"}>
                              <FormControl>
                                <SelectTrigger className="h-10 bg-gray-50 border-gray-200">
                                  <SelectValue placeholder="Select Model" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {DEFAULT_PANEL_MODELS.map((m) => (
                                  <SelectItem key={m} value={m}>{m}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="amps"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-medium" style={{ color: "#374151" }}>AMPS</FormLabel>
                            <FormControl>
                              <Input placeholder="e.g. 63A, 125A, 400A" className="h-10 bg-gray-50 border-gray-200" {...field} value={field.value ?? ""} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    {/* Row 4: Notification */}
                    <FormField
                      control={form.control}
                      name="notification"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-sm font-medium" style={{ color: "#374151" }}>Notification</FormLabel>
                          <FormControl>
                            <Input placeholder="e.g. Ready for Dispatch, QC Passed" className="h-10 bg-gray-50 border-gray-200" {...field} value={field.value ?? ""} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {/* Remarks with toolbar */}
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium block" style={{ color: "#374151" }}>Remarks</label>
                      <div className="flex flex-col gap-2 border border-gray-200 rounded-lg p-2 bg-gray-50">
                        {/* Styling toolbar */}
                        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-1">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setRemarkBold(!remarkBold)}
                              className={`w-7 h-7 rounded flex items-center justify-center font-bold text-sm border transition-colors cursor-pointer ${
                                remarkBold ? "bg-purple-50 border-purple-500 text-purple-700 shadow-xs" : "bg-white border-gray-200 text-gray-700 hover:bg-gray-100"
                              }`}
                            >
                              B
                            </button>
                            <button
                              type="button"
                              onClick={() => setRemarkItalic(!remarkItalic)}
                              className={`w-7 h-7 rounded flex items-center justify-center italic text-sm border transition-colors cursor-pointer ${
                                remarkItalic ? "bg-purple-50 border-purple-500 text-purple-700 shadow-xs" : "bg-white border-gray-200 text-gray-700 hover:bg-gray-100"
                              }`}
                            >
                              I
                            </button>
                            <button
                              type="button"
                              onClick={() => setRemarkUnderline(!remarkUnderline)}
                              className={`w-7 h-7 rounded flex items-center justify-center underline text-sm border transition-colors cursor-pointer ${
                                remarkUnderline ? "bg-purple-50 border-purple-500 text-purple-700 shadow-xs" : "bg-white border-gray-200 text-gray-700 hover:bg-gray-100"
                              }`}
                            >
                              U
                            </button>
                          </div>

                          {/* Color picker */}
                          <div className="flex items-center gap-1.5">
                            {[
                              { name: "red", bg: "bg-red-500" },
                              { name: "yellow", bg: "bg-amber-500" },
                              { name: "green", bg: "bg-green-500" },
                              { name: "blue", bg: "bg-blue-500" },
                              { name: "pink", bg: "bg-pink-500" }
                            ].map((c) => (
                              <button
                                key={c.name}
                                type="button"
                                onClick={() => setRemarkColor(remarkColor === c.name ? "" : c.name)}
                                className={`w-5 h-5 rounded-full border-2 transition-all ${c.bg} ${
                                  remarkColor === c.name ? "border-slate-800 scale-110 shadow-sm" : "border-transparent hover:scale-105"
                                }`}
                                title={`Color: ${c.name}`}
                              />
                            ))}
                            {remarkColor && (
                              <button
                                type="button"
                                onClick={() => setRemarkColor("")}
                                className="text-[10px] text-gray-400 hover:text-gray-600 underline ml-1"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>

                        <Textarea
                          placeholder="Any additional notes..."
                          className="bg-white border-0 focus-visible:ring-0 focus-visible:ring-offset-0 p-1 resize-none text-sm leading-relaxed focus-visible:outline-none focus:outline-none"
                          rows={3}
                          style={{
                            fontWeight: remarkBold ? "bold" : "normal",
                            fontStyle: remarkItalic ? "italic" : "normal",
                            textDecoration: remarkUnderline ? "underline" : "none",
                            color: remarkColor ? getColorCode(remarkColor) : undefined,
                          }}
                          value={remarkText}
                          onChange={(e) => setRemarkText(e.target.value)}
                        />
                      </div>
                    </div>
                  </form>
                </Form>
              </div>

              {/* Drawer footer */}
              <div className="px-6 py-4 pb-20 md:pb-4 border-t border-gray-100 flex gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 h-10 text-sm font-medium"
                  onClick={() => setIsFormOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="panel-form"
                  disabled={isPending}
                  className="flex-1 h-10 text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-95 cursor-pointer shadow-xs"
                  style={{ background: "#7c3aed" }}
                >
                  {isPending ? "Saving..." : editingRecord ? "Update Record" : "Save Record"}
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Delivery Modal */}
      <AnimatePresence>
        {deliveryModalRecord && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
              onClick={() => setDeliveryModalRecord(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden border border-gray-100 z-10"
            >
              <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <h3
                    className="font-bold text-lg text-gray-900 tracking-tight"
                    style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                  >
                    To Delivery
                  </h3>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-orange-50 text-[#ff6c00] border border-orange-200 tracking-wide"
                    style={{ fontFamily: "Google_Sans_Medium, 'Google Sans Medium', 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                  >
                    {deliveryModalRecord.orderNo || "—"}
                  </span>
                </div>
                <button
                  onClick={() => setDeliveryModalRecord(null)}
                  className="text-gray-400 hover:text-gray-500 rounded-lg p-1 hover:bg-gray-100 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <div>
                  <label
                    className="text-sm font-medium text-gray-700 block mb-1"
                    style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                  >
                    Order No.
                  </label>
                  <div className="h-10 px-3 flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 text-gray-800 text-sm">
                    <span
                      className="text-gray-900 font-bold text-[14.5px] tracking-wide"
                      style={{ fontFamily: "Google_Sans_Medium, 'Google Sans Medium', 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                    >
                      {deliveryModalRecord.orderNo || "—"}
                    </span>
                    {deliveryModalRecord.model && (
                      <span
                        className="text-xs font-semibold text-gray-600 bg-white border border-gray-200 px-2 py-0.5 rounded shadow-2xs"
                        style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                      >
                        Model: {deliveryModalRecord.model}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <label
                    className="text-sm font-medium text-gray-700 block mb-1"
                    style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                  >
                    Client / Name
                  </label>
                  <Input
                    placeholder="Enter client / receiver's name"
                    value={receiverName}
                    onChange={(e) => setReceiverName(e.target.value)}
                    className="h-10 border-gray-200 bg-gray-50 focus-visible:ring-[#ff6c00]"
                    style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                    data-testid="input-panel-client-name"
                  />
                </div>
                <div>
                  <label
                    className="text-sm font-medium text-gray-700 block mb-1"
                    style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                  >
                    Delivery Date
                  </label>
                  <Input
                    type="date"
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    className="h-10 border-gray-200 bg-gray-50 focus-visible:ring-[#ff6c00]"
                    style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                    data-testid="input-panel-delivery-date"
                  />
                </div>
              </div>
              <div className="p-6 bg-gray-50 border-t border-gray-100 flex gap-3">
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => setDeliveryModalRecord(null)}
                  className="flex-1 h-10 text-sm font-medium"
                  style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={submitDelivery}
                  disabled={!receiverName.trim() || updateMutation.isPending}
                  className="flex-1 h-10 text-sm font-semibold text-white"
                  style={{
                    background: "#ff6c00",
                    fontFamily: "Google_Sans_Medium, 'Google Sans Medium', 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif"
                  }}
                >
                  {updateMutation.isPending ? "Submitting..." : "Confirm Delivery"}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Return Modal */}
      <AnimatePresence>
        {returnModalRecord && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
              onClick={() => setReturnModalRecord(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden border border-gray-100 z-10"
            >
              <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <h3
                    className="font-bold text-lg text-gray-900 tracking-tight"
                    style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                  >
                    Return Panel
                  </h3>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-600 border border-blue-200 tracking-wide"
                    style={{ fontFamily: "Google_Sans_Medium, 'Google Sans Medium', 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                  >
                    {returnModalRecord.serialNo || "—"}
                  </span>
                </div>
                <button
                  onClick={() => setReturnModalRecord(null)}
                  className="text-gray-400 hover:text-gray-500 rounded-lg p-1 hover:bg-gray-100 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <div>
                  <label
                    className="text-sm font-medium text-gray-700 block mb-1"
                    style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                  >
                    Panel Serial No.
                  </label>
                  <div className="h-10 px-3 flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 text-gray-800 text-sm">
                    <span
                      className="text-gray-900 font-bold text-[14.5px] tracking-wide"
                      style={{ fontFamily: "Google_Sans_Medium, 'Google Sans Medium', 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                    >
                      {returnModalRecord.serialNo || "—"}
                    </span>
                    {returnModalRecord.model && (
                      <span
                        className="text-xs font-semibold text-gray-600 bg-white border border-gray-200 px-2 py-0.5 rounded shadow-2xs"
                        style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                      >
                        Model: {returnModalRecord.model}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <label
                    className="text-sm font-medium text-gray-700 block mb-1.5"
                    style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                  >
                    Status
                  </label>
                  <Select value={returnStatus} onValueChange={setReturnStatus}>
                    <SelectTrigger
                      className="h-10 bg-gray-50 border-gray-200"
                      style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                    >
                      <SelectValue placeholder="Select status" />
                    </SelectTrigger>
                    <SelectContent>
                      {PANEL_STATUSES.map((st) => (
                        <SelectItem key={st} value={st}>{st}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label
                    className="text-sm font-medium text-gray-700 block mb-1"
                    style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                  >
                    Return Date
                  </label>
                  <Input
                    type="date"
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="h-10 border-gray-200 bg-gray-50 focus-visible:ring-[#ff6c00]"
                    style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                    data-testid="input-panel-return-date"
                  />
                </div>
              </div>
              <div className="p-6 bg-gray-50 border-t border-gray-100 flex gap-3">
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => setReturnModalRecord(null)}
                  className="flex-1 h-10 text-sm font-medium"
                  style={{ fontFamily: "Google_Sans, 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif" }}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={submitReturn}
                  disabled={!returnStatus || updateMutation.isPending}
                  className="flex-1 h-10 text-sm font-semibold text-white"
                  style={{
                    background: "#ff6c00",
                    fontFamily: "Google_Sans_Medium, 'Google Sans Medium', 'Google Sans', 'Product Sans', 'Plus Jakarta Sans', Roboto, 'Inter', sans-serif"
                  }}
                >
                  {updateMutation.isPending ? "Updating..." : "Confirm Return"}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Download & Print Modal */}
      <AnimatePresence>
        {isDownloadModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 border border-gray-200 space-y-4"
            >
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <Download className="w-5 h-5 text-purple-600" />
                  <h3 className="text-base font-bold text-gray-900">Download or Print Panel Records</h3>
                </div>
                <button onClick={() => setIsDownloadModalOpen(false)} className="text-gray-400 hover:text-gray-700">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">Scope</label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setDownloadFilterScope("filtered")}
                      className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold border ${
                        downloadFilterScope === "filtered" ? "bg-purple-50 border-purple-500 text-purple-700" : "bg-white border-gray-200 text-gray-600"
                      }`}
                    >
                      All Filtered ({filteredPanels.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDownloadFilterScope("selected")}
                      disabled={selectedRecordIds.size === 0}
                      className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold border disabled:opacity-40 ${
                        downloadFilterScope === "selected" ? "bg-purple-50 border-purple-500 text-purple-700" : "bg-white border-gray-200 text-gray-600"
                      }`}
                    >
                      Selected Only ({selectedRecordIds.size})
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">Date Filter</label>
                  <Select value={downloadFilterDateType} onValueChange={(v: any) => setDownloadFilterDateType(v)}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Date scope" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Dates</SelectItem>
                      <SelectItem value="today">Today Only</SelectItem>
                      <SelectItem value="range">Date Range</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {downloadFilterDateType === "range" && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-semibold text-gray-600 block mb-1">From</label>
                      <Input type="date" value={downloadStartDate} onChange={(e) => setDownloadStartDate(e.target.value)} className="h-8 text-xs" />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-gray-600 block mb-1">To</label>
                      <Input type="date" value={downloadEndDate} onChange={(e) => setDownloadEndDate(e.target.value)} className="h-8 text-xs" />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <Button variant="outline" size="sm" onClick={() => setIsDownloadModalOpen(false)}>Cancel</Button>
                <Button size="sm" onClick={handlePrint} variant="outline" className="flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </Button>
                <Button size="sm" onClick={handleDownloadPdf} className="bg-purple-600 hover:bg-purple-700 text-white flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteConfirmModal.isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 border border-gray-200 space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center font-bold">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">{deleteConfirmModal.title}</h3>
                  <p className="text-xs text-gray-500 mt-0.5">{deleteConfirmModal.description}</p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDeleteConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={deleteConfirmModal.onConfirm}
                  className="bg-red-600 hover:bg-red-700 text-white"
                >
                  Delete Record
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Profile Modal */}
      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        user={user}
      />
    </div>
  );
}
