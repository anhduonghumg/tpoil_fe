import { Button, Collapse, Input, message, Modal, Space, Tag } from "antd";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { TermPurchaseOrdersApi } from "../api";
import type { TermGoodsReceipt } from "../types";
import { notifyApiError } from "../../../shared/lib/notification";

const labels: Record<string, { label: string; color: string }> = {
  PENDING: { label: "Chờ kho duyệt tồn", color: "orange" }, APPROVED: { label: "Kho đã duyệt", color: "green" },
  REJECTED: { label: "Kho từ chối", color: "red" }, SUPERSEDED: { label: "Đã thay bằng yêu cầu mới", color: "default" },
};
const qty = (value: unknown) => Number(value ?? 0).toLocaleString("vi-VN", { maximumFractionDigits: 3 });

export function ReceiptAdjustmentHistory({ receipt, orderId }: { receipt: TermGoodsReceipt; orderId: string }) {
  const qc = useQueryClient();
  const history = useQuery({ queryKey: ["purchase-terms", "receipt-adjustments", receipt.id], queryFn: () => TermPurchaseOrdersApi.receiptAdjustmentHistory(receipt.id) });
  const latest = history.data?.[0] ?? receipt.adjustmentRequests?.[0];
  const resubmit = () => {
    let reason = "";
    Modal.confirm({ title: "Gửi lại yêu cầu điều chỉnh tồn kho", okText: "Gửi kho duyệt", cancelText: "Đóng", okButtonProps: { size: "small" }, cancelButtonProps: { size: "small" },
      content: <Input.TextArea size="small" maxLength={1000} placeholder="Lý do gửi lại yêu cầu" onChange={(event) => { reason = event.target.value; }} />,
      onOk: async () => {
        if (!reason.trim()) { message.warning("Nhập lý do gửi lại yêu cầu."); throw new Error("Nhập lý do gửi lại yêu cầu."); }
        try {
          await TermPurchaseOrdersApi.resubmitReceiptAdjustment(receipt.id, reason.trim());
          qc.invalidateQueries({ queryKey: ["purchase-terms"] });
          message.success("Đã gửi lại kho duyệt tồn. Mua hàng vẫn xử lý hồ sơ bình thường.");
        } catch (error) { notifyApiError(error, "Không gửi được yêu cầu."); throw error; }
      },
    });
  };
  return <div style={{ marginBottom: 12 }}>
    {latest ? <Space wrap size={4}><Tag color={labels[latest.status]?.color}>{labels[latest.status]?.label ?? latest.status}</Tag><span>Tồn đang ghi: <b>{qty(receipt.qty)} L</b></span></Space> : null}
    {latest?.status === "PENDING" ? <div style={{ fontSize: 12, color: "#9a6700", marginTop: 4 }}>Mua hàng đã cập nhật số giao nhận và tiếp tục xử lý hồ sơ/bảng giá. Tồn kho giữ số đang ghi nhận đến khi kho duyệt.</div> : null}
    {latest?.status === "REJECTED" ? <div style={{ marginTop: 4 }}><div style={{ color: "#b91c1c" }}>Lý do kho từ chối: {latest.reviewNote}</div>{receipt.status !== "VOID" ? <Button size="small" onClick={resubmit}>Gửi lại kho</Button> : null}</div> : null}
    {history.isError ? <Button size="small" onClick={() => history.refetch()}>Tải lại lịch sử duyệt kho</Button> : null}
    {history.data?.length ? <Collapse size="small" ghost items={[{ key: "history", label: `Lịch sử yêu cầu điều chỉnh (${history.data.length})`, children: history.data.map((request) => <div key={request.id} style={{ borderBottom: "1px solid #eee", padding: "6px 0", overflowWrap: "anywhere" }}>
      <Tag color={labels[request.status]?.color}>{labels[request.status]?.label ?? request.status}</Tag>{dayjs(request.createdAt).format("DD/MM/YYYY HH:mm")}
      <div>Tồn: {qty(request.beforeSnapshot.qty)} → {qty(request.proposedSnapshot.stockActualQty)} L · {request.reason}</div>
      {request.reviewNote ? <div>Kho: {request.reviewNote}</div> : null}
    </div>) }]} /> : null}
  </div>;
}
