import { useEffect, useState } from "react";
import { Button, Select, Space, Tooltip } from "antd";
import { SafetyCertificateOutlined, SendOutlined } from "@ant-design/icons";
import { useCan } from "../../shared/authz/useCan";
import { PERMS } from "../../shared/authz/perms";
import { type SignNow, useSigningMeta } from "./salesSigningApi";

/** Bỏ tham số trống trước khi gửi (ô để trống = dùng mặc định). */
export function cleanParams(params: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && !(typeof v === "string" && !v.trim())));
}

/**
 * Nút cuối hộp in ở chế độ (KS): "Đưa vào Ký số" cho mọi người; người có quyền ký và có chứng thư thì
 * thêm "Tạo & ký luôn" (chọn chứng thư nếu có nhiều).
 */
export function SignModeActions({
  onSubmit,
  loading,
  disabled,
  onCancel,
}: {
  onSubmit: (signNow?: SignNow) => void;
  loading?: boolean;
  disabled?: boolean;
  onCancel: () => void;
}) {
  const { can } = useCan();
  const canSign = can(PERMS.SALES_SIGN);
  const meta = useSigningMeta(canSign).data;
  const certificates = canSign ? (meta?.certificates ?? []) : [];
  const [certificateId, setCertificateId] = useState<string>();
  useEffect(() => {
    if (!certificateId && certificates.length) setCertificateId(certificates[0].id);
  }, [certificates, certificateId]);

  return (
    <Space wrap>
      <Button size="small" onClick={onCancel}>
        Hủy
      </Button>
      {certificates.length > 1 && (
        <Select
          size="small"
          style={{ width: 200 }}
          value={certificateId}
          onChange={setCertificateId}
          options={certificates.map((c) => ({ value: c.id, label: c.label }))}
        />
      )}
      <Tooltip title="Tạo PDF từng chứng từ và đưa vào màn Ký số để người có quyền ký">
        <Button size="small" type={certificates.length ? "default" : "primary"} icon={<SendOutlined />} loading={loading} disabled={disabled} onClick={() => onSubmit()}>
          Đưa vào Ký số
        </Button>
      </Tooltip>
      {certificates.length > 0 && (
        <Button
          size="small"
          type="primary"
          icon={<SafetyCertificateOutlined />}
          loading={loading}
          disabled={disabled || !certificateId}
          onClick={() => onSubmit({ certificateId: certificateId! })}
        >
          Tạo & ký luôn
        </Button>
      )}
    </Space>
  );
}
