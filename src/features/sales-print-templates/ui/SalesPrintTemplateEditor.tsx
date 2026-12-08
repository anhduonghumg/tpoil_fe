import React from "react";
import { Alert, Button, Checkbox, Drawer, Form, Input, Select, Space, Tag, Tooltip } from "antd";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { notify } from "../../../shared/lib/notification";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { SalesPrintTemplatesApi, useSalesPrintMeta, useSaveSalesPrintTemplate } from "../api";
import type { RepresentativeSource, SalesPrintContent, SalesPrintKind, SalesPrintTemplate, SalesPrintTemplatePayload } from "../types";
import "../sales-print-templates.css";

type FormValues = {
  kind: SalesPrintKind;
  customerPartyId?: string | null;
  name: string;
  isDefault: boolean;
  active: boolean;
  title: string;
  subtitle?: string;
  basesText?: string;
  introText?: string;
  clausesText?: string;
  signLeft: string;
  signRight: string;
  companySignSide: "LEFT" | "RIGHT";
  representativeSource: RepresentativeSource;
  note?: string | null;
};

/** Giữ khoảng trắng đầu dòng: 3 dấu cách đầu dòng = cột trái để trống (ô đánh dấu xếp thẳng hàng). */
const lines = (s?: string) => (s ?? "").split("\n").map((x) => x.trimEnd()).filter((x) => x.trim());

function toForm(kind: SalesPrintKind, content: SalesPrintContent, extra: Partial<FormValues> = {}): FormValues {
  return {
    kind,
    name: "",
    isDefault: true,
    active: true,
    title: content.title,
    subtitle: content.subtitle ?? "",
    basesText: content.bases.join("\n"),
    introText: content.intro.join("\n"),
    clausesText: content.clauses.join("\n"),
    signLeft: content.signLeft,
    signRight: content.signRight,
    companySignSide: content.companySignSide ?? "LEFT",
    representativeSource: content.representativeSource,
    ...extra,
  };
}

function toContent(v: FormValues): SalesPrintContent {
  return {
    title: v.title ?? "",
    subtitle: v.subtitle?.trim() || null,
    bases: lines(v.basesText),
    intro: lines(v.introText),
    clauses: lines(v.clausesText),
    signLeft: v.signLeft ?? "",
    signRight: v.signRight ?? "",
    companySignSide: v.companySignSide ?? "LEFT",
    representativeSource: v.representativeSource ?? "NONE",
  };
}

function toPayload(v: FormValues): SalesPrintTemplatePayload {
  return {
    ...toContent(v),
    kind: v.kind,
    customerPartyId: v.customerPartyId ?? null,
    name: v.name?.trim() ?? "",
    isDefault: Boolean(v.isDefault),
    active: v.active !== false,
    note: v.note?.trim() || null,
  };
}

/**
 * Sửa câu chữ một mẫu in bán hàng; bên phải xem trước bản in với số liệu mẫu, dựng ở máy chủ nên giống hệt bản in thật.
 * `kind` + `copyFrom`: tạo mẫu mới, chép câu chữ từ mẫu có sẵn (hoặc mẫu hệ thống).
 */
