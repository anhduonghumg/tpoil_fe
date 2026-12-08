import { useEffect, useState } from "react";
import { Alert, Button, Empty, Input, Modal, Select, Space, Spin, Tag, Tooltip, Typography, Upload } from "antd";
import { CheckOutlined, CloseOutlined, DownloadOutlined, SafetyCertificateOutlined, UploadOutlined, WarningOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { http } from "../../lib/http";
import { extractApiError } from "../../lib/httpError";
import { notify } from "../../lib/notification";
import { openPdfInNewTab } from "../../lib/pdfTab";

type Environment = "TEST" | "PRODUCTION";
type BuyerStatus = "VALID" | "NEEDS_REVIEW" | "ACCEPTED" | "REJECTED" | "INVALID";
type Certificate = { id: string; label: string; signerName: string; validTo: string; expired: boolean };
type SignedDocument = {
  id: string;
  title: string;
  party: "SELLER" | "BUYER";
  parentId: string | null;
  channel: "EASYSIGN" | "STAFF_UPLOAD" | "CUSTOMER_LINK";
  environment: Environment | null;
  status: "PENDING" | "SIGNING" | "SIGNED" | BuyerStatus;
  createdAt: string;
  completedAt?: string;
  stale: boolean;
  fileName: string | null;
  originalFilename: string | null;
  error: string | null;
  signerTaxCode: string | null;
  reviewNote: string | null;
  signingCertificate?: { label: string } | null;
  certificate?: { subject: string; serial: string } | null;
  verification?: { warnings?: string[]; reviewReasons?: string[] } | null;
};
type SourceInfo = {
  environment: Environment | null;
  certificates: Certificate[];
  canSign: boolean;
  blockedReason: string | null;
  documents: SignedDocument[];
};
type Props = {
  open: boolean;
  onClose: () => void;
  /** Loại chứng từ + định danh (VD SALES_ORDER + id đơn). */
  type: string;
  sourceKey: string;
  /** Tham số để tạo bản ký (VD { orderId }). */
  signParams: Record<string, unknown>;
  title?: string;
  /** Ký bên bán + chấp nhận / từ chối bản khách cần xem lại. */
  canSign: boolean;
  /** Tải lên bản khách đã ký (nhân viên bán hàng). */
  canUploadBuyer: boolean;
};

const cn = (subject?: string) => subject?.split("\n").find((line) => line.startsWith("CN="))?.slice(3) ?? "";
const time = (row: SignedDocument) => new Date(row.completedAt || row.createdAt).toLocaleString("vi-VN");
const BUYER_TAG: Record<BuyerStatus, { color: string; label: string }> = {
  VALID: { color: "green", label: "Hợp lệ" },
  ACCEPTED: { color: "green", label: "Đã chấp nhận" },
  NEEDS_REVIEW: { color: "gold", label: "Cần xem lại" },
  REJECTED: { color: "red", label: "Đã từ chối" },
  INVALID: { color: "default", label: "Không hợp lệ" },
};

/**
 * Ký số một chứng từ: bên bán ký qua EasySign (HSM, một chạm) — hoặc đã nằm ở hàng chờ màn Ký số;
 * khách tự ký bằng phần mềm của họ rồi gửi lại — nhân viên tải lên, hệ thống kiểm tra. File trên Drive.
 */
export function DocumentSigningModal({ open, onClose, type, sourceKey, signParams, title, canSign, canUploadBuyer }: Props) {
  const qc = useQueryClient();
  const [certificateId, setCertificateId] = useState<string>();
  const [otp, setOtp] = useState("");
  const [showOtp, setShowOtp] = useState(false);
  const [reviewing, setReviewing] = useState<{ row: SignedDocument; accept: boolean } | null>(null);
  const [note, setNote] = useState("");
  const query = { type, key: sourceKey };
  const list = useQuery({
    queryKey: ["document-signing", type, sourceKey],
    enabled: open,
    refetchOnWindowFocus: false,
    queryFn: async () => (await http.get<{ data: SourceInfo }>("/sales-signing/source", { params: query })).data.data,
    refetchInterval: (q) => ((q.state.data as SourceInfo | undefined)?.documents.some((d) => d.status === "SIGNING") ? 2500 : false),
  });
  const refresh = () => {
    list.refetch();
    qc.invalidateQueries({ queryKey: ["sales-signing"] });
  };
  const failed = (fallback: string) => (error: unknown) => {
    notify.error(extractApiError(error).message || fallback);
    refresh();
  };
  const sign = useMutation({
    mutationFn: async () =>
      (
        await http.post<{ data: { signing?: { results?: { ok: boolean; error?: string }[] } } }>("/sales-signing/queue", {
          items: [{ type, params: signParams }],
          signNow: { certificateId, otpCode: otp.trim() || undefined },
        })
      ).data.data,
    onSuccess: (result) => {
      const error = result.signing?.results?.find((r) => !r.ok)?.error;
      if (error) notify.error(error);
      else notify.success("Đã ký số và lưu lên Google Drive");
      setOtp("");
      refresh();
    },
    onError: failed("Ký số không thành công"),
  });
  const enqueue = useMutation({
    mutationFn: async () => (await http.post("/sales-signing/queue", { items: [{ type, params: signParams }] })).data,
    onSuccess: () => {
      notify.success("Đã đưa vào hàng chờ ký — người có quyền ký sẽ ký ở màn Ký số");
      refresh();
    },
    onError: failed("Không đưa được vào hàng chờ"),
  });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.append("file", file);
      return (await http.post<{ data: SignedDocument }>("/sales-signing/source/buyer-upload", body, { params: query })).data.data;
    },
    onSuccess: (row) => {
      if (row.status === "VALID") notify.success("Bản khách ký hợp lệ — đã lưu lên Google Drive");
      else notify.warning("Đã nhận bản khách ký nhưng cần xem lại — xem lý do trong danh sách");
      refresh();
    },
    onError: failed("Không nhận được bản khách ký"),
  });
  const review = useMutation({
    mutationFn: async () => (await http.post(`/sales-signing/items/${reviewing!.row.id}/review`, { accept: reviewing!.accept, note: note.trim() })).data,
    onSuccess: () => {
      notify.success(reviewing?.accept ? "Đã chấp nhận bản khách ký" : "Đã từ chối bản khách ký");
      setReviewing(null);
      setNote("");
      refresh();
    },
    onError: failed("Không lưu được kết quả xem lại"),
  });

  const data = list.data;
  useEffect(() => {
    if (!certificateId && data?.certificates.length) setCertificateId(data.certificates[0].id);
  }, [data, certificateId]);

  const sellers = data?.documents.filter((d) => d.party === "SELLER" && d.status === "SIGNED") ?? [];
  const pending = data?.documents.find((d) => d.party === "SELLER" && (d.status === "PENDING" || d.status === "SIGNING"));
  const buyers = data?.documents.filter((d) => d.party === "BUYER") ?? [];
  const currentSeller = sellers.find((row) => !row.stale);
  const bothSigned = buyers.some((b) => b.parentId === currentSeller?.id && (b.status === "VALID" || b.status === "ACCEPTED"));
  const busy = sign.isPending || upload.isPending || enqueue.isPending;
  const close = () => !busy && onClose();
  const ready = canSign && !!data?.environment && data.canSign && !currentSeller && !!data.certificates.length && pending?.status !== "SIGNING";
  /** Tải file đã ký về máy để gửi khách (Zalo…). */
  const download = async (row: SignedDocument) => {
    try {
      const res = await http.get(`/sales-signing/items/${row.id}/pdf`, { params: { download: 1 }, responseType: "blob" });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = row.fileName ?? `${row.title}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      notify.error(extractApiError(error).message || "Không tải được file");
    }
  };
  const openPdf = (row: SignedDocument) =>
    openPdfInNewTab(async () => (await http.get(`/sales-signing/items/${row.id}/pdf`, { responseType: "blob" })).data as Blob, "file đã ký").catch(
      failed("Không mở được file"),
    );

  return (
    <Modal
      open={open}
      title={title ?? "Ký số chứng từ"}
      width={640}
      onCancel={close}
      maskClosable={!busy}
      closable={!busy}
      footer={
        <Space>
          <Button size="small" onClick={close} disabled={busy}>
            Đóng
          </Button>
          {!currentSeller && !pending && data?.canSign && (
            <Button size="small" type={canSign ? "default" : "primary"} loading={enqueue.isPending} disabled={busy} onClick={() => enqueue.mutate()}>
              Đưa vào hàng chờ ký
            </Button>
          )}
          {canSign && !currentSeller && (
            <Button size="small" type="primary" icon={<SafetyCertificateOutlined />} disabled={!ready || !certificateId} loading={sign.isPending} onClick={() => sign.mutate()}>
              Ký số bên bán
            </Button>
          )}
        </Space>
      }
    >
      {list.isLoading && <Spin />}
      {list.isError && (
        <Alert type="error" showIcon message={extractApiError(list.error).message} action={<Button size="small" onClick={() => list.refetch()}>Tải lại</Button>} />
      )}
      {data && (
        <Space direction="vertical" size={10} style={{ width: "100%" }}>
          {data.environment === "TEST" && <Alert type="warning" showIcon message="Đang ký bằng EasySign thử nghiệm — bản ký không có giá trị pháp lý." />}
          {bothSigned && <Alert type="success" showIcon message="Chứng từ đã có đủ chữ ký hai bên." />}

          {/* ---------- Bên bán ---------- */}
          <Typography.Text strong>Bên bán ký</Typography.Text>
          {!data.environment && <Alert type="warning" showIcon message="Chưa cấu hình ký số. Liên hệ quản trị (Quản trị → Ký số HSM)." />}
          {data.blockedReason && <Alert type="info" showIcon message={data.blockedReason} />}
          {pending && !currentSeller && (
            <Alert
              type={pending.status === "SIGNING" ? "info" : pending.error ? "error" : "info"}
              showIcon
              message={
                pending.status === "SIGNING"
                  ? "Đang ký…"
                  : pending.error
                    ? `Lần ký trước lỗi: ${pending.error}`
                    : "Đang nằm trong hàng chờ ký"
              }
              action={<Link to="/signing/queue">Danh sách chờ ký</Link>}
            />
          )}
          {canSign && data.environment && data.canSign && !currentSeller && pending?.status !== "SIGNING" &&
            (data.certificates.length ? (
              <div>
                <Select
                  size="small"
                  style={{ width: "100%" }}
                  value={certificateId}
                  onChange={setCertificateId}
                  disabled={busy}
                  options={data.certificates.map((c) => ({ value: c.id, label: `${c.label} — ${c.signerName}${c.expired ? " (đã hết hạn)" : ""}` }))}
                />
                {showOtp ? (
                  <Input size="small" style={{ marginTop: 8, width: 200 }} placeholder="Mã OTP" value={otp} onChange={(e) => setOtp(e.target.value)} disabled={busy} inputMode="numeric" />
                ) : (
                  <Button type="link" size="small" style={{ padding: 0 }} onClick={() => setShowOtp(true)}>
                    Tài khoản có bật OTP?
                  </Button>
                )}
                {sign.isPending && (
                  <div style={{ marginTop: 6 }}>
                    <Spin size="small" /> <Typography.Text type="secondary">Đang dựng PDF, gửi EasySign ký và lưu lên Drive…</Typography.Text>
                  </div>
                )}
              </div>
            ) : (
              <Alert type="info" showIcon message="Bạn chưa được gán chứng thư nào để ký. Liên hệ quản trị." />
            ))}
          {!sellers.length && !pending && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có bản bên bán ký" style={{ margin: 0 }} />}
          {sellers.map((row) => (
            <div key={row.id} style={{ borderBottom: "1px solid #f0f0f0", paddingBottom: 6 }}>
              <Space wrap size={6}>
                <a onClick={() => openPdf(row)}>{row.fileName || row.title}</a>
                <Button size="small" icon={<DownloadOutlined />} onClick={() => void download(row)}>
                  Tải file gửi khách
                </Button>
                {row.environment === "TEST" && <Tag color="orange">Thử nghiệm</Tag>}
                {row.stale && <Tag color="volcano">Khác nội dung hiện tại</Tag>}
                {!!row.verification?.warnings?.length && (
                  <Tooltip title={row.verification.warnings.join(" · ")}>
                    <Tag icon={<WarningOutlined />} color="gold">
                      {row.verification.warnings.length} lưu ý
                    </Tag>
                  </Tooltip>
                )}
              </Space>
              <div style={{ fontSize: 12, color: "#64748b" }}>
                {time(row)} · {row.signingCertificate?.label ?? "Chứng thư"} — {cn(row.certificate?.subject)}
              </div>
            </div>
          ))}

          {/* ---------- Khách ký ---------- */}
          <Space style={{ justifyContent: "space-between", width: "100%", marginTop: 6 }}>
            <Typography.Text strong>Khách ký</Typography.Text>
            {canUploadBuyer && (
              <Tooltip title={sellers.length ? "File PDF khách đã ký nhận qua Zalo, email…" : "Bên bán ký trước rồi mới gửi khách ký"}>
                <Upload
                  accept=".pdf,application/pdf"
                  showUploadList={false}
                  disabled={!sellers.length || busy}
                  beforeUpload={(file) => {
                    upload.mutate(file);
                    return false;
                  }}
                >
                  <Button size="small" icon={<UploadOutlined />} disabled={!sellers.length || busy} loading={upload.isPending}>
                    Tải lên bản khách đã ký
                  </Button>
                </Upload>
              </Tooltip>
            )}
          </Space>
          {upload.isPending && (
            <Typography.Text type="secondary">
              <Spin size="small" /> Đang kiểm tra chữ ký của khách (chuỗi chứng thư, thu hồi)…
            </Typography.Text>
          )}
          {!buyers.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa nhận bản khách ký" style={{ margin: 0 }} />}
          {buyers.map((row) => {
            const tag = BUYER_TAG[row.status as BuyerStatus];
            const reasons = row.verification?.reviewReasons ?? [];
            return (
              <div key={row.id} style={{ borderBottom: "1px solid #f0f0f0", paddingBottom: 6 }}>
                <Space wrap size={6}>
                  {row.status === "INVALID" ? <Typography.Text type="secondary">{row.originalFilename}</Typography.Text> : <a onClick={() => openPdf(row)}>{row.fileName || row.title}</a>}
                  <Tag color={tag?.color}>{tag?.label ?? row.status}</Tag>
                  {row.stale && row.status !== "INVALID" && <Tag color="volcano">Ký lên bản cũ</Tag>}
                  {canSign && row.status === "NEEDS_REVIEW" && (
                    <>
                      <Button size="small" icon={<CheckOutlined />} onClick={() => setReviewing({ row, accept: true })}>
                        Chấp nhận
                      </Button>
                      <Button size="small" danger icon={<CloseOutlined />} onClick={() => setReviewing({ row, accept: false })}>
                        Từ chối
                      </Button>
                    </>
                  )}
                </Space>
                <div style={{ fontSize: 12, color: "#64748b" }}>
                  {time(row)} · {row.channel === "CUSTOMER_LINK" ? "Khách tải qua link" : "Nhân viên tải lên"}
                  {row.certificate && ` · ${cn(row.certificate.subject)}${row.signerTaxCode ? ` (MST ${row.signerTaxCode})` : ""}`}
                </div>
                {row.status === "INVALID" && row.error && <div style={{ fontSize: 12, color: "#cf1322" }}>{row.error}</div>}
                {row.status === "NEEDS_REVIEW" && reasons.length > 0 && (
                  <ul style={{ fontSize: 12, color: "#ad6800", margin: "2px 0 0", paddingLeft: 18 }}>
                    {reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                )}
                {row.reviewNote && <div style={{ fontSize: 12, color: "#64748b" }}>Lý do: {row.reviewNote}</div>}
              </div>
            );
          })}
        </Space>
      )}

      <Modal
        open={!!reviewing}
        width={440}
        title={reviewing?.accept ? "Chấp nhận bản khách ký" : "Từ chối bản khách ký"}
        okText={reviewing?.accept ? "Chấp nhận" : "Từ chối"}
        okButtonProps={{ danger: !reviewing?.accept, disabled: note.trim().length < 5 }}
        cancelText="Hủy"
        confirmLoading={review.isPending}
        onOk={() => review.mutate()}
        onCancel={() => !review.isPending && setReviewing(null)}
      >
        <Input.TextArea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
          placeholder={reviewing?.accept ? "VD: Chi nhánh ký bằng chứng thư của công ty mẹ" : "VD: Người ký không phải đại diện của khách"}
        />
      </Modal>
    </Modal>
  );
}
