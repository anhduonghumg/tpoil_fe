import React, { useState } from "react";
import { Alert, Button, Dropdown, Empty, Modal, Space, Spin, Tag, Tooltip, Typography } from "antd";
import type { MenuProps } from "antd";
import type { ColumnsType } from "antd/es/table";
import { ArrowLeftOutlined, CheckOutlined, EditOutlined, EllipsisOutlined, PaperClipOutlined } from "@ant-design/icons";
import { useNavigate, useParams } from "react-router-dom";
import dayjs from "dayjs";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { notify } from "../../../shared/lib/notification";
import { extractApiError } from "../../../shared/lib/httpError";
import "../../../shared/ui/page-shell.css";
import {
  useDeleteSupplierInvoice,
  useInvalidateSupplierInvoice,
  usePostSupplierInvoice,
  useSupplierInvoiceDetail,
  useUnpostSupplierInvoice,
} from "../hooks";
import type { SupplierInvoiceDetail } from "../types";
import { purchaseOrderPath } from "../orderPath";
import SupplierInvoiceEditor, { lineAmounts } from "../ui/SupplierInvoiceEditor";
import { formatMoney, formatQty } from "../../commercial-lots/ui/labels";
import "../../commercial-lots/commercial-lots.css";
import "../ui/supplier-invoice.css";

type Line = SupplierInvoiceDetail["lines"][number];

const STATUS: Record<string, { label: string; color: string }> = {
  DRAFT: { label: "Nháp", color: "gold" },
  POSTED: { label: "Đã ghi sổ", color: "green" },
  VOID: { label: "Đã hủy", color: "default" },
};
const PAYABLE_STATUS: Record<string, string> = {
  OPEN: "Chưa trả",
  PARTIAL: "Trả một phần",
  SETTLED: "Đã trả đủ",
  VOID: "Đã hủy",
};

const n = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const amountsOf = (line: Line) =>
  lineAmounts({ qty: n(line.qty), unitPrice: n(line.unitPrice), discount: n(line.discountAmount), taxRate: n(line.taxRate) });

