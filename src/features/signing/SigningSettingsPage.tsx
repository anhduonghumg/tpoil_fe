import { useEffect, useMemo, useState } from "react";
import { Button, Form, Input, Modal, Segmented, Select, Skeleton, Space, Switch, Tag, Tooltip, Typography, Upload } from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  ApiOutlined,
  CheckCircleFilled,
  DeleteOutlined,
  EditOutlined,
  FilePdfOutlined,
  PlusOutlined,
  SaveOutlined,
  SwapOutlined,
  UploadOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { CommonTable } from "../../shared/ui/CommonTable";
import { RefreshButton } from "../../shared/ui/TableFilter";
import {
  EASYSIGN_DEMO,
  ENV_LABEL,
  type SigningCertificate,
  type SigningEnvironment,
  type SigningSettings,
  type TrustedRoot,
  useActivateEnvironment,
  useAddTrustedRoot,
  useRemoveTrustedRoot,
  useTrustedRoots,
  useCreateCertificate,
  useSaveConnection,
  useSignatureTemplates,
  useSigningSettings,
  useTestConnection,
  useTestSign,
  useUpdateCertificate,
} from "./api";
import "../sales/invoice-settings.css";

const fmtDate = (value: string) => new Date(value).toLocaleDateString("vi-VN");
const DAY = 24 * 60 * 60 * 1000;

function ValidTo({ cert }: { cert: SigningCertificate }) {
  const left = new Date(cert.validTo).getTime() - Date.now();
  if (left < 0) return <Tag color="red">Hết hạn {fmtDate(cert.validTo)}</Tag>;
  if (left < 30 * DAY) return <Tag color="orange">Còn {Math.ceil(left / DAY)} ngày ({fmtDate(cert.validTo)})</Tag>;
  return <span>{fmtDate(cert.validTo)}</span>;
}

/**
 * Quản trị → Ký số HSM. Hai phần: kết nối EasySign theo môi trường (giống màn cấu hình hóa đơn MISA)
 * và chứng thư số (serial + PIN + mẫu chữ ký + người được ký). Mật khẩu/PIN không bao giờ hiện lại.
 */
