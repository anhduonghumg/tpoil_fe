import { apiCall } from "../../shared/lib/api";
import type { GoodsOrigin, UpsertGoodsOriginPayload } from "./types";

const unwrap = (payload: any) => payload?.data ?? payload;

export const GoodsOriginsApi = {
  /** Danh mục ngắn: lấy hết một lần, lọc ở client. */
  list: () =>
    apiCall<any>("goodsOrigins.list", { query: { page: 1, pageSize: 500 } }).then(
      (r) => (unwrap(r.data)?.items ?? []) as GoodsOrigin[],
    ),

  create: (data: UpsertGoodsOriginPayload) =>
    apiCall<any>("goodsOrigins.create", { data }).then((r) => unwrap(r.data) as GoodsOrigin),

  update: (id: string, data: UpsertGoodsOriginPayload) =>
    apiCall<any>("goodsOrigins.update", { params: { id }, data }).then((r) => unwrap(r.data) as GoodsOrigin),

  delete: (id: string) => apiCall<any>("goodsOrigins.delete", { params: { id } }).then((r) => unwrap(r.data)),
};
