import React, { useMemo, useState } from "react";
import { Alert, Button, DatePicker, Dropdown, Empty, Input, InputNumber, Modal, Popconfirm, Radio, Segmented, Space, Spin, Steps, Tag } from "antd";
import { MoreOutlined, PrinterOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import { TermPurchaseOrdersApi } from "../api";
import { useCreateTermSettlementAdjustment, useTermSettlementActions } from "../hooks";
import { printTermRefundLetter, printTermSettlement } from "../lib/printTermSettlement";
import type { TermPurchaseOrderDetail, TermSettlementAdjustment } from "../types";
import type { TermFacts } from "./TermDetailLayout";

const fmt = (v?: number | null) =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? "—" : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Math.round(Number(v)));
const date = (v?: string | null) => (v ? dayjs(v).format("DD/MM/YYYY") : "—");

export const REQUEST_STATUS: Record<string, { text: string; color: string }> = {
  DRAFT: { text: "Nháp", color: "default" },
  PENDING_BANK_PLAN: { text: "Chờ ngân hàng lập kế hoạch", color: "purple" },
  PENDING_DIRECTOR_APPROVAL: { text: "Chờ giám đốc duyệt", color: "gold" },
  APPROVED: { text: "Đã duyệt", color: "blue" },
  DIRECTOR_REJECTED: { text: "Giám đốc từ chối", color: "red" },
  SUBMITTED: { text: "Đã gửi", color: "blue" },
  BANK_VERIFIED: { text: "Ngân hàng đã kiểm", color: "cyan" },
  BANK_RETURNED: { text: "Ngân hàng trả lại", color: "red" },
  IN_BATCH: { text: "Trong bảng kê", color: "cyan" },
  SENT_TO_BANK: { text: "Đã gửi ngân hàng", color: "blue" },
  PARTIALLY_PAID: { text: "Đã chi một phần", color: "gold" },
  PAID: { text: "Đã chi", color: "green" },
  CANCELLED: { text: "Đã hủy", color: "default" },
};

const TYPE_TEXT: Record<string, string> = {
  ADDITIONAL_PAYMENT: "Trả thêm cho NCC",
  REFUND: "NCC hoàn lại",
  NO_ADJUSTMENT: "Không chênh lệch",
};

/** Khoản ngân hàng đã chi cho NCC (để in vào biên bản). */
function paymentsOf(facts: TermFacts) {
  return facts.requests.flatMap((request) =>
    (request.batchItems || [])
      .filter((item) => item.status !== "CANCELLED" && item.status !== "FAILED")
      .map((item) => ({
        date: item.updatedAt,
        text: `Chi theo đề nghị ${request.requestNo}${item.batchNo ? ` (bảng kê ${item.batchNo})` : ""}`,
        amount: Number(item.paidAmountVnd || (item.status === "PAID" ? item.amountVnd : 0) || 0),
      }))
      .filter((p) => p.amount > 0),
  );
}

