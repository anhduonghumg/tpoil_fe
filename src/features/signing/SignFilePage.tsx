import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Empty, Input, Segmented, Select, Space, Spin, Tag, Tooltip, Typography, Upload } from "antd";
import { FilePdfOutlined, InboxOutlined, LeftOutlined, RightOutlined, SafetyCertificateOutlined, WarningOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { http } from "../../shared/lib/http";
import { extractApiError } from "../../shared/lib/httpError";
import { notify } from "../../shared/lib/notification";
import { openSignedPdf, type SignerCertificate, type SigningList } from "./salesSigningApi";
import "../sales/sales.css";

/** Kích thước ô ký (point PDF) — "Vừa" bằng ô ký của chứng từ hệ thống tự in. */
const SIZES = { S: { width: 120, height: 44 }, M: { width: 158, height: 54 }, L: { width: 210, height: 72 } } as const;
type SizeKey = keyof typeof SIZES;
const VIEW_WIDTH = 620;

type SignedRow = { id: string; fileName: string | null; title: string; verification?: { warnings?: string[] } | null; environment: string | null };

/** Nạp pdf.js khi mở màn (không làm nặng các màn khác). */
async function loadPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
}

/**
 * Module Ký số → Tự ký file: tải một PDF bất kỳ, xem từng trang, bấm (hoặc kéo) để đặt ô chữ ký, chọn chứng
 * thư rồi ký. Bản ký lưu Drive (KY SO / TU KY / năm / tháng), xem lại ở Danh sách chờ ký → Đã ký.
 */
