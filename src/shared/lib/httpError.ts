// shared/lib/httpError.ts

export type ApiErrorInfo = {
  code?: string;
  /** Câu hiển thị cho người dùng, luôn có nội dung. */
  message: string;
  status?: number;
  /** Mã yêu cầu của backend, để đối chiếu log khi báo lỗi máy chủ. */
  requestId?: string;
};

/** Thông điệp chỉ là một mã kỹ thuật (VD: "PAYMENT_REQUEST_NOT_FOUND"), không phải câu cho người đọc. */
const RAW_CODE = /^[A-Z][A-Z0-9_]+$/;

/** Dịch mã kỹ thuật theo đuôi mã. Mã gốc vẫn được giữ trong ngoặc để tra cứu khi cần. */
const CODE_SUFFIXES: Array<[RegExp, string]> = [
  [/_NOT_FOUND$/, "Không tìm thấy dữ liệu, có thể đã bị xóa hoặc thay đổi. Tải lại trang rồi thử lại."],
  [/_REQUIRED$/, "Còn thiếu thông tin bắt buộc."],
  [/_(INVALID|INVALID_[A-Z_]+)$|^INVALID_/, "Dữ liệu không hợp lệ."],
  [/_FORBIDDEN$/, "Bạn không có quyền thực hiện thao tác này."],
  [/_MISMATCH$/, "Dữ liệu không khớp nhau."],
  [/_(EXISTS|DUPLICATE)$/, "Dữ liệu đã tồn tại."],
  [/_ALREADY_[A-Z_]+$/, "Chứng từ đã được xử lý trước đó. Tải lại trang để xem trạng thái mới."],
  [/_NOT_(DRAFT|EDITABLE|PENDING|APPROVED|POSTED|RETURNED|READY|AWAITING_[A-Z_]+|[A-Z]+ABLE)$/, "Chứng từ không còn ở trạng thái cho phép thao tác này. Tải lại trang để xem trạng thái mới."],
  [/_(CANCELLED)$/, "Chứng từ đã bị hủy."],
  [/_EMPTY$/, "Chưa có dữ liệu để xử lý."],
  [/_NOT_SUPPORTED$|^ONLY_/, "Thao tác hoặc định dạng này chưa được hỗ trợ."],
];

const CODE_MESSAGES: Record<string, string> = {
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này.",
  NOT_FOUND: "Không tìm thấy dữ liệu.",
  CONFLICT: "Dữ liệu vừa bị người khác thay đổi. Tải lại trang rồi thử lại.",
  RATE_LIMIT: "Thao tác quá nhanh, vui lòng thử lại sau ít giây.",
  DB_DUPLICATE: "Dữ liệu bị trùng với bản ghi đã có.",
  DB_FOREIGN_KEY: "Dữ liệu đang được dùng ở nơi khác hoặc tham chiếu tới dữ liệu không tồn tại.",
  DB_NOT_FOUND: "Không tìm thấy dữ liệu, có thể đã bị xóa.",
  GOODS_ORIGIN_CODE_EXISTS: "Mã nguồn đã tồn tại.",
  GOODS_ORIGIN_IN_USE: "Nguồn này đã được chọn trong đơn TERM, không xóa được.",
};

/** Câu tiếng Anh mặc định từ framework/Prisma: coi như không có thông điệp, dùng câu theo mã. */
const GENERIC_ENGLISH = new Set([
  "Internal Server Error",
  "Validation failed",
  "Bad Request",
  "Forbidden",
  "Not Found",
  "Conflict",
  "Duplicate value violates unique constraint",
  "Foreign key constraint failed",
  "Record not found",
  "Forbidden resource",
]);

function friendlyFromCode(raw: string) {
  const exact = CODE_MESSAGES[raw];
  if (exact) return exact;
  const suffix = CODE_SUFFIXES.find(([pattern]) => pattern.test(raw));
  return suffix ? `${suffix[1]} (${raw})` : `Thao tác không thực hiện được (${raw}).`;
}

/**
 * Chuyển lỗi API (axios) thành một câu người dùng đọc được. Backend trả
 * `{ message, error: { code, details }, requestId }`; nhiều chỗ ném mã thô hoặc câu tiếng Anh
 * mặc định, nên ở đây dịch theo mã / trạng thái thay vì in nguyên văn.
 */
export function extractApiError(err: any): ApiErrorInfo {
  const response = err?.response;
  if (!response) {
    if (err?.code === "ECONNABORTED") return { message: "Máy chủ phản hồi quá lâu. Vui lòng thử lại." };
    if (err?.isAxiosError || err?.code === "ERR_NETWORK") {
      return { message: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại." };
    }
    return { message: err?.message || "Có lỗi xảy ra" };
  }

  const status: number | undefined = response.status;
  const r = response.data;
  // Tải file (responseType blob) hoặc proxy trả HTML: không đọc được thân lỗi.
  if (!r || typeof r !== "object" || r instanceof Blob) {
    if (status === 403) return { status, message: CODE_MESSAGES.FORBIDDEN };
    if (status && status >= 500) return { status, message: "Máy chủ gặp lỗi khi xử lý. Vui lòng thử lại sau." };
    return { status, message: "Có lỗi xảy ra" };
  }

  const nestedMessage = r.message;
  const code: string | undefined = r.error?.code ?? nestedMessage?.code;
  const details = r.error?.details;
  const requestId: string | undefined = r.requestId;
  const base = { code, status, requestId };

  // Lỗi kiểm tra dữ liệu: liệt kê từng lỗi.
  const validation = Array.isArray(details?.messages) ? details.messages : Array.isArray(details?.errors) ? details.errors : null;
  if ((code === "VALIDATION_ERROR" || code === "VALIDATION") && validation?.length) {
    return { ...base, message: `Dữ liệu không hợp lệ:\n${validation.join("\n")}` };
  }
  if (code === "CONFLICT" && Array.isArray(details?.fields)) {
    return { ...base, message: `Trùng dữ liệu tại: ${details.fields.join(", ")}` };
  }

  const text: string | undefined =
    typeof nestedMessage === "string"
      ? nestedMessage
      : Array.isArray(nestedMessage)
        ? nestedMessage.join("\n")
        : nestedMessage?.message || r.error?.message;

  if (text && RAW_CODE.test(text)) return { ...base, message: friendlyFromCode(text) };
  if (text && !GENERIC_ENGLISH.has(text)) return { ...base, message: text };

  if (status && status >= 500) {
    return {
      ...base,
      message: `Máy chủ gặp lỗi khi xử lý. Vui lòng thử lại; nếu vẫn lỗi, báo quản trị${requestId ? ` kèm mã ${requestId}` : ""}.`,
    };
  }
  if (code && CODE_MESSAGES[code]) {
    const target = Array.isArray(details?.target) ? ` (${details.target.join(", ")})` : "";
    return { ...base, message: CODE_MESSAGES[code] + target };
  }
  if (status === 403) return { ...base, message: CODE_MESSAGES.FORBIDDEN };
  if (status === 404) return { ...base, message: CODE_MESSAGES.NOT_FOUND };
  return { ...base, message: text || "Có lỗi xảy ra" };
}

/** Lỗi phiên đăng nhập: đã có hộp thoại "Phiên đã hết hạn" lo, không báo thêm. */
export function isAuthError(err: any) {
  const code = err?.response?.data?.error?.code;
  return err?.response?.status === 401 && (code === "SESSION_EXPIRED" || code === "NOT_AUTHENTICATED" || code === "UNAUTHORIZED");
}
