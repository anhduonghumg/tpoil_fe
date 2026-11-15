import React, { useRef, useState } from "react";
import { Alert, Button, ConfigProvider, Empty, Pagination, Space, Tag, Typography, Upload } from "antd";
import { DownloadOutlined, InboxOutlined } from "@ant-design/icons";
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

export function CustomerImportOverlay({ kind, onClose }: { kind: "CUSTOMER" | "SUPPLIER"; onClose: () => void }) {
  const mobile = useIsMobile();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const busyRef = useRef(false);
  const noun = kind === "CUSTOMER" ? "khách hàng" : "nhà cung cấp";
  const filename = kind === "CUSTOMER" ? "khach-hang" : "nha-cung-cap";

  const formData = (selected: File) => {
    const data = new FormData();
    data.append("file", selected);
    data.append("kind", kind);
    return data;
  };

  const readFile = async (selected: File) => {
    if (busyRef.current) return false;
    setFile(null);
    setReport(null);
    setError("");
    setPage(1);
    if (!/\.(xlsx|xls)$/i.test(selected.name) || selected.size > 5 * 1024 * 1024) {
      setError("Chọn file .xlsx hoặc .xls, dung lượng tối đa 5 MB.");
      return false;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const response = await http.post<ApiResponse<ImportReport>>("/customers/import/preview", formData(selected));
      setReport(response.data.data!);
      setFile(selected);
    } catch (cause) {
      setError(extractApiError(cause).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    return false;
  };

  const importFile = async () => {
    if (!file || !report?.total || report.errorCount || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await http.post<ApiResponse<{ imported: number }>>("/customers/import", formData(file), { timeout: 150000 });
      // Prevent resubmission even if refreshing the list fails after the import succeeds.
      setFile(null);
      setReport(null);
      void queryClient.invalidateQueries({ queryKey: ["customers", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["customer", "select"] });
      void queryClient.invalidateQueries({ queryKey: ["party", "select"] });
      notify.success(`Đã thêm ${response.data.data!.imported} ${noun}.`);
      onClose();
    } catch (cause) {
      const updated = (cause as any)?.response?.data?.error?.details;
      if (updated?.rows) { setReport(updated); setPage(1); }
      setError(extractApiError(cause).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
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
    download(new Blob(["\ufeff", rows.map(row => row.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }), `${filename}-danh-sach-loi.csv`);
  };

  const status = (row: ImportRow) => row.errors.length ? <span style={{ color: "#b42318", overflowWrap: "anywhere" }}>{row.errors.join(" · ")}</span> : <Tag color="green">Hợp lệ</Tag>;
  const count = report?.total ?? 0;
  return <ConfigProvider componentSize="small"><CommonModal title={`Nhập ${noun} từ Excel`} open onCancel={() => { if (!busyRef.current) onClose(); }} size="xtra" footer={
    <Space wrap>
      <Button size="small" disabled={busy} onClick={onClose}>Đóng</Button>
      <Button size="small" type="primary" loading={busy} disabled={busy || !file || !count || Boolean(report?.errorCount)} onClick={importFile}>Nhập toàn bộ {count ? `${count} dòng` : "file"}</Button>
    </Space>
  }>
    <Space direction="vertical" size={12} style={{ width: "100%" }}>
      <Alert type="info" showIcon message="Bắt buộc: tên, mã số thuế và địa chỉ xuất hóa đơn." description="Mã đối tác có thể để trống để tự sinh. File phải hết lỗi mới được nhập; toàn bộ dữ liệu được lưu cùng một lần. Tối đa 500 dòng, 5 MB." />
      <Button size="small" icon={<DownloadOutlined />} loading={downloading} disabled={busy} onClick={template}>Tải mẫu {noun}</Button>
      <Upload.Dragger accept=".xlsx,.xls" multiple={false} showUploadList={false} disabled={busy} beforeUpload={readFile}>
        <p className="ant-upload-drag-icon"><InboxOutlined /></p>
        <p>Kéo thả hoặc bấm chọn file Excel</p>
        <Typography.Text type="secondary">Điền sheet Nhập liệu, giữ nguyên tiêu đề dòng 1. Xem quy tắc trong sheet Hướng dẫn.</Typography.Text>
      </Upload.Dragger>
      {busy && <Typography.Text role="status">Đang kiểm tra hoặc lưu toàn bộ file, vui lòng chờ...</Typography.Text>}
      {error && <Alert type="error" showIcon message={error} />}
      {report && <>
        <Space wrap><Typography.Text style={{ overflowWrap: "anywhere" }}>{file?.name}</Typography.Text><Tag color="green">Hợp lệ: {report.total - report.errorCount}</Tag><Tag color={report.errorCount ? "red" : "default"}>Có lỗi: {report.errorCount}</Tag>
          {!!report.errorCount && <Button size="small" onClick={exportErrors} icon={<DownloadOutlined />}>Tải danh sách lỗi</Button>}
        </Space>
        {!!report.errorCount && <Alert type="warning" showIcon message="Chưa nhập dữ liệu. Sửa hết các dòng lỗi trong file gốc rồi chọn lại file." />}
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
      {!busy && !report && !error && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chọn file để kiểm tra trước khi nhập" />}
    </Space>
  </CommonModal></ConfigProvider>;
}
