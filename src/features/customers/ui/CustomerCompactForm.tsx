import React from "react";
import {
  Alert,
  Button,
  Col,
  ConfigProvider,
  DatePicker,
  Divider,
  Form,
  Input,
  Row,
  Select,
  Space,
  Tag,
  Tooltip,
} from "antd";
import {
  HistoryOutlined,
  InfoCircleOutlined,
  ThunderboltOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import type { FormInstance } from "antd";
import dayjs from "dayjs";
import type {
  MerchantRole,
  MerchantRolePeriod,
  PartnerRole,
  PartyType,
} from "../types";
import { merchantDirection, useMerchantTypes } from "../../merchant-types/api";
import { OwnerHistoryModal, type OwnerRole } from "./OwnerHistory";
import { notify, notifyApiError } from "../../../shared/lib/notification";
import { normalizeCode } from "../../../shared/lib/helper";
import { useGenerateCustomerCode } from "../hooks";
import TextArea from "antd/es/input/TextArea";
import { EmployeeSelect } from "../../../shared/ui/EmployeeSelect";
import CustomerGroupSelect from "./CustomerGroupSelect";


/**
 * Khách hàng / Nhà cung cấp không nằm trong danh sách này: hai vai trò đó được suy ra từ
 * loại thương nhân (TNPP mua và bán, TNDM chỉ bán cho ta, TNDL chỉ mua của ta). Chỉ đối
 * tác dịch vụ — không mua bán xăng dầu — mới cần tick tay, nên chúng chỉ hiện khi bỏ
 * trống ô loại thương nhân.
 */
const SERVICE_PARTNER_ROLE_OPTIONS = [
  { label: "Chủ tàu", value: "SHIP_OWNER" },
  { label: "Đơn vị vận tải biển", value: "SEA_CARRIER" },
  { label: "Vận tải đường bộ", value: "ROAD_CARRIER" },
  { label: "Bảo hiểm", value: "INSURER" },
  { label: "Giám định", value: "SURVEYOR" },
  { label: "Đại lý tàu", value: "SHIPPING_AGENT" },
  { label: "Cho thuê kho / bồn", value: "STORAGE_LESSOR" },
  { label: "Đối tác khác", value: "OTHER" },
] as const;

const TRADE_PARTNER_ROLE_OPTIONS = [
  { label: "Khách hàng", value: "CUSTOMER" },
  { label: "Nhà cung cấp", value: "SUPPLIER" },
  { label: "Nội bộ", value: "INTERNAL" },
] as const;

const VIETQR_TAX_ENDPOINT = "https://api.vietqr.io/v2/business/{taxCode}";

async function vietqrFetchByTax(taxCode: string) {
  const url = VIETQR_TAX_ENDPOINT.replace(
    "{taxCode}",
    encodeURIComponent(taxCode)
  );
  if (!url) throw new Error("Chưa cấu hình VietQR endpoint trên FE");
  const res = await fetch(url);
  if (!res.ok) throw new Error("VietQR trả về lỗi");
  return res.json() as Promise<{
    data?: { name?: string; address?: string };
    code: string;
    desc?: string;
  }>;
}

const fmtDate = (d?: string | null) => (d ? dayjs(d).format("DD/MM/YYYY") : "");

interface CustomerCompactFormProps {
  form: FormInstance;
  onFinish?: (values: any) => void;
  partyTypeDefault?: PartyType;
  partnerRoleDefault?: PartnerRole;
  /** Các kỳ phân loại thương nhân đã có; chỉ hiện khi sửa hồ sơ. */
  merchantHistory?: MerchantRolePeriod[];
  /** Khi sửa: người phụ trách đang lưu — đổi khác thì hỏi ngày áp dụng và hiện lịch sử. */
  ownerBaseline?: Partial<Record<OwnerField, string | null>>;
  customerId?: string;
}

type OwnerField = "salesOwnerEmpId" | "accountingOwnerEmpId" | "documentOwnerEmpId" | "legalOwnerEmpId" | "managerOwnerEmpId";
/** 5 người phụ trách: mỗi người đổi một ngày riêng, có lịch sử riêng. Kinh doanh không áp dụng cho NCC. */
const OWNER_SLOTS: { role: OwnerRole; field: OwnerField; label: string; placeholder: string }[] = [
  { role: "SALES", field: "salesOwnerEmpId", label: "Kinh doanh", placeholder: "Chọn nhân viên kinh doanh" },
  { role: "ACCOUNTING", field: "accountingOwnerEmpId", label: "Kế toán", placeholder: "Chọn nhân viên kế toán" },
  { role: "DOCUMENT", field: "documentOwnerEmpId", label: "Chứng từ", placeholder: "Chọn nhân viên chứng từ" },
  { role: "LEGAL", field: "legalOwnerEmpId", label: "Pháp chế", placeholder: "Chọn nhân viên pháp lý" },
  { role: "MANAGER", field: "managerOwnerEmpId", label: "Người quản lý", placeholder: "Chọn người quản lý" },
];

export default function CustomerCompactForm({
  form,
  onFinish,
  partyTypeDefault = "CUSTOMER",
  partnerRoleDefault,
  merchantHistory,
  ownerBaseline,
  customerId,
}: CustomerCompactFormProps) {
  const watchedOwners = Form.useWatch([], form) as Partial<Record<OwnerField, string | null>> | undefined;
  const [historyRole, setHistoryRole] = React.useState<OwnerRole | null>(null);
  const gen = useGenerateCustomerCode();
  const merchantTypes = useMerchantTypes();

  const isSupplierScreen = partyTypeDefault === "SUPPLIER";
  const partyNoun = isSupplierScreen ? "nhà cung cấp" : "khách hàng";

  const defaultPartnerRole: PartnerRole = isSupplierScreen
    ? "SUPPLIER"
    : partyTypeDefault === "INTERNAL"
    ? "INTERNAL"
    : "CUSTOMER";

  const merchantRole = Form.useWatch<MerchantRole | undefined>(
    "merchantRole",
    form,
  );

  const partnerRoleOptions = merchantRole
    ? SERVICE_PARTNER_ROLE_OPTIONS
    : [...TRADE_PARTNER_ROLE_OPTIONS, ...SERVICE_PARTNER_ROLE_OPTIONS];

  const currentMerchant = merchantHistory?.find((p) => p.isCurrent);

  /**
   * Loại thương nhân lấy từ danh mục (Cài đặt → Loại thương nhân). Loại đã ngưng dùng không chọn mới được,
   * nhưng khách đang thuộc loại đó vẫn hiện đúng tên.
   */
  const merchantOptions = (merchantTypes.data ?? [])
    .filter((type) => type.isActive || type.code === merchantRole)
    .map((type) => ({
      value: type.code,
      label: `${type.code} — ${type.name}${type.isActive ? "" : " (ngưng dùng)"}`,
      title: merchantDirection(type),
      disabled: !type.isActive,
    }));

  const handleGenerateCode = async () => {
    try {
      const code: any = await gen.mutateAsync();
      form.setFieldsValue({ code: code?.code });
      notify.success("Đã tạo mã tự động");
    } catch (e: any) {
      notifyApiError(e, "Lỗi tạo mã");
    }
  };

  const handleReadTax = async () => {
    const taxCode = form.getFieldValue("taxCode");
    if (!taxCode) return notify.warning("Nhập mã số thuế trước");
    try {
      const json = await vietqrFetchByTax(taxCode);
      if (json?.code === "00") {
        const name = json?.data?.name;
        const address = json?.data?.address;
        if (name) form.setFieldsValue({ name });
        if (address) form.setFieldsValue({ billingAddress: address });

        form.setFieldsValue({ taxVerified: true, taxSource: "Other" });
        notify.success("Đã đọc thông tin từ MST (VietQR)");
      } else {
        notify.warning(json?.desc || "Không lấy được thông tin từ MST");
      }
    } catch (e: any) {
      notifyApiError(e, "Không đọc được MST");
    }
  };

  return (
    <ConfigProvider
      theme={{
        token: { fontSize: 13, lineHeight: 1.3, borderRadius: 8 },
        components: {
          Form: { itemMarginBottom: 8 },
          Input: { controlHeight: 32 },
          Select: { controlHeight: 32, controlHeightLG: 36 },
          InputNumber: { controlHeight: 32 },
          Button: { controlHeight: 32 },
          Divider: { marginLG: 12, marginSM: 8 },
          Checkbox: { borderRadius: 8 },
        },
      }}
    >
      <Form
        form={form}
        layout="vertical"
        className="form-compact"
        initialValues={{
          partnerRoles: [partnerRoleDefault ?? defaultPartnerRole],
        }}
        onFinish={onFinish}
      >
        <Divider style={{ borderColor: "#ddedbb" }} orientation="center">
          Thông tin định danh
        </Divider>

        <Row gutter={[12, 8]}>
          <Col xs={24} md={6} lg={6}>
            <Form.Item
              name="code"
              rules={[{ required: true, message: `Nhập mã ${partyNoun}` }]}
              label={
                <Space>
                  {`Mã ${partyNoun}`}
                  <Tooltip title="In hoa, viết liền, không dấu. Có thể để trống để hệ thống tạo.">
                    <InfoCircleOutlined />
                  </Tooltip>
                </Space>
              }
            >
              <Input
                size="small"
                placeholder={isSupplierScreen ? "VD: NCC2025-0001" : "VD: KH2025-0001-TPOIL"}
                onBlur={(e) =>
                  form.setFieldsValue({ code: normalizeCode(e.target.value) })
                }
                suffix={
                  <Button
                    size="small"
                    icon={<ThunderboltOutlined />}
                    onClick={handleGenerateCode}
                  >
                    Tạo
                  </Button>
                }
              />
            </Form.Item>
          </Col>

          <Col xs={24} md={6} lg={6}>
            <Form.Item
              name="taxCode"
              label="Mã số thuế"
              rules={[{ required: true, whitespace: true, message: "Nhập mã số thuế" }, { max: 50, message: "Mã số thuế tối đa 50 ký tự" }]}
            >
              <Input
                size="small"
                placeholder="Nhập MST"
                suffix={
                  <Button
                    size="small"
                    icon={<SearchOutlined />}
                    onClick={handleReadTax}
                  >
                    Đọc MST
                  </Button>
                }
              />
            </Form.Item>
          </Col>

          <Col xs={24} md={6} lg={6}>
            <Form.Item
              name="name"
              label={`Tên ${partyNoun}`}
              rules={[{ required: true, whitespace: true, message: `Nhập tên ${partyNoun}` }, { max: 255, message: "Tên tối đa 255 ký tự" }]}
            >
              <Input size="small" placeholder="Tên đối tác trên giấy phép kinh doanh" />
            </Form.Item>
          </Col>

          <Col xs={24} md={6}>
            <Form.Item name="groupId" label="Nhóm đối tác">
              <CustomerGroupSelect size="small" placeholder="Chọn nhóm" />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={[12, 8]}>
          <Col xs={24} md={12}>
            <Form.Item name="billingAddress" label="Địa chỉ xuất HĐ" rules={[{ required: true, whitespace: true, message: "Nhập địa chỉ xuất hóa đơn" }]}>
              <Input.TextArea
                size="small"
                placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành"
                autoSize={{ minRows: 2, maxRows: 4 }}
              />
            </Form.Item>
          </Col>

          <Col xs={24} md={12}>
            <Form.Item
              name="shippingAddress"
              label={isSupplierScreen ? "Địa chỉ giao hàng" : "Địa chỉ nhận hàng"}
            >
              <Input.TextArea
                size="small"
                placeholder="Nếu khác địa chỉ xuất HĐ"
                autoSize={{ minRows: 2, maxRows: 4 }}
              />
            </Form.Item>
          </Col>
        </Row>

        <Divider style={{ borderColor: "#ddedbb" }} orientation="center">
          Liên hệ
        </Divider>

        <Row gutter={[12, 8]}>
          <Col xs={24} md={12}>
            <Form.Item
              name="contactEmail"
              label="Email"
              tooltip="Nhiều email thì ngăn bằng dấu chấm phẩy (;). Hóa đơn điện tử gửi tới email đầu tiên."
              rules={[{
                validator: (_, value?: string) => {
                  const bad = (value ?? "").split(/[;,\s]+/).filter(Boolean).find(email => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
                  return bad ? Promise.reject(new Error(`Email không hợp lệ: ${bad}`)) : Promise.resolve();
                },
              }]}
            >
              <Input size="small" placeholder="ketoan@abc.vn; giamdoc@abc.vn" />
            </Form.Item>
          </Col>

          <Col xs={24} md={12}>
            <Form.Item
              name="contactPhone"
              label="Điện thoại"
              rules={[
                { pattern: /^0\d{9}$/, message: "Số điện thoại không hợp lệ" },
              ]}
            >
              <Input size="small" placeholder="0967699999" />
            </Form.Item>
          </Col>
        </Row>

        <Divider style={{ borderColor: "#ddedbb" }} orientation="center">
          Phân loại thương nhân
        </Divider>

        <Row gutter={[12, 8]}>
          <Col xs={24} md={8}>
            {/*
              Loại thương nhân quyết định chiều giao dịch, và hệ thống tự suy ra
              khách hàng / nhà cung cấp từ đây — không khai hai lần nữa.
            */}
            <Form.Item
              name="merchantRole"
              label="Loại thương nhân xăng dầu"
              tooltip="Để trống nếu là đối tác dịch vụ (vận tải, giám định, bảo hiểm…) — họ không mua bán xăng dầu."
            >
              <Select
                size="small"
                allowClear
                placeholder="Không phải thương nhân xăng dầu"
                options={merchantOptions}
                loading={merchantTypes.isLoading}
                showSearch
                optionFilterProp="label"
                popupMatchSelectWidth={false}
                optionLabelProp="label"
              />
            </Form.Item>
          </Col>

          <Col xs={24} md={8}>
            {/*
              Phân loại đổi theo từng năm và chứng từ cũ phải đọc theo loại tại thời điểm
              của nó, nên kỳ mới cần ngày riêng chứ không mặc định là hôm nay.
            */}
            <Form.Item
              name="merchantEffectiveFrom"
              label={
                <Space>
                  Áp dụng từ ngày
                  <Tooltip title="Kỳ phân loại cũ được đóng lại ngay trước ngày này. Chứng từ trước đó vẫn tra ra loại thương nhân cũ.">
                    <InfoCircleOutlined />
                  </Tooltip>
                </Space>
              }
            >
              <DatePicker
                size="small"
                style={{ width: "100%" }}
                format="DD/MM/YYYY"
                placeholder="Mặc định: hôm nay"
              />
            </Form.Item>
          </Col>

          <Col xs={24} md={8}>
            <Form.Item
              name="partnerRoles"
              label="Vai trò đối tác"
              tooltip={
                merchantRole
                  ? "Khách hàng / Nhà cung cấp đã được suy ra từ loại thương nhân, chỉ chọn thêm vai trò dịch vụ nếu có."
                  : undefined
              }
              rules={[
                {
                  validator: async (_, v) => {
                    if (merchantRole) return;
                    if (Array.isArray(v) && v.length > 0) return;
                    throw new Error("Chọn ít nhất 1 vai trò");
                  },
                },
              ]}
            >
              <Select
                size="small"
                mode="multiple"
                allowClear
                placeholder={
                  merchantRole
                    ? "Thêm vai trò dịch vụ (nếu có)"
                    : "Chọn vai trò (có thể chọn nhiều)"
                }
                options={partnerRoleOptions as any}
                maxTagCount="responsive"
                optionFilterProp="label"
                showSearch
              />
            </Form.Item>
          </Col>
        </Row>

        {currentMerchant && (
          <Row gutter={[12, 8]}>
            <Col span={24}>
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 8 }}
                message={
                  <span>
                    Đang áp dụng: <b>{currentMerchant.label}</b> từ{" "}
                    {fmtDate(currentMerchant.validFrom)}
                  </span>
                }
                description={
                  merchantHistory && merchantHistory.length > 1 ? (
                    <Space size={[6, 6]} wrap>
                      {merchantHistory
                        .filter((p) => !p.isCurrent)
                        .map((p) => (
                          <Tag key={p.id}>
                            {p.role}: {fmtDate(p.validFrom)} –{" "}
                            {p.validTo ? fmtDate(p.validTo) : "nay"}
                          </Tag>
                        ))}
                    </Space>
                  ) : undefined
                }
              />
            </Col>
          </Row>
        )}

        <Row gutter={[12, 8]}>
          <Col span={24}>
            <Form.Item name="taxVerified" hidden valuePropName="checked">
              <input type="checkbox" />
            </Form.Item>
            <Form.Item name="taxSource" hidden>
              <input />
            </Form.Item>
          </Col>
        </Row>

        <Divider style={{ borderColor: "#ddedbb" }} orientation="center">
          Phụ trách & Quản lý
        </Divider>

        <Row gutter={12}>
          {OWNER_SLOTS.filter((slot) => !(isSupplierScreen && slot.role === "SALES")).map((slot) => {
            const changed = !!ownerBaseline && (watchedOwners?.[slot.field] ?? null) !== (ownerBaseline[slot.field] ?? null);
            return (
              <Col flex="1 1 0" style={{ minWidth: 170 }} key={slot.field}>
                <Form.Item
                  name={slot.field}
                  style={changed ? { marginBottom: 4 } : undefined}
                  label={
                    <Space size={4}>
                      {slot.label}
                      {customerId && (
                        <Tooltip title={`Lịch sử người phụ trách ${slot.label.toLowerCase()}`}>
                          <HistoryOutlined style={{ color: "#8c8c8c", cursor: "pointer" }} onClick={() => setHistoryRole(slot.role)} />
                        </Tooltip>
                      )}
                    </Space>
                  }
                >
                  <EmployeeSelect departmentCode={slot.role === "ACCOUNTING" ? "TCKT" : undefined} allowClear={slot.role === "DOCUMENT" || slot.role === "MANAGER"} placeholder={slot.placeholder} />
                </Form.Item>
                {/* Mỗi vai trò đổi người một ngày riêng: chỉ hỏi ngày cho ô vừa đổi. */}
                {changed && (
                  <Form.Item
                    name={["ownerEffectiveDates", slot.role]}
                    label={
                      <Space size={4}>
                        Áp dụng từ ngày
                        <Tooltip title="Trước ngày này vẫn tính cho người phụ trách cũ (VD Theo dõi chứng từ tháng cũ, bàn giao giữa tháng).">
                          <InfoCircleOutlined />
                        </Tooltip>
                      </Space>
                    }
                  >
                    <DatePicker
                      size="small"
                      style={{ width: "100%" }}
                      format="DD/MM/YYYY"
                      placeholder="Mặc định: hôm nay"
                      disabledDate={(day) => day.isAfter(dayjs(), "day")}
                    />
                  </Form.Item>
                )}
              </Col>
            );
          })}
        </Row>
        {customerId && (
          <OwnerHistoryModal customerId={customerId} role={historyRole} onRoleChange={setHistoryRole} onClose={() => setHistoryRole(null)} />
        )}

        <Row gutter={12}>
          <Col span={24}>
            <Form.Item label="Ghi chú" name="note">
              <TextArea size="small" rows={3} autoSize={{ minRows: 3, maxRows: 5 }} />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </ConfigProvider>
  );
}
