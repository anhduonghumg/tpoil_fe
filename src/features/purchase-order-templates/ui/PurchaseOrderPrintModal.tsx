import React from "react";
import { Alert, Button, Form, Input, Modal, Select, Space } from "antd";
import { apiCall } from "../../../shared/lib/api";
import type { ApiResponse } from "../../../shared/lib/types";
import { notifyApiError } from "../../../shared/lib/notification";
import type { OrderTemplateContent } from "../types";

type Preview = {
  templates: Array<{ id: string; name: string; scope: string; isDefault: boolean; sourceSheet: string | null }>;
  templateId: string;
  content: OrderTemplateContent | null;
};

type FormValues = { laycan?: string; title?: string; bases?: string; intro?: string; clauses?: string; signLeft?: string };

const splitLines = (s?: string) => (s ?? "").split("\n").map((x) => x.trimEnd()).filter((x) => x.trim());
const data = <T,>(r: { data?: ApiResponse<T> }) => (r.data!.data ?? r.data) as T;

/**
 * In đơn đặt hàng mua thương mại theo mẫu của NCC: chọn mẫu, điền sẵn câu chữ, người lập sửa riêng cho đơn này,
 * lưu rồi mở bản PDF. NCC chưa có mẫu thì in theo mẫu hệ thống.
 */
export function PurchaseOrderPrintModal({ open, orderId, onClose }: { open: boolean; orderId: string; onClose: () => void }) {
  const [form] = Form.useForm<FormValues>();
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [templateId, setTemplateId] = React.useState<string | undefined>();
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const watched = Form.useWatch([], form) as FormValues | undefined;

  const load = async (id?: string) => {
    setLoading(true);
    try {
      const p = await apiCall<ApiResponse<Preview>>("purchaseOrders.printPreview", {
        params: { id: orderId },
        data: { templateId: id, laycan: form.getFieldValue("laycan")?.trim() || undefined },
      }).then(data<Preview>);
      setPreview(p);
      setTemplateId(p.templateId);
      if (p.content) {
        form.setFieldsValue({
          laycan: p.content.laycan ?? form.getFieldValue("laycan"),
          title: p.content.title,
          bases: p.content.bases.join("\n"),
          intro: p.content.intro ?? "",
          clauses: p.content.clauses.join("\n"),
          signLeft: p.content.signLeft,
        });
      }
    } catch (error) {
      notifyApiError(error, "Không tải được mẫu đơn của NCC.");
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    if (!open) {
      setPreview(null);
      setTemplateId(undefined);
      form.resetFields();
      return;
    }
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, orderId]);

  const hasContent = !!preview?.content && templateId !== "SYSTEM";
  const holes = hasContent
    ? [...new Set([watched?.title, watched?.bases, watched?.intro, watched?.clauses, watched?.signLeft].join("\n").match(/\{[a-z0-9_]+\}/g) ?? [])].filter(
        (h) => !(h === "{laycan}" && watched?.laycan?.trim()),
      )
    : [];

  const submit = async () => {
    const v = form.getFieldsValue();
    setSaving(true);
    try {
      await apiCall("purchaseOrders.printContent", {
        params: { id: orderId },
        data: {
          templateId: templateId ?? "SYSTEM",
          laycan: v.laycan?.trim() || undefined,
          content: hasContent
            ? { title: v.title, bases: splitLines(v.bases), intro: v.intro?.trim() || null, clauses: splitLines(v.clauses), signLeft: v.signLeft }
            : undefined,
        },
      });
      window.open(`/api/purchase-orders/${orderId}/print`, "_blank");
      onClose();
    } catch (error) {
      notifyApiError(error, "Lưu bản in thất bại.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="In đơn đặt hàng"
      width={hasContent ? 820 : 520}
      onCancel={onClose}
      okText="Lưu & in"
      cancelText="Hủy"
      confirmLoading={saving || loading}
      onOk={() => void submit()}
      destroyOnHidden
    >
      <Form<FormValues> form={form} layout="vertical">
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 200px", gap: 10, alignItems: "end" }}>
          <Form.Item
            label="Mẫu đơn"
            style={{ marginBottom: 8 }}
            extra={preview && !preview.templates.length ? "NCC chưa có mẫu riêng — in theo mẫu hệ thống." : undefined}
          >
            <Space.Compact style={{ width: "100%" }}>
              <Select
                loading={loading}
                value={templateId}
                style={{ width: "100%" }}
                onChange={(v) => void load(v)}
                options={[
                  ...(preview?.templates ?? []).map((t) => ({ value: t.id, label: `${t.name}${t.isDefault ? " · mặc định" : ""}` })),
                  { value: "SYSTEM", label: "Mẫu hệ thống" },
                ]}
              />
              <Button onClick={() => window.open("/purchase-order-templates", "_blank")}>Quản lý mẫu</Button>
            </Space.Compact>
          </Form.Item>
          <Form.Item name="laycan" label="Laycan" style={{ marginBottom: 8 }}>
            <Input placeholder="Nếu mẫu có laycan" />
          </Form.Item>
        </div>
        {hasContent ? (
          <>
            {holes.length ? (
              <Alert type="warning" showIcon style={{ marginBottom: 8 }} message={`Còn chỗ chưa có số liệu: ${holes.join(", ")} — sửa trong câu chữ hoặc bổ sung ở đơn.`} />
            ) : null}
            <Form.Item name="title" label="Tiêu đề" style={{ marginBottom: 8 }}>
              <Input />
            </Form.Item>
            <Form.Item name="bases" label="Căn cứ & thông tin các bên" style={{ marginBottom: 8 }}>
              <Input.TextArea autoSize={{ minRows: 2, maxRows: 8 }} />
            </Form.Item>
            <Form.Item name="intro" label="Câu mở đầu" style={{ marginBottom: 8 }}>
              <Input.TextArea autoSize={{ minRows: 1, maxRows: 2 }} />
            </Form.Item>
            <Form.Item name="clauses" label="Điều khoản (mỗi dòng một điều)" style={{ marginBottom: 8 }} extra="Sửa ở đây chỉ áp cho đơn này; muốn đổi lâu dài thì sửa mẫu ở Quản lý mẫu.">
              <Input.TextArea autoSize={{ minRows: 4, maxRows: 12 }} />
            </Form.Item>
            <Form.Item name="signLeft" label="Ô ký nhà cung cấp" style={{ marginBottom: 0 }}>
              <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} />
            </Form.Item>
          </>
        ) : null}
      </Form>
    </Modal>
  );
}
