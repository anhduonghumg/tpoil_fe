import jsQR from "jsqr";

/**
 * Đọc mã QR trên bản giấy khách ký gửi về (Theo dõi chứng từ) ngay trên trình duyệt — máy chủ không phải xử lý ảnh.
 * Mã nằm ở lề dưới bên phải mỗi trang, cạnh ~1 cm: thử vùng góc dưới trước (nhanh, rõ), không thấy thì cả trang, rồi
 * xoay 180° (trang scan ngược).
 */

/** Mã của hệ thống: "TPCT:<số lần in>:<chữ ký>". */
export const isPaperCode = (text: string) => /^TPCT:\d+:[0-9a-f]{8}$/i.test(text.trim());

function decode(canvas: HTMLCanvasElement, region?: { x: number; y: number; w: number; h: number }) {
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const { x, y, w, h } = region ?? { x: 0, y: 0, w: canvas.width, h: canvas.height };
  const image = context.getImageData(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  const found = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
  return found && isPaperCode(found.data) ? found.data.trim() : null;
}

/** Tìm mã trên một trang đã vẽ ra canvas. */
export function findCodeOnCanvas(canvas: HTMLCanvasElement): string | null {
  const { width, height } = canvas;
  return (
    decode(canvas, { x: width * 0.6, y: height * 0.85, w: width * 0.4, h: height * 0.15 }) ??
    decode(canvas, { x: 0, y: 0, w: width * 0.4, h: height * 0.15 }) ?? // trang scan ngược: mã lên góc trên trái
    decode(canvas, { x: 0, y: height * 0.6, w: width, h: height * 0.4 }) ??
    decode(canvas)
  );
}

export type PageScan = { page: number; code: string | null; thumbnail: string };

function thumbnailOf(canvas: HTMLCanvasElement) {
  const thumb = document.createElement("canvas");
  const scale = 140 / canvas.width;
  thumb.width = 140;
  thumb.height = Math.round(canvas.height * scale);
  thumb.getContext("2d")!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  return thumb.toDataURL("image/jpeg", 0.7);
}

/** Mỗi trang của file PDF scan: vẽ ~200 dpi rồi đọc mã. */
export async function scanPdf(file: File, onPage?: (scan: PageScan, total: number) => void): Promise<PageScan[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const results: PageScan[] = [];
  try {
    for (let index = 1; index <= doc.numPages; index++) {
      const page = await doc.getPage(index);
      const viewport = page.getViewport({ scale: 200 / 72 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const scan = { page: index, code: findCodeOnCanvas(canvas), thumbnail: thumbnailOf(canvas) };
      results.push(scan);
      onPage?.(scan, doc.numPages);
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  return results;
}

/** Ảnh chụp / scan (JPG, PNG…), mỗi ảnh một trang. */
export async function scanImage(file: File): Promise<PageScan> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  // Ảnh điện thoại rất lớn: thu về ~2400 px cạnh dài là đủ đọc mã 1 cm.
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { page: 1, code: findCodeOnCanvas(canvas), thumbnail: thumbnailOf(canvas) };
}

/** Một khung hình camera → mã (nếu có). */
export function scanVideoFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): string | null {
  if (!video.videoWidth) return null;
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d", { willReadFrequently: true })!.drawImage(video, 0, 0);
  return decode(canvas);
}
