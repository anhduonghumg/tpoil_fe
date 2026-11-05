import React, { useEffect } from "react";
import { DatePicker, Form, Input, Modal, Typography } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { API_BASE } from "../../../config/env";

type Props = {
  open: boolean;
  /** Khách đang lọc trên màn hình, điền sẵn để in nhanh. */
  customerPartyId?: string;
  onClose: () => void;
};

type FormValues = {
  customerPartyId?: string;
  month: Dayjs;
  repAName?: string;
  repATitle?: string;
  repBName?: string;
  repBTitle?: string;
};

/** Đại diện bên A (công ty mình) ít thay đổi: nhớ lại cho lần in sau. */
const REP_A_KEY = "tpoil:consignment-statement:rep-a";

function loadRepA(): Pick<FormValues, "repAName" | "repATitle"> {
  try {
    return JSON.parse(window.localStorage.getItem(REP_A_KEY) || "{}");
  } catch {
    return {};
  }
}

/**
 * In "Bảng kê chi tiết giao nhận hàng kiêm đối chiếu hàng gửi" theo tháng cho một khách:
 * chọn khách, kỳ và người đại diện hai bên rồi mở bản PDF để in, ký.
 */
export function ConsignmentStatementModal({ open, customerPartyId, onClose }: Props) {
  const [form] = Form.useForm<FormValues>();

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({ customerPartyId, month: dayjs().subtract(dayjs().date() <= 5 ? 1 : 0, "month"), ...loadRepA() });
  }, [open, customerPartyId, form]);

  const submit = async () => {
    const values = await form.validateFields();
    try {
      window.localStorage.setItem(REP_A_KEY, JSON.stringify({ repAName: values.repAName ?? "", repATitle: values.repATitle ?? "" }));
    } catch {
      /* Không lưu được thì lần sau nhập lại, không ảnh hưởng việc in. */
    }
    const params = new URLSearchParams({ customerPartyId: values.customerPartyId!, month: values.month.format("YYYY-MM") });
    for (const key of ["repAName", "repATitle", "repBName", "repBTitle"] as const) {
      const value = values[key]?.trim();
      if (value) params.set(key, value);
    }
    window.open(`${API_BASE}/sales-customer-stock/statement.pdf?${params.toString()}`, "_blank");
    onClose();
  };

  return (
    <Modal
      open={open}
      title="In bảng kê giao nhận kiêm đối chiếu hàng gửi"
      width={520}
      onCancel={onClose}
      onOk={submit}
      okText="Mở bản in"
      cancelText="Hủy"
      okButtonProps={{ size: "small" }}
      cancelButtonProps={{ size: "small" }}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" size="small">
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 140px", gap: 8 }}>
          <Form.Item name="customerPartyId" label="Khách hàng" rules={[{ required: true, message: "Chọn khách hàng" }]}>
            <PartySelect partyRole="CUSTOMER" size="small" placeholder="Chọn khách hàng" />
          </Form.Item>
          <Form.Item name="month" label="Tháng" rules={[{ required: true, message: "Chọn tháng" }]}>
            <DatePicker picker="month" format="MM/YYYY" style={{ width: "100%" }} allowClear={false} />
          </Form.Item>
        </div>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Đại diện bên A (công ty) — được nhớ cho lần in sau
        </Typography.Text>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 4 }}>
          <Form.Item name="repAName" label="Họ tên">
            <Input placeholder="VD: Ông Đỗ Sỹ Sơn" />
          </Form.Item>
          <Form.Item name="repATitle" label="Chức vụ">
            <Input placeholder="VD: Trưởng phòng kinh doanh" />
          </Form.Item>
        </div>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Đại diện bên B (khách) — để trống sẽ in dòng chấm để khách tự điền
        </Typography.Text>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 4 }}>
          <Form.Item name="repBName" label="Họ tên" style={{ marginBottom: 0 }}>
            <Input />
          </Form.Item>
          <Form.Item name="repBTitle" label="Chức vụ" style={{ marginBottom: 0 }}>
            <Input />
          </Form.Item>
        </div>
      </Form>
    </Modal>
  );
}
