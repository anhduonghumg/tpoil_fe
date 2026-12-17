import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Checkbox, ConfigProvider, Empty, Input, Pagination, Popconfirm, Select, Space, Tag, Tooltip, Typography, Upload } from "antd";
import { DownloadOutlined, InboxOutlined, UploadOutlined } from "@ant-design/icons";
import { useQueryClient } from "@tanstack/react-query";
import { useIsMobile } from "../../../shared/ui/mobile";
import CommonModal from "../../../shared/ui/CommonModal";
import { CommonTable } from "../../../shared/ui/CommonTable";
import type { CommonColumnTool } from "../../../shared/ui/CommonTable";
import { MobileList, MobileListItem } from "../../../shared/ui/MobileList";
import { http } from "../../../shared/lib/http";
import { notify } from "../../../shared/lib/notification";
import { extractApiError } from "../../../shared/lib/httpError";
import type { ApiResponse } from "../../../shared/lib/types";

type ImportRow = {
  rowNumber: number; code: string; name: string; taxCode: string; billingAddress: string; merchantRole: string; errors: string[];
  /** Cột tham chiếu: giá trị gốc trong file / giá trị đang dùng / hệ thống hiểu thành mã nào (null = chưa khớp). */
  source: Record<string, string>; values: Record<string, string>; resolved?: Record<string, string | null>;
  /** Mã hoặc MST đã có trong hệ thống. */
  existing?: boolean;
  /** Hồ sơ cũ sẽ được cập nhật theo dòng này và các thông tin thay đổi. */
  update?: { id: string; code: string; name: string; changes: string[] };
};
type ValueOption = { value: string; label: string };
/** text: cột gõ tay (VD email), không chọn từ danh sách. */
type ValueField = { key: string; label: string; mapped: boolean; multi: boolean; text?: boolean; unique?: boolean; options: ValueOption[] };
type ImportReport = { rows: ImportRow[]; total: number; errorCount: number; updateCount?: number; valueOptions?: ValueField[]; newGroups?: Array<{ code: string; name: string }> };
/** Giá trị chọn lại trên bảng: { số dòng Excel: { trường: mã trong hệ thống } }, "" = để trống. */
type RowValues = Record<number, Record<string, string>>;
type ColumnFilter = { values?: string[]; unresolved?: boolean };
type FileColumn = { index: number; letter: string; title: string; samples: string[] };
type ImportField = { key: string; label: string; required: boolean };
type Mapping = Record<string, number | undefined>;
type Inspection = { sheets: string[]; sheet: string; headerRow: number; maxHeaderRow: number; columns: FileColumn[]; fields: ImportField[]; mapping: Mapping };
type Layout = { sheet: string; headerRow: number; mapping: Mapping; rowValues: RowValues; skipRows: number[]; updateRows: number[]; onlyValid: boolean };

/** Chọn ở cột nhóm: tạo nhóm mới (mã viết hoa từ giá trị trong file) cùng lúc khi nhập. */
const NEW_GROUP_PREFIX = "+NEW:";
const groupCodeOf = (raw: string) => raw.trim().toUpperCase().slice(0, 50);
const BLANK = "\u0000";

/** Ô gõ tay: chỉ ghi nhận khi rời ô hoặc Enter, để không kiểm tra lại theo từng phím. */
function TextCell({ value, bad, edited, placeholder, onCommit }: { value: string; bad: boolean; edited: boolean; placeholder: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const shown = focused ? draft : value;
  return <Input
    size="small" value={shown} placeholder={placeholder} status={bad ? "error" : undefined} variant={bad || edited ? "outlined" : "borderless"}
    style={{ background: edited ? "#f0f7ff" : undefined, color: bad ? "#b42318" : undefined }}
    onFocus={() => { setDraft(value); setFocused(true); }}
    onChange={event => setDraft(event.target.value)}
    onBlur={() => { setFocused(false); if (draft.trim() !== value) onCommit(draft.trim()); }}
    onPressEnter={event => (event.target as HTMLInputElement).blur()}
  />;
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const savedKey = (kind: string) => `tpoil:customer-import-mapping:v1:${kind}`;

/** Last confirmed matches are remembered by column title, so a repeated export from the same software maps itself. */
function readSaved(kind: string): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(savedKey(kind)) ?? "{}") ?? {}; } catch { return {}; }
}
function applySaved(kind: string, inspection: Inspection): Mapping {
  const byTitle = new Map(inspection.columns.filter(column => column.title).map(column => [fold(column.title), column.index]));
  const mapping: Mapping = { ...inspection.mapping };
  for (const [field, title] of Object.entries(readSaved(kind))) {
    const index = byTitle.get(fold(title));
    if (index !== undefined && inspection.fields.some(item => item.key === field)) mapping[field] = index;
  }
  return mapping;
}
function saveMapping(kind: string, inspection: Inspection, mapping: Mapping) {
  const titles: Record<string, string> = {};
  for (const [field, index] of Object.entries(mapping)) {
    const title = inspection.columns.find(column => column.index === index)?.title;
    if (title) titles[field] = title;
  }
  try { localStorage.setItem(savedKey(kind), JSON.stringify({ ...readSaved(kind), ...titles })); } catch { /* storage full or disabled */ }
}

/**
 * Giá trị trong file đã từng chọn lại (VD "Anh Long" → NV005) được nhớ: lần nhập sau, ô chưa khớp có
 * cùng giá trị tự điền sẵn. Ô trống không nhớ, để file mới không bị gán ngầm giá trị cũ.
 */
