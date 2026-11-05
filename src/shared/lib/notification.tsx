import { extractApiError, isAuthError } from "./httpError";
import {notification } from "antd";
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  InfoCircleOutlined,
  ExclamationCircleOutlined,
} from "@ant-design/icons";

/**
 * Icon mặc định cho từng loại thông báo
 */
const ICONS = {
  success: <CheckCircleOutlined style={{ color: "#10b981" }} />,
  error: <CloseCircleOutlined style={{ color: "#ef4444" }} />,
  info: <InfoCircleOutlined style={{ color: "#0ea5e9" }} />,
  warning: <ExclamationCircleOutlined style={{ color: "#f59e0b" }} />,
};

type NotiPlacement = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";

interface NotifyOptions {
  title?: string;
  description?: string;
  placement?: NotiPlacement;
  duration?: number;
}

/**
 * Notification API chuẩn hoá
 */
export const notify = {
  success: (message: string, opts: NotifyOptions = {}) =>
    notification.open({
      message: opts.title || "Thành công",
      description: message,
      icon: ICONS.success,
      placement: opts.placement || "topRight",
      duration: opts.duration ?? 3,
      style: { borderLeft: "4px solid #10b981" },
    }),
  error: (message: string, opts: NotifyOptions = {}) =>
    notification.open({
      // Cùng nội dung thì thay thông báo cũ thay vì xếp chồng (vd. lỗi vừa báo ở hook lại báo ở màn).
      key: `error:${opts.title || ""}:${message}`,
      message: opts.title || "Lỗi",
      description: <span style={{ whiteSpace: "pre-line" }}>{message}</span>,
      icon: ICONS.error,
      placement: opts.placement || "topRight",
      // Lỗi dài (nhiều dòng kiểm tra dữ liệu) cần thời gian đọc hơn.
      duration: opts.duration ?? (message.length > 120 || message.includes("\n") ? 8 : 5),
      style: { borderLeft: "4px solid #ef4444" },
    }),
  info: (message: string, opts: NotifyOptions = {}) =>
    notification.open({
      message: opts.title || "Thông tin",
      description: message,
      icon: ICONS.info,
      placement: opts.placement || "topRight",
      duration: opts.duration ?? 3,
      style: { borderLeft: "4px solid #0ea5e9" },
    }),
  warning: (message: string, opts: NotifyOptions = {}) =>
    notification.open({
      message: opts.title || "Cảnh báo",
      description: message,
      icon: ICONS.warning,
      placement: opts.placement || "topRight",
      duration: opts.duration ?? 4,
      style: { borderLeft: "4px solid #f59e0b" },
    }),
};

const NOTIFIED = Symbol.for("tpoil.apiErrorNotified");

/** Lỗi này đã được báo cho người dùng chưa (để các lớp bắt lỗi phía sau không báo lại). */
export function wasErrorNotified(error: unknown) {
  return Boolean(error && typeof error === "object" && (error as any)[NOTIFIED]);
}

export function markErrorNotified(error: unknown) {
  if (error && typeof error === "object") {
    try {
      Object.defineProperty(error, NOTIFIED, { value: true, configurable: true });
    } catch {
      /* đối tượng bị đóng băng: chấp nhận có thể báo trùng */
    }
  }
}

/**
 * Báo một lỗi API cho người dùng, mỗi lỗi một lần. Dùng trong `catch` thay cho
 * `notify.error(e.message)` — `e.message` của axios chỉ là "Request failed with status code 400".
 * `fallback` chỉ dùng khi lỗi không có nội dung đọc được (VD: lỗi không phải từ API).
 */
export function notifyApiError(error: unknown, fallback?: string, opts: NotifyOptions = {}) {
  if (isAuthError(error) || wasErrorNotified(error)) return;
  markErrorNotified(error);
  const info = extractApiError(error);
  const message = info.message === "Có lỗi xảy ra" && fallback ? fallback : info.message;
  notify.error(message, opts);
}
