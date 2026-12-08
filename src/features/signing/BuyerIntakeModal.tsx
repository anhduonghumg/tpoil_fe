import { useState } from "react";
import { Alert, Button, Modal, Space, Tag, Tooltip, Typography, Upload } from "antd";
import type { ColumnsType } from "antd/es/table";
import { InboxOutlined } from "@ant-design/icons";
import { CommonTable } from "../../shared/ui/CommonTable";
import { type IntakeResponse, type IntakeResult, openSignedPdf, useIntake } from "./salesSigningApi";

const RESULT: Record<IntakeResult["result"], { color: string; label: string }> = {
  VALID: { color: "green", label: "Đã nhận — hợp lệ" },
  NEEDS_REVIEW: { color: "gold", label: "Đã nhận — cần xem lại" },
  INVALID: { color: "red", label: "Không hợp lệ" },
  UNMATCHED: { color: "default", label: "Không khớp chứng từ" },
  DUPLICATE: { color: "blue", label: "Đã nhận trước đó" },
  SKIPPED: { color: "default", label: "Bỏ qua" },
  ERROR: { color: "red", label: "Lỗi" },
};
const ORDER: IntakeResult["result"][] = ["INVALID", "ERROR", "NEEDS_REVIEW", "UNMATCHED", "VALID", "DUPLICATE", "SKIPPED"];

/**
 * Nhận bản khách ký gửi lại — gửi trong ngày (1 file) hay cuối tháng (cả gói): kéo PDF, nhiều PDF, ZIP hoặc
 * RAR vào. Hệ thống tự nhận ra file nào thuộc chứng từ nào (không cần tên file), kiểm tra từng file.
 */
export function BuyerIntakeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [result, setResult] = useState<IntakeResponse | null>(null);
  const intake = useIntake();

  const close = () => {
    if (intake.isPending) return;
    setFiles([]);
    setResult(null);
    onClose();
  };
  const rows = [...(result?.results ?? [])].sort((a, b) => ORDER.indexOf(a.result) - ORDER.indexOf(b.result));
  const columns: ColumnsType<IntakeResult> = [
    { title: "File", dataIndex: "fileName", width: 260, ellipsis: true, render: (v: string) => <Tooltip title={v}>{v}</Tooltip> },
    {
      title: "Chứng từ",
      width: 220,
      ellipsis: true,
      render: (_, r) => (r.documentId ? <a onClick={() => void openSignedPdf(r.documentId!)}>{r.title ?? r.documentNo}</a> : "—"),
    },
    { title: "Kết quả", width: 170, render: (_, r) => <Tag color={RESULT[r.result].color}>{RESULT[r.result].label}</Tag> },
    { title: "Lý do / lưu ý", dataIndex: "message", ellipsis: true, render: (v?: string) => (v ? <Tooltip title={v}>{v}</Tooltip> : "") },
  ];

  return (
    <Modal
      open={open}
      title="Nhận bản khách ký"
      width={result ? 980 : 560}
      onCancel={close}
      maskClosable={!intake.isPending}
      closable={!intake.isPending}
      footer={
        result ? (
          <Space>
            <Button size="small" onClick={() => { setFiles([]); setResult(null); }}>
              Nhận thêm
            </Button>
            <Button size="small" type="primary" onClick={close}>
              Xong
            </Button>
          </Space>
        ) : (
          <Space>
            <Button size="small" onClick={close} disabled={intake.isPending}>
              Hủy
            </Button>
            <Button
              size="small"
              type="primary"
              disabled={!files.length}
              loading={intake.isPending}
              onClick={() => intake.mutate(files, { onSuccess: setResult })}
            >
              Kiểm tra & nhận {files.length ? `(${files.length} file)` : ""}
            </Button>
          </Space>
        )
      }
    >
      {!result ? (
        <Space direction="vertical" size={8} style={{ width: "100%" }}>
          <Upload.Dragger
            multiple
            accept=".pdf,.zip,.rar,application/pdf,application/zip,application/x-rar-compressed,application/vnd.rar"
            fileList={files.map((file, i) => ({ uid: `${i}-${file.name}`, name: file.name, size: file.size }))}
            beforeUpload={(file) => {
              setFiles((current) => [...current, file]);
              return false;
            }}
            onRemove={(item) => setFiles((current) => current.filter((f, i) => `${i}-${f.name}` !== item.uid))}
            disabled={intake.isPending}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p>Kéo file khách gửi lại vào đây: PDF, nhiều PDF, hoặc file nén ZIP / RAR</p>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Không cần đổi tên file — hệ thống tự nhận ra file thuộc chứng từ nào.
            </Typography.Text>
          </Upload.Dragger>
          {intake.isPending && <Alert type="info" showIcon message="Đang giải nén và kiểm tra chữ ký từng file (chuỗi chứng thư, thu hồi)…" />}
        </Space>
      ) : (
        <Space direction="vertical" size={8} style={{ width: "100%" }}>
          <Alert
            type={result.summary.invalid || result.summary.error || result.summary.unmatched ? "warning" : "success"}
            showIcon
            message={[
              `Đã nhận ${result.summary.received} file`,
              result.summary.needsReview ? `${result.summary.needsReview} cần xem lại` : "",
              result.summary.invalid ? `${result.summary.invalid} không hợp lệ` : "",
              result.summary.unmatched ? `${result.summary.unmatched} không khớp chứng từ nào` : "",
              result.summary.duplicate ? `${result.summary.duplicate} đã nhận trước đó` : "",
              result.summary.skipped ? `${result.summary.skipped} bỏ qua` : "",
              result.summary.error ? `${result.summary.error} lỗi` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          />
          <CommonTable<IntakeResult>
            tableKey="signing-intake-result"
            className="data-grid"
            size="small"
            bordered
            rowKey={(r) => r.fileName}
            columns={columns}
            dataSource={rows}
            pagination={rows.length > 50 ? { pageSize: 50 } : false}
            scroll={{ x: 900, y: 420 }}
          />
        </Space>
      )}
    </Modal>
  );
}