const rememberedKey = (kind: string) => `tpoil:customer-import-values:v1:${kind}`;
function readRemembered(kind: string): Record<string, Record<string, string>> {
  try {
    const saved = JSON.parse(localStorage.getItem(rememberedKey(kind)) ?? "{}") ?? {};
    return typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch { return {}; }
}
function remember(kind: string, field: string, raw: string, value: string | undefined) {
  if (!raw) return;
  const saved = readRemembered(kind);
  saved[field] = { ...(saved[field] ?? {}) };
  if (value === undefined) delete saved[field][raw];
  else saved[field][raw] = value;
  try { localStorage.setItem(rememberedKey(kind), JSON.stringify(saved)); } catch { /* storage full or disabled */ }
}
/** Điền sẵn cho ô chưa khớp mà giá trị trong file đã từng được chọn lại. */
function autoFill(kind: string, report: ImportReport): RowValues {
  const saved = readRemembered(kind);
  const filled: RowValues = {};
  for (const row of report.rows) {
    for (const [field, resolved] of Object.entries(row.resolved ?? {})) {
      const raw = row.source[field];
      if (resolved === null && raw && saved[field]?.[raw] !== undefined) filled[row.rowNumber] = { ...(filled[row.rowNumber] ?? {}), [field]: saved[field][raw] };
    }
  }
  return filled;
}

export function CustomerImportOverlay({ kind, onClose }: { kind: "CUSTOMER" | "SUPPLIER"; onClose: () => void }) {
  const mobile = useIsMobile();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [step, setStep] = useState<"mapping" | "review">("mapping");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [rowValues, setRowValues] = useState<RowValues>({});
  /** rowValues của lần kiểm tra gần nhất: khác thì phải kiểm tra lại trước khi nhập. */
  const [appliedRowValues, setAppliedRowValues] = useState("{}");
  const [filters, setFilters] = useState<Record<string, ColumnFilter>>({});
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [bulkField, setBulkField] = useState<string>();
  const [bulkValue, setBulkValue] = useState<string>();
  const [bulkSearch, setBulkSearch] = useState("");
  /** Dòng Excel đã lưu (lưu riêng dòng hợp lệ): không đọc lại, bảng chỉ còn dòng cần sửa. */
  const [savedRows, setSavedRows] = useState<number[]>([]);
  /** Dòng người dùng bỏ khỏi lần nhập (VD khách đã có trong hệ thống): không đọc, không lưu. */
  const [removedRows, setRemovedRows] = useState<number[]>([]);
  const skipped = (saved = savedRows, removed = removedRows) => [...saved, ...removed];
  /** Dòng trùng hồ sơ có sẵn mà người dùng chọn cập nhật hồ sơ cũ. */
  const [updateRows, setUpdateRows] = useState<number[]>([]);
  const busyRef = useRef(false);
  const noun = kind === "CUSTOMER" ? "khách hàng" : "nhà cung cấp";
  const filename = kind === "CUSTOMER" ? "khach-hang" : "nha-cung-cap";

  const formData = (selectedFile: File, layout?: Partial<Layout>) => {
    const data = new FormData();
    data.append("file", selectedFile);
    data.append("kind", kind);
    if (layout?.sheet) data.append("sheet", layout.sheet);
    if (layout?.headerRow) data.append("headerRow", String(layout.headerRow));
    if (layout?.mapping) data.append("mapping", JSON.stringify(Object.fromEntries(Object.entries(layout.mapping).filter(([, index]) => index !== undefined))));
    if (layout?.rowValues && Object.keys(layout.rowValues).length) data.append("rowValues", JSON.stringify(layout.rowValues));
    if (layout?.skipRows?.length) data.append("skipRows", JSON.stringify(layout.skipRows));
    if (layout?.updateRows?.length) data.append("updateRows", JSON.stringify(layout.updateRows));
    if (layout?.onlyValid) data.append("onlyValid", "true");
    return data;
  };

  const run = async (task: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try { await task(); }
    catch (cause) {
      const updated = (cause as any)?.response?.data?.error?.details;
      // Lỗi lúc nhập trả lại bảng kiểm tra nhưng không kèm danh sách lựa chọn: giữ cái cũ.
      if (updated?.rows) setReport(previous => ({ ...updated, valueOptions: updated.valueOptions ?? previous?.valueOptions, rows: updated.rows.map((row: ImportRow) => ({ ...row, resolved: row.resolved ?? previous?.rows.find(item => item.rowNumber === row.rowNumber)?.resolved })) }));
      setError(extractApiError(cause).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  /** Kiểm tra file với cách ghép cột và các ô đã chọn lại; lần đầu tự điền các giá trị từng chọn. */
  const check = (selectedFile: File, current: Inspection, nextMapping: Mapping, nextRows: RowValues, fresh: boolean, skipRows = skipped(), updates = updateRows) => run(async () => {
    const preview = (values: RowValues) => http.post<ApiResponse<ImportReport>>("/customers/import/preview", formData(selectedFile, { sheet: current.sheet, headerRow: current.headerRow, mapping: nextMapping, rowValues: values, skipRows, updateRows: updates }));
    let values = nextRows;
    let next = (await preview(values)).data.data!;
    if (fresh) {
      const filled = autoFill(kind, next);
      if (Object.keys(filled).length) {
        values = filled;
        next = (await preview(values)).data.data!;
      }
    }
    saveMapping(kind, current, nextMapping);
    // Chỉ ghi đè khi vừa tự điền; nếu không, giữ các ô người dùng sửa trong lúc đang kiểm tra.
    if (values !== nextRows) setRowValues(values);
    setAppliedRowValues(JSON.stringify(values));
    setReport(next);
    if (fresh) { setFilters({}); setSelected([]); setOnlyErrors(false); setPage(1); }
    setStep("review");
  });

  const inspect = (selectedFile: File, sheet?: string, headerRow?: number, autoCheck = false) => run(async () => {
    const response = await http.post<ApiResponse<Inspection>>("/customers/import/inspect", formData(selectedFile, { sheet, headerRow }));
    const result = response.data.data!;
    const nextMapping = applySaved(kind, result);
    setInspection(result);
    setMapping(nextMapping);
    setReport(null);
    setStep("mapping");
    // Files that already follow the template (every titled column recognised) skip straight to the check.
    const used = new Set(Object.values(nextMapping));
    const complete = result.fields.every(field => !field.required || nextMapping[field.key] !== undefined);
    if (autoCheck && complete && result.columns.every(column => !column.title || used.has(column.index))) {
      busyRef.current = false;
      await check(selectedFile, result, nextMapping, {}, true);
    }
  });

  const readFile = (selectedFile: File) => {
    if (busyRef.current) return false;
    setFile(null);
    setInspection(null);
    setReport(null);
    setError("");
    if (!/\.(xlsx|xls)$/i.test(selectedFile.name) || selectedFile.size > 5 * 1024 * 1024) {
      setError("Chọn file .xlsx hoặc .xls, dung lượng tối đa 5 MB.");
      return false;
    }
    setFile(selectedFile);
    setRowValues({});
    setSavedRows([]);
    setRemovedRows([]);
    setUpdateRows([]);
    void inspect(selectedFile, undefined, undefined, true);
    return false;
  };

  const dirty = report ? JSON.stringify(rowValues) !== appliedRowValues : false;
  const editedCount = Object.values(rowValues).reduce((sum, values) => sum + Object.keys(values).length, 0);
  const recheck = () => file && inspection && void check(file, inspection, mapping, rowValues, false);
  // Sửa ô xong tự kiểm tra lại (chờ ngắt tay một nhịp), để cột Kiểm tra không còn báo lỗi cũ.
  useEffect(() => {
    if (!dirty || busy || step !== "review") return;
    const timer = setTimeout(recheck, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowValues, dirty, busy, step]);
  const appliedRows = useMemo(() => JSON.parse(appliedRowValues) as RowValues, [appliedRowValues]);
  /** Dòng có ô vừa sửa mà chưa kiểm tra lại: lỗi đang hiện là của giá trị cũ. */
  const rowPending = (row: ImportRow) => JSON.stringify(rowValues[row.rowNumber] ?? {}) !== JSON.stringify(appliedRows[row.rowNumber] ?? {});

  /** Bỏ dòng khỏi lần nhập này; luôn chừa lại ít nhất một dòng để còn bảng mà xem. */
  const removeRows = (rowNumbers: number[]) => {
    if (!file || !inspection || !report || !rowNumbers.length) return;
    if (rowNumbers.length >= report.total) { notify.warning("Không bỏ hết được mọi dòng còn lại; đóng cửa sổ nếu không cần nhập file này nữa."); return; }
    const nextRemoved = [...removedRows, ...rowNumbers];
    setRemovedRows(nextRemoved);
    setSelected(current => current.filter(rowNumber => !rowNumbers.includes(rowNumber)));
    setPage(1);
    void check(file, inspection, mapping, rowValues, false, skipped(savedRows, nextRemoved));
  };
  /** Bật/tắt cập nhật hồ sơ cũ cho các dòng trùng mã/MST. */
  const toggleUpdate = (rowNumbers: number[], on: boolean) => {
    if (!file || !inspection) return;
    const next = on ? [...new Set([...updateRows, ...rowNumbers])] : updateRows.filter(rowNumber => !rowNumbers.includes(rowNumber));
    setUpdateRows(next);
    void check(file, inspection, mapping, rowValues, false, skipped(), next);
  };
  const restoreRows = () => {
    if (!file || !inspection) return;
    setRemovedRows([]);
    void check(file, inspection, mapping, rowValues, false, skipped(savedRows, []));
  };

  const importFile = () => {
    if (!file || !inspection || !report?.total || dirty) return;
    const onlyValid = report.errorCount > 0;
    if (onlyValid && report.errorCount >= report.total) return;
    void run(async () => {
      const response = await http.post<ApiResponse<{ imported: number; updated?: number; skipped?: number; savedRows?: number[]; createdGroups?: string[] }>>("/customers/import", formData(file, { sheet: inspection.sheet, headerRow: inspection.headerRow, mapping, rowValues, skipRows: skipped(), updateRows, onlyValid }), { timeout: 150000 });
      const result = response.data.data!;
      void queryClient.invalidateQueries({ queryKey: ["customers", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["customer", "select"] });
      void queryClient.invalidateQueries({ queryKey: ["party", "select"] });
      void queryClient.invalidateQueries({ queryKey: ["customerGroups"] });
      const created = result.createdGroups ?? [];
      const message = `Đã thêm ${result.imported} ${noun}${result.updated ? `, cập nhật ${result.updated} hồ sơ cũ` : ""}${created.length ? ` và ${created.length} nhóm mới (${created.join(", ")})` : ""}`;
      if (!result.skipped) {
        // Prevent resubmission even if refreshing the list fails after the import succeeds.
        setFile(null);
        setReport(null);
        notify.success(`${message}.`);
        onClose();
        return;
      }
      // Còn dòng lỗi: bỏ các dòng vừa lưu khỏi bảng, giữ dòng lỗi để sửa tiếp rồi lưu nốt.
      const nextSaved = [...savedRows, ...(result.savedRows ?? [])];
      setSavedRows(nextSaved);
      setSelected([]);
      setOnlyErrors(false);
      setPage(1);
      notify.success(`${message}. Còn ${result.skipped} dòng lỗi trên bảng để sửa tiếp.`);
      busyRef.current = false;
      await check(file, inspection, mapping, rowValues, false, skipped(nextSaved));
    });
  };

  const template = async () => {
    setDownloading(true);
    try {
      const response = await http.get("/customers/import/template", { params: { kind }, responseType: "blob" });
      download(response.data, `${filename}-mau.xlsx`);
    } catch (cause) { notify.error(extractApiError(cause).message); }
    finally { setDownloading(false); }
  };

  const exportErrors = () => {
    if (!report) return;
    // Quote CSV fields and neutralize spreadsheet formulas in user-supplied text.
    const cell = (value: unknown) => `"${String(value ?? "").replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [["Dòng Excel", "Mã đối tác", "Tên đối tác", "Mã số thuế", "Lỗi"], ...report.rows.filter(row => row.errors.length).map(row => [row.rowNumber, row.code, row.name, row.taxCode, row.errors.join("; ")])];
    download(new Blob(["﻿", rows.map(row => row.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }), `${filename}-danh-sach-loi.csv`);
  };

  // ===== Bước ghép cột =====
  const missing = inspection?.fields.filter(field => field.required && mapping[field.key] === undefined) ?? [];
  const usedBy = (index: number) => inspection?.fields.filter(field => mapping[field.key] === index).map(field => field.label) ?? [];
  const unused = inspection?.columns.filter(column => column.title && !usedBy(column.index).length) ?? [];
  const columnLabel = (column: FileColumn) => `${column.letter} · ${column.title || "(không tiêu đề)"}`;
  const columnSelect = (field: ImportField) => <Select
    size="small" allowClear showSearch optionFilterProp="label" style={{ width: "100%" }} placeholder={field.required ? "Bắt buộc chọn cột" : "Không nhập"}
    status={field.required && mapping[field.key] === undefined ? "error" : undefined}
    value={mapping[field.key]} onChange={value => setMapping(current => ({ ...current, [field.key]: value ?? undefined }))}
    options={inspection!.columns.map(column => {
      const others = usedBy(column.index).filter(label => label !== field.label);
      return { value: column.index, label: others.length ? `${columnLabel(column)} (đang dùng: ${others.join(", ")})` : columnLabel(column) };
    })}
  />;
  const samples = (field: ImportField) => {
    const column = inspection?.columns.find(item => item.index === mapping[field.key]);
    return column ? <Typography.Text type="secondary" style={{ overflowWrap: "anywhere" }}>{column.samples.join(" · ") || "(cột trống)"}</Typography.Text> : null;
  };
  const fieldLabel = (field: ImportField) => <span>{field.label}{field.required && <span style={{ color: "#b42318" }}> *</span>}</span>;

  // ===== Bước kiểm tra: lọc và chọn lại giá trị ngay trên dữ liệu Excel =====
  const valueFields = report?.valueOptions ?? [];
  // Cột tham chiếu hiện khi có trong file, hoặc khi đã gán giá trị cho trường không có cột.
  const shownFields = valueFields.filter(field => field.mapped || Object.values(rowValues).some(values => values[field.key] !== undefined));
  const currentValue = (row: ImportRow, field: string) => rowValues[row.rowNumber]?.[field];
  /** Ô chưa khớp: hệ thống không hiểu giá trị trong file và người dùng chưa chọn lại. */
  const unresolved = (row: ImportRow, field: string) => row.resolved?.[field] === null && currentValue(row, field) === undefined;

  const setCell = (rowNumbers: number[], field: string, value: string | undefined) => {
    setRowValues(current => {
      const next = { ...current };
      for (const rowNumber of rowNumbers) {
        const values = { ...(next[rowNumber] ?? {}) };
        if (value === undefined) delete values[field];
        else values[field] = value;
        if (Object.keys(values).length) next[rowNumber] = values;
        else delete next[rowNumber];
      }
      return next;
    });
    // Nhớ cách hiểu giá trị trong file cho lần nhập sau.
    const raws = new Set(rowNumbers.map(rowNumber => report?.rows.find(row => row.rowNumber === rowNumber)?.source[field] ?? ""));
    // Cột gõ tay (tên, email…) không nhớ: mỗi dòng một giá trị riêng.
    if (!valueFields.find(item => item.key === field)?.text) raws.forEach(raw => remember(kind, field, raw, value));
  };

  const optionsFor = (field: ValueField, raw: string, search = ""): ValueOption[] => {
    const newCode = groupCodeOf(raw || search);
    const canCreate = field.key === "groupCode" && newCode && !field.options.some(option => option.value.toUpperCase() === newCode);
    return [
      { value: "", label: "(Để trống)" },
      ...(canCreate ? [{ value: `${NEW_GROUP_PREFIX}${newCode}`, label: `+ Tạo nhóm mới: ${newCode}` }] : []),
      ...field.options,
    ];
  };

  const valueCell = (row: ImportRow, field: ValueField) => {
    const raw = row.source[field.key] ?? "";
    const chosen = currentValue(row, field.key);
    if (field.text) {
      const cell = <TextCell value={chosen ?? raw} bad={unresolved(row, field.key)} edited={chosen !== undefined} placeholder={field.key === "code" ? (row.update?.code ?? "Tự sinh") : chosen === "" && raw ? "(Để trống)" : ""}
        onCommit={value => setRowValues(current => {
          const values = { ...(current[row.rowNumber] ?? {}) };
          if (value === raw) delete values[field.key];
          else values[field.key] = value;
          const next = { ...current };
          if (Object.keys(values).length) next[row.rowNumber] = values;
          else delete next[row.rowNumber];
          return next;
        })} />;
      return chosen !== undefined && raw ? <Tooltip title={`Trong file: ${raw}`}>{cell}</Tooltip> : cell;
    }
    const shown = chosen ?? (row.resolved?.[field.key] || undefined);
    const bad = unresolved(row, field.key);
    const select = <Select
      size="small" allowClear showSearch optionFilterProp="label" popupMatchSelectWidth={false}
      variant={bad || chosen !== undefined ? "outlined" : "borderless"} status={bad ? "error" : undefined}
      mode={field.multi ? "multiple" : undefined} maxTagCount="responsive"
      style={{ width: "100%", background: chosen !== undefined ? "#f0f7ff" : undefined, borderRadius: 4 }}
      // Ô chưa khớp vẫn hiện chữ trong file (màu đỏ) để biết cần chọn gì.
      placeholder={bad ? <span style={{ color: "#b42318" }}>{raw}</span> : ""}
      value={field.multi ? (shown ? shown.split(";").filter(Boolean) : []) : shown}
      onChange={(value: string | string[] | undefined) => {
        // Chọn cho ô chưa khớp thì điền luôn mọi ô chưa khớp có cùng chữ trong file (VD mọi dòng "Anh Long").
        const same = bad && raw && value !== undefined ? rows.filter(item => item.source[field.key] === raw && unresolved(item, field.key)).map(item => item.rowNumber) : [];
        setCell([...new Set([row.rowNumber, ...same])], field.key, Array.isArray(value) ? (value.length ? value.join(";") : undefined) : value ?? undefined);
      }}
      options={field.multi ? field.options : optionsFor(field, raw)}
    />;
    return chosen !== undefined && raw ? <Tooltip title={`Trong file: ${raw}`}>{select}</Tooltip> : select;
  };

  const rows = report?.rows ?? [];
  const filteredRows = useMemo(() => rows.filter(row => {
    if (onlyErrors && !row.errors.length) return false;
    return Object.entries(filters).every(([field, filter]) => {
      if (filter.unresolved && !unresolved(row, field)) return false;
      if (filter.values?.length && !filter.values.includes(row.source[field] || BLANK)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, filters, onlyErrors, rowValues]);

  const columnTools: Record<string, CommonColumnTool> = Object.fromEntries(shownFields.map(field => {
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.source[field.key] || BLANK, (counts.get(row.source[field.key] || BLANK) ?? 0) + 1);
    const filter = filters[field.key] ?? {};
    const update = (next: ColumnFilter) => { setFilters(current => ({ ...current, [field.key]: next })); setPage(1); };
    const pending = rows.filter(row => unresolved(row, field.key)).length;
    return [`value:${field.key}`, {
      label: `Lọc ${field.label}`,
      active: Boolean(filter.values?.length || filter.unresolved),
      render: close => <div style={{ display: "grid", gap: 6, width: 260 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Giá trị trong file</Typography.Text>
        <Checkbox checked={Boolean(filter.unresolved)} onChange={event => update({ ...filter, unresolved: event.target.checked })}>Chỉ ô chưa khớp ({pending})</Checkbox>
        <div style={{ maxHeight: 240, overflow: "auto", display: "grid", gap: 2 }}>
          <Checkbox.Group value={filter.values ?? []} onChange={values => update({ ...filter, values: values as string[] })} style={{ display: "grid", gap: 2 }}>
            {[...counts].sort((left, right) => right[1] - left[1]).map(([value, count]) => <Checkbox key={value} value={value}>
              <span style={{ color: value === BLANK ? "#8a94a3" : undefined }}>{value === BLANK ? "(Ô trống)" : value}</span> <Typography.Text type="secondary">({count})</Typography.Text>
            </Checkbox>)}
          </Checkbox.Group>
        </div>
        <Space style={{ justifyContent: "flex-end" }}>
          <Button size="small" onClick={() => update({})}>Bỏ lọc</Button>
          <Button size="small" type="primary" onClick={close}>Xong</Button>
        </Space>
      </div>,
    }];
  }));
  const filterCount = Object.values(filters).filter(filter => filter.values?.length || filter.unresolved).length;

  const bulkTarget = valueFields.find(field => field.key === bulkField);
  const applyBulk = () => {
    if (!bulkTarget || bulkValue === undefined || !selected.length) return;
    setCell(selected, bulkTarget.key, bulkValue);
    setBulkValue(bulkTarget.text ? "" : undefined);
  };
  const pendingTotal = rows.reduce((sum, row) => sum + valueFields.filter(field => unresolved(row, field.key)).length, 0);

  const link = (label: string, onClick: () => void, danger = false) => <Button size="small" type="link" danger={danger} disabled={busy} style={{ padding: 0, height: "auto" }} onClick={onClick}>{label}</Button>;
  /** Cột gõ tay: luôn hiện tên, mã, MST, địa chỉ HĐ; cột khác hiện khi có trong file. */
  const textColumn = (key: string, extra: { fixed?: "left"; width?: number } = {}) => {
    const field = valueFields.find(item => item.key === key);
    if (!field) return [];
    return [{
      key: `value:${key}`, title: field.label, width: extra.width ?? 200, fixed: extra.fixed,
      onCell: (row: ImportRow) => ({ style: { padding: "2px 4px", background: unresolved(row, key) ? "#fff5f5" : undefined } }),
      render: (_: unknown, row: ImportRow) => valueCell(row, field),
    }];
  };
  const status = (row: ImportRow) => {
    if (rowPending(row)) return <Typography.Text type="secondary" italic>Đã sửa, đang kiểm tra lại…</Typography.Text>;
    const wantsUpdate = updateRows.includes(row.rowNumber);
    if (row.update && !row.errors.length) {
      const changes = row.update.changes;
      return <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
        <Tooltip title={changes.length ? `Hồ sơ ${row.update.code} — ${row.update.name}. Sẽ đổi: ${changes.join(", ")}. Ô trống trong file giữ nguyên hồ sơ.` : `Hồ sơ ${row.update.code} không khác gì file.`}>
          <Tag color={changes.length ? "blue" : "default"} style={{ margin: 0, maxWidth: 170, overflow: "hidden", textOverflow: "ellipsis" }}>{changes.length ? `Cập nhật ${row.update.code}: ${changes.join(", ")}` : `${row.update.code}: không thay đổi`}</Tag>
        </Tooltip>
        {link("Thôi", () => toggleUpdate([row.rowNumber], false))}
      </div>;
    }
    if (!row.errors.length) return <Tag color="green">Hợp lệ</Tag>;
    return <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
      <Tooltip title={row.errors.join(" · ")}><span className="data-grid-clip" style={{ color: "#b42318", flex: 1, minWidth: 0 }}>{row.errors.join(" · ")}</span></Tooltip>
      {row.existing && !wantsUpdate && <>{link("Cập nhật", () => toggleUpdate([row.rowNumber], true))}{link("Bỏ", () => removeRows([row.rowNumber]), true)}</>}
      {wantsUpdate && link("Thôi cập nhật", () => toggleUpdate([row.rowNumber], false))}
    </div>;
  };
  const count = report?.total ?? 0;
  // Dòng trùng hồ sơ có sẵn mà chưa chọn cập nhật.
  const existingRows = rows.filter(row => row.existing && !updateRows.includes(row.rowNumber)).map(row => row.rowNumber);
  const updateCount = report?.updateCount ?? 0;
  const validCount = report ? report.total - report.errorCount : 0;
  return <ConfigProvider componentSize="small"><CommonModal title={`Nhập ${noun} từ Excel`} open onCancel={() => { if (!busyRef.current) onClose(); }} size="xtra" footer={
    <Space wrap>
      <Button size="small" disabled={busy} onClick={onClose}>Đóng</Button>
      {inspection && step === "review" && <Button size="small" disabled={busy} onClick={() => { setStep("mapping"); setError(""); }}>Ghép lại cột</Button>}
      {inspection && step === "mapping"
        ? <Button size="small" type="primary" loading={busy} disabled={busy || !file || missing.length > 0} onClick={() => file && void check(file, inspection, mapping, {}, true)}>Kiểm tra dữ liệu</Button>
        : <Tooltip title={dirty ? "Bấm Kiểm tra lại để áp dụng các ô vừa chọn" : undefined}>
          {report?.errorCount
            ? <Popconfirm title={`Lưu ${validCount} dòng hợp lệ?`} description={`${report.errorCount} dòng lỗi chưa lưu, vẫn ở trên bảng để sửa tiếp.`} okText="Lưu" cancelText="Thôi" disabled={busy || !file || !validCount || dirty} onConfirm={importFile}>
              <Button size="small" type="primary" loading={busy} disabled={busy || !file || !validCount || dirty}>Lưu {validCount} dòng hợp lệ{updateCount ? ` (${updateCount} cập nhật)` : ""}</Button>
            </Popconfirm>
            : <Button size="small" type="primary" loading={busy} disabled={busy || !file || !count || dirty} onClick={importFile}>Nhập toàn bộ {count ? `${count} dòng` : "file"}{updateCount ? ` (${updateCount} cập nhật)` : ""}</Button>}
        </Tooltip>}
    </Space>
  }>
    <Space direction="vertical" size={10} style={{ width: "100%" }}>
      {inspection ? <Space wrap size={[8, 4]}>
        <Typography.Text strong style={{ overflowWrap: "anywhere" }}>{file?.name}</Typography.Text>
        <Upload accept=".xlsx,.xls" multiple={false} showUploadList={false} disabled={busy} beforeUpload={readFile}><Button size="small" icon={<UploadOutlined />} disabled={busy}>Chọn file khác</Button></Upload>
        {step === "mapping" && <>
          {inspection.sheets.length > 1 && <Select size="small" style={{ minWidth: 140 }} value={inspection.sheet} disabled={busy} onChange={sheet => file && void inspect(file, sheet)} options={inspection.sheets.map(sheet => ({ value: sheet, label: `Sheet: ${sheet}` }))} />}
          <Select size="small" style={{ width: 130 }} value={inspection.headerRow} disabled={busy} onChange={row => file && void inspect(file, inspection.sheet, row)}
            options={Array.from({ length: Math.max(inspection.maxHeaderRow, inspection.headerRow) }, (_, i) => ({ value: i + 1, label: `Tiêu đề: dòng ${i + 1}` }))} />
          {unused.length > 0 && <Tooltip title={unused.map(columnLabel).join("; ")}><Tag style={{ cursor: "help" }}>{unused.length} cột không nhập</Tag></Tooltip>}
        </>}
        {report && step === "review" && <>
          {savedRows.length > 0 && <Tag color="blue">Đã lưu: {savedRows.length}</Tag>}
          {removedRows.length > 0 && <Tag closable closeIcon={<Tooltip title="Đưa các dòng đã bỏ trở lại bảng"><span>Hoàn tác</span></Tooltip>} onClose={event => { event.preventDefault(); restoreRows(); }}>Đã bỏ: {removedRows.length}</Tag>}
          <Tag color="green">Hợp lệ: {report.total - report.errorCount}</Tag>
          <Tag color={report.errorCount ? "red" : "default"}>Có lỗi: {report.errorCount}</Tag>
          {pendingTotal > 0 && <Tag color="red">{pendingTotal} ô chưa khớp</Tag>}
          {!!report.newGroups?.length && <Tooltip title={report.newGroups.map(group => group.name === group.code ? group.code : `${group.code} (${group.name})`).join("; ")}><Tag color="blue" style={{ cursor: "help" }}>Sẽ tạo {report.newGroups.length} nhóm mới khi nhập</Tag></Tooltip>}
          {!!report.errorCount && <Button size="small" onClick={exportErrors} icon={<DownloadOutlined />}>Tải danh sách lỗi</Button>}
        </>}
      </Space> : <>
        <Alert type="info" showIcon message="Bắt buộc: tên, mã số thuế và địa chỉ xuất hóa đơn." description="Dùng được file Excel có sẵn: sau khi chọn file, ghép từng cột trong file với trường của hệ thống, rồi lọc và chọn lại giá trị ngay trên bảng dữ liệu. Mã đối tác có thể để trống để tự sinh. Có thể lưu trước các dòng hợp lệ; dòng lỗi giữ lại trên bảng để sửa tiếp (VD email) rồi lưu nốt. Tối đa 500 dòng, 5 MB." />
        <Button size="small" icon={<DownloadOutlined />} loading={downloading} disabled={busy} onClick={template} style={{ alignSelf: "flex-start" }}>Tải mẫu {noun}</Button>
        <Upload.Dragger accept=".xlsx,.xls" multiple={false} showUploadList={false} disabled={busy} beforeUpload={readFile}>
          <p className="ant-upload-drag-icon"><InboxOutlined /></p>
          <p>Kéo thả hoặc bấm chọn file Excel</p>
          <Typography.Text type="secondary">Dùng file mẫu hoặc file danh sách có sẵn; bước sau sẽ cho chọn cột tương ứng.</Typography.Text>
        </Upload.Dragger>
      </>}
      {busy && <Typography.Text role="status">Đang đọc hoặc kiểm tra file, vui lòng chờ...</Typography.Text>}
      {error && <Alert type="error" showIcon message={error} />}

      {file && inspection && step === "mapping" && <>
        {missing.length > 0 && <Alert type="warning" showIcon message={`Chọn cột cho: ${missing.map(field => field.label).join(", ")}.`} />}
        {mobile
          ? <Space direction="vertical" size={10} style={{ width: "100%" }}>{inspection.fields.map(field => <div key={field.key}>{fieldLabel(field)}{columnSelect(field)}{samples(field)}</div>)}</Space>
          : <CommonTable<ImportField> tableKey="customer-import-mapping-v1" rowKey="key" dataSource={inspection.fields} pagination={false} scroll={{ y: 360 }} columns={[
            { title: "Trường trong hệ thống", key: "label", width: 200, render: (_, field) => fieldLabel(field) },
            { title: "Cột trong file", key: "column", width: 300, render: (_, field) => columnSelect(field) },
            { title: "Dữ liệu mẫu", key: "samples", width: 360, render: (_, field) => samples(field) },
          ]} />}
      </>}

      {report && step === "review" && <>
        {/* Thanh thao tác: gán hàng loạt cho các dòng đã tích, lọc dòng lỗi, kiểm tra lại sau khi sửa. */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: "6px 8px", background: "#f8fafc", border: "1px solid #e5e7eb", borderRadius: 6 }}>
          {selected.length
            ? <Typography.Text strong>Đã chọn {selected.length} dòng</Typography.Text>
            : <Typography.Text type="secondary">Tích chọn dòng (hoặc lọc cột rồi chọn hết) để gán giá trị hàng loạt</Typography.Text>}
          {filteredRows.length > 0 && selected.length !== filteredRows.length && <Button size="small" type="link" style={{ padding: 0 }} onClick={() => setSelected(filteredRows.map(row => row.rowNumber))}>Chọn hết {filteredRows.length} dòng đang lọc</Button>}
          {selected.length > 0 && <Button size="small" type="link" style={{ padding: 0 }} onClick={() => setSelected([])}>Bỏ chọn</Button>}
          <Select size="small" style={{ width: 170 }} placeholder="Gán trường…" showSearch optionFilterProp="label" value={bulkField} onChange={value => { setBulkField(value); setBulkValue(valueFields.find(field => field.key === value)?.text ? "" : undefined); }}
            options={valueFields.filter(field => !field.multi && !field.unique).map(field => ({ value: field.key, label: field.label }))} />
          {bulkTarget?.text
            ? <Input size="small" style={{ width: 230 }} placeholder="Để trống = xóa giá trị" value={bulkValue} onChange={event => setBulkValue(event.target.value.trim())} />
            : <Select size="small" style={{ width: 230 }} placeholder="Giá trị trong hệ thống" disabled={!bulkTarget} showSearch optionFilterProp="label" popupMatchSelectWidth={false}
            value={bulkValue} onChange={setBulkValue} onSearch={setBulkSearch} searchValue={bulkSearch} onOpenChange={open => { if (!open) setBulkSearch(""); }}
            options={bulkTarget ? optionsFor(bulkTarget, "", bulkSearch) : []} />}
          <Button size="small" disabled={!bulkTarget || bulkValue === undefined || !selected.length} onClick={applyBulk}>Gán cho {selected.length || ""} dòng</Button>
          {selected.length > 0 && <Popconfirm title={`Bỏ ${selected.length} dòng đã chọn khỏi lần nhập này?`} okText="Bỏ" cancelText="Thôi" onConfirm={() => removeRows(selected)}>
            <Button size="small" danger disabled={busy}>Bỏ {selected.length} dòng</Button>
          </Popconfirm>}
          <span style={{ flex: 1 }} />
          {existingRows.length > 0 && <Popconfirm title={`Cập nhật ${existingRows.length} hồ sơ đã có theo file?`} description="Chỉ ghi các ô có giá trị trong file; ô trống giữ nguyên. Không đổi mã, MST, tài khoản ngân hàng." okText="Cập nhật" cancelText="Thôi" onConfirm={() => toggleUpdate(existingRows, true)}>
            <Button size="small" disabled={busy}>Cập nhật {existingRows.length} hồ sơ đã có</Button>
          </Popconfirm>}
          {existingRows.length > 0 && <Popconfirm title={`Bỏ ${existingRows.length} dòng đã có trong hệ thống?`} description="Mã hoặc MST đã tồn tại: không nhập các dòng này, hồ sơ cũ giữ nguyên." okText="Bỏ" cancelText="Thôi" onConfirm={() => removeRows(existingRows)}>
            <Button size="small" disabled={busy}>Bỏ {existingRows.length} dòng đã có</Button>
          </Popconfirm>}
          {!!report.errorCount && <Checkbox checked={onlyErrors} onChange={event => { setOnlyErrors(event.target.checked); setPage(1); }}>Chỉ dòng lỗi</Checkbox>}
          {filterCount > 0 && <Button size="small" type="link" style={{ padding: 0 }} onClick={() => { setFilters({}); setPage(1); }}>Bỏ {filterCount} bộ lọc</Button>}
          <Button size="small" type={dirty ? "primary" : "default"} disabled={busy || !dirty} onClick={recheck}>Kiểm tra lại{dirty ? ` (${editedCount} ô đã chọn)` : ""}</Button>
        </div>

        {mobile ? <>
          <MobileList>{filteredRows.slice((page - 1) * 20, page * 20).map(row => <MobileListItem key={row.rowNumber} title={`Dòng ${row.rowNumber} · ${row.name || "Thiếu tên"}`} description={<><span>Mã: {row.code || "Tự sinh"}</span><span>MST: {row.taxCode || "Thiếu"}</span></>}
            details={<div style={{ display: "grid", gap: 4 }}>{shownFields.map(field => <div key={field.key}><Typography.Text type="secondary">{field.label}</Typography.Text>{valueCell(row, field)}</div>)}</div>}
            moreLabel={`Chi tiết dòng ${row.rowNumber}`}>{status(row)}</MobileListItem>)}</MobileList>
          <Pagination size="small" simple current={page} pageSize={20} total={filteredRows.length} onChange={setPage} />
        </> : <CommonTable<ImportRow>
          tableKey="customer-import-preview-v3" rowKey="rowNumber" dataSource={filteredRows} columnTools={columnTools}
          rowSelection={{ selectedRowKeys: selected, onChange: keys => setSelected(keys as number[]), preserveSelectedRowKeys: true, columnWidth: 36 }}
          pagination={{ pageSize: 50, current: page, onChange: setPage, showSizeChanger: false, size: "small", showTotal: total => `${total} dòng` }}
          scroll={{ y: 380 }}
          locale={{ emptyText: "Không có dòng nào khớp bộ lọc" }}
          columns={[
            { title: "Dòng", dataIndex: "rowNumber", width: 56, fixed: "left" },
            ...textColumn("name", { fixed: "left" as const, width: 200 }),
            // Cột cần chọn lại đứng ngay sau tên để không phải cuộn ngang; cột gõ tay xếp sau cột Kiểm tra.
            ...shownFields.filter(field => !field.text).map(field => ({
              key: `value:${field.key}`,
              title: field.label,
              width: field.key === "merchantRole" || field.key === "status" ? 140 : field.text ? 200 : 160,
              onCell: (row: ImportRow) => ({ style: { padding: "2px 4px", background: unresolved(row, field.key) ? "#fff5f5" : undefined } }),
              render: (_: unknown, row: ImportRow) => valueCell(row, field),
            })),
            { title: "Kiểm tra", key: "errors", width: 280, render: (_, row) => status(row) },
            ...textColumn("code", { width: 120 }),
            ...textColumn("taxCode", { width: 130 }),
            ...textColumn("billingAddress", { width: 220 }),
            ...shownFields.filter(field => field.text && !["name", "code", "taxCode", "billingAddress"].includes(field.key)).flatMap(field => textColumn(field.key)),
          ]}
        />}
      </>}
      {!busy && !file && !error && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chọn file để ghép cột và kiểm tra trước khi nhập" />}
    </Space>
  </CommonModal></ConfigProvider>;
}
