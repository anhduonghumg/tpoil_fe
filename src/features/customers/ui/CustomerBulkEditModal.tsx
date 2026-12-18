import React from "react";
import { Alert, Checkbox, Col, DatePicker, Divider, Form, Modal, Row, Select, Typography } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { merchantDirection, useMerchantTypes } from "../../merchant-types/api";
import { EmployeeSelect } from "../../../shared/ui/EmployeeSelect";
import { notify, notifyApiError } from "../../../shared/lib/notification";
import { useBulkUpdateCustomers } from "../hooks";
import { SERVICE_PARTNER_ROLE_OPTIONS } from "../partnerRoleOptions";
import type { CustomerBulkUpdatePayload, OperationalPartnerRole } from "../types";

type OwnerRole = "SALES" | "ACCOUNTING" | "DOCUMENT" | "LEGAL" | "MANAGER";
type OwnerField = "salesOwnerEmpId" | "accountingOwnerEmpId" | "documentOwnerEmpId" | "legalOwnerEmpId" | "managerOwnerEmpId";

/** Giống form sửa: Chứng từ và Người quản lý được bỏ trống, các vai trò còn lại phải có người. */
const OWNER_SLOTS: { role: OwnerRole; field: OwnerField; label: string; clearable: boolean }[] = [
  { role: "SALES", field: "salesOwnerEmpId", label: "Kinh doanh", clearable: false },
  { role: "ACCOUNTING", field: "accountingOwnerEmpId", label: "Kế toán", clearable: false },
  { role: "DOCUMENT", field: "documentOwnerEmpId", label: "Chứng từ", clearable: true },
  { role: "LEGAL", field: "legalOwnerEmpId", label: "Pháp chế", clearable: false },
  { role: "MANAGER", field: "managerOwnerEmpId", label: "Người quản lý", clearable: true },
];

type FormValues = {
  editMerchant?: boolean;
  merchantRole?: string | null;
  merchantEffectiveFrom?: Dayjs;
  addPartnerRoles?: OperationalPartnerRole[];
  removePartnerRoles?: OperationalPartnerRole[];
  editOwners?: Partial<Record<OwnerRole, boolean>>;
  owners?: Partial<Record<OwnerRole, string | null>>;
  ownerDates?: Partial<Record<OwnerRole, Dayjs>>;
};

const day = (value?: Dayjs) => (value ? value.format("YYYY-MM-DD") : undefined);

