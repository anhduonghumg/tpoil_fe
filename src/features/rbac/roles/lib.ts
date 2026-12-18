import { DEFAULT_WORKSPACES } from "../../workspaces/defaults";
import { WORKSPACE_PERMISSIONS } from "../../workspaces/navigation";

export const ADMIN_PERMISSION = "system.rbac.admin";

/** Thứ tự nhóm quyền theo luồng nghiệp vụ, danh mục và quản trị để sau. */
const MODULE_ORDER = [
  "sales",
  "purchases",
  "banking",
  "operations",
  "contracts",
  "customers",
  "products",
  "priceBulletins",
  "users",
  "roles",
  "employees",
  "departments",
  "system",
];

export function moduleRank(moduleCode: string) {
  const index = MODULE_ORDER.indexOf(moduleCode);
  return index < 0 ? MODULE_ORDER.length : index;
}

/**
 * Chia nhỏ các nhóm nhiều quyền theo công việc, để người phân quyền dò theo nghiệp vụ thay vì
 * theo mã. Quyền chưa khai báo ở đây rơi vào mục "Khác" cuối nhóm, không bị mất.
 */
const MODULE_SECTIONS: Record<string, Array<{ label: string; codes: string[] }>> = {
  sales: [
    {
      label: "Đơn bán",
      codes: ["sales.view", "sales.create", "sales.update", "sales.submit", "sales.recall", "sales.delete", "sales.cancel", "sales.quickentry.use", "sales.withdraw.create", "sales.alias.manage"],
    },
    { label: "Duyệt đơn", codes: ["sales.approve_order", "sales.approve_price", "sales.approve_credit", "sales.approve_exception", "sales.oversell", "sales.quota_manage"] },
    { label: "Kho & giao hàng", codes: ["sales.delivery.confirm", "sales.delivery.return", "sales.delivery.void", "sales.reconcile"] },
    { label: "Hóa đơn & công nợ", codes: ["sales.invoice.view", "sales.invoice.issue", "sales.receivable.view", "sales.receivable.allocate", "sales.credit.manage"] },
    { label: "Báo cáo & chính sách", codes: ["sales.profitability.view", "sales.discount.manage"] },
    { label: "Chứng từ", codes: ["sales.sign", "sales.document.track", "sales.document.confirm"] },
  ],
  purchases: [
    { label: "Hóa đơn đầu vào (mọi pháp nhân)", codes: ["purchases.input.view", "purchases.input.sync"] },
    { label: "Đơn mua", codes: ["purchases.view", "purchases.create", "purchases.update", "purchases.cancel", "purchases.print"] },
    { label: "Duyệt", codes: ["purchases.approve", "purchases.reject", "purchases.payment_requests.approve"] },
  ],
  operations: [
    { label: "Chung", codes: ["operations.view", "operations.warehouse.manage", "operations.road.manage", "operations.partners.manage"] },
    { label: "Thuê tàu & giá vốn TERM", codes: ["operations.charter.manage", "operations.charter.vessel_documents.override", "operations.term_costs.post", "operations.payment_requests.approve"] },
  ],
};

/** Gom quyền của một nhóm vào các mục; nhóm không chia mục thì trả về một mục không tiêu đề. */
export function sectionize<T extends { code: string }>(moduleCode: string, permissions: T[]) {
  const sections = MODULE_SECTIONS[moduleCode];
  if (!sections) return [{ label: "", permissions }];
  const byCode = new Map(permissions.map((permission) => [permission.code, permission]));
  const used = new Set<string>();
  const result = sections
    .map((section) => ({
      label: section.label,
      permissions: section.codes.flatMap((code) => {
        const permission = byCode.get(code);
        if (!permission) return [];
        used.add(code);
        return [permission];
      }),
    }))
    .filter((section) => section.permissions.length);
  const rest = permissions.filter((permission) => !used.has(permission.code));
  return rest.length ? [...result, { label: "Khác", permissions: rest }] : result;
}

/** Quyền "xem" đứng đầu nhóm vì là quyền nền để mở phân hệ; còn lại theo mã. */
export function permissionRank(code: string) {
  return code.endsWith(".view") && code.split(".").length === 2 ? 0 : 1;
}

/**
 * Phân hệ (workspace) mà một tập quyền mở được, dùng đúng quy tắc của menu bên trái
 * (WORKSPACE_PERMISSIONS) để màn phân quyền và màn hình người dùng thấy luôn khớp nhau.
 */
