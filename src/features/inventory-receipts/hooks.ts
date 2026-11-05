import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { extractApiError } from "../../shared/lib/httpError";
import { notify } from "../../shared/lib/notification";
import { InventoryReceiptsApi } from "./api";
import type { GoodsReceiptIssueMode, InventoryReceiptListQuery, StockCardQuery } from "./types";

export function useInventoryReceipts(query: InventoryReceiptListQuery) {
  return useQuery({
    queryKey: ["inventory-receipts", "list", query],
    queryFn: () => InventoryReceiptsApi.list(query),
    placeholderData: (previous) => previous,
  });
}

export function useInventoryReceiptDetail(id?: string) {
  return useQuery({
    queryKey: ["inventory-receipts", "detail", id],
    queryFn: () => InventoryReceiptsApi.detail(id!),
    enabled: Boolean(id),
  });
}

function useRefreshReceipts() {
  const client = useQueryClient();
  return () => {
    client.invalidateQueries({ queryKey: ["inventory-receipts"] });
    client.invalidateQueries({ queryKey: ["purchaseOrders"] });
  };
}

export function useConfirmInventoryReceipt() {
  const refresh = useRefreshReceipts();
  return useMutation({
    mutationFn: ({ id, issueMode }: { id: string; issueMode?: GoodsReceiptIssueMode }) =>
      InventoryReceiptsApi.confirm(id, issueMode),
    onSuccess: (result, variables) => {
      refresh();
      notify.success(
        variables.issueMode === "SELL_ONLY"
          ? "Đã nhập kho: hàng được bán, chưa được xuất. Bấm Mở xuất khi hàng về thật."
          : "Đã xác nhận nhập kho và cộng tồn",
      );
      // Hàng vừa nhập đã được dùng để bù cho đơn bán đang chờ bù (nếu hàng đã tự do).
      const backfills = (result as { holdBackfills?: Array<{ orderNo: string; qty: string }> } | undefined)
        ?.holdBackfills;
      if (backfills?.length) {
        notify.info(`Đã bù hàng cho đơn bán: ${backfills.map((row) => `${row.orderNo} (${row.qty})`).join(", ")}`);
      }
    },
    onError: (error) =>
      notify.error(extractApiError(error).message || "Không xác nhận được phiếu nhập"),
  });
}

export function useReleaseIssueInventoryReceipt() {
  const refresh = useRefreshReceipts();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => InventoryReceiptsApi.releaseIssue(id),
    onSuccess: () => {
      refresh();
      client.invalidateQueries({ queryKey: ["purchaseTerm"] });
      notify.success("Đã mở xuất: hàng của phiếu được xuất kho");
    },
    onError: (error) => notify.error(extractApiError(error).message || "Không mở xuất được"),
  });
}

export function useVoidInventoryReceipt() {
  const refresh = useRefreshReceipts();
  return useMutation({
    mutationFn: (id: string) => InventoryReceiptsApi.void(id),
    onSuccess: () => {
      refresh();
      notify.success("Đã hủy đề nghị nhập hàng");
    },
    onError: (error) =>
      notify.error(extractApiError(error).message || "Không hủy được đề nghị nhập hàng"),
  });
}

export function useStockCard(query: StockCardQuery) {
  return useQuery({
    queryKey: ["inventory-receipts", "stock-card", query],
    queryFn: () => InventoryReceiptsApi.stockCard(query),
    enabled: Boolean(query.warehouseId && query.productId),
    placeholderData: (previous) => previous,
  });
}
