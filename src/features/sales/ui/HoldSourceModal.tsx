import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Empty, Input, InputNumber, Modal, Space, Table, Tag, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { useDecideOversell, useHoldDonors, useRequestOversell, useSetHoldPlans } from "../holdReallocation";
import type { HoldDonorOption, HoldPlan } from "../holdReallocation";
import type { ApprovalOrderLine, SalesOversellStatus } from "../types";
import { formatMoney, formatQty } from "./labels";
import "../../../shared/ui/data-grid.css";

/** Gợi ý: lấy lần lượt từ các đơn lô lâu chưa rút nhất (đã sắp sẵn) cho tới đủ phần thiếu. */
function suggest(donors: HoldDonorOption[], shortageQty: number) {
  const draft: Record<string, number> = {};
  let remaining = shortageQty;
  for (const donor of donors) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, Number(donor.heldQty));
    if (take <= 0) continue;
    draft[donor.donorSalesOrderLineId] = take;
    remaining -= take;
  }
  return draft;
}

/** Đơn mà ô nguồn hàng thuộc về — để xin / duyệt bán vượt cho cả đơn. */
export type OversellOrderRef = {
  id: string;
  orderNo: string;
  oversellStatus?: SalesOversellStatus | null;
  oversellRequestNote?: string | null;
  oversellDecisionNote?: string | null;
};

/**
 * Ô nguồn hàng khi dòng đơn thiếu hàng được bán. Bán vượt đi 3 bước:
 *  1. Sale bấm "Xin bán vượt" (kèm lý do) → gửi quản lý Sale.
 *  2. Quản lý Sale (quyền "Duyệt bán vượt") cho phép / không cho phép.
 *  3. Được phép thì Sale chọn mượn hàng khách gửi (đơn lô khách chưa rút); đơn duyệt như thường.
 * Quản lý Sale chọn thẳng được, không cần xin.
 */
