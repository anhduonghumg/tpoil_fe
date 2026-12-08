// features/price-bulletins/api.ts
import { apiCall } from "../../shared/lib/api";
import { http } from "../../shared/lib/http";
import { ApiResponse, Paged } from "../departments/types";
import type {
  PriceBulletinDetail,
  PriceBulletinListItem,
  PriceBulletinListQuery,
  CreatePriceBulletinPayload,
  UpdatePriceBulletinPayload,
  ProductOption,
  RegionOption,
  MoitEmailSetting,
  MoitEmailDraft,
  MoitSenderInput,
} from "./types";

export const PriceBulletinsApi = {
  list: ({ productIds, ...query }: PriceBulletinListQuery) =>
    apiCall<ApiResponse<Paged<PriceBulletinListItem>>>("priceBulletins.list", {
      // Danh sách mặt hàng gửi dạng "id1,id2" cho chắc, khỏi phụ thuộc cách tuần tự hóa mảng trên URL.
      query: { ...query, productIds: productIds?.length ? productIds.join(",") : undefined } as any,
    }).then((r) => r.data!.data),

  detail: (id: string) =>
    apiCall<ApiResponse<PriceBulletinDetail>>("priceBulletins.detail", {
      params: { id },
    }).then((r) => (r.data!.data ?? r.data) as any),

  create: (data: CreatePriceBulletinPayload) =>
    apiCall<ApiResponse<any>>("priceBulletins.create", { data }).then(
      (r) => (r.data!.data ?? r.data) as any,
    ),

  update: (id: string, data: UpdatePriceBulletinPayload) =>
    apiCall<ApiResponse<any>>("priceBulletins.update", {
      params: { id },
      data,
    }).then((r) => (r.data!.data ?? r.data) as any),

  publish: (id: string) =>
    apiCall<ApiResponse<any>>("priceBulletins.publish", {
      params: { id },
    }).then((r) => (r.data!.data ?? r.data) as any),

  void: (id: string) =>
    apiCall<ApiResponse<any>>("priceBulletins.void", { params: { id } }).then(
      (r) => (r.data!.data ?? r.data) as any,
    ),

  /**
   * Ảnh thông báo giá và quyết định điều chỉnh giá, dựng từ chính bảng giá này.
   * Dùng http trực tiếp vì apiCall không hỗ trợ responseType blob.
   */
  noticePng: (id: string) =>
    http
      .request<Blob>({ method: "GET", url: `/price-bulletins/${id}/notice.png`, responseType: "blob" })
      .then((response) => response.data),

  decisionPdf: (id: string) =>
    http
      .request<Blob>({ method: "GET", url: `/price-bulletins/${id}/decision.pdf`, responseType: "blob" })
      .then((response) => response.data),

  /** Email nhận quyết định điều chỉnh giá của Bộ Công Thương (cài đặt chung). */
  moitSetting: () =>
    apiCall<ApiResponse<MoitEmailSetting>>("priceBulletins.moitSetting").then((r) => (r.data!.data ?? r.data) as any as MoitEmailSetting),

  /** Đăng nhập thử hộp thư gửi, không gửi thư. Sai thì máy chủ trả lỗi nguyên văn (VD 535). */
  testMoitSender: (data: MoitSenderInput) =>
    apiCall<ApiResponse<{ ok: boolean; from: string | null }>>("priceBulletins.testMoitSender", { data }).then(
      (r) => (r.data!.data ?? r.data) as any as { ok: boolean; from: string | null },
    ),

  saveMoitSetting: (data: { to: string[]; cc: string[]; sender?: MoitSenderInput }) =>
    apiCall<ApiResponse<MoitEmailSetting>>("priceBulletins.saveMoitSetting", { data }).then(
      (r) => (r.data!.data ?? r.data) as any as MoitEmailSetting,
    ),

  /** Thư soạn sẵn để xác nhận trước khi gửi: người nhận, tiêu đề, tên file, lần gửi trước. */
  moitDraft: (id: string) =>
    apiCall<ApiResponse<MoitEmailDraft>>("priceBulletins.moitDraft", { params: { id } }).then(
      (r) => (r.data!.data ?? r.data) as any as MoitEmailDraft,
    ),

  sendMoit: (id: string, data: { to: string[]; cc: string[]; subject: string; body?: string }) =>
    apiCall<ApiResponse<{ sentAt: string }>>("priceBulletins.sendMoit", { params: { id }, data }).then(
      (r) => (r.data!.data ?? r.data) as any,
    ),

  /** Mặt hàng được phép lên bảng giá, đã sắp đúng thứ tự của mẫu văn bản. */
  productsSelect: () =>
    apiCall<ApiResponse<ProductOption[]>>("priceBulletins.productsSelect").then(
      (r) => r.data!.data ?? [],
    ),

  regionsSelect: (keyword = "") =>
    apiCall<ApiResponse<RegionOption[]>>("priceBulletins.regionsSelect", {
      query: { keyword },
    }).then((r) => r.data!.data ?? []),

  // =========================
  // PDF Import
  // =========================
  importPdfPreview: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiCall<ApiResponse<{ runId: string }>>(
      "priceBulletins.importPdfPreview",
      {
        data: formData,
      },
    ).then((r) => r.data!.data);
  },

  importPdfStatus: (runId: string) =>
    apiCall<ApiResponse<{ status: string; error?: string }>>(
      "priceBulletins.importPdfStatus",
      {
        params: { runId },
      },
    ).then((r) => r.data!.data),

  getImportPreviewData: (runId: string) =>
    apiCall<ApiResponse<any>>("priceBulletins.getImportPreviewData", {
      params: { runId },
    }).then((r) => r.data!.data),

  updatePreviewLine: (runId: string, rowNo: number, data: any) =>
    apiCall<ApiResponse<any>>("priceBulletins.updatePreviewLine", {
      params: { runId, rowNo },
      data,
    }).then((r) => r.data!.data),

  importPdfCommit: (data: {
    effectiveFrom: string;
    isOverride: boolean;
    lines: any[];
  }) =>
    apiCall<ApiResponse<any>>("priceBulletins.importPdfCommit", {
      data,
    }).then((r) => r.data!.data),
};
