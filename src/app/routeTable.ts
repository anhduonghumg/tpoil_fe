import { matchRoutes, type RouteObject } from "react-router-dom";

// Bảng route của ứng dụng, router đăng ký khi khởi tạo. Để ở file riêng cho AppLayout tra cứu
// mà không phải import router (router lại import AppLayout).
let appRoutes: RouteObject[] = [];

export function registerAppRoutes(routes: RouteObject[]) {
  appRoutes = routes;
}

/** Khớp đường dẫn với route thật; null nếu không có màn nào (sẽ ra trang "không tìm thấy"). */
export function matchAppPage(path: string) {
  const matches = matchRoutes(appRoutes, path);
  if (!matches?.length) return null;
  const leaf = matches[matches.length - 1].route;
  // Route chỉ để nhóm các màn con (không có trang riêng) thì không mở được.
  if (leaf.children?.length && !leaf.children.some((child) => child.index)) return null;
  return matches;
}