export function HoldSourceCell({
  line,
  order,
  shortageQty,
  plans,
}: {
  line: ApprovalOrderLine;
  order: OversellOrderRef;
  shortageQty: number;
  plans: HoldPlan[];
}) {
  const { can } = useCan();
  const [pickOpen, setPickOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [decideOpen, setDecideOpen] = useState(false);
  const isManager = can(PERMS.SALES_OVERSELL);
  const status = order.oversellStatus ?? null;
  const mayPick = isManager || status === "APPROVED";
  const plannedQty = plans.reduce((sum, plan) => sum + Number(plan.plannedQty), 0);
  const owedQty = Number(line.supplierPreview?.owedQty ?? 0);
  const shortageText = `Kho thiếu ${formatQty(shortageQty)}${
    owedQty > 0 ? ` (đã trừ ${formatQty(owedQty)} đang chờ bù cho phiếu bán vượt khác)` : ""
  }.`;

  let button: React.ReactNode;
  if (plans.length) {
    const hint = plans.map((plan) => `${plan.donorOrderNo} · ${plan.donorCustomerName}: ${formatQty(plan.plannedQty)}`).join(" | ");
    button = mayPick ? (
      <Tooltip title={`Mượn hàng khách gửi: ${hint}. Bấm để sửa.`}>
        <Button size="small" block style={{ paddingInline: 4 }} onClick={() => setPickOpen(true)}>
          Bán vượt {formatQty(plannedQty)}
        </Button>
      </Tooltip>
    ) : (
      <Tooltip title={`Mượn hàng khách gửi: ${hint}`}>
        <Tag color="geekblue" style={{ marginInlineEnd: 0 }}>Bán vượt {formatQty(plannedQty)}</Tag>
      </Tooltip>
    );
  } else if (status === "REQUESTED") {
    const hint = `${shortageText} Sale đã xin bán vượt${order.oversellRequestNote ? `: "${order.oversellRequestNote}"` : ""}.`;
    button = isManager ? (
      <Tooltip title={`${hint} Bấm để cho phép hoặc không.`}>
        <Button size="small" block type="primary" ghost style={{ paddingInline: 4 }} onClick={() => setDecideOpen(true)}>
          Duyệt bán vượt
        </Button>
      </Tooltip>
    ) : (
      <Tooltip title={`${hint} Chờ quản lý Sale duyệt.`}>
        <Tag color="orange" style={{ marginInlineEnd: 0 }}>Chờ duyệt bán vượt</Tag>
      </Tooltip>
    );
  } else if (mayPick) {
    button = (
      <Tooltip title={`${shortageText} ${status === "APPROVED" ? "Quản lý Sale đã cho phép bán vượt. " : ""}Bấm để chọn mượn hàng khách gửi (đơn lô chưa rút).`}>
        <Button size="small" block type="dashed" danger style={{ paddingInline: 4 }} onClick={() => setPickOpen(true)}>
          Thiếu {formatQty(shortageQty)} · Chọn hàng mượn
        </Button>
      </Tooltip>
    );
  } else {
    const rejected = status === "REJECTED";
    button = (
      <Tooltip
        title={`${shortageText} ${
          rejected
            ? `Quản lý Sale không cho phép bán vượt${order.oversellDecisionNote ? `: "${order.oversellDecisionNote}"` : ""}. Bấm để xin lại.`
            : "Bấm để xin quản lý Sale cho bán vượt (mượn hàng khách gửi)."
        }`}
      >
        <Button size="small" block type="dashed" danger style={{ paddingInline: 4 }} onClick={() => setRequestOpen(true)}>
          Thiếu {formatQty(shortageQty)} · {rejected ? "Xin lại" : "Xin bán vượt"}
        </Button>
      </Tooltip>
    );
  }

  return (
    <>
      {button}
      {pickOpen ? (
        <HoldSourceModal line={line} shortageQty={shortageQty} plans={plans} open onClose={() => setPickOpen(false)} />
      ) : null}
      {requestOpen ? (
        <OversellRequestModal order={order} shortageText={shortageText} onClose={() => setRequestOpen(false)} />
      ) : null}
      {decideOpen ? (
        <OversellDecisionModal order={order} shortageText={shortageText} onClose={() => setDecideOpen(false)} />
      ) : null}
    </>
  );
}

/** Sale xin bán vượt: ghi lý do rồi gửi quản lý Sale. */
function OversellRequestModal({
  order,
  shortageText,
  onClose,
}: {
  order: OversellOrderRef;
  shortageText: string;
  onClose: () => void;
}) {
  const request = useRequestOversell();
  const [note, setNote] = useState("");
  return (
    <Modal
      open
      width={440}
      title={`Xin bán vượt — đơn ${order.orderNo}`}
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
        <Typography.Text type="secondary">
          {shortageText} Quản lý Sale cho phép thì bạn chọn mượn hàng khách gửi (đơn lô khách chưa rút); hàng mượn được
          bù lại khi hàng về.
        </Typography.Text>
        <Input.TextArea
          rows={3}
          maxLength={500}
          placeholder="Lý do (khách cần gấp, đã hẹn ngày giao…)"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Space>
    </Modal>
  );
}

/** Quản lý Sale cho phép / không cho phép bán vượt. */
function OversellDecisionModal({
  order,
  shortageText,
  onClose,
}: {
  order: OversellOrderRef;
  shortageText: string;
  onClose: () => void;
}) {
  const decide = useDecideOversell();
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
      title={`Duyệt bán vượt — đơn ${order.orderNo}`}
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
        <Typography.Text>{shortageText}</Typography.Text>
        <Typography.Text type="secondary">
          Lý do của Sale: {order.oversellRequestNote ? `"${order.oversellRequestNote}"` : "không ghi"}
        </Typography.Text>
        <Typography.Text type="secondary">
          Cho phép thì Sale chọn mượn hàng khách gửi (đơn lô khách chưa rút); đơn vẫn qua bước duyệt như bình thường.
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

/**
 * Mượn hàng khách gửi (bán vượt đã được cho phép): chọn một hoặc nhiều đơn lô khách chưa rút (kể cả lô đã xuất hóa đơn) và
 * lượng lấy của từng đơn. Hệ thống gợi ý sẵn theo đơn lâu chưa rút nhất; người duyệt sửa được.
 * Chỉ lưu lựa chọn — hàng chuyển sang đơn này khi đơn được duyệt xong, rồi được bù khi hàng
 * mua về hoặc hàng chuyển kho tới.
 */
export function HoldSourceModal({
  line,
  shortageQty,
  plans,
  open,
  onClose,
}: {
  line: ApprovalOrderLine;
  shortageQty: number;
  plans: HoldPlan[];
  open: boolean;
  onClose: () => void;
}) {
  const donorsQuery = useHoldDonors(line.id, open);
  const setPlans = useSetHoldPlans();
  const donors = useMemo(() => donorsQuery.data?.donors ?? [], [donorsQuery.data]);
  const incoming = donorsQuery.data?.incoming;
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");

  // Mở hộp: nạp lựa chọn đã lưu; chưa có thì điền sẵn theo gợi ý.
  useEffect(() => {
    if (!open) return;
    setDraft(
      plans.length
        ? Object.fromEntries(plans.map((plan) => [plan.donorSalesOrderLineId, Number(plan.plannedQty)]))
        : suggest(donors, shortageQty),
    );
  }, [open, plans, donors, shortageQty]);

  const selected = donors.filter((donor) => (draft[donor.donorSalesOrderLineId] ?? 0) > 0);
  const total = selected.reduce((sum, donor) => sum + (draft[donor.donorSalesOrderLineId] ?? 0), 0);
  const overHeld = selected.some((donor) => draft[donor.donorSalesOrderLineId] > Number(donor.heldQty));
  const overOrdered = total > Number(line.orderedActualQty);
  const anyInvoiced = selected.some((donor) => donor.invoiced);
  const incomingQty = incoming
    ? Number(incoming.awaitingInvoiceQty) + Number(incoming.expectedQty) - Number(incoming.alreadyOwedQty)
    : null;

  const save = async (next: Array<{ donorSalesOrderLineId: string; qty: number }>) => {
    try {
      await setPlans.mutateAsync({ lineId: line.id, plans: next, note: note.trim() || undefined });
      onClose();
    } catch {
      // Lỗi đã được báo ở hook; giữ hộp mở để chọn lại.
    }
  };

  const columns: ColumnsType<HoldDonorOption> = [
    {
      title: "Đơn lô khách chưa rút",
      key: "order",
      render: (_, donor) => (
        <div className="data-grid-stack">
          <Space size={4}>
            <span className="data-grid-strong">{donor.orderNo}</span>
            {donor.invoiced ? <Tag color="blue" style={{ marginInlineEnd: 0 }}>Đã xuất HĐ</Tag> : null}
          </Space>
          <span className="data-grid-sub data-grid-clip">{donor.customer.name}</span>
        </div>
      ),
    },
    {
      title: "Còn chưa rút",
      key: "held",
      width: 112,
      align: "right",
      render: (_, donor) => (
        <div className="data-grid-stack">
          <span className="data-grid-num">{formatQty(donor.heldQty)}</span>
          <span className="data-grid-sub data-grid-clip">{donor.lots.map((lot) => lot.lotNo).join(", ")}</span>
        </div>
      ),
    },
    {
      title: "Lần rút gần nhất",
      key: "lastWithdrawal",
      width: 118,
      render: (_, donor) => (
        <div className="data-grid-stack">
          <span>{donor.lastWithdrawalAt ? dayjs(donor.lastWithdrawalAt).format("DD/MM/YYYY") : "Chưa rút"}</span>
          <span className="data-grid-sub">đơn ngày {dayjs(donor.orderDate).format("DD/MM/YYYY")}</span>
        </div>
      ),
    },
    {
      title: "Giá vốn",
      key: "cost",
      width: 92,
      align: "right",
      render: (_, donor) => (
        <span className="data-grid-num">
          {formatMoney(donor.unitCost)}
          {donor.costIsProvisional ? " *" : ""}
        </span>
      ),
    },
    {
      title: "Lượng lấy",
      key: "qty",
      width: 120,
      align: "right",
      render: (_, donor) => (
        <InputNumber
          size="small"
          min={0}
          max={Number(donor.heldQty)}
          controls={false}
          style={{ width: "100%" }}
          value={draft[donor.donorSalesOrderLineId] ?? null}
          placeholder="0"
          formatter={(value) =>
            value === undefined || value === null ? "" : `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
          }
          parser={(value) => Number((value ?? "").replace(/\./g, "")) || 0}
          onChange={(value) =>
            setDraft((current) => ({ ...current, [donor.donorSalesOrderLineId]: Number(value ?? 0) }))
          }
        />
      ),
    },
  ];

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={760}
      destroyOnHidden
      title={`Mượn hàng khách gửi — ${line.product.name}`}
      footer={
        <Space style={{ width: "100%", justifyContent: "space-between" }} wrap>
          <Typography.Text type={total < shortageQty ? "warning" : undefined}>
            Đã chọn {formatQty(total)} / thiếu {formatQty(shortageQty)}
          </Typography.Text>
          <Space wrap>
            {plans.length ? (
              <Button danger disabled={setPlans.isPending} onClick={() => save([])}>
                Bỏ mượn
              </Button>
            ) : null}
            <Button onClick={() => setDraft(suggest(donors, shortageQty))} disabled={!donors.length}>
              Gợi ý tự động
            </Button>
            <Button onClick={onClose}>Đóng</Button>
            <Button
              type="primary"
              loading={setPlans.isPending}
              disabled={!selected.length || overHeld || overOrdered}
              onClick={() =>
                save(
                  selected.map((donor) => ({
                    donorSalesOrderLineId: donor.donorSalesOrderLineId,
                    qty: draft[donor.donorSalesOrderLineId],
                  })),
                )
              }
            >
              Lưu hàng mượn
            </Button>
          </Space>
        </Space>
      }
    >
      <Space direction="vertical" size={8} style={{ width: "100%" }}>
        <Typography.Text type="secondary">
          Chọn một hoặc nhiều đơn lô và lượng lấy của từng đơn. Gợi ý sẵn theo đơn lâu chưa rút nhất. Hàng chuyển sang
          đơn này khi đơn được duyệt xong; các đơn lô bị lấy được bù khi hàng mua về hoặc hàng chuyển kho tới.
        </Typography.Text>
        <Table<HoldDonorOption>
          rowKey="donorSalesOrderLineId"
          size="small"
          className="data-grid"
          pagination={false}
          loading={donorsQuery.isLoading}
          columns={columns}
          dataSource={donors}
          scroll={{ x: 640, y: 280 }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Không có đơn lô nào còn hàng khách chưa rút cho mặt hàng này tại kho của dòng đơn"
              />
            ),
          }}
        />
        {overHeld ? <Alert type="error" showIcon message="Lượng lấy vượt lượng khách đơn lô đó còn chưa rút." /> : null}
        {overOrdered ? (
          <Alert type="error" showIcon message={`Tổng lượng lấy vượt lượng đặt ${formatQty(line.orderedActualQty)} của dòng đơn.`} />
        ) : null}
        {anyInvoiced ? (
          <Alert
            type="info"
            showIcon
            message="Có lô đã xuất hóa đơn: tồn kho kế toán sẽ thấp hơn tồn trong bồn cho tới khi hóa đơn mua hàng bù được ghi sổ."
          />
        ) : null}
        {selected.length > 0 && incoming && incomingQty !== null && incomingQty < total ? (
          <Alert
            type="warning"
            showIcon
            message={
              incomingQty <= 0
                ? "Chưa thấy hàng bù: không có hàng chờ hóa đơn NCC hay hàng dự kiến về tại kho này."
                : `Hàng bù nhìn thấy chỉ ${formatQty(incomingQty)}, ít hơn lượng bán vượt ${formatQty(total)}.`
            }
          />
        ) : null}
        <Input.TextArea
          id="oversell-note"
          rows={2}
          maxLength={500}
          placeholder="Ghi chú (không bắt buộc): lý do bán vượt, kế hoạch bù…"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        {donors.some((donor) => donor.costIsProvisional) ? (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            * Giá vốn tạm tính, còn đổi khi chốt giá mua.
          </Typography.Text>
        ) : null}
      </Space>
    </Modal>
  );
}
