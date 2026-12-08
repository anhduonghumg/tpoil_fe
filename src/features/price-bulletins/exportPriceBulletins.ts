import dayjs from "dayjs";
import { exportToExcel, type ExportColumn } from "../../shared/lib/exportExcel";
import { PriceBulletinsApi } from "./api";
import type { PriceBulletinListItem, PriceBulletinListQuery } from "./types";

/** Tối đa bấy nhiêu bảng giá một lần xuất — mỗi tuần vài bảng, đủ cho nhiều năm. */
const EXPORT_LIMIT = 2000;

const STATUS_LABEL: Record<string, string> = { PUBLISHED: "Đã phát hành", DRAFT: "Nháp", VOID: "Hủy bỏ" };

/** Trạng thái gửi Bộ, cùng quy tắc với nhãn cột "Gửi Bộ" trên màn hình. */
function moitLabel(b: PriceBulletinListItem) {
  if (b.status !== "PUBLISHED") return "";
  const last = b.emailLogs?.[0];
  if (last?.status === "FAILED" && (!b.moitEmailSentAt || new Date(last.createdAt) > new Date(b.moitEmailSentAt))) return "Gửi lỗi";
  return b.moitEmailSentAt ? "Đã gửi" : "Chưa gửi";
}

type ExportRow = {
  bulletin: PriceBulletinListItem;
  productCode: string;
  productName: string;
  prices: Map<string, number>;
};

/**
 * Xuất danh sách bảng giá theo đúng bộ lọc đang xem (mọi trang, không chỉ trang hiện tại):
 * mỗi dòng là một mặt hàng của một bảng giá, giá mỗi vùng một cột — giá để dạng số cho tính toán được.
 * Trả về số bảng giá đã xuất.
 */
export async function exportPriceBulletins(filters: PriceBulletinListQuery) {
  const { page: _page, pageSize: _size, ...rest } = filters;
  const result = await PriceBulletinsApi.list({ ...rest, page: 1, pageSize: EXPORT_LIMIT });
  const bulletins = result?.items ?? [];
  if (!bulletins.length) return 0;

  const regions = new Map<string, { id: string; code: string; name: string }>();
  const rows: ExportRow[] = [];
  for (const b of bulletins) {
    const byProduct = new Map<string, ExportRow>();
    for (const it of b.items ?? []) {
      regions.set(it.region.id, it.region);
      const row = byProduct.get(it.product.id) ?? { bulletin: b, productCode: it.product.code, productName: it.product.name, prices: new Map() };
      row.prices.set(it.region.id, Number(it.price));
      byProduct.set(it.product.id, row);
    }
    // Bảng giá chưa có mặt hàng nào vẫn ra một dòng, để không lặng lẽ mất khỏi file.
    if (!byProduct.size) rows.push({ bulletin: b, productCode: "", productName: "", prices: new Map() });
    rows.push(...byProduct.values());
  }

  const day = (v?: string | null) => (v ? dayjs(v).format("DD/MM/YYYY") : "");
  const columns: ExportColumn<ExportRow>[] = [
    { key: "decisionNo", label: "Số QĐ", accessor: (r) => r.bulletin.decisionNo ?? "" },
    { key: "effectiveFrom", label: "Áp dụng từ", accessor: (r) => day(r.bulletin.effectiveFrom) },
    { key: "effectiveTo", label: "Đến", accessor: (r) => day(r.bulletin.effectiveTo) },
    { key: "status", label: "Trạng thái", accessor: (r) => STATUS_LABEL[r.bulletin.status] ?? r.bulletin.status },
    { key: "productCode", label: "Mã hàng" },
    { key: "productName", label: "Mặt hàng" },
    ...[...regions.values()]
      .sort((a, b) => a.code.localeCompare(b.code, "vi"))
      .map<ExportColumn<ExportRow>>((r) => ({ key: `price:${r.code}`, label: `Giá ${r.name}`, accessor: (row) => row.prices.get(r.id) ?? "" })),
    { key: "moit", label: "Gửi Bộ", accessor: (r) => moitLabel(r.bulletin) },
    { key: "moitAt", label: "Lúc gửi Bộ", accessor: (r) => (r.bulletin.moitEmailSentAt ? dayjs(r.bulletin.moitEmailSentAt).format("HH:mm DD/MM/YYYY") : "") },
    { key: "moitTo", label: "Gửi Bộ tới", accessor: (r) => r.bulletin.moitEmailSentTo ?? "" },
  ];

  await exportToExcel(rows, columns, "bang-gia");
  return bulletins.length;
}
