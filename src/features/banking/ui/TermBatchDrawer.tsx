import { Button, Descriptions, Drawer, Empty, Modal, Space, Tag, Tooltip, Upload } from "antd";
import { SendOutlined, StopOutlined, UploadOutlined } from "@ant-design/icons";
import type { UploadRequestOption } from "rc-upload/lib/interface";
import type { ColumnsType } from "antd/es/table";
import { useQueryClient } from "@tanstack/react-query";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { toAbsUrl } from "../../../shared/lib/url";
import { notify, notifyApiError } from "../../../shared/lib/notification";
import { BankingApi } from "../api";
import { bankingKeys, useBankingUndo, useSendTermPaymentBatch, useTermPaymentBatchDetail } from "../hooks";
import type { TermPaymentBatchFile, TermPaymentBatchFileType, TermPaymentBatchItem } from "../types";
import { dateText, formatMoney } from "../lib/format";
import "../../../shared/ui/data-grid.css";
import "../banking.css";

const BATCH_STATUS: Record<string, { label: string; color?: string }> = {
  DRAFT: { label: "Nháp — chưa gửi NH" },
  SENT_TO_BANK: { label: "Đã gửi ngân hàng", color: "blue" },
  PARTIALLY_PAID: { label: "Đã chi một phần", color: "gold" },
  PAID: { label: "Đã chi xong", color: "green" },
  CANCELLED: { label: "Đã hủy", color: "red" },
};
const ITEM_STATUS: Record<string, { label: string; color?: string }> = {
  PENDING: { label: "Chờ gửi" },
  SENT: { label: "Chờ khớp sao kê", color: "blue" },
  PARTIALLY_PAID: { label: "Khớp một phần", color: "gold" },
  PAID: { label: "Đã khớp", color: "green" },
  FAILED: { label: "Lỗi", color: "red" },
  CANCELLED: { label: "Đã hủy", color: "red" },
};
const FILE_TYPE: Record<string, string> = { UNC: "Ủy nhiệm chi", EXPORTED_LIST: "Bảng kê", BANK_RETURN: "File ngân hàng" };
const tag = (map: Record<string, { label: string; color?: string }>, value?: string) => <Tag color={map[value ?? ""]?.color}>{map[value ?? ""]?.label ?? value ?? "—"}</Tag>;

/**
 * Bảng kê TERM: gửi ngân hàng, lưu file bảng kê / UNC, xem từng dòng đã khớp sao kê chưa.
 * Việc khớp làm ở Đối soát sao kê (khớp xong là ghi nhận đã chi luôn); UNC không còn chặn khớp.
 */
