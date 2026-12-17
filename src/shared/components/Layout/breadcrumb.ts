import { matchAppPage } from "../../../app/routeTable";

// Đoạn đường dẫn chỉ để nhóm màn (không có trang riêng) hoặc là thao tác: hiện chữ, không bấm.
const SEGMENT_LABELS: Record<string, string> = {
  settings: "Cài đặt",
  sales: "Bán hàng",
  purchase: "Mua hàng",
  "commercial-purchases": "Mua thương mại",
  "purchase-invoices": "Hóa đơn NCC",
  "invoice-changes": "Điều chỉnh hóa đơn",
  "ship-charters": "Thuê tàu",
  operations: "Vận hành",
  signing: "Ký số",
  create: "Tạo mới",
  new: "Tạo mới",
  edit: "Sửa",
};

// Tên trang chi tiết theo màn danh sách đứng trước mã/id.
const DETAIL_TITLES: Record<string, string> = {
  "purchase-orders": "Chi tiết đơn mua",
  "purchase-invoices": "Chi tiết hóa đơn NCC",
  "purchase-terms": "Chi tiết mua kỳ hạn",
};

export type BreadcrumbCrumb = { title: string; path: string; clickable: boolean };

/**
 * Breadcrumb tiếng Việt cho một đường dẫn. Chỉ đoạn có màn thật mới bấm được (đoạn chỉ để nhóm như
 * "/settings" sẽ ra trang "không tìm thấy"). Đoạn không có tên tiếng Việt thì bỏ qua, không in chữ gốc.
 */
export function buildBreadcrumb(pathname: string, labelOf: (path: string) => string | undefined): BreadcrumbCrumb[] {
  const segs = pathname.split("/").filter(Boolean);
  const paths = ["/", ...segs.map((_, index) => "/" + segs.slice(0, index + 1).join("/"))];
  const crumbs: BreadcrumbCrumb[] = [];
  paths.forEach((path, index) => {
    const isLast = index === paths.length - 1;
    const parts = path.split("/").filter(Boolean);
    const lastSeg = decodeURIComponent(parts[parts.length - 1] || "");
    const prevSeg = parts[parts.length - 2] || "";
    const matches = matchAppPage(path);
    // Đoạn là giá trị tham số route (mã, id…) chứ không phải chữ cố định của đường dẫn.
    const isParam = !!matches?.some((match) => Object.values(match.params).includes(lastSeg));

    let title =
      labelOf(path) || SEGMENT_LABELS[lastSeg] || (isParam ? DETAIL_TITLES[prevSeg] || "Chi tiết" : undefined);
    if (!title) {
      if (!isLast) return;
      title = "Chi tiết";
    }
    const crumb = { title, path, clickable: !isLast && !!matches };
    // Cùng tên với mục trước (VD "/" và "/dashboard" đều là Tổng quan): giữ mục sau, không lặp chữ.
    if (crumbs[crumbs.length - 1]?.title === title) crumbs[crumbs.length - 1] = crumb;
    else crumbs.push(crumb);
  });
  return crumbs;
}
