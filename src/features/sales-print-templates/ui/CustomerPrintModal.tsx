import React from "react";
import { Button, DatePicker, Form, Input, Modal, Select, Space, Typography } from "antd";
import { PrinterOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import { API_BASE } from "../../../config/env";
import { SalesPrintTemplatesApi, useSalesPrintMeta } from "../api";
import { isOrderPrintKind, ORDER_PRINT_KINDS, type SalesPrintKind } from "../types";
import { CustomerOrdersPrintModal } from "./CustomerOrdersPrintModal";
import { PrintTemplatePicker } from "./PrintTemplatePicker";
import { cleanParams, SignModeActions } from "../../signing/SignModeActions";
import { type SignableType, type SignNow, useEnqueueSigning } from "../../signing/salesSigningApi";

type Props = {
  open: boolean;
  kind: SalesPrintKind | null;
  customer: { id: string; code?: string | null; name: string };
  /** Điền sẵn khi mở từ màn khác: kỳ đang xem ở Công nợ, hóa đơn đang mở. Ngày dạng YYYY-MM-DD. */
  initial?: { dateFrom?: string; dateTo?: string; invoiceId?: string };
  /** Chế độ In (KS): tạo bản ký số (đưa vào màn Ký số) thay vì mở bản in. */
  sign?: boolean;
  onClose: () => void;
};

type FormValues = {
  templateId?: string;
  range?: [Dayjs, Dayjs];
  month?: Dayjs;
  documentDate?: Dayjs;
  invoiceId?: string;
  repAName?: string;
  repATitle?: string;
  repBName?: string;
  repBTitle?: string;
};

/** Mở PDF ở tab mới (GET): tham số trống thì bỏ. */
function openPdf(path: string, params: Record<string, string | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value?.trim()) query.set(key, value.trim());
  window.open(`${API_BASE}${path}?${query.toString()}`, "_blank");
}

/** In một loại chứng từ bán hàng cho khách: đơn đặt hàng và bảng kê đơn dùng hộp in theo danh sách đơn. */
export function CustomerPrintModal(props: Props) {
  const { open, kind, customer, onClose, sign } = props;
  if (open && kind === "ORDER_LIST") return <CustomerOrdersPrintModal mode="list" sign={sign} customer={customer} initialKinds={ORDER_PRINT_KINDS} onClose={onClose} />;
  if (open && isOrderPrintKind(kind)) return <CustomerOrdersPrintModal key={kind} sign={sign} customer={customer} initialKinds={[kind]} onClose={onClose} />;
  return <CustomerDocumentPrintModal {...props} />;
}

