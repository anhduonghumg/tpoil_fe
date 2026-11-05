import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { isAuthError } from "./httpError";
import { markErrorNotified, notifyApiError } from "./notification";

/**
 * Tắt báo lỗi tự động cho một truy vấn / thao tác: `meta: { silentError: true }`.
 * Dùng khi màn hình tự hiển thị lỗi tại chỗ (VD: ô kiểm tra mã trùng).
 */
declare module "@tanstack/react-query" {
  interface Register {
    queryMeta: { silentError?: boolean; errorTitle?: string };
    mutationMeta: { silentError?: boolean; errorTitle?: string };
  }
}

/** Lỗi do mất kết nối / máy chủ 5xx: khi màn đang có dữ liệu cũ thì không làm phiền mỗi lần tải lại ngầm. */
function isTransient(error: any) {
  const status = error?.response?.status;
  return !error?.response || (typeof status === "number" && status >= 500);
}

/**
 * Trước đây QueryClient không có chỗ bắt lỗi chung: hook nào quên `onError`, nút nào gọi API
 * không `catch` thì lỗi chỉ nằm trong console (phải F12 mới thấy). Từ nay:
 * - Thao tác (mutation) lỗi mà hook không tự xử lý → báo lỗi.
 * - Tải dữ liệu lỗi → báo "Không tải được dữ liệu", trừ lỗi tạm thời khi đã có dữ liệu cũ.
 * Mỗi lỗi chỉ báo một lần; `catch` ở màn hình gọi `notifyApiError` sẽ không báo lại.
 */
export function createAppQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (query.meta?.silentError || isAuthError(error)) return;
        if (query.state.data !== undefined && isTransient(error)) return;
        notifyApiError(error, undefined, { title: query.meta?.errorTitle ?? "Không tải được dữ liệu" });
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        // Hook đã có onError riêng thì nó tự báo; chỉ đánh dấu để lưới cuối không báo trùng.
        if (mutation.options.onError || mutation.meta?.silentError) {
          markErrorNotified(error);
          return;
        }
        notifyApiError(error, undefined, mutation.meta?.errorTitle ? { title: mutation.meta.errorTitle } : {});
      },
    }),
  });
}

let installed = false;

/**
 * Lưới cuối: lời gọi API ngoài React Query (gọi thẳng apiCall trong nút bấm) mà không `catch`
 * thì trình duyệt phát "unhandledrejection". Lỗi API chưa ai báo sẽ được báo ở đây.
 */
export function installUnhandledApiErrorReporter() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("unhandledrejection", (event) => {
    const reason: any = event.reason;
    if (!reason?.isAxiosError) return;
    notifyApiError(reason);
  });
}
