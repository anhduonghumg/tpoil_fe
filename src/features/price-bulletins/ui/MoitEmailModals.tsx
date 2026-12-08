import React, { useEffect, useState } from "react";
import { Alert, Button, Col, Divider, Form, Input, InputNumber, Modal, Radio, Row, Select, Skeleton, Switch, Tag, Tooltip } from "antd";
import { FilePdfOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { PriceBulletinsApi } from "../api";
import { notify } from "../../../shared/lib/notification";
import { extractApiError } from "../../../shared/lib/httpError";
import type { MoitEmailLog, MoitSender, MoitSenderInput } from "../types";

/** Lịch sử các lần gửi của một bảng giá: gửi lỗi thì xem ở đây lỗi gì, lúc nào, ai gửi. */
const SendHistory: React.FC<{ rows: MoitEmailLog[] }> = ({ rows }) => {
  if (!rows.length) return null;
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 12, color: "#888", marginBottom: 4 }}>Lịch sử gửi ({rows.length})</div>
      <div style={{ maxHeight: 160, overflowY: "auto", border: "1px solid #f0f0f0", borderRadius: 6 }}>
        {rows.map((r) => (
          <div key={r.id} style={{ padding: "4px 8px", borderBottom: "1px solid #fafafa", fontSize: 12 }}>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <span style={{ color: "#888", whiteSpace: "nowrap" }}>{dayjs(r.at).format("HH:mm DD/MM/YYYY")}</span>
              {r.status === "SENT" ? (
                <Tooltip title="Máy chủ mail đã nhận thư. Nếu Bộ trả thư về (sai địa chỉ...), thư báo lỗi sẽ nằm trong hộp thư gửi.">
                  <Tag color="green" style={{ marginInlineEnd: 0 }}>Đã gửi</Tag>
                </Tooltip>
              ) : (
                <Tag color="red" style={{ marginInlineEnd: 0 }}>Lỗi</Tag>
              )}
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={[r.to, r.cc && `CC: ${r.cc}`, r.from && `Từ: ${r.from}`].filter(Boolean).join(" · ")}>
                {r.by ? `${r.by} → ` : "→ "}{r.to}
              </span>
            </div>
            {r.status === "FAILED" && (
              <div style={{ color: "#cf1322", marginTop: 2 }}>
                {r.error}
                {r.serverResponse && (
                  <Tooltip title={r.serverResponse}>
                    <span style={{ color: "#888", marginLeft: 6, cursor: "help" }}>[chi tiết máy chủ]</span>
                  </Tooltip>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const moitKeys = {
  setting: ["priceBulletins", "moit-setting"] as const,
  draft: (id?: string) => ["priceBulletins", "moit-draft", id] as const,
};

/** Ô nhập nhiều email: gõ rồi Enter / dấu phẩy để thêm, email sai bị chặn khi lưu. */
const EmailTags: React.FC<{ value?: string[]; onChange?: (v: string[]) => void; placeholder?: string }> = (props) => (
  <Select
    {...props}
    mode="tags"
    size="small"
    open={false}
    tokenSeparators={[",", ";", " "]}
    style={{ width: "100%" }}
    onChange={(v: string[]) => props.onChange?.(v.map((e) => e.trim().toLowerCase()).filter(Boolean))}
  />
);

const emailListRule = (required: boolean) => ({
  validator: async (_: unknown, v?: string[]) => {
    if (required && !v?.length) throw new Error("Cần ít nhất một email");
    const bad = (v ?? []).find((e) => !EMAIL_RE.test(e));
    if (bad) throw new Error(`Email không hợp lệ: ${bad}`);
  },
});

type SenderForm = MoitSenderInput;

/** Gom phần hộp thư gửi của form thành dữ liệu gửi lên; mật khẩu trống = giữ mật khẩu đã lưu. */
const senderPayload = (s?: SenderForm): MoitSenderInput =>
  !s || s.mode !== "CUSTOM"
    ? { mode: "SYSTEM" }
    : {
        mode: "CUSTOM",
        fromEmail: s.fromEmail?.trim().toLowerCase(),
        fromName: s.fromName?.trim() || undefined,
        host: s.host?.trim(),
        port: s.port,
        secure: !!s.secure,
        user: s.user?.trim() || undefined,
        password: s.password || undefined,
      };

/**
 * Hộp thư gửi đi: mặc định mail hệ thống (.env); chọn "hộp thư riêng" để thư đi từ địa chỉ khác
 * (VD hộp thư chính thức của phòng kinh doanh). Có nút đăng nhập thử, không gửi thư.
 */
const SenderFields: React.FC<{ systemFrom: string | null; saved?: MoitSender }> = ({ systemFrom, saved }) => {
  const form = Form.useFormInstance();
  const mode = Form.useWatch(["sender", "mode"], form);
  const test = useMutation({
    mutationFn: async () => {
      // Chỉ kiểm tra các ô của hộp thư gửi (không bắt nhập người nhận), rồi đọc đủ cả cụm sender.
      await form.validateFields([["sender", "fromEmail"], ["sender", "host"], ["sender", "port"], ["sender", "password"]]);
      return PriceBulletinsApi.testMoitSender(senderPayload(form.getFieldValue("sender")));
    },
    onSuccess: (r) => notify.success(`Đăng nhập được. Thư sẽ đi từ ${r.from ?? "mail hệ thống"}.`),
    onError: (e: any) => {
      if (e?.errorFields) return; // lỗi nhập liệu đã hiện dưới ô
      notify.error(extractApiError(e).message);
    },
  });

  return (
    <>
      <Divider orientation="left" style={{ margin: "6px 0 8px" }}>Hộp thư gửi</Divider>
      <Form.Item name={["sender", "mode"]} style={{ marginBottom: 8 }}>
        <Radio.Group>
          <Radio value="SYSTEM">Mail hệ thống{systemFrom ? ` (${systemFrom})` : ""}</Radio>
          <Radio value="CUSTOM">Hộp thư riêng</Radio>
        </Radio.Group>
      </Form.Item>
      {mode === "CUSTOM" && (
        <>
          <Row gutter={10}>
            <Col span={13}>
              <Form.Item name={["sender", "fromEmail"]} label="Email gửi" rules={[{ required: true, message: "Nhập email gửi" }, { type: "email", message: "Email không hợp lệ" }]} style={{ marginBottom: 8 }}>
                <Input placeholder="VD: kinhdoanh@tpoil.vn" />
              </Form.Item>
            </Col>
            <Col span={11}>
              <Form.Item name={["sender", "fromName"]} label="Tên hiển thị" style={{ marginBottom: 8 }}>
                <Input placeholder="VD: Xăng dầu Thiên Phúc" />
              </Form.Item>
            </Col>
            <Col span={11}>
              <Form.Item name={["sender", "host"]} label="Máy chủ SMTP" rules={[{ required: true, whitespace: true, message: "Nhập máy chủ" }]} style={{ marginBottom: 8 }}>
                <Input placeholder="VD: smtp.gmail.com" />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name={["sender", "port"]} label="Cổng" rules={[{ required: true, message: "Nhập cổng" }]} style={{ marginBottom: 8 }}>
                <InputNumber
                  min={1}
                  max={65535}
                  style={{ width: "100%" }}
                  onChange={(p) => form.setFieldValue(["sender", "secure"], Number(p) === 465)}
                />
              </Form.Item>
            </Col>
            <Col span={7}>
              <Form.Item name={["sender", "secure"]} label="SSL" valuePropName="checked" tooltip="Cổng 465 bật SSL; cổng 587 tắt (dùng STARTTLS)." style={{ marginBottom: 8 }}>
                <Switch size="small" />
              </Form.Item>
            </Col>
            <Col span={13}>
              <Form.Item name={["sender", "user"]} label="Tài khoản đăng nhập" style={{ marginBottom: 8 }}>
                <Input placeholder="Để trống = dùng email gửi" autoComplete="off" />
              </Form.Item>
            </Col>
            <Col span={11}>
              <Form.Item
                name={["sender", "password"]}
                label="Mật khẩu"
                rules={[{ required: !saved?.hasPassword, message: "Nhập mật khẩu" }]}
                style={{ marginBottom: 8 }}
              >
                <Input.Password placeholder={saved?.hasPassword ? "Đã lưu — để trống nếu không đổi" : "Mật khẩu / mật khẩu ứng dụng"} autoComplete="new-password" />
              </Form.Item>
            </Col>
          </Row>
          <Button size="small" loading={test.isPending} onClick={() => test.mutate()}>
            Kiểm tra đăng nhập
          </Button>
          <span style={{ marginLeft: 8, color: "#888", fontSize: 12 }}>Chỉ đăng nhập thử, không gửi thư. Gmail cần mật khẩu ứng dụng.</span>
        </>
      )}
    </>
  );
};

/** Cài đặt email nhận của Bộ Công Thương và hộp thư gửi — mọi lần gửi sau lấy mặc định từ đây. */
export const MoitSettingModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [form] = Form.useForm();
  const qc = useQueryClient();
  const setting = useQuery({ queryKey: moitKeys.setting, queryFn: PriceBulletinsApi.moitSetting, enabled: open });

  useEffect(() => {
    if (!open || !setting.data) return;
    const { hasPassword: _hasPassword, ...sender } = setting.data.sender ?? { mode: "SYSTEM" };
    form.setFieldsValue({
      to: setting.data.to,
      cc: setting.data.cc,
      sender: { port: 465, secure: true, ...sender, password: undefined },
    });
  }, [open, setting.data, form]);

  const save = useMutation({
    mutationFn: (v: { to: string[]; cc?: string[]; sender?: SenderForm }) =>
      PriceBulletinsApi.saveMoitSetting({ to: v.to, cc: v.cc ?? [], sender: senderPayload(v.sender) }),
    onSuccess: (data) => {
      qc.setQueryData(moitKeys.setting, data);
      void qc.invalidateQueries({ queryKey: ["priceBulletins", "moit-draft"] });
      notify.success("Đã lưu email Bộ Công Thương.");
      onClose();
    },
  });

  return (
    <Modal
      open={open}
      title="Cài đặt email gửi Bộ Công Thương"
      width={600}
      okText="Lưu"
      cancelText="Hủy"
      confirmLoading={save.isPending}
      onOk={() => form.validateFields().then((v) => save.mutate(v))}
      onCancel={onClose}
      destroyOnClose
    >
      {setting.isLoading ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : (
        <Form form={form} layout="vertical" size="small">
          <Form.Item name="to" label="Gửi tới" rules={[emailListRule(true)]} style={{ marginBottom: 10 }} extra="Mặc định: xangdau@moit.gov.vn">
            <EmailTags placeholder="Nhập email rồi Enter" />
          </Form.Item>
          <Form.Item name="cc" label="CC (nếu có)" rules={[emailListRule(false)]} style={{ marginBottom: 4 }}>
            <EmailTags placeholder="VD: email lưu của phòng kinh doanh" />
          </Form.Item>
          <SenderFields systemFrom={setting.data?.systemFrom ?? null} saved={setting.data?.sender} />
        </Form>
      )}
    </Modal>
  );
};

/**
 * Gửi quyết định điều chỉnh giá của một bảng giá tới Bộ Công Thương. Soạn sẵn theo mẫu
 * (tiêu đề, file PDF quyết định), người dùng xem lại rồi mới bấm gửi — gửi rồi không rút lại được.
 */
export const SendMoitModal: React.FC<{
  bulletinId?: string;
  onClose: () => void;
  onPreviewFile: (id: string) => void;
  onOpenSetting: () => void;
}> = ({ bulletinId, onClose, onPreviewFile, onOpenSetting }) => {
  const open = !!bulletinId;
  const [form] = Form.useForm();
  const qc = useQueryClient();
  const draft = useQuery({
    queryKey: moitKeys.draft(bulletinId),
    queryFn: () => PriceBulletinsApi.moitDraft(bulletinId!),
    enabled: open,
  });
  const d = draft.data;
  /** Lỗi lần gửi vừa rồi: hiện ngay trong hộp, giữ hộp mở để sửa rồi gửi lại. */
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    if (open && d) form.setFieldsValue({ to: d.to, cc: d.cc, subject: d.subject, body: d.body });
  }, [open, d, form]);
  // Mở hộp mới (bảng giá khác) thì xóa lỗi của lần trước. Cố ý không phụ thuộc `d`: lỗi vừa
  // gửi phải ở lại sau khi lịch sử tải lại.
  useEffect(() => setSendError(null), [bulletinId]);

  const send = useMutation({
    mutationFn: (v: { to: string[]; cc?: string[]; subject: string; body?: string }) =>
      PriceBulletinsApi.sendMoit(bulletinId!, { to: v.to, cc: v.cc ?? [], subject: v.subject, body: v.body }),
    onMutate: () => setSendError(null),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: moitKeys.draft(bulletinId) });
      void qc.invalidateQueries({ queryKey: ["priceBulletins", "list"] });
      notify.success("Đã gửi quyết định điều chỉnh giá tới Bộ Công Thương.");
      onClose();
    },
    // Có onError riêng nên lưới báo lỗi chung không bật thêm toast; lỗi hiện trong hộp + vào lịch sử.
    onError: (e) => {
      setSendError(extractApiError(e).message || "Gửi mail thất bại.");
      void qc.invalidateQueries({ queryKey: moitKeys.draft(bulletinId) });
      void qc.invalidateQueries({ queryKey: ["priceBulletins", "list"] });
    },
  });

  const submit = async () => {
    const v = await form.validateFields();
    if (!d?.lastSent) return send.mutate(v);
    Modal.confirm({
      title: "Bảng giá này đã gửi Bộ rồi",
      content: `Đã gửi lúc ${dayjs(d.lastSent.at).format("HH:mm DD/MM/YYYY")}. Gửi lại lần nữa?`,
      okText: "Gửi lại",
      cancelText: "Thôi",
      onOk: () => send.mutate(v),
    });
  };

  return (
    <Modal
      open={open}
      title="Gửi Bộ Công Thương"
      width={640}
      okText="Gửi"
      cancelText="Hủy"
      okButtonProps={{ disabled: !d }}
      confirmLoading={send.isPending}
      onOk={submit}
      onCancel={onClose}
      destroyOnClose
      maskClosable={false}
    >
      {draft.isLoading || !d ? (
        draft.isError ? <Alert type="error" showIcon message="Không soạn được thư cho bảng giá này." /> : <Skeleton active paragraph={{ rows: 4 }} />
      ) : (
        <>
          {sendError && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 10 }}
              message="Gửi không thành công"
              description={sendError}
              action={<Button size="small" onClick={onOpenSetting}>Cài đặt</Button>}
            />
          )}
          {d.lastSent && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 10 }}
              message={`Đã gửi lúc ${dayjs(d.lastSent.at).format("HH:mm DD/MM/YYYY")}${d.lastSent.by ? ` bởi ${d.lastSent.by}` : ""}${d.lastSent.to ? ` tới ${d.lastSent.to}` : ""}.`}
            />
          )}
          {!d.decisionNo && (
            <Alert type="info" showIcon style={{ marginBottom: 10 }} message="Bảng giá chưa có số quyết định — văn bản và tên file sẽ không có số." />
          )}
          <div style={{ marginBottom: 8, fontSize: 12 }}>
            <span style={{ color: "#888" }}>Gửi từ: </span>
            <b>{d.from ?? "mail hệ thống"}</b>
            <a style={{ marginLeft: 8 }} onClick={onOpenSetting}>Đổi</a>
          </div>
          <Form form={form} layout="vertical" size="small">
            <Form.Item
              name="to"
              label={<span>Gửi tới <a style={{ marginLeft: 8, fontWeight: 400 }} onClick={onOpenSetting}>Cài đặt mặc định</a></span>}
              rules={[emailListRule(true)]}
              style={{ marginBottom: 8 }}
            >
              <EmailTags />
            </Form.Item>
            <Form.Item name="cc" label="CC" rules={[emailListRule(false)]} style={{ marginBottom: 8 }}>
              <EmailTags placeholder="Không bắt buộc" />
            </Form.Item>
            <Form.Item name="subject" label="Tiêu đề" rules={[{ required: true, whitespace: true, message: "Nhập tiêu đề" }]} style={{ marginBottom: 8 }}>
              <Input />
            </Form.Item>
            <Form.Item name="body" label="Nội dung" style={{ marginBottom: 8 }}>
              <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="Để trống như mẫu — chỉ gửi file đính kèm" />
            </Form.Item>
          </Form>
          <div style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid #f0f0f0", borderRadius: 6, padding: "6px 10px" }}>
            <FilePdfOutlined style={{ color: "#d4380d", fontSize: 18 }} />
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.fileName}</span>
            <Button size="small" type="link" onClick={() => onPreviewFile(bulletinId!)}>Xem file</Button>
          </div>
          <SendHistory rows={d.history ?? []} />
        </>
      )}
    </Modal>
  );
};