export function SettlementPanel({ data, facts }: { data: TermPurchaseOrderDetail; facts: TermFacts }) {
  const create = useCreateTermSettlementAdjustment(data.id);
  const actions = useTermSettlementActions(data.id);
  const [refundOpen, setRefundOpen] = useState(false);
  const st = facts.settlement;
  const final = facts.final;
  const remaining = facts.remaining;
  // Còn đề nghị đang chạy thì chưa quyết toán được (backend cũng chặn).
  const running = facts.requests.filter((request) => !["PAID", "CANCELLED", "DIRECTOR_REJECTED"].includes(request.status));
  const blocked = running.length > 0 && st?.status !== "CONFIRMED";
  const liveType = remaining === null ? null : Math.abs(remaining) < 1 ? "NO_ADJUSTMENT" : remaining > 0 ? "ADDITIONAL_PAYMENT" : "REFUND";

  // Nháp lập từ số cũ (ngân hàng vừa chi thêm, giá chính thức sửa) thì phải tính lại trước khi chốt.
  const stale =
    st?.status === "DRAFT" &&
    final != null &&
    (Math.abs(Number(st.finalAmountVnd ?? 0) - Number(final.totalAmountVnd ?? 0)) >= 1 ||
      Math.abs(Number(st.paidAmountVnd ?? 0) - facts.netPaid) >= 1);

  const print = () =>
    st &&
    printTermSettlement({ data, settlement: st, qtyLiter: facts.tankQty, payments: paymentsOf(facts), refunded: facts.refunded });

  const step = !st ? 0 : st.status === "DRAFT" ? 1 : facts.settlementDone ? 3 : 2;
  const moneyStepTitle = st?.adjustmentType === "REFUND" ? "NCC hoàn tiền" : st?.adjustmentType === "NO_ADJUSTMENT" ? "Không phát sinh" : "Ngân hàng chi thêm";

  // Số hiển thị: phiếu đã chốt thì giữ số lúc chốt; còn lại là số hiện tại.
  const shownFinal = st?.status === "CONFIRMED" ? st.finalAmountVnd : final?.totalAmountVnd;
  const shownPaid = st?.status === "CONFIRMED" ? st.paidAmountVnd : facts.netPaid;
  const shownType = st?.status === "CONFIRMED" ? st.adjustmentType : liveType;
  const shownAmount = st?.status === "CONFIRMED" ? st.amountVnd : Math.abs(remaining ?? 0);

  const menuItems = [
    ...(st?.adjustmentType === "REFUND" && st.status === "CONFIRMED"
      ? [{ key: "letter", icon: <PrinterOutlined />, label: "In công văn đề nghị hoàn tiền", onClick: () => printTermRefundLetter({ data, settlement: st }) }]
      : []),
    ...(st?.receivedAt
      ? [{ key: "undo", label: "Bỏ ghi nhận hoàn tiền", onClick: () => Modal.confirm({ title: "Bỏ ghi nhận NCC đã hoàn?", content: "Dòng sao kê sẽ trở lại chưa xử lý.", okText: "Bỏ ghi nhận", onOk: () => actions.undoRefund.mutateAsync(st.id) }) }]
      : []),
    ...(st
      ? [
          {
            key: "cancel",
            danger: true,
            label: "Hủy phiếu quyết toán",
            onClick: () =>
              Modal.confirm({
                title: `Hủy phiếu ${st.documentNo ?? ""}?`,
                content: st.paymentRequest ? `Đề nghị trả thêm ${st.paymentRequest.requestNo} cũng bị hủy (nếu chưa vào bảng kê).` : "Có thể lập lại phiếu sau.",
                okText: "Hủy phiếu",
                okButtonProps: { danger: true },
                onOk: () => actions.cancel.mutateAsync(st.id),
              }),
          },
        ]
      : []),
  ];

  return (
    <div className="term-section">
      <div className="term-section-head">
        <div>
          <span className="term-section-title">Quyết toán với NCC</span>
          <span className="term-section-sub">Mục 15–17 bộ hồ sơ{st?.documentNo ? ` · ${st.documentNo}` : ""}</span>
        </div>
        <div className="term-section-extra">
          {!st ? (
            <Button size="small" type="primary" disabled={!final || blocked} loading={create.isPending} onClick={() => create.mutate()}>
              Lập phiếu quyết toán
            </Button>
          ) : null}
          {st?.status === "DRAFT" ? (
            <>
              <Button size="small" disabled={blocked} loading={create.isPending} onClick={() => create.mutate()}>
                Tính lại
              </Button>
              <Popconfirm
                title="Chốt quyết toán?"
                description={
                  <div style={{ maxWidth: 280 }}>
                    {st.adjustmentType === "ADDITIONAL_PAYMENT"
                      ? `Hệ thống tạo đề nghị thanh toán bổ sung ${fmt(st.amountVnd)} đ gửi ngân hàng lập kế hoạch.`
                      : st.adjustmentType === "REFUND"
                        ? `NCC phải hoàn ${fmt(st.amountVnd)} đ. Khi tiền về, ghi nhận ở đây (ghép dòng sao kê).`
                        : "Không có chênh lệch — chốt là xong quyết toán."}
                  </div>
                }
                okText="Chốt"
                cancelText="Thôi"
                disabled={stale || blocked}
                onConfirm={() => actions.confirm.mutateAsync(st.id)}
              >
                <Button size="small" type="primary" disabled={stale || blocked} loading={actions.confirm.isPending}>
                  Chốt quyết toán
                </Button>
              </Popconfirm>
            </>
          ) : null}
          {st?.adjustmentType === "REFUND" && st.status === "CONFIRMED" && !st.receivedAt ? (
            <Button size="small" type="primary" onClick={() => setRefundOpen(true)}>
              Ghi nhận NCC đã hoàn
            </Button>
          ) : null}
          {st ? (
            <Button size="small" icon={<PrinterOutlined />} onClick={print}>
              In biên bản
            </Button>
          ) : null}
          {menuItems.length ? (
            <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
              <Button size="small" icon={<MoreOutlined />} />
            </Dropdown>
          ) : null}
        </div>
      </div>

      {!final ? (
        <div className="term-note">Có bảng giá chính thức thì hệ thống tính số còn phải trả hoặc NCC phải hoàn ở đây.</div>
      ) : (
        <>
          <Steps
            size="small"
            className="term-settle-steps"
            current={step}
            items={[
              { title: "Lập phiếu", description: st ? date(st.settlementDate) : "Chưa lập" },
              { title: "Chốt", description: st?.status === "CONFIRMED" ? date(st.confirmedAt) : st ? "Nháp" : undefined },
              {
                title: moneyStepTitle,
                description:
                  st?.status !== "CONFIRMED"
                    ? undefined
                    : st.adjustmentType === "REFUND"
                      ? st.receivedAt
                        ? `Đã nhận ${date(st.receivedAt)}`
                        : "Chờ NCC chuyển"
                      : st.adjustmentType === "ADDITIONAL_PAYMENT"
                        ? `Đã chi ${fmt(facts.settlementPaidOut)} / ${fmt(st.amountVnd)}`
                        : "—",
              },
              { title: "Xong", description: facts.settlementDone ? "Đủ hồ sơ tiền" : undefined },
            ]}
          />

          {blocked ? (
            <Alert
              type="info"
              showIcon
              style={{ margin: "8px 0" }}
              message={`Đề nghị ${running.map((r) => r.requestNo).join(", ")} chưa chi xong — chờ ngân hàng chi xong rồi mới quyết toán, để không trả trùng.`}
            />
          ) : null}
          {stale && !blocked ? (
            <Alert
              type="warning"
              showIcon
              style={{ margin: "8px 0" }}
              message={
                st?.finalAmountVnd == null
                  ? 'Phiếu lập theo cách tính cũ. Bấm "Tính lại" rồi chốt.'
                  : `Số đã thay đổi từ lúc lập phiếu (phiếu: phải trả ${fmt(st.finalAmountVnd)}, đã trả ${fmt(st.paidAmountVnd)}). Bấm "Tính lại" rồi chốt.`
              }
            />
          ) : null}

          <div className="term-table-wrap">
            <table className="term-table">
              <tbody>
                <tr>
                  <td>Phải trả theo bảng chính thức</td>
                  <td className="r num">{fmt(shownFinal)}</td>
                </tr>
                <tr>
                  <td>
                    Đã trả NCC <span className="term-muted">(ngân hàng đã chi{facts.refunded ? " − NCC đã hoàn" : ""})</span>
                  </td>
                  <td className="r num">{fmt(shownPaid)}</td>
                </tr>
                <tr className="is-strong">
                  <td>{shownType ? TYPE_TEXT[shownType] ?? shownType : "Chênh lệch"}</td>
                  <td className={`r num ${shownType === "REFUND" ? "term-down" : shownType === "ADDITIONAL_PAYMENT" ? "term-up" : ""}`}>
                    {shownType === "NO_ADJUSTMENT" ? "0" : fmt(shownAmount)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {st?.status === "CONFIRMED" && st.adjustmentType === "ADDITIONAL_PAYMENT" ? (
            <div className="term-note">
              Đề nghị trả thêm <b>{st.paymentRequest?.requestNo ?? "—"}</b>{" "}
              {st.paymentRequest ? (
                <Tag color={(REQUEST_STATUS[st.paymentRequest.status] ?? { color: "default" }).color}>
                  {(REQUEST_STATUS[st.paymentRequest.status] ?? { text: st.paymentRequest.status }).text}
                </Tag>
              ) : null}
              — tiền đi theo kế hoạch thanh toán và bảng kê ngân hàng như đề nghị thường.
            </div>
          ) : null}
          {st?.status === "CONFIRMED" && st.adjustmentType === "REFUND" ? (
            <div className="term-note">
              {st.receivedAt ? (
                <>
                  Đã nhận <b>{fmt(st.receivedAmountVnd)} đ</b> ngày {date(st.receivedAt)}
                  {st.bankTransaction ? ` · sao kê: ${st.bankTransaction.description ?? ""}` : st.receivedNote ? ` · ${st.receivedNote}` : ""}
                  {Math.abs(Number(st.receivedAmountVnd ?? 0) - Number(st.amountVnd)) >= 1 ? (
                    <Tag color="red" style={{ marginLeft: 6 }}>
                      Lệch {fmt(Number(st.receivedAmountVnd ?? 0) - Number(st.amountVnd))} đ
                    </Tag>
                  ) : null}
                </>
              ) : (
                <>Chờ NCC chuyển hoàn {fmt(st.amountVnd)} đ. In công văn đề nghị hoàn tiền ở nút "…".</>
              )}
            </div>
          ) : null}
        </>
      )}

      {refundOpen && st ? <RefundModal orderId={data.id} settlement={st} onClose={() => setRefundOpen(false)} /> : null}
    </div>
  );
}

function RefundModal({ orderId, settlement, onClose }: { orderId: string; settlement: TermSettlementAdjustment; onClose: () => void }) {
  const actions = useTermSettlementActions(orderId);
  const [mode, setMode] = useState<"bank" | "manual">("bank");
  const [picked, setPicked] = useState<string>();
  const [manualDate, setManualDate] = useState<Dayjs | null>(dayjs());
  const [manualAmount, setManualAmount] = useState<number | null>(Number(settlement.amountVnd));
  const [note, setNote] = useState("");
  const candidates = useQuery({
    queryKey: ["term-settlement-refund-candidates", orderId, settlement.id],
    queryFn: () => TermPurchaseOrdersApi.settlementRefundCandidates(orderId, settlement.id),
  });
  const rows = useMemo(() => candidates.data ?? [], [candidates.data]);

  const canSubmit = mode === "bank" ? !!picked : !!manualDate && !!manualAmount && note.trim().length > 0;
  const submit = async () => {
    await actions.recordRefund.mutateAsync(
      mode === "bank"
        ? { id: settlement.id, bankTransactionId: picked, note: note.trim() || undefined }
        : { id: settlement.id, receivedAt: manualDate!.format("YYYY-MM-DD"), amountVnd: manualAmount!, note: note.trim() },
    );
    onClose();
  };

  return (
    <Modal
      open
      title={`Ghi nhận NCC đã hoàn ${fmt(settlement.amountVnd)} đ`}
      okText="Ghi nhận"
      cancelText="Đóng"
      onCancel={onClose}
      onOk={submit}
      okButtonProps={{ disabled: !canSubmit, loading: actions.recordRefund.isPending }}
      width={720}
    >
      <Segmented
        block
        value={mode}
        onChange={(v) => setMode(v as "bank" | "manual")}
        options={[
          { value: "bank", label: "Chọn dòng sao kê tiền về" },
          { value: "manual", label: "Ghi tay (bù trừ / khác)" },
        ]}
        style={{ marginBottom: 12 }}
      />
      {mode === "bank" ? (
        candidates.isLoading ? (
          <Spin />
        ) : rows.length ? (
          <Radio.Group value={picked} onChange={(e) => setPicked(e.target.value)} style={{ width: "100%" }}>
            <div className="term-table-wrap" style={{ maxHeight: 340, overflowY: "auto" }}>
              <table className="term-table">
                <thead>
                  <tr>
                    <th />
                    <th>Ngày</th>
                    <th className="r">Số tiền</th>
                    <th>Nội dung / người chuyển</th>
                    <th>Tài khoản</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} onClick={() => setPicked(row.id)} style={{ cursor: "pointer" }}>
                      <td>
                        <Radio value={row.id} />
                      </td>
                      <td className="num">{date(row.txnDate)}</td>
                      <td className="r num">
                        {fmt(row.amountVnd)} {row.exact ? <Tag color="green">Khớp</Tag> : null}
                      </td>
                      <td style={{ whiteSpace: "normal", minWidth: 220 }}>
                        {row.description}
                        {row.counterpartyName ? <div className="term-muted">{row.counterpartyName}</div> : null}
                      </td>
                      <td className="term-muted">{row.bankAccount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Radio.Group>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dòng sao kê tiền vào nào chưa xử lý. Nhập sao kê ở phân hệ Ngân hàng hoặc ghi tay." />
        )
      ) : (
        <Space direction="vertical" style={{ width: "100%" }}>
          <Space wrap>
            <DatePicker value={manualDate} onChange={setManualDate} format="DD/MM/YYYY" />
            <InputNumber<number>
              value={manualAmount}
              onChange={setManualAmount}
              min={0}
              style={{ width: 200 }}
              formatter={(v) => (v == null ? "" : new Intl.NumberFormat("vi-VN").format(Number(v)))}
              parser={(v) => Number(String(v ?? "").replace(/\D/g, ""))}
              addonAfter="đ"
            />
          </Space>
        </Space>
      )}
      <Input.TextArea
        style={{ marginTop: 12 }}
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={mode === "manual" ? "Bắt buộc: NCC hoàn bằng cách nào (ví dụ bù trừ vào đơn TE...)" : "Ghi chú (không bắt buộc)"}
      />
    </Modal>
  );
}