/** Bảng kê, biên bản: chọn mẫu (mẫu riêng của khách đứng đầu), kỳ hoặc hóa đơn, người đại diện rồi mở bản PDF. */
function CustomerDocumentPrintModal({ open, kind, customer, initial, onClose, sign }: Props) {
  const [form] = Form.useForm<FormValues>();
  const enqueue = useEnqueueSigning();
  const meta = useSalesPrintMeta().data;
  const kindMeta = meta?.kinds.find((k) => k.kind === kind);
  const hasRepresentative = Boolean(kindMeta?.sections.includes("representative"));

  const { dateFrom: initialFrom, dateTo: initialTo, invoiceId: initialInvoiceId } = initial ?? {};
  React.useEffect(() => {
    if (!open) return;
    form.resetFields();
    const today = dayjs();
    const lastMonth = today.date() <= 5 ? today.subtract(1, "month") : today;
    form.setFieldsValue({
      invoiceId: initialInvoiceId,
      range: initialFrom && initialTo ? [dayjs(initialFrom), dayjs(initialTo)] : [lastMonth.startOf("month"), lastMonth.endOf("month")],
      month: lastMonth,
      documentDate: today,
    });
  }, [open, kind, form, initialFrom, initialTo, initialInvoiceId]);

  const invoices = useQuery({
    queryKey: ["sales-print", "lot-invoices", customer.id],
    queryFn: () => SalesPrintTemplatesApi.lotInvoices(customer.id),
    enabled: open && kind === "LOT_DELIVERY_LIST",
  });

  const submit = async (signNow?: SignNow) => {
    if (!kind) return;
    const v = await form.validateFields();
    const common = { templateId: v.templateId, repAName: v.repAName, repATitle: v.repATitle, repBName: v.repBName, repBTitle: v.repBTitle };
    if (sign) {
      const params =
        kind === "CONSIGNMENT_STATEMENT"
          ? { customerPartyId: customer.id, month: v.month?.format("YYYY-MM"), ...common }
          : kind === "DEBT_RECONCILIATION"
            ? {
                customerPartyId: customer.id,
                dateFrom: v.range?.[0]?.format("YYYY-MM-DD"),
                dateTo: v.range?.[1]?.format("YYYY-MM-DD"),
                documentDate: (v.documentDate ?? dayjs()).format("YYYY-MM-DD"),
                ...common,
              }
            : { invoiceId: v.invoiceId, ...common };
      await enqueue.mutateAsync({ items: [{ type: kind as SignableType, params: cleanParams(params) }], signNow });
      onClose();
      return;
    }
    if (kind === "CONSIGNMENT_STATEMENT") {
      openPdf("/sales-customer-stock/statement.pdf", { customerPartyId: customer.id, month: v.month?.format("YYYY-MM"), ...common });
    } else if (kind === "DEBT_RECONCILIATION") {
      openPdf("/sales-print/debt-reconciliation.pdf", {
        customerPartyId: customer.id,
        dateFrom: v.range?.[0]?.format("YYYY-MM-DD"),
        dateTo: v.range?.[1]?.format("YYYY-MM-DD"),
        documentDate: v.documentDate?.format("YYYY-MM-DD"),
        ...common,
      });
    } else if (kind === "LOT_DELIVERY_LIST") {
      openPdf("/sales-print/lot-delivery.pdf", { invoiceId: v.invoiceId, ...common });
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      title={`In ${kindMeta?.label?.toLowerCase() ?? "chứng từ"}${sign ? " (KS)" : ""} · ${customer.code ?? customer.name}`}
      width={560}
      onCancel={onClose}
      destroyOnHidden
      footer={
        sign ? (
          <SignModeActions onCancel={onClose} loading={enqueue.isPending} onSubmit={(signNow) => void submit(signNow)} />
        ) : (
          <Space>
            <Button size="small" onClick={onClose}>Hủy</Button>
            <Button size="small" type="primary" icon={<PrinterOutlined />} onClick={() => void submit()}>Mở bản in</Button>
          </Space>
        )
      }
    >
      <Form form={form} layout="vertical" size="small">
        {kind && (
          <Form.Item name="templateId" label="Mẫu in" style={{ marginBottom: 8 }} rules={[{ required: true, message: "Chọn mẫu" }]}>
            <PrintTemplatePicker kind={kind} customer={customer} />
          </Form.Item>
        )}

        {kind === "CONSIGNMENT_STATEMENT" && (
          <Form.Item name="month" label="Tháng" rules={[{ required: true, message: "Chọn tháng" }]}>
            <DatePicker picker="month" format="MM/YYYY" style={{ width: 160 }} allowClear={false} />
          </Form.Item>
        )}

        {kind === "DEBT_RECONCILIATION" && (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 150px", gap: 8 }}>
            <Form.Item name="range" label="Kỳ đối chiếu" rules={[{ required: true, message: "Chọn kỳ" }]}>
              <DatePicker.RangePicker format="DD/MM/YYYY" style={{ width: "100%" }} allowClear={false} />
            </Form.Item>
            <Form.Item name="documentDate" label="Ngày lập biên bản">
              <DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} />
            </Form.Item>
          </div>
        )}

        {kind === "LOT_DELIVERY_LIST" && (
          <Form.Item name="invoiceId" label="Hóa đơn của đơn lô" rules={[{ required: true, message: "Chọn hóa đơn" }]}>
            <Select
              showSearch
              loading={invoices.isLoading}
              optionFilterProp="label"
              placeholder="Chọn hóa đơn"
              notFoundContent={invoices.isLoading ? undefined : "Khách chưa có hóa đơn đơn lô đã phát hành"}
              options={(invoices.data?.items ?? []).map((invoice) => ({
                value: invoice.id,
                label: `HĐ ${invoice.invoiceNo} · ${dayjs(invoice.invoiceDate).format("DD/MM/YYYY")} · ${invoice.orderNo ?? ""}${invoice.withdrawalNo ? ` · rút ${invoice.withdrawalNo}` : ""}`,
              }))}
            />
          </Form.Item>
        )}

        {hasRepresentative && (
          <>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Đại diện bên mình — để trống sẽ lấy theo người phụ trách của khách (cấu hình trong mẫu)
            </Typography.Text>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 4 }}>
              <Form.Item name="repAName" label="Họ tên">
                <Input placeholder="VD: Ông Nguyễn Văn A" />
              </Form.Item>
              <Form.Item name="repATitle" label="Chức vụ">
                <Input />
              </Form.Item>
            </div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Đại diện khách — để trống sẽ in dòng chấm để khách tự điền
            </Typography.Text>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 4 }}>
              <Form.Item name="repBName" label="Họ tên" style={{ marginBottom: 0 }}>
                <Input />
              </Form.Item>
              <Form.Item name="repBTitle" label="Chức vụ" style={{ marginBottom: 0 }}>
                <Input />
              </Form.Item>
            </div>
          </>
        )}
      </Form>
    </Modal>
  );
}
