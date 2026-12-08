import React from "react";
import { Alert, Button, Checkbox, Drawer, Form, Input, Select, Space, Tag, Tooltip } from "antd";
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { notify } from "../../../shared/lib/notification";
import { useOrderTemplateMeta, useSaveOrderTemplate } from "../api";
import { fillPlaceholders, ORDER_PRINT_CSS, renderOrderContentHtml, SAMPLE_DOC, SAMPLE_VARS } from "../lib/renderOrderTemplate";
import { SCOPE_LABELS, type OrderTemplateColumn, type OrderTemplateScope, type PurchaseOrderTemplate, type PurchaseOrderTemplatePayload } from "../types";

type FormValues = {
  supplierPartyId?: string | null;
  name: string;
  scope: OrderTemplateScope;
  isDefault: boolean;
  active: boolean;
  title: string;
  basesText: string;
  intro: string;
  columns: OrderTemplateColumn[];
  clausesText: string;
  signLeft: string;
  signRight: string;
  note?: string | null;
};

const lines = (s?: string) => (s ?? "").split("\n").map((x) => x.trimEnd()).filter((x) => x.trim());

const EMPTY: FormValues = {
  name: "",
  scope: "ALL",
  isDefault: true,
  active: true,
  title: "ĐƠN ĐẶT HÀNG",
  basesText: [
    "Căn cứ Hợp đồng mua bán xăng dầu số {hop_dong} ngày {ngay_hop_dong} giữa hai bên.",
    "Đơn vị đặt hàng: Công ty TNHH vận tải và TMXD Thiên Phúc",
    "Địa chỉ: Số 09 – Triệu Quốc Đạt – Phường Hạc Thành – Tỉnh Thanh Hóa",
    "Điện thoại: 0373.752971 / Fax: 0373.722038.",
  ].join("\n"),
  intro: "1. Công ty TNHH VT&TMXD Thiên Phúc có nhu cầu đặt hàng với mặt hàng, số lượng như sau:",
  columns: [
    { key: "product", label: "Mặt hàng" },
    { key: "qty", label: "Số Lượng (Lít)" },
    { key: "unitPrice", label: "Giá thanh toán (đồng/lít)" },
    { key: "amount", label: "Thành tiền (VNĐ)" },
  ],
  clausesText: ["2. Địa điểm nhận hàng: {dia_diem_nhan}", "3. Thời gian nhận hàng: từ ngày {ngay_nhan};", "4. Phương thức thanh toán: chuyển khoản;"].join("\n"),
  signLeft: "XÁC NHẬN NHÀ CUNG CẤP",
  signRight: "CÔNG TY THIÊN PHÚC",
};

function toForm(t: PurchaseOrderTemplate | null): FormValues {
  if (!t) return EMPTY;
  return {
    supplierPartyId: t.supplierPartyId,
    name: t.name,
    scope: t.scope,
    isDefault: t.isDefault,
    active: t.active,
    title: t.title,
    basesText: t.bases.join("\n"),
    intro: t.intro ?? "",
    columns: t.columns,
    clausesText: t.clauses.join("\n"),
    signLeft: t.signLeft,
    signRight: t.signRight,
    note: t.note,
  };
}

function toPayload(v: FormValues): PurchaseOrderTemplatePayload {
  return {
    supplierPartyId: v.supplierPartyId ?? null,
    name: v.name ?? "",
    scope: v.scope ?? "ALL",
    isDefault: v.isDefault,
    active: v.active,
    title: v.title ?? "",
    bases: lines(v.basesText),
    intro: v.intro?.trim() || null,
    columns: (v.columns ?? []).filter((c) => c?.key).map((c) => ({ key: c.key, label: c.label ?? "" })),
    clauses: lines(v.clausesText),
    signLeft: v.signLeft ?? "",
    signRight: v.signRight ?? "",
    note: v.note ?? null,
  };
}

/**
 * Sửa mẫu đơn đặt hàng của một NCC; bên phải xem trước bản in với số liệu mẫu (chỗ điền chưa có số tô vàng).
 * `copyFrom`: tạo mẫu mới chép từ một mẫu có sẵn.
 */