export default function PurchaseInvoiceDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const detailQ = useSupplierInvoiceDetail(id);
  const postMut = usePostSupplierInvoice();
  const unpostMut = useUnpostSupplierInvoice();
  const deleteMut = useDeleteSupplierInvoice();
  const refresh = useInvalidateSupplierInvoice();
  const [editing, setEditing] = useState(false);
  const inv = detailQ.data;

  if (detailQ.isLoading) {
    return (
      <div style={{ padding: 48, textAlign: "center" }}>
        <Spin />
      </div>
    );
  }
  if (!inv) return <Empty description="Không tìm thấy hóa đơn" />;

  const orderPath = inv.purchaseOrderId ? purchaseOrderPath({ ...(inv.purchaseOrder as any), id: inv.purchaseOrderId }) : null;
  const back = () => (orderPath ? navigate(`${orderPath}?tab=invoices`) : navigate(-1));
  const fail = (error: unknown, fallback: string) => notify.error(extractApiError(error).message || fallback);
  const status = STATUS[inv.status] ?? { label: inv.status, color: "default" };
  const payable = inv.payableSettlement;
  const total = n(inv.totalAmount);
  const sums = inv.lines.reduce(
    (sum, line) => {
      const amount = amountsOf(line);
      return { qty: sum.qty + n(line.qty), gross: sum.gross + amount.gross, discount: sum.discount + amount.discount, tax: sum.tax + n(line.taxAmount ?? amount.tax) };
    },
    { qty: 0, gross: 0, discount: 0, tax: 0 },
  );
  const paid = payable ? n(payable.amountSettled) : 0;
  // Hóa đơn nhập trước khi có chiết khấu / VAT theo đơn: báo để sửa lại.
  const differsFromOrder = inv.lines.some((line) => {
    const order = line.purchaseOrderLine;
    if (!order) return false;
    return (
      Math.abs(n(line.unitPrice) - n(order.unitPrice)) > 1e-6 ||
      Math.abs(n(line.discountAmount) - n(order.discountAmount)) > 1e-3 ||
      Math.abs(n(line.taxRate) - n(order.taxRate)) > 1e-6
    );
  });
  const outstanding = payable ? n(payable.outstandingAmount ?? n(payable.amountTotal) - paid) : 0;

  const post = () =>
    Modal.confirm({
      title: `Ghi sổ hóa đơn ${inv.invoiceNo}?`,
      content: `Ghi nhận công nợ phải trả ${formatMoney(total)} đ; tiền đã chi trước theo đơn tự trừ vào hóa đơn.`,
      okText: "Ghi sổ",
      cancelText: "Đóng",
      onOk: async () => {
        try {
          await postMut.mutateAsync({ id: inv.id, payload: {} });
          await refresh();
          notify.success("Đã ghi sổ hóa đơn");
        } catch (error) {
          fail(error, "Không ghi sổ được hóa đơn");
        }
      },
    });

  const unpost = (thenEdit: boolean) =>
    Modal.confirm({
      title: thenEdit ? "Bỏ ghi sổ để sửa hóa đơn?" : `Bỏ ghi sổ hóa đơn ${inv.invoiceNo}?`,
      content: "Công nợ của hóa đơn được đảo về 0, tiền đã chi theo đơn quay về chờ hóa đơn. Hóa đơn về nháp, sửa xong ghi sổ lại.",
      okText: "Bỏ ghi sổ",
      cancelText: "Đóng",
      onOk: async () => {
        try {
          await unpostMut.mutateAsync(inv.id);
          notify.success("Đã bỏ ghi sổ, hóa đơn về nháp");
          if (thenEdit) setEditing(true);
        } catch (error) {
          fail(error, "Không bỏ ghi sổ được hóa đơn");
        }
      },
    });

  const remove = () =>
    Modal.confirm({
      title: `Xóa hóa đơn ${inv.invoiceNo}?`,
      content: "Số lượng của hóa đơn trả lại đơn mua. File hóa đơn vẫn giữ trong hồ sơ đơn.",
      okText: "Xóa",
      okButtonProps: { danger: true },
      cancelText: "Đóng",
      onOk: async () => {
        try {
          await deleteMut.mutateAsync(inv.id);
          notify.success("Đã xóa hóa đơn");
          back();
        } catch (error) {
          fail(error, "Không xóa được hóa đơn");
        }
      },
    });

  const edit = () => (inv.status === "POSTED" ? unpost(true) : setEditing(true));
  const menuItems: MenuProps["items"] = [
    ...(inv.sourceFileUrl ? [{ key: "file", label: "Mở file hóa đơn", icon: <PaperClipOutlined /> }] : []),
    ...(orderPath ? [{ key: "order", label: "Mở đơn mua / hồ sơ" }] : []),
    ...(inv.status === "POSTED" ? [{ type: "divider" as const }, { key: "unpost", label: "Bỏ ghi sổ" }] : []),
    ...(inv.status === "DRAFT" ? [{ type: "divider" as const }, { key: "delete", label: "Xóa hóa đơn", danger: true }] : []),
  ];
  const onMenu: MenuProps["onClick"] = ({ key }) => {
    if (key === "file" && inv.sourceFileUrl) window.open(inv.sourceFileUrl, "_blank");
    if (key === "order") back();
    if (key === "unpost") unpost(false);
    if (key === "delete") remove();
  };

  const columns: ColumnsType<Line> = [
    {
      title: "Mặt hàng",
      key: "product",
      width: 110,
      render: (_, line) => (
        <Tooltip title={line.product?.name}>
          <span className="data-grid-clip data-grid-strong">{line.product?.code ?? "-"}</span>
        </Tooltip>
      ),
    },
    {
      title: "Kho / khu vực",
      key: "place",
      width: 110,
      render: (_, line) => {
        const place = line.supplierLocation ?? line.supplierLocationArea;
        return (
          <Tooltip title={place?.name}>
            <span className="data-grid-clip">{place?.code ?? place?.name ?? "-"}</span>
          </Tooltip>
        );
      },
    },
    { title: "Số lượng", key: "qty", width: 110, align: "right", render: (_, line) => <span className="data-grid-num">{formatQty(line.qty)}</span> },
    { title: "Đơn giá", key: "price", width: 110, align: "right", render: (_, line) => <span className="data-grid-num">{formatMoney(line.unitPrice)}</span> },
    {
      title: "CK/đv",
      key: "discount",
      width: 96,
      align: "right",
      render: (_, line) => (
        <div className="data-grid-stack">
          <span className="data-grid-num">{n(line.discountAmount) ? formatMoney(line.discountAmount) : "-"}</span>
          {line.purchaseOrderLine && Math.abs(n(line.discountAmount) - n(line.purchaseOrderLine.discountAmount)) > 1e-3 ? (
            <span className="data-grid-sub">đơn {formatMoney(line.purchaseOrderLine.discountAmount)}</span>
          ) : null}
        </div>
      ),
    },
    {
      title: "Thành tiền",
      key: "net",
      width: 140,
      align: "right",
      render: (_, line) => {
        const amount = amountsOf(line);
        return (
          <div className="data-grid-stack">
            <span className="data-grid-num">{formatMoney(line.netAmount ?? amount.net)}</span>
            {amount.discount ? <span className="data-grid-sub">trước CK {formatMoney(amount.gross)}</span> : null}
          </div>
        );
      },
    },
    { title: "VAT", key: "taxRate", width: 64, align: "right", render: (_, line) => `${n(line.taxRate)}%` },
    { title: "Tiền thuế", key: "tax", width: 120, align: "right", render: (_, line) => <span className="data-grid-num">{formatMoney(line.taxAmount ?? amountsOf(line).tax)}</span> },
    {
      title: "Tổng",
      key: "total",
      width: 140,
      align: "right",
      render: (_, line) => <span className="data-grid-num data-grid-strong">{formatMoney(n(line.netAmount ?? amountsOf(line).net) + n(line.taxAmount ?? amountsOf(line).tax))}</span>,
    },
  ];

  return (
    <div className="page-shell lot-detail">
      <div className="lot-detail-header">
        <div className="lot-detail-identity">
          <Button size="small" icon={<ArrowLeftOutlined />} title="Quay lại" onClick={back} />
          <Typography.Title level={4} className="lot-detail-title">
            HĐ {inv.invoiceNo}
          </Typography.Title>
          <Tag color={status.color}>{status.label}</Tag>
          <span className="lot-detail-meta">
            <Tooltip title={inv.supplier?.name}>
              <strong>{inv.supplier?.code ?? inv.supplier?.name}</strong>
            </Tooltip>
            {inv.invoiceSymbol ? <span>Ký hiệu {inv.invoiceSymbol}</span> : null}
            <span>Ngày {dayjs(inv.invoiceDate).format("DD/MM/YYYY")}</span>
            {inv.purchaseOrder?.orderNo && orderPath ? (
              <a onClick={back}>Đơn {inv.purchaseOrder.orderNo}</a>
            ) : null}
            {inv.sourceFileUrl ? (
              <a href={inv.sourceFileUrl} target="_blank" rel="noreferrer" title={inv.sourceFileName ?? undefined}>
                <PaperClipOutlined /> {inv.sourceFileName || "File hóa đơn"}
              </a>
            ) : (
              <span className="data-grid-sub">Chưa có file</span>
            )}
          </span>
        </div>
        <Space size={6}>
          {inv.status === "DRAFT" ? (
            <Button size="small" type="primary" icon={<CheckOutlined />} loading={postMut.isPending} onClick={post}>
              Ghi sổ
            </Button>
          ) : null}
          {inv.status !== "VOID" ? (
            <Button size="small" icon={<EditOutlined />} loading={unpostMut.isPending} onClick={edit}>
              Sửa
            </Button>
          ) : null}
          <Dropdown menu={{ items: menuItems, onClick: onMenu }} trigger={["click"]} placement="bottomRight">
            <Button size="small" icon={<EllipsisOutlined />} aria-label="Thao tác khác" />
          </Dropdown>
        </Space>
      </div>

      <section className="lot-detail-block">
        <header>
          <span>Tiền</span>
          <span className="data-grid-sub">
            {inv.status === "POSTED" && inv.postedAt
              ? `Ghi sổ ${dayjs(inv.postedAt).format("DD/MM/YYYY HH:mm")}`
              : inv.status === "DRAFT"
                ? "Chưa ghi sổ: chưa tính công nợ"
                : ""}
          </span>
        </header>
        <div className="invoice-detail-block-grid">
          <Figure label="Tiền hàng" value={formatMoney(sums.gross)} sub={`SL ${formatQty(sums.qty)}`} />
          <Figure label="Chiết khấu" value={formatMoney(sums.discount)} />
          <Figure label="Thuế GTGT" value={formatMoney(sums.tax)} />
          <Figure label="Tổng thanh toán" value={formatMoney(total)} strong />
          <Figure label="Đã trả" value={payable ? formatMoney(paid) : "—"} sub={payable ? PAYABLE_STATUS[payable.status] ?? payable.status : undefined} />
          <Figure label="Còn nợ" value={payable ? formatMoney(outstanding) : "—"} danger={outstanding > 0} />
        </div>
      </section>

      {differsFromOrder && inv.status !== "VOID" ? (
        <Alert
          type="warning"
          showIcon
          message={
            <span>
              Đơn giá / chiết khấu / VAT trên hóa đơn khác đơn mua.{" "}
              <a onClick={edit}>Sửa hóa đơn</a> và bấm "lấy tất cả theo đơn" nếu hóa đơn NCC đúng như đơn.
            </span>
          }
        />
      ) : null}

      {inv.note || inv.paymentRequests?.length ? (
        <div className="invoice-detail-links">
          {inv.note ? <span className="invoice-detail-note">Ghi chú: {inv.note}</span> : null}
          {inv.paymentRequests?.map((request) => (
            <span key={request.id} className="data-grid-sub">
              Đề nghị TT {request.requestNo}
            </span>
          ))}
        </div>
      ) : null}

      <CommonTable<Line> tableKey="purchases:invoice-detail:lines:v2" rowKey="id" size="small" pagination={false} columns={columns} dataSource={inv.lines} />

      <SupplierInvoiceEditor
        open={editing}
        poId={inv.purchaseOrderId}
        invoiceId={inv.id}
        onClose={() => setEditing(false)}
        onSaved={() => detailQ.refetch()}
      />
    </div>
  );
}

function Figure({ label, value, sub, strong, danger }: { label: string; value: React.ReactNode; sub?: string; strong?: boolean; danger?: boolean }) {
  return (
    <div className="lot-figure">
      <span className="lot-figure-label">{label}</span>
      <span className={`lot-figure-value${strong ? " lot-figure-strong" : ""}${danger ? " lot-money-due" : ""}`}>{value}</span>
      {sub ? <span className="lot-figure-sub">{sub}</span> : null}
    </div>
  );
}
