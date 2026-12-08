import React, { useRef, useState } from "react";
import { Alert, Button, ConfigProvider, Empty, Pagination, Select, Space, Tag, Tooltip, Typography, Upload } from "antd";
import { DownloadOutlined, InboxOutlined, UploadOutlined } from "@ant-design/icons";
import { useQueryClient } from "@tanstack/react-query";
import { useIsMobile } from "../../../shared/ui/mobile";
import CommonModal from "../../../shared/ui/CommonModal";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { MobileList, MobileListItem } from "../../../shared/ui/MobileList";
import { http } from "../../../shared/lib/http";
import { notify } from "../../../shared/lib/notification";
import { extractApiError } from "../../../shared/lib/httpError";
import type { ApiResponse } from "../../../shared/lib/types";

type ImportRow = { rowNumber: number; code: string; name: string; taxCode: string; billingAddress: string; merchantRole: string; errors: string[] };
type ImportReport = { rows: ImportRow[]; total: number; errorCount: number };
type FileColumn = { index: number; letter: string; title: string; samples: string[] };
type ImportField = { key: string; label: string; required: boolean };
type Mapping = Record<string, number | undefined>;
type Inspection = { sheets: string[]; sheet: string; headerRow: number; maxHeaderRow: number; columns: FileColumn[]; fields: ImportField[]; mapping: Mapping };
type Layout = { sheet: string; headerRow: number; mapping: Mapping };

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
  const busyRef = useRef(false);
  const noun = kind === "CUSTOMER" ? "khách hàng" : "nhà cung cấp";
  const filename = kind === "CUSTOMER" ? "khach-hang" : "nha-cung-cap";

  const formData = (selected: File, layout?: Partial<Layout>) => {
    const data = new FormData();
    data.append("file", selected);
    data.append("kind", kind);
    if (layout?.sheet) data.append("sheet", layout.sheet);
    if (layout?.headerRow) data.append("headerRow", String(layout.headerRow));
    if (layout?.mapping) data.append("mapping", JSON.stringify(Object.fromEntries(Object.entries(layout.mapping).filter(([, index]) => index !== undefined))));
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
      if (updated?.rows) { setReport(updated); setPage(1); setStep("review"); }
      setError(extractApiError(cause).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const check = (selected: File, current: Inspection, nextMapping: Mapping) => run(async () => {
    const response = await http.post<ApiResponse<ImportReport>>("/customers/import/preview", formData(selected, { sheet: current.sheet, headerRow: current.headerRow, mapping: nextMapping }));
    saveMapping(kind, current, nextMapping);
    setReport(response.data.data!);
    setPage(1);
    setStep("review");
  });

  const inspect = (selected: File, sheet?: string, headerRow?: number, autoCheck = false) => run(async () => {
    const response = await http.post<ApiResponse<Inspection>>("/customers/import/inspect", formData(selected, { sheet, headerRow }));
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
      await check(selected, result, nextMapping);
    }
  });

  const readFile = (selected: File) => {
    if (busyRef.current) return false;
    setFile(null);
    setInspection(null);
    setReport(null);
    setError("");
    if (!/\.(xlsx|xls)$/i.test(selected.name) || selected.size > 5 * 1024 * 1024) {
      setError("Chọn file .xlsx hoặc .xls, dung lượng tối đa 5 MB.");
      return false;
    }
    setFile(selected);
    void inspect(selected, undefined, undefined, true);
    return false;
  };

  const importFile = () => {
    if (!file || !inspection || !report?.total || report.errorCount) return;
    void run(async () => {
      const response = await http.post<ApiResponse<{ imported: number }>>("/customers/import", formData(file, { sheet: inspection.sheet, headerRow: inspection.headerRow, mapping }), { timeout: 150000 });
      // Prevent resubmission even if refreshing the list fails after the import succeeds.
      setFile(null);
      setReport(null);
      void queryClient.invalidateQueries({ queryKey: ["customers", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["customer", "select"] });
      void queryClient.invalidateQueries({ queryKey: ["party", "select"] });
      notify.success(`Đã thêm ${response.data.data!.imported} ${noun}.`);
      onClose();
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

  const status = (row: ImportRow) => row.errors.length ? <span style={{ color: "#b42318", overflowWrap: "anywhere" }}>{row.errors.join(" · ")}</span> : <Tag color="green">Hợp lệ</Tag>;
  const count = report?.total ?? 0;
  return <ConfigProvider componentSize="small"><CommonModal title={`Nhập ${noun} từ Excel`} open onCancel={() => { if (!busyRef.current) onClose(); }} size="xtra" footer={
    <Space wrap>
      <Button size="small" disabled={busy} onClick={onClose}>Đóng</Button>
      {inspection && step === "review" && <Button size="small" disabled={busy} onClick={() => { setStep("mapping"); setError(""); }}>Ghép lại cột</Button>}
      {inspection && step === "mapping"
        ? <Button size="small" type="primary" loading={busy} disabled={busy || !file || missing.length > 0} onClick={() => file && void check(file, inspection, mapping)}>Kiểm tra dữ liệu</Button>
        : <Button size="small" type="primary" loading={busy} disabled={busy || !file || !count || Boolean(report?.errorCount)} onClick={importFile}>Nhập toàn bộ {count ? `${count} dòng` : "file"}</Button>}
    </Space>
  }>
    <Space direction="vertical" size={12} style={{ width: "100%" }}>
      {inspection ? <Space wrap size={[8, 4]}>
        <Typography.Text strong style={{ overflowWrap: "anywhere" }}>{file?.name}</Typography.Text>
        <Upload accept=".xlsx,.xls" multiple={false} showUploadList={false} disabled={busy} beforeUpload={readFile}><Button size="small" icon={<UploadOutlined />} disabled={busy}>Chọn file khác</Button></Upload>
        {step === "mapping" && <>
          {inspection.sheets.length > 1 && <Select size="small" style={{ minWidth: 140 }} value={inspection.sheet} disabled={busy} onChange={sheet => file && void inspect(file, sheet)} options={inspection.sheets.map(sheet => ({ value: sheet, label: `Sheet: ${sheet}` }))} />}
          <Select size="small" style={{ width: 130 }} value={inspection.headerRow} disabled={busy} onChange={row => file && void inspect(file, inspection.sheet, row)}
            options={Array.from({ length: Math.max(inspection.maxHeaderRow, inspection.headerRow) }, (_, i) => ({ value: i + 1, label: `Tiêu đề: dòng ${i + 1}` }))} />
          {unused.length > 0 && <Tooltip title={unused.map(columnLabel).join("; ")}><Tag style={{ cursor: "help" }}>{unused.length} cột không nhập</Tag></Tooltip>}
        </>}
      </Space> : <>
        <Alert type="info" showIcon message="Bắt buộc: tên, mã số thuế và địa chỉ xuất hóa đơn." description="Dùng được file Excel có sẵn: sau khi chọn file, ghép từng cột trong file với trường của hệ thống. Mã đối tác có thể để trống để tự sinh. File phải hết lỗi mới được nhập; toàn bộ dữ liệu được lưu cùng một lần. Tối đa 500 dòng, 5 MB." />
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
        <Space wrap><Tag color="green">Hợp lệ: {report.total - report.errorCount}</Tag><Tag color={report.errorCount ? "red" : "default"}>Có lỗi: {report.errorCount}</Tag>
          {!!report.errorCount && <Button size="small" onClick={exportErrors} icon={<DownloadOutlined />}>Tải danh sách lỗi</Button>}
        </Space>
        {!!report.errorCount && <Alert type="warning" showIcon message="Chưa nhập dữ liệu. Sửa các dòng lỗi trong file gốc rồi chọn lại file, hoặc bấm Ghép lại cột nếu chọn nhầm cột." />}
        {mobile ? <>
          <MobileList>{report.rows.slice((page - 1) * 20, page * 20).map(row => <MobileListItem key={row.rowNumber} title={`Dòng ${row.rowNumber} · ${row.name || "Thiếu tên"}`} description={<><span>Mã: {row.code || "Tự sinh"}</span><span>MST: {row.taxCode || "Thiếu"}</span></>} details={<><div>{row.billingAddress}</div><div>{row.merchantRole || "Đối tác dịch vụ / thông thường"}</div></>} moreLabel={`Chi tiết dòng ${row.rowNumber}`}>{status(row)}</MobileListItem>)}</MobileList>
          <Pagination size="small" simple current={page} pageSize={20} total={report.total} onChange={setPage} />
        </> : <CommonTable<ImportRow> tableKey="customer-import-preview-v1" rowKey="rowNumber" dataSource={report.rows} pagination={{ pageSize: 20, current: page, onChange: setPage, showSizeChanger: false }} scroll={{ y: 320 }} columns={[
          { title: "Dòng Excel", dataIndex: "rowNumber", width: 95 },
          { title: "Mã đối tác", dataIndex: "code", width: 135, render: value => value || "Tự sinh" },
          { title: "Tên đối tác", dataIndex: "name", width: 220 },
          { title: "Mã số thuế", dataIndex: "taxCode", width: 150 },
          { title: "Địa chỉ xuất hóa đơn", dataIndex: "billingAddress", width: 240 },
          { title: "Loại thương nhân", dataIndex: "merchantRole", width: 140 },
          { title: "Kiểm tra", key: "errors", width: 360, render: (_, row) => status(row) },
        ]} />}
      </>}
      {!busy && !file && !error && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chọn file để ghép cột và kiểm tra trước khi nhập" />}
    </Space>
  </CommonModal></ConfigProvider>;
}
