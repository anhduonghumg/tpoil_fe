import { useState } from "react";
import { Button, Popconfirm, Radio, Space, Tooltip, Typography } from "antd";
import {
  CheckCircleOutlined,
  CheckOutlined,
  CloseOutlined,
  HomeOutlined,
  ShopOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import {
  useConfirmInventoryReceipt,
  useInventoryReceipts,
  useVoidInventoryReceipt,
} from "../hooks";
import type { GoodsReceiptIssueMode } from "../types";
import "../../../shared/components/queue-card.css";
import { purchaseOrderPath } from "../../purchases/orderPath";

export const RECEIPT_REQUESTS_QUERY = { page: 1, limit: 50, status: "DRAFT" };

const formatQty = (value?: string | number | null) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Number(value ?? 0));

export function ReceiptRequestsQueuePanel() {
  const navigate = useNavigate();
  const queueQuery = useInventoryReceipts(RECEIPT_REQUESTS_QUERY);
  const confirmMutation = useConfirmInventoryReceipt();
  const voidMutation = useVoidInventoryReceipt();
  // Phiếu TERM: kho chọn hàng vào tồn được xuất ngay hay "được bán, chưa được xuất".
  const [issueMode, setIssueMode] = useState<GoodsReceiptIssueMode>("SELL_AND_ISSUE");

  const items = queueQuery.data?.items ?? [];

  if (!items.length) {
    return queueQuery.isFetching ? (
      <div className="queue-card-loading">Đang tải…</div>
    ) : (
      <div className="queue-card-empty">
        <CheckCircleOutlined />
        Không có đề nghị nhập hàng nào đang chờ.
      </div>
    );
  }

  return (
    <div className="queue-card-grid">
      {items.map((item) => (
        <article className="queue-card" key={item.id}>
          <div className="queue-card-top">
            <span className="queue-card-no">{item.receiptNo}</span>
            <span className="queue-card-qty">
              {formatQty(item.totalActualQty)}
              <small>lít</small>
            </span>
          </div>

          <div className="queue-card-meta">
            <span>
              <ShopOutlined />
              {item.supplier?.name ?? "Không rõ nhà cung cấp"}
            </span>
            <span>
              <HomeOutlined />
              {item.warehouse?.name ?? "Chưa có kho nhận"}
            </span>
          </div>

          <div className="queue-card-foot">
            <span className="queue-card-date">
              {dayjs(item.receiptDate).format("DD/MM/YYYY")}
              {item.purchaseOrder ? (
                <>
                  {" · "}
                  <Typography.Link
                    className="queue-card-link"
                    onClick={() => navigate(purchaseOrderPath(item.purchaseOrder!))}
                  >
                    {item.purchaseOrder.orderNo}
                  </Typography.Link>
                </>
              ) : null}
            </span>

            <span className="queue-card-actions">
              <Popconfirm
                title="Xác nhận nhập kho"
                description={
                  item.purchaseOrder?.bizType === "TERM" ? (
                    <Radio.Group value={issueMode} onChange={(event) => setIssueMode(event.target.value)}>
                      <Space direction="vertical" size={4}>
                        <Radio value="SELL_AND_ISSUE">Được bán + được xuất</Radio>
                        <Radio value="SELL_ONLY">Được bán, chưa được xuất (chờ mở xuất)</Radio>
                      </Space>
                    </Radio.Group>
                  ) : (
                    "Xác nhận đã nhận hàng thực tế? Tồn kho sẽ được cộng ngay."
                  )
                }
                okText="Xác nhận"
                cancelText="Đóng"
                onOpenChange={(open) => {
                  if (open) setIssueMode("SELL_AND_ISSUE");
                }}
                onConfirm={() =>
                  confirmMutation.mutate({
                    id: item.id,
                    issueMode: item.purchaseOrder?.bizType === "TERM" ? issueMode : undefined,
                  })
                }
              >
                <Tooltip title="Xác nhận nhập kho">
                  <Button
                    size="small"
                    type="primary"
                    aria-label={`Xác nhận nhập kho phiếu ${item.receiptNo}`}
                    icon={<CheckOutlined />}
                    loading={confirmMutation.isPending}
                  />
                </Tooltip>
              </Popconfirm>
              <Popconfirm
                title="Hủy đề nghị"
                description="Hủy đề nghị nhập hàng này?"
                okText="Hủy phiếu"
                okButtonProps={{ danger: true }}
                cancelText="Đóng"
                onConfirm={() => voidMutation.mutate(item.id)}
              >
                <Tooltip title="Hủy đề nghị">
                  <Button
                    size="small"
                    danger
                    aria-label={`Hủy đề nghị nhập ${item.receiptNo}`}
                    icon={<CloseOutlined />}
                    loading={voidMutation.isPending}
                  />
                </Tooltip>
              </Popconfirm>
            </span>
          </div>
        </article>
      ))}
    </div>
  );
}
