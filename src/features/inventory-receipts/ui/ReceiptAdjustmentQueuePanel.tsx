import { useState } from "react";
import { Alert, Button, Empty, Input, Modal, Pagination, Space, Tag } from "antd";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthz } from "../../../shared/authz/AuthzProvider";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { MobileList, MobileListItem, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { notifyApiError } from "../../../shared/lib/notification";
import { TermPurchaseOrdersApi } from "../../purchase-term/api";
import type { ReceiptAdjustmentRequest, TermGoodsReceipt } from "../../purchase-term/types";
import { receiptMeasurementChanges } from "../../purchase-term/lib/receiptMeasurementChanges";

const qty = (value: unknown) => Number(value ?? 0).toLocaleString("vi-VN", { maximumFractionDigits: 3 });

export function ReceiptAdjustmentQueuePanel() {
  const mobile = useIsMobile();
  const auth = useAuthz();
  const canReview = auth.raw.some((permission) => permission === "operations.warehouse.manage" || permission === "system.rbac.admin");
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReceiptAdjustmentRequest | null>(null);
  const [note, setNote] = useState("");
  const queue = useQuery({ queryKey: ["receipt-adjustment-queue", page], queryFn: () => TermPurchaseOrdersApi.warehouseReceiptAdjustments(page), enabled: canReview, refetchInterval: 15000 });
  const review = useMutation({
    mutationFn: (decision: "APPROVE" | "REJECT") => TermPurchaseOrdersApi.reviewReceiptAdjustment(selected!.id, decision, note.trim() || undefined),
    onSuccess: () => {
      setSelected(null); setNote("");
      for (const key of [["receipt-adjustment-queue"], ["inventory-receipts"], ["purchase-terms"], ["term-purchase-orders"], ["notifications"], ["warehouse-dashboard"]]) qc.invalidateQueries({ queryKey: key });
    },
    onError: (error) => notifyApiError(error, "Không xử lý được yêu cầu. Tồn kho chưa thay đổi."),
  });
  if (!canReview) return null;
  const open = (request: ReceiptAdjustmentRequest) => { setSelected(request); setNote(""); };
  const changes = selected ? receiptMeasurementChanges(selected.beforeSnapshot as unknown as TermGoodsReceipt, selected.proposedSnapshot) : [];
  const items = queue.data?.items ?? [];
  return <section style={{ marginBottom: 16 }} aria-label="Yêu cầu điều chỉnh tồn kho">
    <Space wrap style={{ width: "100%", justifyContent: "space-between", marginBottom: 6 }}>
      <strong>Điều chỉnh tồn chờ kho duyệt <Tag color={queue.data?.total ? "orange" : "default"}>{queue.data?.total ?? "—"}</Tag></strong>
      <Button size="small" loading={queue.isFetching} onClick={() => queue.refetch()}>Làm mới</Button>
    </Space>
    {queue.isError ? <Alert type="error" showIcon message="Không tải được yêu cầu điều chỉnh tồn." action={<Button size="small" onClick={() => queue.refetch()}>Thử lại</Button>} /> : null}
    {mobile ? <>
      {!queue.isError && !queue.isPending && !items.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có yêu cầu chờ duyệt" /> : null}
      <MobileList>{items.map((request) => <MobileListItem key={request.id} title={request.receipt?.receiptNo} status={<Tag color="orange">Chờ duyệt tồn</Tag>}
        description={`${request.receipt?.warehouse.name ?? ""} · ${request.requestedByName ?? ""}`}
        moreLabel={`Duyệt điều chỉnh ${request.receipt?.receiptNo}`} details={<Button size="small" type="primary" onClick={() => open(request)}>Xem và duyệt</Button>}>
        <MobileListValues items={[{ label: "Tồn hiện tại → đề nghị", value: `${qty(request.beforeSnapshot.qty)} → ${qty(request.proposedSnapshot.stockActualQty)} L` }, { label: "Lý do", value: request.reason }]} />
      </MobileListItem>)}</MobileList>
      {(queue.data?.total ?? 0) > 20 ? <Pagination size="small" simple current={page} pageSize={20} total={queue.data?.total ?? 0} onChange={setPage} /> : null}
    </> : <CommonTable tableKey="receipt-adjustment-queue" rowKey="id" size="small" className="data-grid" loading={queue.isFetching} dataSource={items} scroll={{ x: 950 }}
      columns={[
        { key: "receipt", title: "Phiếu / Kho", width: 220, render: (_, request) => <div>{request.receipt?.receiptNo}<div className="data-grid-sub">{request.receipt?.warehouse.name}</div></div> },
        { key: "before", title: "Tồn hiện tại (L)", width: 140, align: "right", render: (_, request) => qty(request.beforeSnapshot.qty) },
        { key: "after", title: "Đề nghị (L)", width: 140, align: "right", render: (_, request) => qty(request.proposedSnapshot.stockActualQty) },
        { key: "reason", title: "Người gửi / Lý do", width: 320, render: (_, request) => <div style={{ overflowWrap: "anywhere" }}>{request.requestedByName}<div>{request.reason}</div></div> },
        { key: "review", title: "", width: 110, render: (_, request) => <Button size="small" onClick={() => open(request)}>Xem và duyệt</Button> },
      ]} pagination={{ current: page, pageSize: 20, total: queue.data?.total ?? 0, showSizeChanger: false, onChange: setPage }} />}
    <Modal open={!!selected} title={`Kho duyệt điều chỉnh ${selected?.receipt?.receiptNo ?? ""}`} onCancel={() => { if (!review.isPending) setSelected(null); }} width={660}
      footer={<Space wrap><Button size="small" disabled={review.isPending} onClick={() => setSelected(null)}>Đóng</Button><Button size="small" danger loading={review.isPending} disabled={!note.trim()} onClick={() => review.mutate("REJECT")}>Từ chối</Button><Button size="small" type="primary" loading={review.isPending} onClick={() => review.mutate("APPROVE")}>Duyệt vào tồn kho</Button></Space>}>
      <p><b>Lý do mua hàng:</b> {selected?.reason}</p>
      <p>Tồn hiện tại: <b>{qty(selected?.beforeSnapshot.qty)} L</b> → đề nghị: <b>{qty(selected?.proposedSnapshot.stockActualQty)} L</b><br />Chênh lệch: <b>{qty(Number(selected?.proposedSnapshot.stockActualQty ?? 0) - Number(selected?.beforeSnapshot.qty ?? 0))} L</b></p>
      <ul style={{ paddingLeft: 20, overflowWrap: "anywhere" }}>{changes.map((change) => <li key={change}>{change}</li>)}</ul>
      <Alert type="info" showIcon message="Mua hàng đã cập nhật số giao nhận và vẫn xử lý hồ sơ/bảng giá. Chỉ khi kho duyệt, hệ thống mới ghi chênh lệch vào tồn kho và lượng giá vốn liên quan." />
      <Input.TextArea size="small" style={{ marginTop: 10 }} value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} placeholder="Ý kiến kho (bắt buộc khi từ chối)" autoSize={{ minRows: 2, maxRows: 4 }} />
    </Modal>
  </section>;
}
