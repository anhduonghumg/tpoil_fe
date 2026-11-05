import { useState } from "react";
import { Button, Input, Modal, Space, Tag, Tooltip, Typography } from "antd";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import {
  QUOTA_PERIOD_LABEL,
  useDecideQuotaOverride,
  useRequestQuotaOverride,
  type SalesQuotaExceeded,
} from "../salesQuota";
import type { SalesOversellStatus } from "../types";
import { formatQty } from "./labels";

type OrderRef = {
  id: string;
  orderNo: string;
  quotaOverrideStatus?: SalesOversellStatus | null;
  quotaOverrideRequestNote?: string | null;
  quotaOverrideDecisionNote?: string | null;
};

function describe(row: SalesQuotaExceeded) {
  const scope = row.period === "DAILY" ? "hôm nay" : "đợt này";
  return `Hạn mức ${row.productName} ${scope} (${QUOTA_PERIOD_LABEL[row.period].toLowerCase()}): ${formatQty(row.quotaQty)}, đã bán ${formatQty(row.usedQty)}, còn ${formatQty(row.remainingQty)}. Đơn cần ${formatQty(row.requestedQty)} → vượt ${formatQty(row.exceededQty)}.`;
}

/**
 * Dòng đơn chờ duyệt làm vượt hạn mức bán (lúc khan hàng). Sale xin vượt → quản lý Sale cho phép
 * thì đơn duyệt được như thường; không cho phép thì Sale giảm lượng hoặc chờ hạn mức mới.
 */
export function QuotaOverrideCell({ order, exceeded }: { order: OrderRef; exceeded: SalesQuotaExceeded }) {
  const { can } = useCan();
  const isManager = can(PERMS.SALES_OVERSELL);
  const [open, setOpen] = useState<"request" | "decide" | null>(null);
  const status = order.quotaOverrideStatus ?? null;
  const detail = describe(exceeded);

  let node: React.ReactNode;
  if (status === "APPROVED") {
    node = (
      <Tooltip title={`Quản lý Sale đã cho phép vượt hạn mức. ${detail}`}>
        <Tag color="green" style={{ marginInlineEnd: 0 }}>Được vượt hạn mức</Tag>
      </Tooltip>
    );
  } else if (status === "REQUESTED") {
    node = isManager ? (
      <Tooltip title={`${detail} Bấm để cho phép hoặc không.`}>
        <Button size="small" block type="primary" ghost style={{ paddingInline: 4 }} onClick={() => setOpen("decide")}>
          Duyệt vượt hạn mức
        </Button>
      </Tooltip>
    ) : (
      <Tooltip title={`${detail} Chờ quản lý Sale duyệt.`}>
        <Tag color="orange" style={{ marginInlineEnd: 0 }}>Chờ duyệt vượt HM</Tag>
      </Tooltip>
    );
  } else {
    const rejected = status === "REJECTED";
    node = (
      <Tooltip
        title={`${detail} ${
          rejected
            ? `Quản lý Sale không cho phép${order.quotaOverrideDecisionNote ? `: "${order.quotaOverrideDecisionNote}"` : ""}. Bấm để xin lại.`
            : "Bấm để xin quản lý Sale cho vượt hạn mức."
        }`}
      >
        <Button size="small" block danger type="dashed" style={{ paddingInline: 4 }} onClick={() => setOpen("request")}>
          Vượt HM {formatQty(exceeded.exceededQty)} · {rejected ? "Xin lại" : "Xin vượt"}
        </Button>
      </Tooltip>
    );
  }

  return (
    <>
      {node}
      {open === "request" ? <RequestModal order={order} detail={detail} onClose={() => setOpen(null)} /> : null}
      {open === "decide" ? <DecideModal order={order} detail={detail} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function RequestModal({ order, detail, onClose }: { order: OrderRef; detail: string; onClose: () => void }) {
  const request = useRequestQuotaOverride();
  const [note, setNote] = useState("");
  return (
    <Modal
      open
      width={440}
      title={`Xin vượt hạn mức — đơn ${order.orderNo}`}
      okText="Gửi quản lý Sale"
      cancelText="Đóng"
      confirmLoading={request.isPending}
      onCancel={onClose}
      onOk={async () => {
        try {
          await request.mutateAsync({ orderId: order.id, note: note.trim() || undefined });
          onClose();
        } catch {
          // Lỗi đã được báo ở hook.
        }
      }}
    >
      <Space direction="vertical" size={8} style={{ width: "100%" }}>
        <Typography.Text type="secondary">{detail}</Typography.Text>
        <Input.TextArea
          rows={3}
          maxLength={500}
          placeholder="Lý do (khách quen, đã cam kết giao…)"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Space>
    </Modal>
  );
}

function DecideModal({ order, detail, onClose }: { order: OrderRef; detail: string; onClose: () => void }) {
  const decide = useDecideQuotaOverride();
  const [note, setNote] = useState("");
  const submit = async (approve: boolean) => {
    try {
      await decide.mutateAsync({ orderId: order.id, approve, note: note.trim() || undefined });
      onClose();
    } catch {
      // Lỗi đã được báo ở hook.
    }
  };
  return (
    <Modal
      open
      width={440}
      title={`Duyệt vượt hạn mức — đơn ${order.orderNo}`}
      onCancel={onClose}
      footer={
        <Space>
          <Button onClick={onClose}>Đóng</Button>
          <Button danger loading={decide.isPending && decide.variables?.approve === false} onClick={() => submit(false)}>
            Không cho phép
          </Button>
          <Button type="primary" loading={decide.isPending && decide.variables?.approve === true} onClick={() => submit(true)}>
            Cho phép
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={8} style={{ width: "100%" }}>
        <Typography.Text>{detail}</Typography.Text>
        <Typography.Text type="secondary">
          Lý do của Sale: {order.quotaOverrideRequestNote ? `"${order.quotaOverrideRequestNote}"` : "không ghi"}
        </Typography.Text>
        <Input.TextArea
          rows={2}
          maxLength={500}
          placeholder="Ghi chú cho Sale (không bắt buộc)"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Space>
    </Modal>
  );
}
