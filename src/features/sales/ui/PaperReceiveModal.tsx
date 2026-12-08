import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, DatePicker, Image, Input, Modal, Space, Table, Tabs, Tag, Typography, Upload } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CameraOutlined, InboxOutlined, StopOutlined } from "@ant-design/icons";
import dayjs, { type Dayjs } from "dayjs";
import { type PaperScanResult, usePaperScan } from "../documentCheckApi";
import { scanImage, scanPdf, scanVideoFrame } from "../paperScan";

type Row = {
  key: string;
  source: string;
  thumbnail?: string;
  /** UNREAD: trang không đọc được mã — cho gõ số in. PENDING: đang gửi. */
  result: PaperScanResult["result"] | "UNREAD" | "PENDING";
  scan?: PaperScanResult;
};

const RESULT_TAG: Record<Row["result"], { color: string; label: string }> = {
  RECEIVED: { color: "green", label: "Đã nhận" },
  OUTDATED: { color: "red", label: "Bản cũ" },
  DUPLICATE: { color: "default", label: "Đã nhận trước đó" },
  INTERNAL: { color: "gold", label: "Bản lưu nội bộ" },
  INACTIVE: { color: "default", label: "Không còn phát sinh" },
  NOT_FOUND: { color: "red", label: "Không có lần in này" },
  INVALID: { color: "red", label: "Mã không hợp lệ" },
  UNREAD: { color: "orange", label: "Không đọc được QR" },
  PENDING: { color: "processing", label: "Đang ghi…" },
};

/** Tiếng "bíp" ngắn khi camera bắt được mã (không cần file âm thanh). */
function beep(ok: boolean) {
  try {
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    tone.frequency.value = ok ? 880 : 300;
    tone.connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.12);
    tone.onended = () => void audio.close();
  } catch {
    /* trình duyệt chặn âm thanh: bỏ qua */
  }
}

/**
 * Nhận bản giấy khách ký gửi về: kéo cả xấp scan (PDF / ảnh), quét từng tờ bằng camera, hoặc gõ số in dưới mã (#123).
 * Mã QR đọc ngay trên trình duyệt, ghi nhận đã nhận luôn; mỗi tờ một kết quả (đã nhận, bản cũ, trùng, bản nội bộ…).
 */
