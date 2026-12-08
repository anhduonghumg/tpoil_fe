import React, { useEffect, useState } from "react";
import { Alert, Button, Modal, Space, Table, Tag, Typography, Upload } from "antd";
import type { ColumnsType } from "antd/es/table";
import { UploadOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { type LegacyImportRow, useCommitLegacyImport, usePreviewLegacyImport } from "../documentCheckApi";

const day = (value: string | null) => (value ? dayjs(value).format("DD/MM/YYYY") : "");

/**
 * Nhập file Excel "Danh sách chứng từ" cũ ở mức khách × tháng: đọc file → khớp khách (mã bỏ "B.", hoặc tên công ty;
 * dòng chưa khớp chọn tay) → ghi. "Đã đủ" thành kế toán xác nhận đủ.
 */
export function DocumentCheckImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const preview = usePreviewLegacyImport();
  const commit = useCommitLegacyImport();
  const [rows, setRows] = useState<LegacyImportRow[]>([]);
  const [fileName, setFileName] = useState<string>();
  useEffect(() => {
    if (!open) {
      setRows([]);
      setFileName(undefined);
      preview.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const ready = rows.filter((row) => row.customerPartyId && row.month && !row.error);
  const unmatched = rows.filter((row) => !row.customerPartyId && !row.error).length;
  const setCustomer = (rowNo: number, customerPartyId: string | null) =>
    setRows((current) => current.map((row) => (row.rowNo === rowNo ? { ...row, customerPartyId } : row)));

  const columns: ColumnsType<LegacyImportRow> = [
    { title: "Dòng", dataIndex: "rowNo", width: 56 },
    { title: "Đối tác", dataIndex: "partnerCode", width: 120, ellipsis: true },
    { title: "Tên công ty", dataIndex: "companyName", width: 220, ellipsis: true },
    { title: "Tháng", dataIndex: "month", width: 72, render: (value: string) => (value ? dayjs(`${value}-01`).format("MM/YYYY") : "") },
    { title: "Lô / Lẻ / GN / GH", width: 120, render: (_, row) => [row.lot, row.retail, row.delivery, row.consignment].map((v) => v || "-").join(" / ") },
    { title: "Trạng thái", dataIndex: "statusText", width: 90 },
    { title: "Gửi", width: 86, render: (_, row) => day(row.mailedAt) },
    { title: "Nhận", width: 86, render: (_, row) => day(row.receivedAt) },
    {
      title: "Khách trong hệ thống",
      width: 190,
      render: (_, row) =>
        row.error ? (
          <Tag color="red">{row.error}</Tag>
        ) : (
          <PartySelect
            partyRole="CUSTOMER"
            size="small"
            displayMode="code"
            optionDisplayMode="code"
            allowClear
            style={{ width: "100%" }}
            status={row.customerPartyId ? undefined : "warning"}
            placeholder="Chọn khách"
            value={row.customerPartyId}
            onChange={(value) => setCustomer(row.rowNo, value ?? null)}
          />
        ),
    },
  ];

  return (
    <Modal
      open={open}
      title="Nhập file Excel “Danh sách chứng từ” cũ"
      width={1120}
      onCancel={onClose}
      okText={`Nhập ${ready.length} dòng`}
      cancelText="Đóng"
      okButtonProps={{ size: "small", disabled: !ready.length }}
      cancelButtonProps={{ size: "small" }}
      confirmLoading={commit.isPending}
      onOk={() => commit.mutate({ rows: ready, fileName }, { onSuccess: onClose })}
      destroyOnHidden
    >
      <Space direction="vertical" size={8} style={{ width: "100%" }}>
        <Space size={8} wrap>
          <Upload
            accept=".xlsx,.xls"
            showUploadList={false}
            beforeUpload={(file) => {
              setFileName(file.name);
              preview.mutate(file, { onSuccess: (data) => setRows(data.rows) });
              return false;
            }}
          >
            <Button size="small" icon={<UploadOutlined />} loading={preview.isPending}>
              Chọn file Excel
            </Button>
          </Upload>
          {fileName && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{fileName}</Typography.Text>}
        </Space>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Ghi vào từng bộ khách × tháng: X/O, người quản lý / kế toán / người in, ngày gửi – nhận thư, ghi chú. “Đã đủ” thành kế toán xác nhận đủ
          (bộ đã được xác nhận thì giữ nguyên). Các tờ hệ thống tự lập không bị đổi.
        </Typography.Text>
        {rows.length > 0 && (
          <Alert
            type={unmatched ? "warning" : "success"}
            showIcon
            style={{ padding: "2px 8px", fontSize: 12 }}
            message={`${rows.length} dòng · khớp khách ${ready.length}${unmatched ? ` · chưa khớp ${unmatched} (chọn khách hoặc để trống để bỏ qua)` : ""}${
              rows.length - ready.length - unmatched ? ` · lỗi ${rows.length - ready.length - unmatched}` : ""
            }`}
          />
        )}
        {rows.length > 0 && (
          <Table<LegacyImportRow>
            size="small"
            className="sales-grid"
            rowKey="rowNo"
            columns={columns}
            dataSource={rows}
            pagination={{ pageSize: 50, size: "small", showSizeChanger: false }}
            scroll={{ x: 1040, y: 420 }}
          />
        )}
      </Space>
    </Modal>
  );
}