export function workspacesUnlocked(codes: Iterable<string>) {
  const set = new Set(codes);
  if (set.has(ADMIN_PERMISSION)) return { all: true, names: [] as string[] };
  const names = DEFAULT_WORKSPACES.filter((workspace) =>
    (WORKSPACE_PERMISSIONS[workspace.key] ?? []).some((code) => set.has(code)),
  ).map((workspace) => workspace.name);
  return { all: false, names };
}

/**
 * Quyền "làm việc" của từng phân hệ (theo tiền tố mã). Có quyền vào phân hệ mà không có quyền nào
 * ở đây ngoài quyền xem thì coi là chỉ xem.
 */
const WORKSPACE_ACTION_PREFIXES: Record<string, string[]> = {
  purchase: ["purchases."],
  banking: ["banking.", "purchases.payment_requests.approve", "operations.payment_requests.approve"],
  sales: ["sales."],
  operations: ["operations.charter.", "operations.road.", "operations.partners.", "operations.term_costs."],
  warehouse: ["operations.warehouse.", "sales.delivery."],
  legal: ["contracts."],
  executive: ["purchases.payment_requests.approve"],
  admin: ["users.", "roles.", "employees.", "departments.", "system."],
};

const isViewOnly = (code: string) => code.split(".").pop() === "view";

export type WorkspaceAccessLevel = "act" | "view" | "none";

/** Mức vào từng phân hệ của một tập quyền: thao tác được, chỉ xem, hay không vào được. */
export function workspaceAccess(codes: Iterable<string>) {
  const list = [...codes];
  const set = new Set(list);
  const all = set.has(ADMIN_PERMISSION);
  return DEFAULT_WORKSPACES.map((workspace) => {
    const prefixes = WORKSPACE_ACTION_PREFIXES[workspace.key] ?? [];
    const related = list.filter((code) => prefixes.some((prefix) => code.startsWith(prefix)));
    const canEnter = all || (WORKSPACE_PERMISSIONS[workspace.key] ?? []).some((code) => set.has(code));
    const level: WorkspaceAccessLevel = all
      ? "act"
      : !canEnter
        ? "none"
        : related.some((code) => !isViewOnly(code))
          ? "act"
          : "view";
    return { key: workspace.key, name: workspace.name, level, count: related.length };
  });
}

/** Thứ tự phòng ban theo sơ đồ công ty, dùng để xếp vai trò. */
const DEPARTMENT_ORDER = [
  "Ban Giám đốc",
  "Phòng Kinh doanh",
  "Phòng Vận hành",
  "Phòng Tài chính kế toán",
  "Phòng HCNS",
  "Phòng Hành chính nhân sự",
  "Phòng Pháp chế",
  "Phòng Công nghệ thông tin",
];

/**
 * Mô tả vai trò viết dạng "Phòng X - Bộ phận: việc được làm". Tách ra phòng (để gom nhóm), bộ phận
 * và mô tả ngắn; mô tả không theo mẫu thì xếp vào nhóm cuối, giữ nguyên nội dung.
 */
export function splitRoleDesc(desc?: string | null) {
  const text = desc?.trim() ?? "";
  const colon = text.indexOf(":");
  const unit = colon < 0 ? "" : text.slice(0, colon).trim();
  const summary = colon < 0 ? text : text.slice(colon + 1).trim();
  const index = unit ? DEPARTMENT_ORDER.findIndex((name) => unit.startsWith(name)) : -1;
  const department = index < 0 ? "" : DEPARTMENT_ORDER[index];
  // Phần sau tên phòng ("- Tàu & Xe", ", phụ trách ...") là bộ phận.
  const subUnit = index < 0 ? unit : unit.slice(department.length).replace(/^[\s,–-]+/, "").trim();
  return { department, subUnit, summary, rank: index < 0 ? DEPARTMENT_ORDER.length : index };
}

/**
 * Thứ bậc để xếp vai trò trong nhóm phòng: giám đốc, trưởng phòng, kế toán trưởng trước; rồi phó,
 * quản lý bộ phận; nhân viên sau cùng. Số lớn đứng trước.
 */
export function leadRank(name: string) {
  const text = name.trim().toLocaleLowerCase("vi");
  if (/^(giám đốc|trưởng phòng|kế toán trưởng|quản trị)/.test(text)) return 2;
  if (/^(phó|quản lý|trưởng)/.test(text)) return 1;
  return 0;
}
