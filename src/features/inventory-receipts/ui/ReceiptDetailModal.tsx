import { Alert, Button, Modal, Space } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import { useInventoryReceiptDetail } from "../hooks";
import "../inventory-receipts.css";
import { purchaseOrderPath } from "../../purchases/orderPath";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { MobileList, MobileListItem, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import type { InventoryReceipt, InventoryReceiptLine } from "../types";
import { receiptWarehouseLabel } from "../receiptDisplay";

/**
 * Chi tiết một phiếu nhập. Tách ra khỏi màn danh sách vì Thẻ kho cũng cần mở đúng
 * phiếu này khi người dùng bấm vào dòng bút toán nhập — hai màn, một modal.
 */

const formatQty = (value?: string | number | null) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(Number(value ?? 0));

const SOURCE_META: Record<string, string> = {
  COMMERCIAL_LOT_WITHDRAWAL: "Rút lô mua hàng",
  PURCHASE_RECEIPT: "Nhập từ đơn mua",
};

export function ReceiptDetailModal({
  receiptId,
  pendingReceipt,
  onClose,
}: {
  receiptId?: string;
  pendingReceipt?: InventoryReceipt;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const detail = useInventoryReceiptDetail(pendingReceipt ? undefined : receiptId);
  const receipt = pendingReceipt ?? detail.data;
  const columns: ColumnsType<InventoryReceiptLine> = [
    { title: "Mặt hàng", key: "product", width: 250, render: (_, row) => `${row.product.code ?? ""} - ${row.product.name}` },
    ...(pendingReceipt ? [{ title: "Kho nhận", key: "warehouse", width: 170, render: (_, row: InventoryReceiptLine) => row.destinationWarehouse?.name ?? "-" }] : []),
    { title: "Lô", key: "lot", width: 150, render: (_, row) => row.lot?.lotNo ?? "-" },
    { title: "Số lượng", key: "qty", dataIndex: "actualQty", width: 120, align: "right", render: formatQty },
    { title: "V15", key: "v15", dataIndex: "v15Qty", width: 120, align: "right", render: (value) => value == null ? "-" : formatQty(value) },
  ];

  return (
    <Modal
      open={Boolean(receiptId || pendingReceipt)}
      title={receipt ? `${pendingReceipt ? "Phiếu chờ nhập" : "Phiếu nhập"} ${receipt.receiptNo}` : "Chi tiết phiếu nhập"}
      footer={
        receipt?.purchaseOrder ? (
          <Button
            size="small"
            type="primary"
            onClick={() =>
              navigate(purchaseOrderPath(receipt.purchaseOrder!))
            }
          >
            Mở đơn mua
          </Button>
        ) : null
      }
      onCancel={onClose}
      width={820}
      destroyOnHidden
      loading={!pendingReceipt && detail.isLoading}
    >
      {!pendingReceipt && detail.isError ? <Alert type="error" showIcon message="Không tải được phiếu nhập." action={<Button size="small" onClick={() => detail.refetch()}>Thử lại</Button>} /> : null}
      {receipt ? (
        <Space direction="vertical" size={14} style={{ width: "100%" }}>
          {pendingReceipt ? <Alert type="info" showIcon message="Phiếu rút đang chờ kho xác nhận, chưa cộng tồn kho." /> : null}
          <div className="inventory-receipt-detail-meta">
            <div><span>Ngày nhập</span><strong>{dayjs(receipt.receiptDate).format("DD/MM/YYYY HH:mm")}</strong></div>
            <div><span>Nguồn</span><strong>{SOURCE_META[receipt.sourceType]}</strong></div>
            <div><span>Chứng từ nguồn</span><strong>{receipt.sourceNo ?? "-"}</strong></div>
            <div><span>Kho nhận</span><strong>{receiptWarehouseLabel(receipt)}</strong></div>
            <div><span>Nhà cung cấp</span><strong>{receipt.supplier.code ?? ""} - {receipt.supplier.name}</strong></div>
            <div><span>Bút toán kho</span><strong>{receipt.posting?.postingNo ?? "-"}</strong></div>
          </div>
          {mobile ? <MobileList>{receipt.lines.map((line) => <MobileListItem key={line.id}
            title={`${line.product.code ?? ""} - ${line.product.name}`}
            description={<>{line.destinationWarehouse?.name ?? receipt.warehouse.name}{line.lot ? ` · ${line.lot.lotNo}` : ""}</>}>
            <MobileListValues items={[
              { label: "Số lượng", value: `${formatQty(line.actualQty)} ${line.product.uom}` },
              ...(line.v15Qty == null ? [] : [{ label: "V15", value: formatQty(line.v15Qty) }]),
            ]} />
          </MobileListItem>)}</MobileList> : <CommonTable<InventoryReceiptLine>
            tableKey="inventory-receipts:detail-lines:v2"
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={receipt.lines}
            columns={columns}
            scroll={{ x: pendingReceipt ? 810 : 640 }}
          />}
        </Space>
      ) : null}
    </Modal>
  );
}
