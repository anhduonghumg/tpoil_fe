import type { WorkspaceMenuItem } from "./types";

// Phân hệ chỉ hiện khi người dùng có ít nhất một quyền nghiệp vụ của phân hệ đó. Trước đây
// Mua hàng, Ngân hàng, Pháp chế, Ban giám đốc không khai báo nên ai đăng nhập cũng thấy.
export const WORKSPACE_PERMISSIONS: Record<string, string[]> = {
  purchase: ["purchases.input.view", "purchases.input.sync", "purchases.view", "purchases.create", "purchases.update", "purchases.approve"],
  // Giám đốc duyệt đề nghị chi nằm trong phân hệ ngân hàng dù không có quyền ngân hàng.
  banking: ["banking.view", "banking.create", "banking.update", "purchases.payment_requests.approve"],
  sales: ["sales.view", "sales.delivery.confirm", "sales.invoice.view", "sales.invoice.issue", "sales.receivable.view", "sales.profitability.view", "sales.credit.manage", "sales.alias.manage"],
  operations: ["operations.view", "operations.road.manage"],
  warehouse: ["operations.view", "operations.warehouse.manage", "sales.delivery.confirm"],
  legal: ["contracts.view", "contracts.create", "contracts.update"],
  // Ban giám đốc: quyền duyệt chi là dấu hiệu riêng của vai trò giám đốc.
  executive: ["purchases.payment_requests.approve"],
  // Phòng HCNS vào đây để quản lý nhân viên, phòng ban dù không có quyền tài khoản.
  admin: ["users.view", "system.rbac.admin", "employees.view", "departments.view"],
};

export function canAccessWorkspace(key: string, permissions: ReadonlySet<string>) {
  if (permissions.has("system.rbac.admin")) return true;
  // Phân hệ chưa khai báo quyền thì ẩn, không mặc định mở cho mọi người.
  const required = WORKSPACE_PERMISSIONS[key] ?? [];
  return required.some((permission) => permissions.has(permission));
}

export function getWorkspaceHome(key: string, permissions?: ReadonlySet<string>) {
  if (permissions && !permissions.has("system.rbac.admin")) {
    if (key === "banking" && !permissions.has("banking.view")) return "/banking/approvals";
    if (key === "operations" && !permissions.has("operations.view")) return "/operations/vehicle-dispatches";
    if (key === "warehouse" && !permissions.has("operations.view")) return permissions.has("sales.delivery.confirm") ? "/sales/deliveries" : "/operations/daily-stock-reconciliation";
    if (key === "sales" && !permissions.has("sales.view")) {
      if (permissions.has("sales.delivery.confirm")) return "/sales/deliveries";
      if (permissions.has("sales.invoice.view") || permissions.has("sales.invoice.issue")) return "/sales/invoices";
      if (permissions.has("sales.receivable.view")) return "/sales/receivables";
      if (permissions.has("sales.profitability.view")) return "/sales/reports";
      if (permissions.has("sales.credit.manage")) return "/sales/credit";
      if (permissions.has("sales.alias.manage")) return "/sales/aliases";
    }
  }
  if (key === "banking") return "/banking";
  if (key === "operations") return "/operations";
  if (key === "warehouse") return "/operations/warehouse-dashboard";
  return "/dashboard";
}

export function getSelectedMenuKey(items: WorkspaceMenuItem[], pathname: string): string | undefined {
  const keys = items.flatMap((item): string[] =>
    item.children?.length
      ? [getSelectedMenuKey(item.children, pathname)].filter((key): key is string => !!key)
      : item.key.startsWith("/") && (pathname === item.key || pathname.startsWith(item.key + "/"))
        ? [item.key]
        : [],
  );
  return keys.sort((a, b) => b.length - a.length)[0];
}

export function getMenuAncestors(items: WorkspaceMenuItem[], selectedKey: string): string[] {
  for (const item of items) {
    if (item.key === selectedKey) return [];
    if (!item.children?.length) continue;
    const childContains = getSelectedMenuKey(item.children, selectedKey) === selectedKey;
    if (childContains) {
      const ancestors = getMenuAncestors(item.children, selectedKey);
      return item.type === "group" ? ancestors : [item.key, ...ancestors];
    }
  }
  return [];
}
