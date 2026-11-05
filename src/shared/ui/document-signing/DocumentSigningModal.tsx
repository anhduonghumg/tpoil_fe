import { useRef, useState } from "react";
import { Alert, Button, Empty, Modal, Space, Spin, Tag, Typography } from "antd";
import { SafetyCertificateOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { API_BASE } from "../../../config/env";
import { http } from "../../lib/http";
import { extractApiError } from "../../lib/httpError";
import { signWithVnpt } from "./vnpt";

type SigningDocument = {
  id: string; title: string; status: string; createdAt: string; completedAt?: string;
  stale?: boolean; expired?: boolean; expiresAt: string;
  certificate?: { subject: string; serial: string; fingerprintSha256: string; trust: string; revocation: string };
};
type SigningList = {
  configuration: { configured: boolean; licenseKey: string; downloadUrl: string };
  canSign: boolean;
  documents: SigningDocument[];
};
type Prepared = SigningDocument & { dataToSign: string };
type Props = { open: boolean; onClose: () => void; endpoint: string; canSign: boolean };

/** Business screens supply their authorized signing endpoint; plugin and UI stay common. */
export function DocumentSigningModal({ open, onClose, endpoint, canSign }: Props) {
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const pendingCms = useRef<Blob | null>(null);
  const [hasPendingCms, setHasPendingCms] = useState(false);
  const list = useQuery({ queryKey: ["document-signing", endpoint], enabled: open,
    queryFn: async () => (await http.get<{ data: SigningList }>(endpoint)).data.data,
    refetchOnWindowFocus: false,
  });
  const fileUrl = (id: string, suffix: string) => `${API_BASE}${endpoint}/${id}/${suffix}`;
  const close = () => {
    if (busy) return;
    setPrepared(null); pendingCms.current = null; setHasPendingCms(false); setError(""); setSuccess(false); onClose();
  };
  const prepare = async () => {
    setError(""); setSuccess(false); setBusy("Đang tạo bản PDF để ký…");
    try {
      const row = (await http.post<{ data: Prepared }>(endpoint)).data.data;
      pendingCms.current = null; setHasPendingCms(false); setPrepared(row);
      await list.refetch();
    } catch (e) { setError(extractApiError(e).message); }
    finally { setBusy(""); }
  };
  const sign = async () => {
    if (!prepared || !list.data) return;
    setError(""); setBusy(pendingCms.current ? "Đang lưu kết quả ký…" : "Hãy chọn chứng thư và nhập PIN trong cửa sổ VNPT…");
    try {
      if (!pendingCms.current) {
        pendingCms.current = await signWithVnpt(prepared.dataToSign, list.data.configuration.licenseKey);
        setHasPendingCms(true);
      }
      setBusy("Đang xác minh chữ ký và lưu PDF…");
      const body = new FormData(); body.append("file", pendingCms.current, "signature.p7s");
      await http.post(`${endpoint}/${prepared.id}/complete`, body);
      setSuccess(true); setPrepared(null); pendingCms.current = null; setHasPendingCms(false);
      await list.refetch();
    } catch (e) {
      const failure = extractApiError(e);
      setError(failure.message);
      // Retry only transport/server failures with the same CMS. A rejected signature
      // or stale document needs a fresh signing attempt rather than a retry loop.
      if (failure.status && failure.status >= 400 && failure.status < 500) {
        pendingCms.current = null; setHasPendingCms(false); setPrepared(null);
      }
      await list.refetch();
    }
    finally { setBusy(""); }
  };
  const activeExpired = prepared ? new Date(prepared.expiresAt).getTime() < Date.now() : false;
  const currentSigned = list.data?.documents.some(row => row.status === "SIGNED" && !row.stale);
  return <Modal open={open} title="Ký số đơn đặt hàng" onCancel={close} width={960}
    maskClosable={!busy} closable={!busy} keyboard={!busy}
    footer={<Space wrap>
      <Button size="small" onClick={close} disabled={!!busy}>Đóng</Button>
      {canSign && !currentSigned && <Button size="small" onClick={prepare} disabled={!!busy || hasPendingCms || !list.data?.canSign || !list.data?.configuration.configured}>
        {prepared ? "Tạo lại bản ký" : "Tạo bản ký"}
      </Button>}
      {canSign && prepared && <Button size="small" type="primary" icon={<SafetyCertificateOutlined />}
        loading={!!busy} disabled={!!busy || activeExpired || !list.data?.canSign} onClick={sign}>
        {hasPendingCms ? "Lưu lại kết quả ký" : "Ký bằng USB VNPT"}
      </Button>}
    </Space>}>
    <Space direction="vertical" style={{ width: "100%" }} size="middle">
      <Alert type="info" showIcon message="Cắm USB token và mở VNPT-CA Plugin trên máy tính. PIN được nhập trong cửa sổ VNPT."
        description={<a href={list.data?.configuration.downloadUrl || "https://smartca.vnpt.vn/download"} target="_blank" rel="noreferrer">Tải công cụ chính thức của VNPT</a>} />
      {list.isLoading && <Spin />}
      {list.isError && <Alert type="error" showIcon message={extractApiError(list.error).message}
        action={<Button size="small" onClick={() => list.refetch()}>Tải lại</Button>} />}
      {list.data && !list.data.configuration.configured && <Alert type="warning" showIcon
        message="Chưa cấu hình license VNPT cho tên miền hệ thống. Liên hệ quản trị để bật chức năng ký." />}
      {list.data && !list.data.canSign && <Alert type="warning" showIcon message="Chỉ ký đơn lẻ đã duyệt và chưa hủy." />}
      {error && <Alert type="error" showIcon message={error} />}
      {success && <Alert type="success" showIcon message="Đã lưu PDF có chữ ký số và kiểm tra tính toàn vẹn." />}
      {busy && <Space><Spin size="small" /><span>{busy}</span></Space>}
      {prepared && <>
        <Typography.Text>Xem nội dung trước khi ký. Phiên ký hết hạn lúc {new Date(prepared.expiresAt).toLocaleTimeString("vi-VN")}.</Typography.Text>
        {activeExpired && <Alert type="warning" message="Phiên ký đã hết hạn. Vui lòng tạo lại bản ký." />}
        <a href={fileUrl(prepared.id, "preview")} target="_blank" rel="noreferrer">Mở PDF để kiểm tra</a>
        <iframe title="PDF cần ký" src={fileUrl(prepared.id, "preview")} style={{ width: "100%", height: "45vh", border: "1px solid #ddd" }} />
      </>}
      <Typography.Text strong>Lịch sử tài liệu</Typography.Text>
      {list.data && !list.data.documents.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có bản ký" />}
      {list.data?.documents.map(row => <div key={row.id} style={{ borderBottom: "1px solid #eee", paddingBottom: 10, overflowWrap: "anywhere" }}>
        <Space wrap><Typography.Text strong>{row.title}</Typography.Text>
          <Tag color={row.status === "SIGNED" ? "green" : "default"}>{row.status === "SIGNED" ? "Đã ký" : row.expired ? "Hết hạn" : "Chờ ký"}</Tag>
          {row.stale && <Tag color="orange">Khác nội dung đơn hiện tại</Tag>}
        </Space>
        <div>{new Date(row.completedAt || row.createdAt).toLocaleString("vi-VN")}</div>
        {row.certificate && <>
          <div style={{ whiteSpace: "pre-wrap" }}>{row.certificate.subject}</div>
          <Typography.Text type="secondary">Đã kiểm tra chữ ký và tính toàn vẹn; {row.certificate.trust === "PINNED_CERTIFICATE" ? "chứng thư nằm trong danh sách cho phép" : "chưa kiểm tra chuỗi tin cậy CA"}; chưa kiểm tra thu hồi và dấu thời gian.</Typography.Text>
        </>}
        {row.status === "SIGNED" && <div><a href={fileUrl(row.id, "pdf")} target="_blank" rel="noreferrer">Mở / tải PDF đã ký</a></div>}
      </div>)}
      <Typography.Text type="secondary">Chữ ký được nhúng trong PDF. Dùng bảng Signatures của trình đọc PDF để xem chứng thư; bản thử nghiệm chưa hiển thị hình chữ ký/con dấu trên trang.</Typography.Text>
    </Space>
  </Modal>;
}