export default function SigningSettingsPage() {
  const query = useSigningSettings();
  const settings = query.data;
  const [tab, setTab] = useState<SigningEnvironment>("TEST");
  const [editing, setEditing] = useState<SigningCertificate | "new" | null>(null);
  const [form] = Form.useForm<{ baseUrl: string; username: string; password?: string }>();
  const save = useSaveConnection();
  const activate = useActivateEnvironment();
  const test = useTestConnection();
  const testSign = useTestSign();

  const connection = settings?.environments.find((env) => env.environment === tab);
  const certificates = useMemo(() => settings?.certificates.filter((c) => c.environment === tab) ?? [], [settings, tab]);
  const userName = useMemo(() => {
    const map = new Map(settings?.users.map((u) => [u.id, u.name || u.username]));
    return (id: string) => map.get(id) ?? "?";
  }, [settings]);

  useEffect(() => {
    if (settings?.activeEnvironment) setTab(settings.activeEnvironment);
  }, [settings?.activeEnvironment]);

  useEffect(() => {
    form.setFieldsValue({
      baseUrl: connection?.baseUrl || (tab === "TEST" ? EASYSIGN_DEMO.baseUrl : EASYSIGN_DEMO.productionUrl),
      username: connection?.username ?? "",
      password: "",
    });
  }, [connection, tab, form]);

  const confirmActivate = () =>
    Modal.confirm({
      title: tab === "PRODUCTION" ? "Chuyển sang ký số THẬT?" : "Chuyển sang ký số thử nghiệm?",
      content:
        tab === "PRODUCTION"
          ? "Từ giờ mọi lần ký dùng chứng thư thật, có giá trị pháp lý."
          : "Từ giờ mọi lần ký dùng EasySign demo — bản ký KHÔNG có giá trị pháp lý.",
      okText: "Chuyển",
      cancelText: "Hủy",
      okButtonProps: { danger: tab === "PRODUCTION" },
      onOk: () => activate.mutateAsync(tab),
    });

  const target = !settings?.activeEnvironment
    ? { tone: "danger", label: "Chưa bật ký số — lưu kết nối một môi trường để bắt đầu" }
    : settings.activeEnvironment === "PRODUCTION"
      ? { tone: "info", label: "Đang ký bằng EasySign THẬT" }
      : { tone: "warn", label: "Đang ký bằng EasySign thử nghiệm — bản ký không có giá trị pháp lý" };

  const columns: ColumnsType<SigningCertificate> = [
    { title: "Tên", dataIndex: "label", width: 170 },
    { title: "Người ký trên chứng thư", dataIndex: "signerName", width: 190, ellipsis: true, render: (v, c) => <Tooltip title={c.subject}>{v}</Tooltip> },
    { title: "Serial", dataIndex: "serial", width: 150, ellipsis: true },
    { title: "Hạn dùng", width: 150, render: (_, c) => <ValidTo cert={c} /> },
    { title: "Mẫu chữ ký", dataIndex: "templateName", width: 130, render: (v) => v || <Typography.Text type="secondary">Mặc định</Typography.Text> },
    {
      title: "Người được ký",
      width: 200,
      ellipsis: true,
      render: (_, c) =>
        c.userIds.length ? (
          <Tooltip title={c.userIds.map(userName).join(", ")}>{c.userIds.map(userName).join(", ")}</Tooltip>
        ) : (
          <Typography.Text type="danger">Chưa gán ai</Typography.Text>
        ),
    },
    { title: "Trạng thái", width: 100, render: (_, c) => (c.active ? <Tag color="green">Đang dùng</Tag> : <Tag>Ngừng dùng</Tag>) },
    {
      title: "",
      width: 110,
      fixed: "right",
      render: (_, c) => (
        <Space size={4}>
          <Tooltip title="Sửa">
            <Button size="small" type="text" icon={<EditOutlined />} onClick={() => setEditing(c)} />
          </Tooltip>
          <Tooltip title="Ký thử một trang mẫu rồi mở PDF">
            <Button
              size="small"
              type="text"
              icon={<FilePdfOutlined />}
              loading={testSign.isPending && testSign.variables === c.id}
              onClick={() => testSign.mutate(c.id)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div className="cfg-page">
      <div className="cfg-toolbar">
        <Typography.Title level={5} style={{ margin: 0 }}>
          Ký số HSM (EasySign)
        </Typography.Title>
        <RefreshButton loading={query.isFetching} onClick={() => query.refetch()} />
      </div>

      {query.isLoading || !settings ? (
        <Skeleton active />
      ) : (
        <>
          <div className={`cfg-target tone-${target.tone}`}>
            <WarningOutlined />
            <span>{target.label}</span>
          </div>

          <div className="cfg-switch">
            <Segmented
              value={tab}
              onChange={(value) => setTab(value as SigningEnvironment)}
              options={settings.environments.map((env) => ({
                value: env.environment,
                label: (
                  <span className="cfg-seg">
                    {ENV_LABEL[env.environment]}
                    {settings.activeEnvironment === env.environment ? (
                      <CheckCircleFilled className="cfg-seg-active" />
                    ) : !env.configured ? (
                      <span className="cfg-seg-empty">chưa có</span>
                    ) : null}
                  </span>
                ),
              }))}
            />
            {settings.activeEnvironment === tab ? (
              <Tag color="green" className="cfg-using">
                <CheckCircleFilled /> Đang dùng môi trường này
              </Tag>
            ) : (
              <Button
                size="small"
                danger={tab === "PRODUCTION"}
                type={tab === "PRODUCTION" ? "primary" : "default"}
                icon={<SwapOutlined />}
                disabled={!connection?.configured}
                loading={activate.isPending}
                onClick={confirmActivate}
              >
                Chuyển sang dùng {ENV_LABEL[tab]}
              </Button>
            )}
          </div>

          <section className="cfg-card" style={{ marginBottom: 12 }}>
            <h4>Kết nối</h4>
            <Form
              form={form}
              layout="vertical"
              size="small"
              disabled={save.isPending}
              onFinish={(values) => save.mutate({ ...values, environment: tab })}
            >
              <div className="cfg-row" style={{ gridTemplateColumns: "2fr 1fr 1fr" }}>
                <Form.Item label="Địa chỉ API" name="baseUrl" rules={[{ required: true, message: "Bắt buộc" }]}>
                  <Input placeholder={tab === "TEST" ? EASYSIGN_DEMO.baseUrl : EASYSIGN_DEMO.productionUrl} />
                </Form.Item>
                <Form.Item label="Tài khoản" name="username" rules={[{ required: !connection?.configured, message: "Bắt buộc" }]}>
                  <Input autoComplete="off" />
                </Form.Item>
                <Form.Item label="Mật khẩu" name="password" rules={[{ required: !connection?.hasPassword, message: "Bắt buộc" }]}>
                  <Input.Password autoComplete="new-password" placeholder={connection?.hasPassword ? "Đã lưu — để trống nếu không đổi" : ""} />
                </Form.Item>
              </div>
              <Space wrap>
                <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={save.isPending}>
                  Lưu
                </Button>
                <Button icon={<ApiOutlined />} disabled={!connection?.configured} loading={test.isPending} onClick={() => test.mutate(tab)}>
                  Kiểm tra kết nối
                </Button>
                {tab === "TEST" && (
                  <Tooltip title="Tài khoản demo EasySign công bố trong tài liệu tích hợp — dùng chung cho mọi bên.">
                    <Button
                      type="link"
                      onClick={() =>
                        form.setFieldsValue({ baseUrl: EASYSIGN_DEMO.baseUrl, username: EASYSIGN_DEMO.username, password: EASYSIGN_DEMO.password })
                      }
                    >
                      Điền tài khoản demo
                    </Button>
                  </Tooltip>
                )}
              </Space>
            </Form>
          </section>

          <section className="cfg-card">
            <h4>Chứng thư số</h4>
            <CommonTable<SigningCertificate>
              tableKey="signing-certificates"
              className="data-grid"
              size="small"
              bordered
              rowKey="id"
              columns={columns}
              dataSource={certificates}
              pagination={false}
              scroll={{ x: 1200 }}
              locale={{ emptyText: connection?.configured ? "Chưa có chứng thư" : "Lưu kết nối trước rồi thêm chứng thư" }}
              toolbar={
                <Button size="small" type="primary" icon={<PlusOutlined />} disabled={!connection?.configured} onClick={() => setEditing("new")}>
                  Thêm chứng thư
                </Button>
              }
            />
          </section>

          <TrustedRootsCard />
        </>
      )}

      {editing && settings && (
        <CertificateModal
          key={editing === "new" ? "new" : editing.id}
          environment={tab}
          certificate={editing === "new" ? null : editing}
          settings={settings}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

/**
 * Chứng thư gốc tin cậy để kiểm tra chữ ký của KHÁCH: chuỗi chứng thư người ký phải nối lên một gốc ở đây
 * (VD Root CA quốc gia của NEAC). Chưa có gốc nào thì bản khách ký luôn vào "Cần xem lại".
 */
function TrustedRootsCard() {
  const roots = useTrustedRoots();
  const add = useAddTrustedRoot();
  const remove = useRemoveTrustedRoot();
  const columns: ColumnsType<TrustedRoot> = [
    { title: "Chứng thư gốc", dataIndex: "subject", ellipsis: true, render: (v: string) => <Tooltip title={v}>{v.split("\n").join(", ")}</Tooltip> },
    { title: "Hiệu lực đến", dataIndex: "validTo", width: 120, render: (v: string) => fmtDate(v) },
    {
      title: "SHA-256",
      dataIndex: "fingerprintSha256",
      width: 220,
      render: (v: string) => (
        <Typography.Text copyable={{ text: v }} style={{ fontFamily: "monospace", fontSize: 11 }}>
          {v.slice(0, 16)}…
        </Typography.Text>
      ),
    },
    {
      title: "",
      width: 50,
      render: (_, r) => (
        <Tooltip title="Bỏ khỏi danh sách tin cậy">
          <Button
            size="small"
            type="text"
            danger
            icon={<DeleteOutlined />}
            onClick={() =>
              Modal.confirm({
                title: "Bỏ chứng thư gốc này?",
                content: "Chữ ký của khách dùng chứng thư nối lên gốc này sẽ không còn được coi là tin cậy.",
                okText: "Bỏ",
                okButtonProps: { danger: true },
                cancelText: "Hủy",
                onOk: () => remove.mutateAsync(r.id),
              })
            }
          />
        </Tooltip>
      ),
    },
  ];
  return (
    <section className="cfg-card" style={{ marginTop: 12 }}>
      <h4>Chứng thư gốc tin cậy (kiểm tra chữ ký của khách)</h4>
      <CommonTable<TrustedRoot>
        tableKey="signing-trusted-roots"
        className="data-grid"
        size="small"
        bordered
        rowKey="id"
        loading={roots.isLoading}
        columns={columns}
        dataSource={roots.data ?? []}
        pagination={false}
        locale={{ emptyText: "Chưa có — bản khách ký sẽ luôn cần xem lại" }}
        toolbar={
          <Space>
            <Upload
              accept=".cer,.crt,.der,.pem"
              showUploadList={false}
              beforeUpload={(file) => {
                add.mutate(file);
                return false;
              }}
            >
              <Button size="small" icon={<UploadOutlined />} loading={add.isPending}>
                Tải lên chứng thư gốc
              </Button>
            </Upload>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Lấy Root CA quốc gia từ Trung tâm Chứng thực điện tử quốc gia (NEAC) và đối chiếu mã SHA-256 họ công bố.
            </Typography.Text>
          </Space>
        }
      />
    </section>
  );
}

type CertificateForm = { label: string; serial: string; pin?: string; templateId?: number | null; userIds: string[]; active: boolean };

function CertificateModal({
  environment,
  certificate,
  settings,
  onClose,
}: {
  environment: SigningEnvironment;
  certificate: SigningCertificate | null;
  settings: SigningSettings;
  onClose: () => void;
}) {
  const [form] = Form.useForm<CertificateForm>();
  const create = useCreateCertificate();
  const update = useUpdateCertificate();
  const templates = useSignatureTemplates(environment, true);
  const templateId = Form.useWatch("templateId", form);
  const thumbnail = templates.data?.find((t) => t.id === templateId)?.thumbnail;
  const pending = create.isPending || update.isPending;

  const submit = async (values: CertificateForm) => {
    const templateId = values.templateId ?? null;
    if (certificate) {
      await update.mutateAsync({
        id: certificate.id,
        label: values.label,
        pin: values.pin || undefined,
        templateId,
        userIds: values.userIds,
        active: values.active,
      });
    } else {
      await create.mutateAsync({ environment, label: values.label, serial: values.serial, pin: values.pin ?? "", templateId, userIds: values.userIds });
    }
    onClose();
  };

  return (
    <Modal
      open
      width={520}
      title={certificate ? `Sửa chứng thư — ${certificate.label}` : `Thêm chứng thư (${ENV_LABEL[environment]})`}
      onCancel={pending ? undefined : onClose}
      maskClosable={!pending}
      okText="Lưu"
      cancelText="Đóng"
      confirmLoading={pending}
      onOk={() => form.submit()}
    >
      <Form
        form={form}
        layout="vertical"
        size="small"
        disabled={pending}
        initialValues={
          certificate
            ? { label: certificate.label, serial: certificate.serial, templateId: certificate.templateId, userIds: certificate.userIds, active: certificate.active }
            : { userIds: [], active: true }
        }
        onFinish={submit}
      >
        <Form.Item label="Tên gợi nhớ" name="label" rules={[{ required: true, message: "Bắt buộc" }]}>
          <Input placeholder="VD: Chữ ký công ty" maxLength={120} />
        </Form.Item>
        <div style={{ display: "grid", gridTemplateColumns: "3fr 2fr", gap: 8 }}>
          <Form.Item
            label="Serial chứng thư"
            name="serial"
            rules={[{ required: !certificate, message: "Bắt buộc" }, { pattern: /^[0-9a-fA-F]{8,64}$/, message: "Chuỗi hex 8–64 ký tự" }]}
          >
            <Input disabled={!!certificate} autoComplete="off" />
          </Form.Item>
          <Form.Item label="PIN" name="pin" rules={[{ required: !certificate, message: "Bắt buộc" }]}>
            <Input.Password autoComplete="new-password" placeholder={certificate ? "Để trống nếu không đổi" : ""} />
          </Form.Item>
        </div>
        {!certificate && environment === "TEST" && (
          <Button
            type="link"
            size="small"
            style={{ padding: 0, marginTop: -8, marginBottom: 8 }}
            onClick={() => form.setFieldsValue({ label: form.getFieldValue("label") || "Chứng thư demo EasySign", serial: EASYSIGN_DEMO.serial, pin: EASYSIGN_DEMO.pin })}
          >
            Điền chứng thư demo
          </Button>
        )}
        <Form.Item label="Mẫu chữ ký" name="templateId" extra="Ảnh chữ ký nằm trong mọi file ký — chọn mẫu nhẹ cho file nhỏ. Để trống: mẫu mặc định của EasySign (~27 KB).">
          <Select
            allowClear
            placeholder="Mặc định của tài khoản EasySign"
            loading={templates.isLoading}
            notFoundContent="Tài khoản EasySign chưa có mẫu chữ ký nào — để trống sẽ dùng mẫu mặc định"
            options={[...(templates.data ?? [])]
              // Ảnh chữ ký nằm trong mọi file ký: mẫu nhẹ đứng đầu.
              .sort((x, y) => (x.thumbnail?.length ?? 0) - (y.thumbnail?.length ?? 0))
              .map((t) => ({
                value: t.id,
                label: `${t.name || `Mẫu #${t.id}`} (${t.width}×${t.height})${t.thumbnail ? ` · ~${Math.max(1, Math.round((t.thumbnail.length * 3) / 4 / 1024))} KB` : ""}`,
              }))}
          />
        </Form.Item>
        {thumbnail && (
          <img
            alt="Mẫu chữ ký"
            src={`data:image/png;base64,${thumbnail}`}
            style={{ maxWidth: "100%", maxHeight: 120, border: "1px solid #eee", marginTop: -8, marginBottom: 12 }}
          />
        )}
        <Form.Item
          label="Người được ký bằng chứng thư này"
          name="userIds"
          tooltip="PIN được lưu trên máy chủ: ai trong danh sách (và có quyền ký của nghiệp vụ) bấm Ký là ký được, không phải nhập PIN."
        >
          <Select
            mode="multiple"
            allowClear
            optionFilterProp="label"
            placeholder="Chọn người dùng"
            options={settings.users.map((u) => ({ value: u.id, label: u.name ? `${u.name} (${u.username})` : u.username }))}
          />
        </Form.Item>
        {certificate && (
          <Form.Item label="Đang dùng" name="active" valuePropName="checked">
            <Switch size="small" />
          </Form.Item>
        )}
        {certificate && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {certificate.subject.split("\n").join(" · ")}
          </Typography.Text>
        )}
      </Form>
    </Modal>
  );
}