export function PaperReceiveModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const scan = usePaperScan();
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [tab, setTab] = useState("file");
  const [progress, setProgress] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const sent = useRef(new Set<string>());

  useEffect(() => {
    if (open) return;
    setRows([]);
    setNote("");
    setDate(dayjs());
    setProgress(null);
    sent.current.clear();
  }, [open]);

  const upsert = (key: string, patch: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  /** Gửi các mã (kèm khóa dòng tương ứng) lên máy chủ; cập nhật kết quả từng dòng. */
  const submit = useCallback(
    async (entries: { key: string; code: string }[]) => {
      if (!entries.length) return [];
      const response = await scan.mutateAsync({ codes: entries.map((e) => e.code), date: date.format("YYYY-MM-DD"), note: note.trim() || undefined });
      entries.forEach((entry, index) => upsert(entry.key, { result: response.results[index].result, scan: response.results[index] }));
      return response.results;
    },
    [scan, date, note],
  );

  // ---------- File scan ----------
  const handleFiles = async (files: File[]) => {
    for (const file of files) {
      const pending: { key: string; code: string }[] = [];
      const add = (page: number, code: string | null, thumbnail: string, total: number) => {
        const key = `${file.name}#${page}#${Date.now()}`;
        const source = total > 1 ? `${file.name} · trang ${page}` : file.name;
        const duplicate = code && sent.current.has(code);
        if (code && !duplicate) {
          sent.current.add(code);
          pending.push({ key, code });
        }
        setRows((current) => [
          ...current,
          {
            key,
            source,
            thumbnail,
            result: code ? (duplicate ? "DUPLICATE" : "PENDING") : "UNREAD",
            scan: duplicate ? { code, result: "DUPLICATE", message: "Trùng trong lần quét này." } : undefined,
          },
        ]);
      };
      try {
        if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
          await scanPdf(file, (page, total) => {
            setProgress(`Đang đọc ${file.name}: trang ${page.page}/${total}`);
            add(page.page, page.code, page.thumbnail, total);
          });
        } else {
          setProgress(`Đang đọc ${file.name}`);
          const page = await scanImage(file);
          add(1, page.code, page.thumbnail, 1);
        }
        await submit(pending);
      } catch {
        setRows((current) => [...current, { key: `${file.name}#err#${Date.now()}`, source: file.name, result: "UNREAD" }]);
      }
    }
    setProgress(null);
  };

  // ---------- Camera ----------
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [streaming, setStreaming] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [last, setLast] = useState<Row | null>(null);
  const stream = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setStreaming(false);
  };
  const startCamera = async () => {
    setCameraError(null);
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream.current;
        await videoRef.current.play();
      }
      setStreaming(true);
    } catch {
      setCameraError("Không mở được camera. Cho phép trang dùng camera (trang phải chạy https hoặc localhost).");
    }
  };
  useEffect(() => {
    if (!open || tab !== "camera") stopCamera();
  }, [open, tab]);
  useEffect(() => {
    if (!streaming) return;
    let busy = false;
    const timer = window.setInterval(async () => {
      if (busy || !videoRef.current || !canvasRef.current) return;
      const code = scanVideoFrame(videoRef.current, canvasRef.current);
      if (!code || sent.current.has(code)) return;
      busy = true;
      sent.current.add(code);
      const key = `camera#${Date.now()}`;
      const row: Row = { key, source: "Camera", result: "PENDING" };
      setRows((current) => [row, ...current]);
      try {
        const [result] = await submit([{ key, code }]);
        beep(result?.result === "RECEIVED");
        setLast({ ...row, result: result.result, scan: result });
      } catch {
        sent.current.delete(code);
      } finally {
        busy = false;
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [streaming, submit]);

  // ---------- Gõ số in ----------
  const submitManual = async (value: string, key?: string) => {
    const code = value.trim();
    if (!code) return;
    const rowKey = key ?? `manual#${Date.now()}`;
    if (!key) setRows((current) => [{ key: rowKey, source: `Gõ tay ${code}`, result: "PENDING" }, ...current]);
    else upsert(rowKey, { result: "PENDING", source: `${rows.find((r) => r.key === key)?.source ?? ""} · gõ ${code}` });
    await submit([{ key: rowKey, code }]).catch(() => upsert(rowKey, { result: "UNREAD" }));
    setManual("");
  };

  const columns: ColumnsType<Row> = [
    {
      title: "Nguồn",
      width: 200,
      render: (_, row) => (
        <Space size={6}>
          {row.thumbnail && <Image src={row.thumbnail} width={28} preview={{ mask: null }} />}
          <span className="data-grid-clip" style={{ fontSize: 12 }}>
            {row.source}
          </span>
        </Space>
      ),
    },
    { title: "Kết quả", width: 150, render: (_, row) => <Tag color={RESULT_TAG[row.result].color}>{RESULT_TAG[row.result].label}</Tag> },
    { title: "Chứng từ", width: 190, render: (_, row) => row.scan?.documentNo ?? "" },
    { title: "Khách", width: 110, render: (_, row) => row.scan?.customerCode ?? "" },
    { title: "Tháng", width: 72, render: (_, row) => (row.scan?.month ? dayjs(`${row.scan.month}-01`).format("MM/YYYY") : "") },
    {
      title: "Ghi chú",
      render: (_, row) =>
        row.result === "UNREAD" ? (
          <Input.Search
            size="small"
            placeholder="Gõ số in dưới mã, VD 123"
            enterButton="Nhận"
            style={{ maxWidth: 240 }}
            onSearch={(value) => void submitManual(value, row.key)}
          />
        ) : (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {row.scan?.message ?? (row.scan?.printNo ? `In lần ${row.scan.printNo}${row.scan.version ? ` · bản ${row.scan.version}` : ""}` : "")}
          </Typography.Text>
        ),
    },
  ];

  const count = (result: Row["result"]) => rows.filter((row) => row.result === result).length;

  return (
    <Modal
      open={open}
      title="Nhận bản giấy khách ký"
      width={980}
      onCancel={() => {
        stopCamera();
        onClose();
      }}
      footer={
        <Button size="small" onClick={onClose}>
          Xong
        </Button>
      }
      destroyOnHidden
    >
      <Space direction="vertical" size={8} style={{ width: "100%" }}>
        <Space size={8} wrap>
          <span style={{ fontSize: 12 }}>Ngày nhận</span>
          <DatePicker size="small" format="DD/MM/YYYY" allowClear={false} value={date} onChange={(value) => value && setDate(value)} />
          <Input size="small" style={{ width: 320 }} placeholder="Ghi chú (VD: thư chuyển phát ngày 05/12)" value={note} onChange={(event) => setNote(event.target.value)} />
        </Space>
        <Tabs
          size="small"
          activeKey={tab}
          onChange={setTab}
          items={[
            {
              key: "file",
              label: "Tải file scan",
              children: (
                <Upload.Dragger
                  multiple
                  accept=".pdf,image/*"
                  showUploadList={false}
                  disabled={!!progress}
                  beforeUpload={(file, list) => {
                    // Gọi một lần cho cả loạt (file cuối của loạt).
                    if (file === list[list.length - 1]) void handleFiles(list as unknown as File[]);
                    return false;
                  }}
                >
                  <p className="ant-upload-drag-icon" style={{ marginBottom: 4 }}>
                    <InboxOutlined />
                  </p>
                  <p style={{ margin: 0 }}>Kéo thả file scan (PDF nhiều trang, ảnh JPG/PNG) — đọc mã QR ở góc dưới phải từng trang</p>
                  {progress && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{progress}</Typography.Text>}
                </Upload.Dragger>
              ),
            },
            {
              key: "camera",
              label: "Quét bằng camera",
              children: (
                <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <div style={{ width: 360, height: 270, background: "#111", borderRadius: 8, overflow: "hidden", position: "relative", flex: "none" }}>
                    <video ref={videoRef} muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", display: streaming ? "block" : "none" }} />
                    {!streaming && (
                      <div style={{ color: "#bbb", display: "flex", alignItems: "center", justifyContent: "center", height: "100%", fontSize: 12 }}>Camera đang tắt</div>
                    )}
                    <canvas ref={canvasRef} style={{ display: "none" }} />
                  </div>
                  <Space direction="vertical" size={8}>
                    {streaming ? (
                      <Button size="small" icon={<StopOutlined />} onClick={stopCamera}>
                        Tắt camera
                      </Button>
                    ) : (
                      <Button size="small" type="primary" icon={<CameraOutlined />} onClick={() => void startCamera()}>
                        Bật camera
                      </Button>
                    )}
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      Đưa mã QR ở góc dưới phải tờ giấy vào khung; bắt được mã sẽ kêu “bíp” và ghi nhận ngay.
                    </Typography.Text>
                    {cameraError && <Alert type="error" showIcon message={cameraError} style={{ padding: "2px 8px", fontSize: 12 }} />}
                    {last && (
                      <div style={{ fontSize: 13 }}>
                        <Tag color={RESULT_TAG[last.result].color}>{RESULT_TAG[last.result].label}</Tag> {last.scan?.documentNo}{" "}
                        {last.scan?.customerCode ? `· ${last.scan.customerCode}` : ""}
                        {last.scan?.message ? <div style={{ fontSize: 12, color: "#8c8c8c" }}>{last.scan.message}</div> : null}
                      </div>
                    )}
                  </Space>
                </div>
              ),
            },
            {
              key: "manual",
              label: "Gõ số in",
              children: (
                <Space direction="vertical" size={4}>
                  <Input.Search
                    size="small"
                    style={{ width: 300 }}
                    placeholder="Số in dưới mã QR, VD 123 hoặc #123"
                    enterButton="Nhận"
                    value={manual}
                    onChange={(event) => setManual(event.target.value)}
                    onSearch={(value) => void submitManual(value)}
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    Dùng khi mã QR bị mờ, rách: số in (#…) in ngay cạnh mã.
                  </Typography.Text>
                </Space>
              ),
            },
          ]}
        />
        {rows.length > 0 && (
          <>
            <Typography.Text style={{ fontSize: 12 }}>
              {rows.length} tờ · <b style={{ color: "#389e0d" }}>đã nhận {count("RECEIVED")}</b>
              {count("OUTDATED") ? ` · bản cũ ${count("OUTDATED")}` : ""}
              {count("DUPLICATE") ? ` · trùng ${count("DUPLICATE")}` : ""}
              {count("UNREAD") ? ` · không đọc được ${count("UNREAD")}` : ""}
              {count("INTERNAL") + count("INACTIVE") + count("NOT_FOUND") + count("INVALID")
                ? ` · khác ${count("INTERNAL") + count("INACTIVE") + count("NOT_FOUND") + count("INVALID")}`
                : ""}
            </Typography.Text>
            <Table<Row> size="small" className="sales-grid" rowKey="key" columns={columns} dataSource={rows} pagination={false} scroll={{ y: 320 }} />
          </>
        )}
      </Space>
    </Modal>
  );
}