export default function SignFilePage() {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [view, setView] = useState<{ scale: number; width: number; height: number; x0: number; y0: number } | null>(null);
  const [box, setBox] = useState<{ left: number; top: number } | null>(null);
  const [size, setSize] = useState<SizeKey>("M");
  const [certificateId, setCertificateId] = useState<string>();
  const [otp, setOtp] = useState("");
  const [signed, setSigned] = useState<SignedRow | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  const meta = useQuery({
    queryKey: ["signing-files", "meta"],
    queryFn: async () =>
      (await http.get<{ data: { environment: "TEST" | "PRODUCTION" | null; certificates: SignerCertificate[] } }>("/signing/files/meta")).data.data,
  });
  const recent = useQuery({
    queryKey: ["sales-signing", "items", "upload-recent"],
    retry: false,
    queryFn: async () =>
      (await http.get<{ data: SigningList }>("/sales-signing/items", { params: { tab: "signed", sourceType: "UPLOAD", page: 1, pageSize: 8 } })).data.data,
  });
  useEffect(() => {
    if (!certificateId && meta.data?.certificates.length) setCertificateId(meta.data.certificates[0].id);
  }, [meta.data, certificateId]);

  // Mở file mới: nạp PDF, về trang cuối (chỗ ký thường ở cuối).
  useEffect(() => {
    let cancelled = false;
    setPdf(null);
    setBox(null);
    setSigned(null);
    if (!file) return;
    file
      .arrayBuffer()
      .then(loadPdf)
      .then((doc) => {
        if (cancelled) return;
        setPdf(doc);
        setPageNo(doc.numPages);
      })
      .catch(() => notify.error("Không đọc được PDF (file hỏng hoặc có mật khẩu)."));
    return () => {
      cancelled = true;
    };
  }, [file]);

  // Vẽ trang đang chọn.
  useEffect(() => {
    if (!pdf || !canvasRef.current) return;
    let cancelled = false;
    void pdf.getPage(pageNo).then((page) => {
      if (cancelled || !canvasRef.current) return;
      const [x0, y0, x1, y1] = page.view;
      const scale = VIEW_WIDTH / (x1 - x0);
      const viewport = page.getViewport({ scale, rotation: 0 });
      const canvas = canvasRef.current;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      setView({ scale, width: viewport.width, height: viewport.height, x0, y0 });
      // Mặc định: góc dưới-phải trang.
      setBox((current) => current ?? { left: viewport.width - SIZES[size].width * scale - 40, top: viewport.height - SIZES[size].height * scale - 60 });
      void page.render({ canvas, viewport }).promise;
    });
    return () => {
      cancelled = true;
    };
  }, [pdf, pageNo, size]);

  const boxPx = view ? { width: SIZES[size].width * view.scale, height: SIZES[size].height * view.scale } : { width: 0, height: 0 };
  const clamp = useCallback(
    (left: number, top: number) => (view ? { left: Math.max(0, Math.min(left, view.width - boxPx.width)), top: Math.max(0, Math.min(top, view.height - boxPx.height)) } : null),
    [view, boxPx.width, boxPx.height],
  );

  // Đổi cỡ ô: giữ ô nằm trong trang.
  useEffect(() => {
    setBox((current) => (current ? clamp(current.left, current.top) : current));
  }, [size, clamp]);

  const sign = useMutation({
    mutationFn: async () => {
      if (!file || !view || !box) throw new Error("Chọn file và vị trí ký.");
      const body = new FormData();
      body.append("file", file);
      body.append("certificateId", certificateId!);
      body.append("page", String(pageNo));
      // Đổi px trên màn → point PDF, gốc dưới-trái.
      body.append("x", (box.left / view.scale + view.x0).toFixed(2));
      body.append("y", ((view.height - box.top - boxPx.height) / view.scale + view.y0).toFixed(2));
      body.append("width", String(SIZES[size].width));
      body.append("height", String(SIZES[size].height));
      if (otp.trim()) body.append("otpCode", otp.trim());
      return (await http.post<{ data: SignedRow }>("/signing/files/sign", body)).data.data;
    },
    onSuccess: (row) => {
      setSigned(row);
      notify.success("Đã ký và lưu lên Google Drive");
      qc.invalidateQueries({ queryKey: ["sales-signing"] });
    },
    onError: (error) => notify.error(extractApiError(error).message || "Ký không thành công"),
  });

  const certificates = meta.data?.certificates ?? [];
  const notice: { type: "warning" | "info"; text: string } | null = !meta.data
    ? null
    : !meta.data.environment
      ? { type: "warning", text: "Chưa cấu hình ký số (Quản trị → Ký số HSM)." }
      : !certificates.length
        ? { type: "info", text: "Bạn chưa được gán chứng thư nào để ký. Liên hệ quản trị." }
        : meta.data.environment === "TEST"
          ? { type: "warning", text: "Đang ký bằng EasySign thử nghiệm — bản ký không có giá trị pháp lý." }
          : null;
  return (
    <div className="sales-orders-page" style={{ padding: 10, maxWidth: 1100 }}>
      <div className="sales-orders-page-header" style={{ marginBottom: 6 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Ký số <span className="sales-orders-page-separator">/</span> Tự ký file
        </Typography.Title>
      </div>
      {notice && <Alert type={notice.type} showIcon message={notice.text} style={{ marginBottom: 6, padding: "2px 8px", fontSize: 12 }} />}

      <div style={{ display: "grid", gridTemplateColumns: `${VIEW_WIDTH + 2}px 1fr`, gap: 12, alignItems: "start" }}>
        <div>
          {!file ? (
            <Upload.Dragger
              accept=".pdf,application/pdf"
              showUploadList={false}
              beforeUpload={(f) => {
                if (f.size > 8 * 1024 * 1024) notify.error("File quá lớn (tối đa 8 MB).");
                else setFile(f);
                return false;
              }}
              style={{ padding: 24 }}
            >
              <p className="ant-upload-drag-icon">
                <InboxOutlined />
              </p>
              <p>Kéo file PDF vào đây hoặc bấm để chọn (tối đa 8 MB)</p>
            </Upload.Dragger>
          ) : (
            <>
              <Space style={{ marginBottom: 6, width: "100%", justifyContent: "space-between" }}>
                <Space size={4}>
                  <Button size="small" icon={<LeftOutlined />} disabled={!pdf || pageNo <= 1} onClick={() => setPageNo((p) => p - 1)} />
                  <Typography.Text>
                    Trang {pageNo}/{pdf?.numPages ?? "…"}
                  </Typography.Text>
                  <Button size="small" icon={<RightOutlined />} disabled={!pdf || pageNo >= pdf.numPages} onClick={() => setPageNo((p) => p + 1)} />
                </Space>
                <Typography.Text type="secondary" ellipsis style={{ maxWidth: 360 }}>
                  {file.name}
                </Typography.Text>
                <Button size="small" type="link" onClick={() => setFile(null)} disabled={sign.isPending}>
                  Chọn file khác
                </Button>
              </Space>
              <div
                style={{ position: "relative", width: view?.width ?? VIEW_WIDTH, border: "1px solid #d9d9d9", cursor: "crosshair", userSelect: "none" }}
                onClick={(e) => {
                  if (drag.current || !view) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  setBox(clamp(e.clientX - rect.left - boxPx.width / 2, e.clientY - rect.top - boxPx.height / 2));
                }}
                onMouseMove={(e) => {
                  if (!drag.current) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  setBox(clamp(e.clientX - rect.left - drag.current.dx, e.clientY - rect.top - drag.current.dy));
                }}
                onMouseUp={() => setTimeout(() => (drag.current = null))}
                onMouseLeave={() => (drag.current = null)}
              >
                {!pdf && <Spin style={{ position: "absolute", inset: 0, margin: "auto", height: 32 }} />}
                <canvas ref={canvasRef} style={{ display: "block" }} />
                {view && box && (
                  <div
                    title="Kéo để di chuyển ô ký"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      drag.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
                    }}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: "absolute",
                      left: box.left,
                      top: box.top,
                      width: boxPx.width,
                      height: boxPx.height,
                      border: "2px dashed #1677ff",
                      background: "rgba(22,119,255,0.08)",
                      cursor: "move",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 11,
                      color: "#1677ff",
                    }}
                  >
                    Chữ ký số
                  </div>
                )}
              </div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Bấm vào trang để đặt ô ký, kéo ô để chỉnh vị trí.
              </Typography.Text>
            </>
          )}
        </div>

        <Space direction="vertical" size={10} style={{ width: "100%" }}>
          <div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Chứng thư
            </Typography.Text>
            <Select
              size="small"
              style={{ width: "100%" }}
              value={certificateId}
              onChange={setCertificateId}
              notFoundContent="Chưa được gán chứng thư"
              options={certificates.map((c) => ({ value: c.id, label: `${c.label} — ${c.signerName}${c.expired ? " (hết hạn)" : ""}` }))}
            />
          </div>
          <div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Cỡ ô ký
            </Typography.Text>
            <div>
              <Segmented
                size="small"
                value={size}
                onChange={(v) => setSize(v as SizeKey)}
                options={[
                  { value: "S", label: "Nhỏ" },
                  { value: "M", label: "Vừa" },
                  { value: "L", label: "Lớn" },
                ]}
              />
            </div>
          </div>
          <Input size="small" placeholder="Mã OTP (nếu tài khoản bật OTP)" value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" />
          <Button
            type="primary"
            icon={<SafetyCertificateOutlined />}
            disabled={!file || !pdf || !box || !certificateId}
            loading={sign.isPending}
            onClick={() => sign.mutate()}
            block
          >
            Ký số trang {pageNo}
          </Button>
          {signed && (
            <Alert
              type="success"
              showIcon
              message={<a onClick={() => void openSignedPdf(signed.id)}>{signed.fileName ?? signed.title}</a>}
              description={
                signed.verification?.warnings?.length ? (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    <WarningOutlined /> {signed.verification.warnings.join(" · ")}
                  </Typography.Text>
                ) : (
                  "Đã ký và lưu lên Google Drive."
                )
              }
            />
          )}

          <Typography.Text strong style={{ marginTop: 6 }}>
            File tự ký gần đây
          </Typography.Text>
          {recent.isError ? (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Xem ở Danh sách chờ ký → Đã ký.
            </Typography.Text>
          ) : !recent.data?.items.length ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có" style={{ margin: 0 }} />
          ) : (
            recent.data.items.map((row) => (
              <div key={row.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12 }}>
                <FilePdfOutlined />
                <Tooltip title={row.title}>
                  <a onClick={() => void openSignedPdf(row.id)} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                    {row.fileName ?? row.title}
                  </a>
                </Tooltip>
                {row.environment === "TEST" && <Tag color="orange">Thử</Tag>}
              </div>
            ))
          )}
        </Space>
      </div>
    </div>
  );
}
