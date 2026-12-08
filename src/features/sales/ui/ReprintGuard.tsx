import React, { useCallback, useState } from "react";
import { Alert, Input, Modal, Radio, Space, Typography } from "antd";
import dayjs from "dayjs";
import { http } from "../../../shared/lib/http";
import { extractApiError } from "../../../shared/lib/httpError";
import { notify } from "../../../shared/lib/notification";

export type ReprintReason = "LOST_MAIL" | "CUSTOMER_REQUEST" | "CONTENT_CHANGED" | "INTERNAL_COPY" | "OTHER";
/** Lý do người dùng chọn khi in lại — gửi kèm lệnh in (query hoặc body). */
export type ReprintChoice = { reason: ReprintReason; note?: string };

type PrintedItem = {
  documentNo: string;
  printCount: number;
  lastPrintedAt: string | null;
  lastPrintedBy: string | null;
  mailedAt: string | null;
  paperReceivedAt: string | null;
  completeChannel: "PAPER" | "DIGITAL" | null;
  stale: boolean;
};
type ReprintRequired = { message: string; internalOnly: boolean; reasons: Record<ReprintReason, string>; items: PrintedItem[] };

/** Máy chủ từ chối in vì chứng từ đã in / đã gửi khách (Theo dõi chứng từ): lấy chi tiết để hỏi lý do. */
function reprintRequired(error: unknown): ReprintRequired | null {
  const response = (error as { response?: { status?: number; data?: any } } | null)?.response;
  const data = response?.data;
  if (response?.status !== 409 || data?.error?.code !== "PRINT_REASON_REQUIRED") return null;
  const details = data.error.details ?? {};
  return {
    message: typeof data.message === "string" ? data.message : extractApiError(error).message,
    internalOnly: Boolean(details.internalOnly),
    reasons: details.reasons ?? {},
    items: details.items ?? [],
  };
}

/** Tải PDF qua GET (có lý do in lại nếu có) — dùng với openPdfInNewTab để bắt được lỗi máy chủ. */
export function fetchPdf(url: string, params: Record<string, string | undefined>) {
  const clean = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ""));
  return http.request<Blob>({ method: "GET", url, params: clean, responseType: "blob" }).then((response) => response.data);
}

const day = (value: string | null) => (value ? dayjs(value).format("DD/MM/YYYY") : null);

/**
 * Chặn in trùng bản giấy: chạy lệnh in; máy chủ báo chứng từ đã in / đã gửi khách thì hiện lịch sử và bắt chọn lý do,
 * rồi in lại kèm lý do. Lỗi khác ném tiếp cho nơi gọi báo như cũ.
 *
 *   const reprint = useReprintGuard();
 *   reprint.run((choice) => openPdfInNewTab(() => fetchPdf(url, { ...choice }), "đơn"))
 *   … {reprint.modal}
 */
export function useReprintGuard() {
  const [pending, setPending] = useState<{ info: ReprintRequired; retry: (choice: ReprintChoice) => Promise<unknown> } | null>(null);
  const [reason, setReason] = useState<ReprintReason | undefined>();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const ask = (info: ReprintRequired, retry: (choice: ReprintChoice) => Promise<unknown>) => {
    setPending({ info, retry });
    setReason(info.internalOnly ? "INTERNAL_COPY" : undefined);
    setNote("");
  };

  /** true: đã in; false: đang hỏi lý do in lại (đừng đóng màn đang chứa hộp hỏi). */
  const run = useCallback(async (print: (choice?: ReprintChoice) => Promise<unknown>) => {
    try {
      await print();
      return true;
    } catch (error) {
      const info = reprintRequired(error);
      if (!info) throw error;
      ask(info, print);
      return false;
    }
  }, []);

  const confirm = async () => {
    if (!pending || !reason) return;
    setBusy(true);
    try {
      // Gọi ngay trong cú bấm: tab PDF mở được, không bị chặn pop-up.
      await pending.retry({ reason, note: note.trim() || undefined });
      setPending(null);
    } catch (error) {
      const info = reprintRequired(error);
      if (info) ask(info, pending.retry);
      else notify.error(extractApiError(error).message || "Không in được");
    } finally {
      setBusy(false);
    }
  };

  const info = pending?.info;
  const choices = info ? (Object.entries(info.reasons) as [ReprintReason, string][]).filter(([key]) => !info.internalOnly || key === "INTERNAL_COPY") : [];
  const modal = (
    <Modal
      open={!!pending}
      title="In lại chứng từ đã in"
      width={560}
      okText="In lại"
      cancelText="Hủy"
      okButtonProps={{ size: "small", disabled: !reason || (reason === "OTHER" && !note.trim()) }}
      cancelButtonProps={{ size: "small" }}
      confirmLoading={busy}
      onOk={() => void confirm()}
      onCancel={() => setPending(null)}
      destroyOnHidden
    >
      {info ? (
        <Space direction="vertical" size={8} style={{ width: "100%" }}>
          <Alert type={info.internalOnly ? "info" : "warning"} showIcon message={info.message} />
          <div style={{ maxHeight: 200, overflow: "auto", fontSize: 12 }}>
            {info.items.map((item) => (
              <div key={item.documentNo} style={{ padding: "3px 0", borderBottom: "1px solid #f0f0f0" }}>
                <Typography.Text strong style={{ fontSize: 12 }}>
                  {item.documentNo}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {[
                    item.printCount ? `đã in ${item.printCount} lần` : null,
                    item.lastPrintedAt ? `lần cuối ${dayjs(item.lastPrintedAt).format("DD/MM HH:mm")}${item.lastPrintedBy ? ` (${item.lastPrintedBy})` : ""}` : null,
                    item.mailedAt ? `gửi thư ${day(item.mailedAt)}` : null,
                    item.paperReceivedAt ? `khách ký nhận ${day(item.paperReceivedAt)}` : null,
                    item.completeChannel === "DIGITAL" ? "khách đã ký số đủ" : null,
                    item.stale ? "nội dung đã đổi sau lần in" : null,
                  ]
                    .filter(Boolean)
                    .map((part) => ` · ${part}`)
                    .join("")}
                </Typography.Text>
              </div>
            ))}
          </div>
          <Radio.Group value={reason} onChange={(event) => setReason(event.target.value)}>
            <Space direction="vertical" size={2}>
              {choices.map(([key, label]) => (
                <Radio key={key} value={key}>
                  {label}
                </Radio>
              ))}
            </Space>
          </Radio.Group>
          <Input.TextArea
            size="small"
            rows={2}
            maxLength={500}
            value={note}
            placeholder={reason === "OTHER" ? "Ghi rõ lý do (bắt buộc)" : "Ghi chú (không bắt buộc)"}
            onChange={(event) => setNote(event.target.value)}
          />
        </Space>
      ) : null}
    </Modal>
  );
  return { run, modal };
}
