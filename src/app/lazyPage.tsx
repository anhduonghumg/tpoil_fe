import { Suspense, lazy, useEffect, useState, type ComponentType } from "react";
import { Button, Result, Spin } from "antd";

type PageModule<P> = { default: ComponentType<P> };

const RELOAD_KEY = "tpoil:chunk-reload-at";
const RELOAD_GAP_MS = 30_000;
const loaders: Array<() => Promise<unknown>> = [];

/** Chỉ hiện vòng chờ khi tải lâu hơn một nhịp, để chuyển màn nhanh không bị nháy. */
function PageFallback() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 150);
    return () => clearTimeout(timer);
  }, []);
  return visible ? (
    <div role="status" aria-label="Đang tải màn hình" style={{ display: "grid", placeItems: "center", minHeight: 240 }}>
      <Spin />
    </div>
  ) : null;
}

function ChunkError() {
  return (
    <Result
      status="warning"
      title="Chưa tải được màn hình này"
      subTitle="Mạng bị gián đoạn hoặc hệ thống vừa cập nhật bản mới."
      extra={<Button size="small" type="primary" onClick={() => window.location.reload()}>Tải lại trang</Button>}
    />
  );
}

/**
 * Hệ thống vừa lên bản mới thì file của bản cũ không còn: tải lại trang một lần để lấy bản mới.
 * Vừa tải lại mà vẫn lỗi, hoặc đang mất mạng, thì báo cho người dùng thay vì tải lại mãi.
 */
function shouldReload() {
  if (!navigator.onLine) return false;
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_GAP_MS) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

/** Màn chỉ tải mã khi được mở. Mỗi màn có vùng chờ riêng nên khung menu không bị ẩn khi chuyển màn. */
export function lazyPage<P extends object = object>(load: () => Promise<PageModule<P>>): ComponentType<P> {
  loaders.push(load);
  const Page = lazy<ComponentType<any>>(() =>
    load().catch(() => {
      if (shouldReload()) {
        window.location.reload();
        return new Promise<PageModule<P>>(() => undefined);
      }
      return { default: ChunkError as ComponentType<any> };
    }),
  );
  return function LazyPage(props: P) {
    return (
      <Suspense fallback={<PageFallback />}>
        <Page {...props} />
      </Suspense>
    );
  };
}

/**
 * Sau khi màn đầu đã hiện, tải dần các màn còn lại lúc máy rảnh để lần mở sau có ngay.
 * Bỏ qua khi người dùng bật tiết kiệm dữ liệu hoặc mạng di động chậm.
 */
export function preloadPagesWhenIdle() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData || /(^|-)(2g|3g)$/.test(connection?.effectiveType ?? "")) return;
  const idle = (run: () => void) =>
    "requestIdleCallback" in window ? window.requestIdleCallback(run, { timeout: 5_000 }) : setTimeout(run, 500);
  const queue = [...loaders];
  const next = () => {
    const load = queue.shift();
    if (!load || !navigator.onLine) return;
    // Tải trước thất bại thì thôi: lúc mở màn thật sẽ thử lại và báo lỗi.
    void load().then(() => idle(next), () => undefined);
  };
  setTimeout(() => idle(next), 4_000);
}