export function OrderTemplateEditor({
  open,
  template,
  copyFrom,
  onClose,
}: {
  open: boolean;
  template: PurchaseOrderTemplate | null;
  copyFrom?: PurchaseOrderTemplate | null;
  onClose: () => void;
}) {
  const [form] = Form.useForm<FormValues>();
  const values = Form.useWatch([], form) as FormValues | undefined;
  const meta = useOrderTemplateMeta().data;
  const save = useSaveOrderTemplate();
  const [supplierName, setSupplierName] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const base = template ?? copyFrom ?? null;
    const v = toForm(base);
    form.setFieldsValue(copyFrom && !template ? { ...v, name: `${v.name} (bản sao)`, supplierPartyId: null, isDefault: true } : v);
    setSupplierName(template?.supplierParty?.name ?? null);
  }, [open, template, copyFrom, form]);

  const preview = React.useMemo(() => {
    // Form vừa mở có thể chưa nạp đủ ô: thiếu thì coi như trống.
    if (!values || values.title === undefined) return "";
    const p = toPayload(values);
    const vars = { ...SAMPLE_VARS, ncc: supplierName ?? "TÊN NHÀ CUNG CẤP" };
    const f = (s?: string | null) => fillPlaceholders(s ?? "", vars);
    const html = renderOrderContentHtml(
      { ...SAMPLE_DOC, supplierName: supplierName ?? "TÊN NHÀ CUNG CẤP" },
      {
        templateId: null,
        templateName: p.name,
        title: f(p.title),
        bases: p.bases.map(f),
        intro: p.intro ? f(p.intro) : null,
        columns: p.columns,
        clauses: p.clauses.map(f),
        signLeft: f(p.signLeft),
        signRight: f(p.signRight),
        laycan: SAMPLE_VARS.laycan,
      },
    );
    return `<!doctype html><html><head><meta charset="utf-8"><style>${ORDER_PRINT_CSS} body{padding:18px;font-size:13px} h1{font-size:22px}</style></head><body>${html}</body></html>`;
  }, [values, supplierName]);

  const columnOptions = (meta?.columns ?? []).map((c) => ({ value: c.key, label: c.label }));

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="min(1280px, 100vw)"
      title={template ? `Sửa mẫu đơn · ${template.name}` : "Thêm mẫu đơn đặt hàng"}
      destroyOnHidden
      extra={
        <Space>
          <Button onClick={onClose}>Đóng</Button>
          <Button
            type="primary"
            loading={save.isPending}
            onClick={() =>
              form.validateFields().then((v) => save.mutate({ id: template?.id, payload: toPayload(v) }, { onSuccess: onClose }))
            }
          >
            Lưu mẫu
          </Button>
        </Space>
      }
      styles={{ body: { padding: 0 } }}
    >
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", height: "100%" }}>
        <div style={{ overflow: "auto", padding: 14, borderRight: "1px solid #eef2f7" }}>
          {template?.note ? <Alert type="warning" showIcon style={{ marginBottom: 10 }} message={template.note} /> : null}
          <Form<FormValues> form={form} layout="vertical" size="small">
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10 }}>
              <Form.Item name="supplierPartyId" label="Nhà cung cấp" extra="Trống = mẫu chưa gắn NCC (không tự chọn khi lập đơn).">
                <PartySelect
                  partyRole="SUPPLIER"
                  placeholder="Chọn nhà cung cấp"
                  fallbackLabel={template?.supplierParty ? `${template.supplierParty.code} — ${template.supplierParty.name}` : null}
                  onChange={(value) => {
                    form.setFieldValue("supplierPartyId", value || null);
                    setSupplierName(null);
                  }}
                />
              </Form.Item>
              <Form.Item name="scope" label="Dùng cho">
                <Select options={(Object.keys(SCOPE_LABELS) as OrderTemplateScope[]).map((k) => ({ value: k, label: SCOPE_LABELS[k] }))} />
              </Form.Item>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10, alignItems: "end" }}>
              <Form.Item name="name" label="Tên mẫu" rules={[{ required: true, message: "Nhập tên mẫu" }]}>
                <Input placeholder="VD STS - TERM" />
              </Form.Item>
              <Space style={{ marginBottom: 12 }}>
                <Form.Item name="isDefault" valuePropName="checked" noStyle>
                  <Checkbox>Mặc định</Checkbox>
                </Form.Item>
                <Form.Item name="active" valuePropName="checked" noStyle>
                  <Checkbox>Đang dùng</Checkbox>
                </Form.Item>
              </Space>
            </div>
            <Form.Item name="title" label="Tiêu đề" rules={[{ required: true, message: "Nhập tiêu đề" }]}>
              <Input placeholder="ĐƠN ĐẶT HÀNG / ĐỀ NGHỊ MUA HÀNG…" />
            </Form.Item>
            <Form.Item name="basesText" label="Căn cứ & thông tin các bên" extra="Mỗi dòng một dòng in, giữa “Kính gửi” và câu mở đầu.">
              <Input.TextArea autoSize={{ minRows: 3, maxRows: 12 }} />
            </Form.Item>
            <Form.Item name="intro" label="Câu mở đầu (ngay trên bảng hàng)">
              <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} />
            </Form.Item>

            <div className="term-section-title" style={{ margin: "4px 0 6px", fontWeight: 600 }}>Cột bảng hàng (sau cột TT)</div>
            <Form.List name="columns">
              {(fields, { add, remove, move }) => (
                <>
                  {fields.map((field, i) => (
                    <div key={field.key} style={{ display: "grid", gridTemplateColumns: "170px minmax(0, 1fr) auto", gap: 6, marginBottom: 6 }}>
                      <Form.Item name={[field.name, "key"]} noStyle rules={[{ required: true }]}>
                        <Select options={columnOptions} />
                      </Form.Item>
                      <Form.Item name={[field.name, "label"]} noStyle>
                        <Input placeholder="Tên cột in ra" />
                      </Form.Item>
                      <Space.Compact>
                        <Button icon={<ArrowUpOutlined />} disabled={i === 0} onClick={() => move(i, i - 1)} />
                        <Button icon={<ArrowDownOutlined />} disabled={i === fields.length - 1} onClick={() => move(i, i + 1)} />
                        <Button danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                      </Space.Compact>
                    </div>
                  ))}
                  <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={() => add({ key: "note", label: "Ghi chú" })} style={{ marginBottom: 12 }}>
                    Thêm cột
                  </Button>
                </>
              )}
            </Form.List>

            <Form.Item name="clausesText" label="Điều khoản (sau dòng tổng cộng)" extra="Mỗi dòng một điều khoản, giữ số thứ tự như mẫu; dòng “7.1…” tự lùi vào.">
              <Input.TextArea autoSize={{ minRows: 4, maxRows: 16 }} />
            </Form.Item>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Form.Item name="signLeft" label="Ô ký bên trái (NCC)" rules={[{ required: true, message: "Nhập ô ký" }]}>
                <Input.TextArea autoSize={{ minRows: 2, maxRows: 3 }} />
              </Form.Item>
              <Form.Item name="signRight" label="Ô ký bên phải (Thiên Phúc)">
                <Input.TextArea autoSize={{ minRows: 2, maxRows: 3 }} />
              </Form.Item>
            </div>
            <div style={{ fontSize: 12, color: "#64748b", marginBottom: 6 }}>Chỗ điền tự động (bấm để chép, dán vào câu chữ):</div>
            <Space size={[4, 4]} wrap>
              {(meta?.placeholders ?? []).map((p) => (
                <Tooltip key={p.key} title={p.label}>
                  <Tag
                    style={{ cursor: "pointer" }}
                    onClick={() => {
                      void navigator.clipboard?.writeText(`{${p.key}}`);
                      notify.success(`Đã chép {${p.key}}`);
                    }}
                  >
                    {`{${p.key}}`}
                  </Tag>
                </Tooltip>
              ))}
            </Space>
          </Form>
        </div>
        <div style={{ background: "#f6f8fb", padding: 12, overflow: "hidden", display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 12, color: "#64748b", marginBottom: 6 }}>Xem trước (số liệu mẫu · chỗ điền chưa có số tô vàng)</div>
          <iframe title="Xem trước mẫu đơn" srcDoc={preview} style={{ flex: 1, width: "100%", border: "1px solid #e2e8f0", background: "#fff", borderRadius: 6 }} />
        </div>
      </div>
    </Drawer>
  );
}
