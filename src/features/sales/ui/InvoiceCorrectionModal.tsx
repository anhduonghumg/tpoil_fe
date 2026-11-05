import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, DatePicker, Form, Input, InputNumber, Modal, Table, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs, { type Dayjs } from "dayjs";
import { useCreateInvoiceCorrection } from "../hooks";
import type { InvoiceCorrectionBasisLine, SalesInvoice } from "../types";
import { useIsMobile } from "../../../shared/ui/mobile";
import { formatMoney, formatQty } from "./labels";
import { AdjustReplaceReasonSelect, DEFAULT_ADJUST_REPLACE_REASON } from "./adjustReplaceReasons";
import "../../../shared/ui/data-grid.css";
import "./invoice-correction.css";

export type InvoiceCorrectionMode = "ADJUSTMENT" | "REPLACEMENT";

type Draft = { qty: number; unitPrice: number; description: string };

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** Số kiểu Việt Nam trong ô nhập: 11.285,5 */
const viFormatter = (value: number | string | undefined) => {
  if (value === undefined || value === null || value === "") return "";
  const [whole, decimals] = String(value).split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (decimals !== undefined ? "," + decimals : "");
};
const viParser = (value: string | undefined) => Number((value ?? "").replace(/\./g, "").replace(",", ".")) || 0;

const signed = (value: number) => (near(value, 0) ? "—" : `${value > 0 ? "+" : ""}${formatMoney(value)}`);

/**
 * "Lập HĐ điều chỉnh / thay thế" như meInvoice: chép sẵn hóa đơn đang hiệu lực, kế toán sửa
 * đúng chỗ sai. Đổi tiền / lượng thì gửi quản lý duyệt trước; chỉ sửa thông tin thì lập nháp
 * thay thế luôn.
 */
