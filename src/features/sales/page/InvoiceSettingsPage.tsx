import React, { useEffect, useState } from "react";
import {
  Alert,
  AutoComplete,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Skeleton,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  ApiOutlined,
  ArrowLeftOutlined,
  CheckCircleFilled,
  InfoCircleOutlined,
  SaveOutlined,
  SwapOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import {
  useActivateMisaEnvironment,
  useMisaSettings,
  useTestMisaConnection,
  useUpdateMisaSettings,
  useVerifyMisaOtp,
} from "../hooks";
import { useVatRatesSelect } from "../../tax-rates/hooks";
import { vatInvoiceLabel } from "../../tax-rates/types";
import type {
  InvoiceEnvironment,
  MisaConnectionResult,
  MisaEnvironmentConfig,
  MisaTemplate,
  UpdateMisaSettingsPayload,
} from "../types";
import "../invoice-settings.css";

/**
 * Cổng API MISA mới chỉ nhận 2 hình thức ký: MISA ký bằng HSM (hóa đơn thường) hoặc hóa
 * đơn khởi tạo từ máy tính tiền. Ký bằng USB token tại máy (SignType 1) không còn dùng được.
 */
const SIGN_TYPE_OPTIONS = [
  { value: 2, label: "MISA ký bằng HSM — hóa đơn thường" },
  { value: 5, label: "Hóa đơn từ máy tính tiền" },
];

/** Tài khoản thử nghiệm MISA công bố trong tài liệu tích hợp — dùng chung cho mọi bên tích hợp. */
const MISA_SANDBOX_ACCOUNT = {
  taxCode: "0101243150-733",
  username: "hotrotichhopmisa@gmail.com",
  password: "12345678@Abc",
};

const ENV_LABEL: Record<InvoiceEnvironment, string> = {
  TEST: "Thử nghiệm",
  PRODUCTION: "Thật",
};

/** Cổng MISA mới dùng CHUNG một địa chỉ cho cả thử nghiệm lẫn thật — chỉ khác tài khoản. */
const MISA_GATEWAY_URL = "https://developer.misa.vn/apis/itg/meinvoice";

/** Gợi ý dài đưa vào dấu ⓘ cạnh nhãn, không chiếm thêm một dòng dưới mỗi ô. */
function Hint({ children }: { children: React.ReactNode }) {
  return (
    <Tooltip title={children}>
      <InfoCircleOutlined className="cfg-hint" />
    </Tooltip>
  );
}

export default function InvoiceSettingsPage() {
  const navigate = useNavigate();
  const { can } = useCan();
  const [form] = Form.useForm<UpdateMisaSettingsPayload>();
  const [tab, setTab] = useState<InvoiceEnvironment>("TEST");

  const query = useMisaSettings();
  const saveMutation = useUpdateMisaSettings();
  const activateMutation = useActivateMisaEnvironment();
  const testMutation = useTestMisaConnection();
  const otpMutation = useVerifyMisaOtp();
  /** Ký hiệu MISA trả về sau lần kiểm tra kết nối gần nhất của tab đang mở. */
  const [templates, setTemplates] = useState<MisaTemplate[]>([]);
  /** Ký hiệu đang lưu không có trên tài khoản MISA — phát hành chắc chắn bị từ chối. */
  const [serialMissing, setSerialMissing] = useState<string | null>(null);
  const [otp, setOtp] = useState<{ userId: string; message: string; code: string } | null>(null);
  const settings = query.data;
  const canEdit = can(PERMS.SALES_INVOICE_ISSUE);

  const current = settings?.environments.find((item) => item.environment === tab);
  const configured = current?.configured === true ? current : null;
  const isActiveTab = settings?.activeEnvironment === tab;

  // Bật/tắt giả lập đổi ngay dòng cảnh báo, không đợi bấm lưu.
  const mock = Form.useWatch("mock", form);
  const vatRatesQuery = useVatRatesSelect();

  // Đổi tab là nạp lại đúng cấu hình của môi trường đó; chưa có thì để trống với gợi ý sẵn.
  useEffect(() => {
    if (!settings) return;
    form.resetFields();
    form.setFieldsValue({
      environment: tab,
      baseUrl: configured?.baseUrl ?? MISA_GATEWAY_URL,
      taxCode: configured?.taxCode ?? "",
      username: "",
      password: "",
      clientId: "",
      clientSecret: "",
      templateNo: configured?.templateNo ?? "",
      serial: configured?.serial ?? "",
      signType: configured?.signType === 5 ? 5 : 2,
      paymentMethod: configured?.paymentMethod ?? "TM/CK",
      publishMinGapMs: configured?.publishMinGapMs ?? 3000,
      defaultVatRateId: configured?.defaultVatRateId ?? undefined,
      mock: configured?.mock ?? false,
    });
    // configured suy ra từ settings + tab nên không cần liệt kê riêng.
  }, [settings, tab, form]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ký hiệu đã lấy thuộc về một môi trường — đổi tab là bỏ.
  useEffect(() => {
    setTemplates([]);
    setSerialMissing(null);
  }, [tab]);

  const onConnection = (result: MisaConnectionResult) => {
    if ("requiresOtp" in result) {
      setOtp({ userId: result.userId, message: result.message, code: "" });
    } else {
      setOtp(null);
      setTemplates(result.templates.filter((item) => !item.inactive));
      setSerialMissing(result.serialCheck.found ? null : result.serialCheck.configured);
    }
  };

  /** Lưu cấu hình đang nhập rồi đăng nhập thử — kiểm tra đúng cái sẽ dùng, không phát hành gì. */
  const saveAndTest = async () => {
    const values = await form.validateFields();
    await saveMutation.mutateAsync({ ...values, environment: tab });
    onConnection(await testMutation.mutateAsync(tab));
  };

  const submitOtp = async () => {
    if (!otp) return;
    onConnection(await otpMutation.mutateAsync({ environment: tab, userId: otp.userId, code: otp.code.trim() }));
  };

  const pickTemplate = (invSeries: string) => {
    const found = templates.find((item) => item.invSeries === invSeries);
    // Mẫu số là ký tự đầu của ký hiệu (1 = hóa đơn GTGT) khi MISA không trả riêng.
    form.setFieldsValue({ serial: invSeries, templateNo: found?.templateNo || invSeries.charAt(0) });
    setSerialMissing(null);
  };

  const confirmActivate = () => {
    if (tab === "PRODUCTION") {
      Modal.confirm({
        title: "Chuyển sang MISA THẬT?",
        icon: <WarningOutlined style={{ color: "#cf1322" }} />,
        content:
          "Từ sau khi chuyển, mọi lần phát hành đều tạo hóa đơn điện tử có giá trị pháp lý và không rút lại được. Hãy chắc chắn đã thử xong ở môi trường thử nghiệm.",
        okText: "Tôi hiểu, chuyển sang thật",
        okButtonProps: { danger: true },
        cancelText: "Để sau",
        onOk: () => activateMutation.mutateAsync(tab),
      });
      return;
    }
    activateMutation.mutate(tab);
  };

  const running = settings?.running;
  const target = running?.mock
    ? { tone: "warn" as const, label: "Chế độ giả lập — không gọi ra MISA" }
    : running?.environment === "PRODUCTION"
      ? {
          tone: "danger" as const,
          label: "Đang dùng MISA THẬT — hóa đơn có giá trị pháp lý, không rút lại được",
        }
      : {
          tone: "info" as const,
          label: "Đang dùng MISA thử nghiệm — hóa đơn không có giá trị pháp lý",
        };

  return (
    <div className="cfg-page">
      <div className="cfg-toolbar">
        <Space align="center" size={8}>
          <Button
            size="small"
            type="text"
            icon={<ArrowLeftOutlined />}
            onClick={() => navigate("/sales/invoices")}
          />
          <Typography.Title level={5} style={{ margin: 0 }}>
            Cấu hình xuất hóa đơn
          </Typography.Title>
          {settings?.source === "ENV" ? (
            <Tooltip title="Chưa lưu môi trường nào — đang đọc từ biến môi trường máy chủ. Lưu một môi trường để chuyển sang cấu hình quản lý trong hệ thống.">
              <Tag color="orange">Theo biến môi trường</Tag>
            </Tooltip>
          ) : null}
        </Space>
        <RefreshButton loading={query.isFetching} onClick={() => query.refetch()} />
      </div>

      {query.isLoading || !settings ? (
        <Skeleton active />
      ) : (
        <Form
          form={form}
          layout="vertical"
          size="small"
          disabled={!canEdit || saveMutation.isPending}
          onFinish={(values) => saveMutation.mutate({ ...values, environment: tab })}
        >
          <div className={`cfg-target tone-${target.tone}`}>
            <WarningOutlined />
            <span>{target.label}</span>
            <span className="cfg-target-meta">
              {running?.baseUrl} · Ký hiệu {running?.serial}
            </span>
          </div>

          {/* Chọn môi trường ĐỂ SỬA. Đang dùng cái nào là chuyện khác — xem nút bên phải. */}
          <div className="cfg-switch">
            <Segmented
              value={tab}
              onChange={(value) => setTab(value as InvoiceEnvironment)}
              options={settings.environments.map((item) => ({
                value: item.environment,
                label: (
                  <span className="cfg-seg">
                    {ENV_LABEL[item.environment]}
                    {settings.activeEnvironment === item.environment ? (
                      <CheckCircleFilled className="cfg-seg-active" />
                    ) : !item.configured ? (
                      <span className="cfg-seg-empty">chưa có</span>
                    ) : null}
                  </span>
                ),
              }))}
            />

            {isActiveTab ? (
              <Tag color="green" className="cfg-using">
                <CheckCircleFilled /> Đang dùng môi trường này
              </Tag>
            ) : (
              <Tooltip
                title={
                  configured
                    ? `Chuyển hóa đơn sang phát hành bằng cấu hình ${ENV_LABEL[tab]}`
                    : "Phải nhập và lưu cấu hình này trước khi chuyển sang dùng"
                }
              >
                <Button
                  size="small"
                  danger={tab === "PRODUCTION"}
                  type={tab === "PRODUCTION" ? "primary" : "default"}
                  icon={<SwapOutlined />}
                  disabled={!canEdit || !configured}
                  loading={activateMutation.isPending}
                  onClick={confirmActivate}
                >
                  Chuyển sang dùng {ENV_LABEL[tab]}
                </Button>
              </Tooltip>
            )}
          </div>

          <div className="cfg-columns">
            <section className="cfg-card">
              <h4>Kết nối</h4>

              <Form.Item
                label="Địa chỉ API (Base URI)"
                name="baseUrl"
                rules={[{ required: true, message: "Bắt buộc" }]}
              >
                <Input placeholder={MISA_GATEWAY_URL} />
              </Form.Item>

              <div className="cfg-row">
                <Form.Item
                  label="Mã số thuế"
                  name="taxCode"
                  rules={[{ required: true, message: "Bắt buộc" }]}
                >
                  <Input placeholder="0101234567" />
                </Form.Item>

                <Form.Item
                  label={
                    <>
                      Tài khoản meInvoice
                      <Hint>
                        {configured?.username
                          ? `Đang lưu: ${configured.username} — để trống nếu không đổi`
                          : "Chưa có, lần lưu đầu tiên bắt buộc nhập"}
                      </Hint>
                    </>
                  }
                  name="username"
                  rules={[{ required: !configured?.username, message: "Bắt buộc" }]}
                >
                  <Input
                    autoComplete="off"
                    placeholder={
                      configured?.username
                        ? `Giữ nguyên (${configured.username})`
                        : "Email / số điện thoại đăng nhập meInvoice"
                    }
                  />
                </Form.Item>
              </div>

              <div className="cfg-row">
                <Form.Item
                  label={
                    <>
                      Mật khẩu
                      <Hint>
                        {configured?.hasPassword
                          ? "Đã có — để trống nếu không đổi"
                          : "Chưa có, lần lưu đầu tiên bắt buộc nhập"}
                      </Hint>
                    </>
                  }
                  name="password"
                >
                  <Input.Password
                    autoComplete="new-password"
                    placeholder={configured?.hasPassword ? "Giữ nguyên" : "Nhập mật khẩu"}
                  />
                </Form.Item>

              </div>

              <div className="cfg-row">
                <Form.Item
                  label={
                    <>
                      ClientID
                      <Hint>
                        MISA cấp cho phần mềm trên Developer Portal (developer.misa.vn).
                        {configured?.hasClientId
                          ? ` Đang lưu: ${configured.clientId} — để trống nếu không đổi.`
                          : " Chưa có, bắt buộc nhập."}
                      </Hint>
                    </>
                  }
                  name="clientId"
                  rules={[{ required: !configured?.hasClientId, message: "Bắt buộc" }]}
                >
                  <Input
                    autoComplete="off"
                    placeholder={configured?.hasClientId ? `Giữ nguyên (${configured.clientId})` : "Nhập ClientID"}
                  />
                </Form.Item>

                <Form.Item
                  label={
                    <>
                      ClientSecret
                      <Hint>
                        {configured?.hasClientSecret
                          ? "Đã có — để trống nếu không đổi. Lưu mã hóa, không hiện lại."
                          : "Chưa có, bắt buộc nhập"}
                      </Hint>
                    </>
                  }
                  name="clientSecret"
                  rules={[{ required: !configured?.hasClientSecret, message: "Bắt buộc" }]}
                >
                  <Input.Password
                    autoComplete="new-password"
                    placeholder={configured?.hasClientSecret ? "Giữ nguyên" : "Nhập ClientSecret"}
                  />
                </Form.Item>
              </div>

              <div className="cfg-connect">
                <Button
                  size="small"
                  icon={<ApiOutlined />}
                  loading={saveMutation.isPending || testMutation.isPending}
                  disabled={!canEdit}
                  onClick={() => void saveAndTest().catch(() => undefined)}
                >
                  Lưu và kiểm tra kết nối
                </Button>
                {configured?.tokenExpiresAt ? (
                  <Tooltip title={`Token MISA còn hạn đến ${new Date(configured.tokenExpiresAt).toLocaleString("vi-VN")}`}>
                    <Tag color="green">
                      <CheckCircleFilled /> Đã kết nối
                    </Tag>
                  </Tooltip>
                ) : configured ? (
                  <Tag>Chưa kiểm tra kết nối</Tag>
                ) : null}
                {tab === "TEST" ? (
                  <Tooltip title="Tài khoản thử MISA công bố trong tài liệu tích hợp, dùng chung cho mọi bên. ClientID / ClientSecret vẫn phải nhập.">
                    <Button
                      size="small"
                      type="link"
                      disabled={!canEdit}
                      onClick={() => form.setFieldsValue({ ...MISA_SANDBOX_ACCOUNT, baseUrl: MISA_GATEWAY_URL })}
                    >
                      Điền tài khoản thử của MISA
                    </Button>
                  </Tooltip>
                ) : null}
              </div>
            </section>

            <section className="cfg-card">
              <h4>Hóa đơn</h4>
              {serialMissing ? (
                <Alert
                  type="error"
                  showIcon
                  className="cfg-alert"
                  message={`Ký hiệu ${serialMissing} không có trên tài khoản MISA này — phát hành sẽ bị từ chối.`}
                  description="Chọn lại ký hiệu trong ô Ký hiệu (danh sách MISA vừa trả về) rồi bấm Lưu."
                />
              ) : null}

              <div className="cfg-row">
                <Form.Item
                  label="Mẫu số"
                  name="templateNo"
                  rules={[{ required: true, message: "Bắt buộc" }]}
                >
                  <Input placeholder="1" />
                </Form.Item>

                <Form.Item
                  label={
                    <>
                      Ký hiệu
                      <Hint>
                        Ký hiệu đầy đủ 7 ký tự, VD 1C26TAA. Bấm "Lưu và kiểm tra kết nối" để chọn từ
                        danh sách đã đăng ký trên meInvoice. Sang năm mới MISA tự đổi số năm theo
                        ngày hóa đơn.
                      </Hint>
                    </>
                  }
                  name="serial"
                  rules={[{ required: true, message: "Bắt buộc" }]}
                >
                  <AutoComplete
                    placeholder={templates.length ? "Chọn ký hiệu MISA trả về" : "1C26TAA"}
                    options={templates.map((item) => ({
                      value: item.invSeries,
                      label: `${item.invSeries}${item.name ? ` — ${item.name}` : ""}${item.invoiceWithCode ? "" : " (không mã)"}`,
                    }))}
                    onSelect={pickTemplate}
                    filterOption={(input, option) =>
                      String(option?.value ?? "").toUpperCase().includes(input.toUpperCase())
                    }
                  />
                </Form.Item>
              </div>

              <div className="cfg-row">
                <Form.Item
                  label={
                    <>
                      Hình thức ký số
                      <Hint>
                        Hóa đơn thường chọn "MISA ký bằng HSM" (chứng thư số phải đăng ký ký qua HSM
                        với MISA). Chỉ chọn máy tính tiền khi ký hiệu là loại M.
                      </Hint>
                    </>
                  }
                  name="signType"
                >
                  <Select options={SIGN_TYPE_OPTIONS} />
                </Form.Item>

                <Form.Item label="Hình thức thanh toán" name="paymentMethod">
                  <Input placeholder="TM/CK" />
                </Form.Item>
              </div>

              <div className="cfg-row">
                <Form.Item
                  label={
                    <>
                      Giãn cách phát hành (ms)
                      <Hint>
                        MISA yêu cầu phát hành tuần tự trên cùng một dải ký hiệu; đặt quá
                        thấp sẽ bị từ chối vì gọi dồn.
                      </Hint>
                    </>
                  }
                  name="publishMinGapMs"
                >
                  <InputNumber min={0} max={60000} step={500} style={{ width: "100%" }} />
                </Form.Item>

                <Form.Item
                  label={
                    <>
                      Chế độ giả lập
                      <Hint>Bật = không gọi ra MISA, chỉ chuyển trạng thái trong hệ thống</Hint>
                    </>
                  }
                  name="mock"
                  valuePropName="checked"
                >
                  <Switch />
                </Form.Item>
              </div>

              <div className="cfg-row">
                <Form.Item
                  label={
                    <>
                      Thuế suất mặc định
                      <Hint>
                        Áp cho dòng đơn chưa tự chọn thuế suất. Để trống thì những dòng đó
                        xuất ra là “không chịu thuế” (KCT).
                      </Hint>
                    </>
                  }
                  name="defaultVatRateId"
                >
                  <Select
                    allowClear
                    loading={vatRatesQuery.isLoading}
                    placeholder="Không đặt — dòng chưa chọn sẽ là KCT"
                    options={(vatRatesQuery.data ?? []).map((rate) => ({
                      value: rate.id,
                      label: `${rate.name} — ghi hóa đơn ${vatInvoiceLabel(rate)}`,
                    }))}
                  />
                </Form.Item>
              </div>
            </section>
          </div>

          <div className="cfg-actions">
            <Typography.Text type="secondary">
              {canEdit
                ? `Đang sửa cấu hình ${ENV_LABEL[tab]}. Lưu không đổi môi trường đang dùng — muốn đổi phải bấm nút chuyển.`
                : "Bạn chỉ có quyền xem. Cần quyền phát hành hóa đơn mới sửa được cấu hình."}
              {mock ? " Chế độ giả lập đang bật cho môi trường này." : ""}
            </Typography.Text>
            <Space>
              <Button onClick={() => query.refetch()}>Đặt lại</Button>
              <Button
                type="primary"
                htmlType="submit"
                icon={<SaveOutlined />}
                loading={saveMutation.isPending}
              >
                Lưu cấu hình {ENV_LABEL[tab]}
              </Button>
            </Space>
          </div>
        </Form>
      )}

      <Modal
        open={!!otp}
        width={380}
        title="Xác thực 2 bước MISA"
        okText="Xác nhận"
        cancelText="Để sau"
        confirmLoading={otpMutation.isPending}
        okButtonProps={{ disabled: !otp?.code.trim() }}
        onOk={() => void submitOtp().catch(() => undefined)}
        onCancel={() => setOtp(null)}
      >
        <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
          {otp?.message} Máy chủ sẽ được MISA ghi nhớ để lần sau không hỏi lại.
        </Typography.Paragraph>
        <Input
          autoFocus
          size="small"
          inputMode="numeric"
          placeholder="Mã OTP"
          value={otp?.code}
          onChange={(event) => setOtp((current) => (current ? { ...current, code: event.target.value } : current))}
          onPressEnter={() => void submitOtp().catch(() => undefined)}
        />
      </Modal>
    </div>
  );
}