export default function CustomerBulkEditModal({ open, selected, partyKind, onClose, onDone }: {
  open: boolean;
  selected: { id: string; code: string }[];
  partyKind: "CUSTOMER" | "SUPPLIER";
  onClose: () => void;
  onDone: () => void;
}) {
  const [form] = Form.useForm<FormValues>();
  const merchantTypes = useMerchantTypes();
  const mutation = useBulkUpdateCustomers();
  const editMerchant = Form.useWatch("editMerchant", form);
  const editOwners = Form.useWatch("editOwners", form) ?? {};
  const addRoles = Form.useWatch("addPartnerRoles", form) ?? [];
  const removeRoles = Form.useWatch("removePartnerRoles", form) ?? [];
  const noun = partyKind === "SUPPLIER" ? "nhà cung cấp" : "khách hàng";
  const slots = OWNER_SLOTS.filter((slot) => !(partyKind === "SUPPLIER" && slot.role === "SALES"));

  const merchantOptions = (merchantTypes.data ?? []).filter((type) => type.isActive).map((type) => ({
    value: type.code,
    label: `${type.code} — ${type.name}`,
    title: merchantDirection(type),
  }));

  const submit = async (values: FormValues) => {
    const payload: CustomerBulkUpdatePayload = { ids: selected.map((item) => item.id) };
    if (values.editMerchant) {
      payload.merchantRole = values.merchantRole ?? null;
      payload.merchantEffectiveFrom = day(values.merchantEffectiveFrom);
    }
    if (values.addPartnerRoles?.length) payload.addPartnerRoles = values.addPartnerRoles;
    if (values.removePartnerRoles?.length) payload.removePartnerRoles = values.removePartnerRoles;
    const dates: NonNullable<CustomerBulkUpdatePayload["ownerEffectiveDates"]> = {};
    for (const slot of slots) {
      if (!values.editOwners?.[slot.role]) continue;
      const value = values.owners?.[slot.role] ?? null;
      if (slot.field === "documentOwnerEmpId" || slot.field === "managerOwnerEmpId") payload[slot.field] = value;
      else payload[slot.field] = value ?? undefined;
      const date = day(values.ownerDates?.[slot.role]);
      if (date) dates[slot.role] = date;
    }
    if (Object.keys(dates).length) payload.ownerEffectiveDates = dates;

    const changed = Object.keys(payload).some((key) => key !== "ids" && key !== "ownerEffectiveDates" && key !== "merchantEffectiveFrom");
    if (!changed) {
      notify.warning("Chưa chọn thông tin nào để cập nhật.");
      return;
    }
    try {
      const result = await mutation.mutateAsync(payload);
      notify.success(`Đã cập nhật ${result.updated} ${noun}.`);
      form.resetFields();
      onDone();
    } catch (error) {
      notifyApiError(error, "Không cập nhật được");
    }
  };

  const preview = selected.slice(0, 12).map((item) => item.code).join(", ") + (selected.length > 12 ? `… (+${selected.length - 12})` : "");

  return (
    <Modal
      open={open}
      title={`Sửa nhiều ${noun}`}
      width={760}
      okText={`Cập nhật ${selected.length} ${noun}`}
      cancelText="Hủy"
      okButtonProps={{ size: "small", loading: mutation.isPending }}
      cancelButtonProps={{ size: "small" }}
      onOk={() => form.submit()}
      onCancel={() => { form.resetFields(); onClose(); }}
      destroyOnClose
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 12 }}
        message={`Đang chọn ${selected.length} ${noun}: ${preview}`}
        description="Chỉ mục được tick “Sửa” mới bị thay đổi, các thông tin khác giữ nguyên. Lỗi ở một đối tác thì không đối tác nào bị đổi."
      />
      <Form form={form} layout="vertical" size="small" onFinish={submit}>
        <Divider style={{ borderColor: "#ddedbb", marginTop: 0 }} orientation="center">Phân loại thương nhân</Divider>
        <Row gutter={12} align="bottom">
          <Col xs={24} md={12}>
            <Form.Item name="editMerchant" valuePropName="checked" style={{ marginBottom: 4 }}><Checkbox>Sửa loại thương nhân xăng dầu</Checkbox></Form.Item>
            <Form.Item name="merchantRole">
              <Select size="small" aria-label="Loại thương nhân xăng dầu" allowClear disabled={!editMerchant} placeholder="Không phải thương nhân xăng dầu" options={merchantOptions}
                loading={merchantTypes.isLoading} showSearch optionFilterProp="label" popupMatchSelectWidth={false} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="merchantEffectiveFrom" label="Áp dụng từ ngày" tooltip="Kỳ phân loại cũ được đóng lại ngay trước ngày này. Chứng từ trước đó vẫn tra ra loại thương nhân cũ.">
              <DatePicker size="small" style={{ width: "100%" }} format="DD/MM/YYYY" placeholder="Mặc định: hôm nay" disabled={!editMerchant} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="addPartnerRoles" label="Thêm vai trò dịch vụ">
              <Select size="small" mode="multiple" allowClear placeholder="Không thêm" maxTagCount="responsive" optionFilterProp="label"
                options={SERVICE_PARTNER_ROLE_OPTIONS.map((item) => ({ ...item, disabled: removeRoles.includes(item.value) }))} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="removePartnerRoles" label="Bỏ vai trò dịch vụ">
              <Select size="small" mode="multiple" allowClear placeholder="Không bỏ" maxTagCount="responsive" optionFilterProp="label"
                options={SERVICE_PARTNER_ROLE_OPTIONS.map((item) => ({ ...item, disabled: addRoles.includes(item.value) }))} />
            </Form.Item>
          </Col>
        </Row>

        <Divider style={{ borderColor: "#ddedbb" }} orientation="center">Phụ trách & Quản lý</Divider>
        {slots.map((slot) => {
          const enabled = !!editOwners[slot.role];
          return (
            <Row gutter={12} key={slot.role} align="bottom">
              <Col xs={24} md={14}>
                <Form.Item name={["editOwners", slot.role]} valuePropName="checked" style={{ marginBottom: 4 }}><Checkbox>Sửa {slot.label.toLowerCase()}</Checkbox></Form.Item>
                <Form.Item
                  name={["owners", slot.role]}
                  rules={enabled && !slot.clearable ? [{ required: true, message: `Chọn ${slot.label.toLowerCase()}` }] : []}
                >
                  <EmployeeSelect aria-label={slot.label} departmentCode={slot.role === "ACCOUNTING" ? "TCKT" : undefined} allowClear={slot.clearable} disabled={!enabled}
                    placeholder={slot.clearable ? "Để trống = bỏ người phụ trách" : `Chọn ${slot.label.toLowerCase()}`} />
                </Form.Item>
              </Col>
              <Col xs={24} md={10}>
                <Form.Item name={["ownerDates", slot.role]} label="Áp dụng từ ngày" tooltip="Trước ngày này vẫn tính cho người phụ trách cũ.">
                  <DatePicker size="small" style={{ width: "100%" }} format="DD/MM/YYYY" placeholder="Mặc định: hôm nay" disabled={!enabled}
                    disabledDate={(value) => value.isAfter(dayjs(), "day")} />
                </Form.Item>
              </Col>
            </Row>
          );
        })}
        <Typography.Text type="secondary">Người phụ trách chỉ ghi lịch sử với đối tác thực sự đổi người; đối tác đã đúng người thì giữ nguyên.</Typography.Text>
      </Form>
    </Modal>
  );
}