export function InvoiceCorrectionModal({
  invoice,
  mode,
  open,
  onClose,
}: {
  invoice: SalesInvoice;
  mode: InvoiceCorrectionMode;
  open: boolean;
  onClose: () => void;
}) {
  const mobile = useIsMobile();
  const options = invoice.correction;
  const basis = options?.lines ?? [];
  const mutation = useCreateInvoiceCorrection(invoice.id);
  const isReplacement = mode === "REPLACEMENT";
  const amountsEditable = Boolean(options?.canChangeAmounts);

  const [reason, setReason] = useState("");
  const [reasonCode, setReasonCode] = useState<number>(DEFAULT_ADJUST_REPLACE_REASON);
  const [agreementNo, setAgreementNo] = useState("");
  const [agreementDate, setAgreementDate] = useState<Dayjs | null>(null);
  const [buyer, setBuyer] = useState({ name: "", taxCode: "", address: "", email: "" });
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  /** Tên hàng hiện trên hóa đơn, theo dòng đơn (dòng đầu tiên của dòng đơn đó). */
  const invoiceDescription = useMemo(() => {
    const map = new Map<string, string>();
    for (const line of invoice.lines ?? []) {
      if (!map.has(line.salesOrderLineId)) map.set(line.salesOrderLineId, line.description);
    }
    return map;
  }, [invoice.lines]);

  useEffect(() => {
    if (!open) return;
    setReason("");
    setReasonCode(DEFAULT_ADJUST_REPLACE_REASON);
    setAgreementNo("");
    setAgreementDate(null);
    setBuyer({
      name: invoice.buyerName ?? "",
      taxCode: invoice.buyerTaxCode ?? "",
      address: invoice.buyerAddress ?? "",
      email: invoice.buyerEmail ?? "",
    });
    setDrafts(
      Object.fromEntries(
        basis.map((line) => [
          line.salesOrderLineId,
          {
            qty: Number(line.invoicedQty),
            unitPrice: Number(line.unitPrice),
            description: invoiceDescription.get(line.salesOrderLineId) ?? line.description,
          },
        ]),
      ),
    );
    // Chỉ chép lại khi mở form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, invoice.id, mode]);

  const lineDiff = (line: InvoiceCorrectionBasisLine) => {
    const draft = drafts[line.salesOrderLineId];
    if (!draft) return 0;
    const extra = Number(line.transportFeeUnitPrice) - Number(line.discountUnit);
    return draft.qty * (draft.unitPrice + extra) - Number(line.invoicedQty) * (Number(line.unitPrice) + extra);
  };
  const lineChanged = (line: InvoiceCorrectionBasisLine) => {
    const draft = drafts[line.salesOrderLineId];
    return Boolean(draft) && (!near(draft.qty, Number(line.invoicedQty)) || !near(draft.unitPrice, Number(line.unitPrice)));
  };
  const amountChanged = basis.some(lineChanged);
  const buyerChanged =
    buyer.name.trim() !== (invoice.buyerName ?? "") ||
    buyer.taxCode.trim() !== (invoice.buyerTaxCode ?? "") ||
    buyer.address.trim() !== (invoice.buyerAddress ?? "") ||
    buyer.email.trim() !== (invoice.buyerEmail ?? "");
  const descriptionChanged = basis.some(
    (line) =>
      (drafts[line.salesOrderLineId]?.description ?? "").trim() !==
      (invoiceDescription.get(line.salesOrderLineId) ?? line.description),
  );
  const infoChanged = isReplacement && (buyerChanged || descriptionChanged);
  const totalDiff = basis.reduce((sum, line) => sum + lineDiff(line), 0);
  const nothingChanged = !amountChanged && !infoChanged;

  const setDraft = (lineId: string, patch: Partial<Draft>) =>
    setDrafts((current) => ({ ...current, [lineId]: { ...current[lineId], ...patch } }));

  const submit = async () => {
    const descriptions =
      isReplacement && !amountChanged
        ? (invoice.lines ?? [])
            .map((line) => ({ lineNo: line.lineNo, before: line.description, description: drafts[line.salesOrderLineId]?.description?.trim() ?? "" }))
            .filter((row) => row.description && row.description !== row.before)
            .map(({ lineNo, description }) => ({ lineNo, description }))
        : undefined;
    await mutation.mutateAsync({
      invoiceId: invoice.id,
      mode,
      reason: reason.trim(),
      reasonCode,
      agreementNo: agreementNo.trim() || undefined,
      agreementDate: agreementDate ? agreementDate.format("YYYY-MM-DD") : undefined,
      ...(isReplacement
        ? {
            buyerName: buyer.name.trim(),
            buyerTaxCode: buyer.taxCode.trim(),
            buyerAddress: buyer.address.trim(),
            buyerEmail: buyer.email.trim(),
          }
        : {}),
      lines: basis.map((line) => ({
        salesOrderLineId: line.salesOrderLineId,
        qty: drafts[line.salesOrderLineId]?.qty ?? Number(line.invoicedQty),
        unitPrice: drafts[line.salesOrderLineId]?.unitPrice ?? Number(line.unitPrice),
      })),
      descriptions,
    });
    onClose();
  };

  // ----- Ô nhập dùng chung cho bảng (desktop) và thẻ (mobile) -----
  const descriptionInput = (line: InvoiceCorrectionBasisLine) => (
    <Tooltip title={amountChanged ? "Có đổi tiền / lượng: tên hàng lấy theo đơn" : undefined}>
      <Input
        size="small"
        aria-label={`Tên hàng ${line.productCode ?? line.description}`}
        value={drafts[line.salesOrderLineId]?.description}
        disabled={amountChanged}
        onChange={(event) => setDraft(line.salesOrderLineId, { description: event.target.value })}
      />
    </Tooltip>
  );
  const qtyInput = (line: InvoiceCorrectionBasisLine) => (
    <InputNumber
      size="small"
      min={0}
      controls={false}
      formatter={viFormatter}
      parser={viParser}
      aria-label={`Số lượng đúng ${line.productCode ?? line.description}`}
      className="invoice-correction-number"
      disabled={!amountsEditable}
      value={drafts[line.salesOrderLineId]?.qty}
      onChange={(value) => setDraft(line.salesOrderLineId, { qty: Number(value ?? 0) })}
    />
  );
  const priceInput = (line: InvoiceCorrectionBasisLine) => (
    <InputNumber
      size="small"
      min={0}
      controls={false}
      formatter={viFormatter}
      parser={viParser}
      aria-label={`Đơn giá đúng ${line.productCode ?? line.description}`}
      className="invoice-correction-number"
      disabled={!amountsEditable}
      value={drafts[line.salesOrderLineId]?.unitPrice}
      onChange={(value) => setDraft(line.salesOrderLineId, { unitPrice: Number(value ?? 0) })}
    />
  );
  const diffCell = (line: InvoiceCorrectionBasisLine) => {
    const diff = lineDiff(line);
    return <span className={diff < 0 ? "is-down" : diff > 0 ? "is-up" : "is-muted"}>{signed(diff)}</span>;
  };

  const columns: ColumnsType<InvoiceCorrectionBasisLine> = [
    {
      title: "Mặt hàng",
      key: "product",
      width: isReplacement ? 230 : 200,
      render: (_, line) =>
        isReplacement ? (
          descriptionInput(line)
        ) : (
          <Tooltip title={line.description}>
            <span className="data-grid-strong">{line.productCode ?? line.description}</span>
          </Tooltip>
        ),
    },
    { title: "ĐVT", dataIndex: "uom", width: 64 },
    { title: "SL trên HĐ", key: "invoicedQty", width: 96, align: "right", render: (_, line) => formatQty(line.invoicedQty) },
    { title: "SL đúng", key: "qty", width: 110, render: (_, line) => qtyInput(line) },
    {
      title: <Tooltip title="Đơn giá bán theo đơn: chưa gồm cước, trước chiết khấu">Giá trên đơn</Tooltip>,
      key: "unitPrice0",
      width: 96,
      align: "right",
      render: (_, line) => formatMoney(line.unitPrice),
    },
    { title: "Giá đúng", key: "unitPrice", width: 110, render: (_, line) => priceInput(line) },
    { title: "Chênh trước thuế", key: "diff", width: 116, align: "right", render: (_, line) => diffCell(line) },
  ];
  const tableWidth = columns.reduce((sum, column) => sum + Number(column.width ?? 0), 0);

  const invoiceNo = invoice.misaInvoiceNo ?? invoice.invoiceNoInternal;
  const okText = amountChanged ? "Gửi duyệt" : isReplacement ? "Lập nháp thay thế" : "Lập HĐ điều chỉnh";
  const notice = amountChanged
    ? { type: "warning" as const, text: "Đổi tiền / lượng: gửi quản lý duyệt; duyệt xong hóa đơn nháp hiện ở tab Xuất nháp." }
    : isReplacement
      ? infoChanged
        ? { type: "info" as const, text: "Chỉ sửa thông tin: lập nháp thay thế ngay, không cần duyệt." }
        : { type: "info" as const, text: "Sửa người mua, tên hàng hoặc số lượng / đơn giá." }
      : { type: "info" as const, text: "Nhập số lượng hoặc đơn giá đúng. Chỉ sai thông tin thì lập HĐ thay thế." };

  return (
    <Modal
      open={open}
      centered={!mobile}
      width={mobile ? "calc(100vw - 16px)" : Math.max(tableWidth + 48, 760)}
      className="invoice-correction-modal"
      title={isReplacement ? "Lập hóa đơn thay thế" : "Lập hóa đơn điều chỉnh"}
      onCancel={onClose}
      maskClosable={false}
      destroyOnHidden
      styles={{ body: { maxHeight: mobile ? "calc(100dvh - 150px)" : "70vh", overflowY: "auto", overflowX: "hidden" } }}
      footer={
        <div className="invoice-correction-footer">
          {!near(totalDiff, 0) ? (
            <span className="invoice-correction-total">
              Tổng chênh: <b className={totalDiff < 0 ? "is-down" : "is-up"}>{signed(totalDiff)}</b>
            </span>
          ) : (
            <span />
          )}
          <span className="invoice-correction-buttons">
            <Button size="small" onClick={onClose}>Đóng</Button>
            <Button
              size="small"
              type="primary"
              loading={mutation.isPending}
              disabled={!reason.trim() || nothingChanged}
              onClick={() => void submit().catch(() => undefined)}
            >
              {okText}
            </Button>
          </span>
        </div>
      }
    >
      <div className="invoice-correction-meta">
        <span>
          {isReplacement ? "Thay thế cho" : "Điều chỉnh cho"} HĐ <b>{invoiceNo}</b>
          {invoice.misaSerial ? ` (${invoice.misaSerial})` : ""}
        </span>
        <span>{dayjs(invoice.invoiceDate).format("DD/MM/YYYY")}</span>
        <span>{invoice.customer?.code}</span>
        <span>{formatMoney(invoice.grandTotal)} đ</span>
      </div>

      <Form layout="vertical" size="small" className="invoice-correction-form" component="div">
        <div className="invoice-correction-grid">
          <Form.Item label="Lý do theo quy định CQT" required className="span-all" tooltip="Mã lý do gửi cơ quan thuế (Điều 10 Thông tư 91), như ô cùng tên trên meInvoice">
            <AdjustReplaceReasonSelect mode={mode} value={reasonCode} onChange={setReasonCode} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item label="Ghi chú lý do (in lên hóa đơn)" required className="span-all">
            <Input.TextArea
              autoSize={{ minRows: 1, maxRows: 3 }}
              placeholder="In lên hóa đơn, ví dụ: Sai đơn giá theo thỏa thuận"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Form.Item>
          <Form.Item label="Số biên bản thỏa thuận">
            <Input value={agreementNo} onChange={(event) => setAgreementNo(event.target.value)} />
          </Form.Item>
          <Form.Item label="Ngày biên bản">
            <DatePicker
              format="DD/MM/YYYY"
              placeholder="Chọn ngày"
              style={{ width: "100%" }}
              value={agreementDate}
              disabledDate={(date) => date.isAfter(dayjs(), "day")}
              onChange={(value) => setAgreementDate(value)}
            />
          </Form.Item>
        </div>

        {isReplacement && (
          <>
            <div className="invoice-correction-section">Người mua</div>
            <div className="invoice-correction-grid">
              <Form.Item label="Tên người mua" className="span-2">
                <Input value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} />
              </Form.Item>
              <Form.Item label="MST">
                <Input value={buyer.taxCode} onChange={(e) => setBuyer({ ...buyer, taxCode: e.target.value })} />
              </Form.Item>
              <Form.Item label="Địa chỉ" className="span-2 invoice-correction-address">
                <Input value={buyer.address} onChange={(e) => setBuyer({ ...buyer, address: e.target.value })} />
              </Form.Item>
              <Form.Item label="Email">
                <Input value={buyer.email} onChange={(e) => setBuyer({ ...buyer, email: e.target.value })} />
              </Form.Item>
            </div>
          </>
        )}
      </Form>

      <div className="invoice-correction-section">
        Hàng hóa
        {!amountsEditable ? <span className="invoice-correction-hint">HĐ theo phiếu rút lô: chỉ sửa được thông tin</span> : null}
      </div>
      {mobile ? (
        <div className="invoice-correction-cards">
          {basis.map((line) => (
            <div key={line.salesOrderLineId} className={`invoice-correction-card${lineChanged(line) ? " is-changed" : ""}`}>
              <div className="invoice-correction-card-head">
                <b>{line.productCode ?? line.description}</b>
                <span>
                  Trên HĐ: {formatQty(line.invoicedQty)} {line.uom} × {formatMoney(line.unitPrice)}
                </span>
              </div>
              {isReplacement ? <label className="invoice-correction-field">Tên hàng trên HĐ{descriptionInput(line)}</label> : null}
              <div className="invoice-correction-card-inputs">
                <label className="invoice-correction-field">SL đúng{qtyInput(line)}</label>
                <label className="invoice-correction-field">Giá đúng{priceInput(line)}</label>
              </div>
              <div className="invoice-correction-card-diff">Chênh trước thuế: {diffCell(line)}</div>
            </div>
          ))}
        </div>
      ) : (
        <Table<InvoiceCorrectionBasisLine>
          className="data-grid invoice-correction-table"
          rowKey="salesOrderLineId"
          size="small"
          pagination={false}
          columns={columns}
          dataSource={basis}
          rowClassName={(line) => (lineChanged(line) ? "invoice-correction-row-changed" : "")}
          scroll={{ x: tableWidth }}
        />
      )}

      <Alert className="invoice-correction-notice" type={notice.type} showIcon message={notice.text} />
    </Modal>
  );
}