export function TermBatchDrawer({ batchId, onClose }: { batchId?: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const detailQuery = useTermPaymentBatchDetail(batchId);
  const sendBatch = useSendTermPaymentBatch();
  const undo = useBankingUndo();
  const batch = detailQuery.data;
  const items = batch?.items ?? [];
  const files = batch?.files ?? [];
  const uncCount = files.filter((file) => file.fileType === "UNC").length;
  const cancellable = batch && batch.status !== "CANCELLED" && !items.some((item) => item.bankTransactionId || item.status === "PAID" || item.status === "PARTIALLY_PAID");

  const upload = (fileType: TermPaymentBatchFileType) => async (options: UploadRequestOption) => {
    const file = options.file as File;
    if (!batchId) return;
    if (file.size > 8 * 1024 * 1024) {
      notify.error("File tối đa 8MB");
      options.onError?.(new Error("too large"));
      return;
    }
    const form = new FormData();
    form.append("file", file);
    form.append("fileType", fileType);
    try {
      await BankingApi.uploadTermPaymentBatchFile(batchId, form);
      notify.success(fileType === "UNC" ? "Đã lưu UNC" : "Đã lưu file bảng kê");
      queryClient.invalidateQueries({ queryKey: bankingKeys.all });
      options.onSuccess?.({}, new XMLHttpRequest());
    } catch (error: any) {
      notifyApiError(error, "Không tải được file");
      options.onError?.(error);
    }
  };

  const itemColumns: ColumnsType<TermPaymentBatchItem> = [
    { title: "Mã đơn", key: "order", width: 150, render: (_, row) => <div className="data-grid-stack"><span className="data-grid-strong">{row.purchaseOrder?.orderNo ?? "—"}</span><span className="data-grid-sub">{row.paymentRequest?.requestNo ?? "—"}</span></div> },
    {
      title: "Người nhận", key: "beneficiary", width: 230,
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-clip data-grid-strong">{row.beneficiaryName || row.supplierName}</span>
          <span className="data-grid-clip data-grid-sub">{row.beneficiaryBankAccount ? `${row.beneficiaryBankName ?? ""} · ${row.beneficiaryBankAccount}` : <span style={{ color: "#c0392b" }}>Chưa có tài khoản nhận</span>}</span>
        </div>
      ),
    },
    { title: "Số tiền", key: "amount", width: 140, align: "right", render: (_, row) => <div className="data-grid-stack"><span className="data-grid-num data-grid-strong">{formatMoney(row.amountVnd)}</span><span className="data-grid-sub">Đã khớp {formatMoney(row.paidAmountVnd)}</span></div> },
    { title: "Nội dung CK", key: "content", width: 220, render: (_, row) => <Tooltip title={row.transferContent}><span className="data-grid-clip">{row.transferContent || "—"}</span></Tooltip> },
    { title: "Trạng thái", key: "status", width: 140, render: (_, row) => tag(ITEM_STATUS, row.status) },
    {
      title: "", key: "actions", width: 80, align: "right",
      render: (_, row) =>
        row.status !== "CANCELLED" && (row.bankTransactionId || row.status === "PAID" || row.status === "PARTIALLY_PAID") ? (
          <Button
            size="small" type="link" danger style={{ padding: 0 }}
            onClick={() => Modal.confirm({
              title: "Gỡ khớp sao kê của dòng này?",
              content: "Dòng sao kê quay lại hàng đợi đối soát; đợt thanh toán quay về chưa chi.",
              okText: "Gỡ khớp", okButtonProps: { danger: true }, cancelText: "Đóng",
              onOk: () => undo.mutateAsync({ route: "banking.unmatchTermPaymentBatchItem", params: { id: row.batchId, itemId: row.id } }),
            })}
          >
            Gỡ khớp
          </Button>
        ) : null,
    },
  ];

  const fileColumns: ColumnsType<TermPaymentBatchFile> = [
    { title: "Loại", key: "type", width: 120, render: (_, row) => <Tag color={row.fileType === "UNC" ? "green" : "blue"}>{FILE_TYPE[row.fileType] ?? "Khác"}</Tag> },
    { title: "Tên file", key: "name", width: 320, render: (_, row) => <a href={toAbsUrl(row.fileUrl) ?? undefined} target="_blank" rel="noreferrer">{row.fileName}</a> },
    { title: "Ngày lưu", key: "createdAt", width: 110, render: (_, row) => dateText(row.createdAt) },
  ];

  return (
    <Drawer
      open={Boolean(batchId)}
      width={1000}
      onClose={onClose}
      destroyOnClose
      title={<Space size={8}><span>Bảng kê {batch?.batchNo ?? ""}</span>{batch ? tag(BATCH_STATUS, batch.status) : null}</Space>}
      extra={batch && batch.status !== "CANCELLED" ? (
        <Space size={6}>
          {batch.status === "DRAFT" ? (
            <Button size="small" type="primary" icon={<SendOutlined />} loading={sendBatch.isPending} onClick={() => sendBatch.mutate(batch.id)}>Xác nhận đã gửi NH</Button>
          ) : null}
          <Upload showUploadList={false} customRequest={upload("EXPORTED_LIST")}><Button size="small" icon={<UploadOutlined />}>File bảng kê</Button></Upload>
          {uncCount < 3 ? <Upload showUploadList={false} multiple maxCount={3 - uncCount} customRequest={upload("UNC")}><Button size="small" icon={<UploadOutlined />}>UNC ({uncCount}/3)</Button></Upload> : null}
          {cancellable ? (
            <Button
              size="small" danger icon={<StopOutlined />}
              onClick={() => Modal.confirm({
                title: `Hủy bảng kê ${batch.batchNo}?`, content: "Các đợt trong bảng kê quay lại Chờ chi.", okText: "Hủy bảng kê", okButtonProps: { danger: true }, cancelText: "Đóng",
                onOk: async () => { await undo.mutateAsync({ route: "banking.cancelTermPaymentBatch", params: { id: batch.id } }); onClose(); },
              })}
            >
              Hủy
            </Button>
          ) : null}
        </Space>
      ) : null}
    >
      {batch ? (
        <Space direction="vertical" size={10} style={{ width: "100%" }}>
          <Descriptions size="small" column={4}>
            <Descriptions.Item label="Ngày">{dateText(batch.batchDate)}</Descriptions.Item>
            <Descriptions.Item label="Số dòng">{batch.itemCount}</Descriptions.Item>
            <Descriptions.Item label="Tổng tiền"><b>{formatMoney(batch.totalAmountVnd)} đ</b></Descriptions.Item>
            <Descriptions.Item label="Đã khớp">{items.filter((item) => item.status === "PAID").length}/{items.length} dòng</Descriptions.Item>
          </Descriptions>
          {!uncCount && batch.status !== "DRAFT" ? <div className="bank-note"><span className="bank-flag">Thiếu UNC</span> Khớp sao kê vẫn làm được; nhớ tải UNC để đủ hồ sơ.</div> : null}
          <CommonTable<TermPaymentBatchItem> tableKey="banking-term-batch-items" className="data-grid" rowKey="id" size="small" loading={detailQuery.isLoading} columns={itemColumns} dataSource={items} pagination={false} />
          <CommonTable<TermPaymentBatchFile> tableKey="banking-term-batch-files" className="data-grid" rowKey="id" size="small" columns={fileColumns} dataSource={files} pagination={false} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa lưu file bảng kê / UNC" /> }} />
        </Space>
      ) : null}
    </Drawer>
  );
}