export function SalesPrintTemplateEditor({
  open,
  template,
  kind,
  copyFrom,
  customer,
  onClose,
}: {
  open: boolean;
  template: SalesPrintTemplate | null;
  kind: SalesPrintKind;
  copyFrom?: (SalesPrintContent & { name?: string }) | null;
  /** Tạo mẫu riêng cho khách này (mở từ màn khách hàng). */
  customer?: { id: string; code?: string | null; name: string } | null;
  onClose: () => void;
}) {
  const [form] = Form.useForm<FormValues>();
  const values = Form.useWatch([], form) as FormValues | undefined;
  const meta = useSalesPrintMeta().data;
  const save = useSaveSalesPrintTemplate();
  const { can } = useCan();
  const canEdit = can(PERMS.SALES_UPDATE);
  const currentKind = values?.kind ?? template?.kind ?? kind;
  const kindMeta = meta?.kinds.find((k) => k.kind === currentKind);
  const sections = new Set(kindMeta?.sections ?? []);
  const [preview, setPreview] = React.useState("");
  const [previewError, setPreviewError] = React.useState("");

  // Chỉ nạp một lần mỗi lần mở: dữ liệu nền tải lại không được xóa câu chữ đang sửa dở.
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (!open) {
      loaded.current = false;
      return;
    }
    if (!meta || loaded.current) return;
    loaded.current = true;
    if (template) {
      form.setFieldsValue(
        toForm(template.kind, template, {
          name: template.name,
          customerPartyId: template.customerPartyId,
          isDefault: template.isDefault,
          active: template.active,
          note: template.note,
        }),
      );
      return;
    }
    const defaults = meta.kinds.find((k) => k.kind === kind)?.defaults;
    if (!defaults) return;
    form.setFieldsValue(
      toForm(kind, copyFrom ?? defaults, {
        name: customer ? `Mẫu riêng ${customer.code ?? customer.name}` : copyFrom?.name ? `${copyFrom.name} (bản sao)` : "Mẫu chung",
        customerPartyId: customer?.id ?? null,
        // Bản sao chưa gắn khách không tự giành chỗ mẫu chung đang dùng.
        isDefault: Boolean(customer) || !copyFrom,
      }),
    );
  }, [open, meta, template, kind, copyFrom, customer, form]);

  // Xem trước sau khi ngừng gõ một chút, tránh gọi máy chủ mỗi phím.
  React.useEffect(() => {
    if (!open || !values?.kind || values.title === undefined) return;
    const content = toContent(values);
    let stale = false;
    const timer = setTimeout(() => {
      SalesPrintTemplatesApi.preview({ ...content, kind: values.kind })
        .then((r) => {
          if (stale) return;
          setPreview(r.html);
          setPreviewError("");
        })
        .catch(() => {
          if (!stale) setPreviewError("Chưa xem trước được, kiểm tra lại câu chữ.");
        });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, values]);

  const loadSystemContent = (nextKind: SalesPrintKind) => {
    const defaults = meta?.kinds.find((k) => k.kind === nextKind)?.defaults;
    if (!defaults) return;
    const keep = form.getFieldsValue(["kind", "name", "customerPartyId", "isDefault", "active", "note"]);
    form.setFieldsValue(toForm(nextKind, defaults, { ...keep, kind: nextKind }));
  };

  const fallbackCustomer = template?.customerParty ?? (customer ? { code: customer.code ?? "", name: customer.name } : null);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="min(1280px, 100vw)"
      title={template ? `${canEdit ? "Sửa" : "Xem"} mẫu in · ${template.name}` : `Thêm mẫu in · ${kindMeta?.label ?? ""}`}
      destroyOnHidden
      extra={
        <Space>
          {canEdit && <Button size="small" onClick={() => loadSystemContent(currentKind)}>Về câu chữ hệ thống</Button>}
          <Button size="small" onClick={onClose}>Đóng</Button>
          {canEdit && <Button
            size="small"
            type="primary"
            loading={save.isPending}
            onClick={() => form.validateFields().then((v) => save.mutate({ id: template?.id, payload: toPayload(v) }, { onSuccess: onClose }))}
          >
            Lưu mẫu
          </Button>}
        </Space>
      }
      styles={{ body: { padding: 0 } }}
    >
      <div className="sales-print-editor">
        <div className="sales-print-editor-form">
          {kindMeta ? <Alert type="info" showIcon style={{ marginBottom: 10 }} message={kindMeta.description} /> : null}
          <Form<FormValues> form={form} layout="vertical" size="small" disabled={!canEdit}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Form.Item name="kind" label="Loại chứng từ" rules={[{ required: true }]}>
                <Select disabled={!canEdit || Boolean(template) || Boolean(customer)} onChange={loadSystemContent} options={(meta?.kinds ?? []).map((k) => ({ value: k.kind, label: k.label }))} />
              </Form.Item>
              <Form.Item name="customerPartyId" label="Khách hàng" extra="Trống = mẫu chung cho mọi khách.">
                <PartySelect
                  partyRole="CUSTOMER"
                  size="small"
                  placeholder="Mẫu chung"
                  fallbackLabel={fallbackCustomer ? `${fallbackCustomer.code} — ${fallbackCustomer.name}` : null}
                  onChange={(value) => form.setFieldsValue({ customerPartyId: value || null, ...(value && !template ? { isDefault: true } : {}) })}
                />
              </Form.Item>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10, alignItems: "end" }}>
              <Form.Item name="name" label="Tên mẫu" rules={[{ required: true, message: "Nhập tên mẫu" }]}>
                <Input placeholder="VD Mẫu chung, Mẫu riêng Anh Long" />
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
            <Form.Item name="title" label="Tiêu đề" rules={[{ required: true, message: "Nhập tiêu đề" }]} extra="Xuống dòng để in tiêu đề hai dòng.">
              <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} />
            </Form.Item>
            {sections.has("subtitle") && (
              <Form.Item name="subtitle" label="Dòng dưới tiêu đề">
                <Input />
              </Form.Item>
            )}
            {sections.has("bases") && (
              <Form.Item name="basesText" label="Căn cứ / câu mở đầu" extra="Mỗi dòng một dòng in, đứng trước thông tin các bên (đơn hàng: trước bảng hàng).">
                <Input.TextArea autoSize={{ minRows: 2, maxRows: 10 }} />
              </Form.Item>
            )}
            {sections.has("intro") && (
              <Form.Item name="introText" label="Câu dẫn trước bảng" extra="Đứng sau thông tin các bên, ngay trên bảng số liệu.">
                <Input.TextArea autoSize={{ minRows: 1, maxRows: 6 }} />
              </Form.Item>
            )}
            {sections.has("clauses") && (
              <Form.Item
                name="clausesText"
                label="Điều khoản / câu kết (sau bảng)"
                extra="**chữ** in đậm · [ ] ô đánh dấu · 3 dấu cách giữa dòng chia hai cột; dòng bắt đầu bằng 3 dấu cách thì cột trái để trống."
              >
                <Input.TextArea autoSize={{ minRows: 4, maxRows: 18 }} />
              </Form.Item>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Form.Item name="signLeft" label="Ô ký bên trái" rules={[{ required: true, message: "Nhập ô ký" }]}>
                <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} />
              </Form.Item>
              <Form.Item name="signRight" label="Ô ký bên phải" rules={[{ required: true, message: "Nhập ô ký" }]}>
                <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} />
              </Form.Item>
            </div>
            <Form.Item
              name="companySignSide"
              label="Chữ ký số của công ty ở"
              extra="Bản In (KS): công ty ký vào cột này, cột còn lại để sẵn ô ký trống cho khách."
            >
              <Select
                options={[
                  { value: "LEFT", label: "Cột trái" },
                  { value: "RIGHT", label: "Cột phải" },
                ]}
              />
            </Form.Item>
            {sections.has("representative") && (
              <Form.Item name="representativeSource" label="Người đại diện bên mình" extra="Lấy theo người phụ trách được gán cho khách (họ tên, chức danh trong hồ sơ nhân sự).">
                <Select options={meta?.representativeSources ?? []} />
              </Form.Item>
            )}
            <Form.Item name="note" label="Ghi chú">
              <Input />
            </Form.Item>
            <div style={{ fontSize: 12, color: "#64748b", marginBottom: 6 }}>Chỗ điền tự động (bấm để chép, dán vào câu chữ):</div>
            <Space size={[4, 4]} wrap>
              {(kindMeta?.placeholders ?? []).map((p) => (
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
        <div className="sales-print-editor-preview">
          <div style={{ fontSize: 12, color: "#64748b", marginBottom: 6 }}>Xem trước với số liệu mẫu</div>
          {previewError ? <Alert type="warning" showIcon message={previewError} style={{ marginBottom: 6 }} /> : null}
          <iframe title="Xem trước mẫu in" srcDoc={preview} />
        </div>
      </div>
    </Drawer>
  );
}
