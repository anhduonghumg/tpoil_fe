import dayjs from "dayjs";
import type { OrderTemplateColumn, OrderTemplateContent } from "../types";

/**
 * Dựng trang in đơn đặt hàng theo mẫu của NCC: khung chung (đầu Thiên Phúc, quốc hiệu, ngày, tiêu đề, Kính gửi,
 * bảng hàng, tổng, ô ký) + phần riêng của mẫu (căn cứ & các bên, câu mở đầu, cột, điều khoản, ô ký).
 * Dùng cho cả bản in đơn và xem trước khi sửa mẫu.
 */

export type OrderPrintLine = {
  productName: string;
  qtyLiter?: number | null;
  retailPriceVndPerLiter?: number | null;
  discountVndPerLiter?: number | null;
  unitPriceVndPerLiter?: number | null;
  amountVnd?: number | null;
  warehouseText?: string | null;
};

export type OrderPrintDoc = {
  documentNo: string;
  documentDate?: string | null;
  supplierName: string;
  deliveryLocation?: string | null;
  totalQtyLiter?: number | null;
  totalAmountVnd?: number | null;
  lines: OrderPrintLine[];
};

const esc = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const money = (value?: number | null, digits = 0) =>
  value === null || value === undefined || Number.isNaN(Number(value))
    ? ""
    : new Intl.NumberFormat("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number(value));

/** Chỗ điền chưa có số liệu ({…}) tô vàng để người lập thấy mà sửa. */
const markHoles = (html: string) => html.replace(/\{([a-z0-9_]+)\}/g, '<mark class="hole">{$1}</mark>');

const cellOf = (col: OrderTemplateColumn, line: OrderPrintLine, doc: OrderPrintDoc, laycan?: string | null) => {
  switch (col.key) {
    case "product":
      return { text: esc(line.productName), cls: "" };
    case "qty":
      return { text: money(line.qtyLiter), cls: "right" };
    case "retail":
      return { text: money(line.retailPriceVndPerLiter), cls: "right" };
    case "discount":
      return { text: money(line.discountVndPerLiter), cls: "right" };
    case "unitPrice": {
      const v = Number(line.unitPriceVndPerLiter ?? 0);
      return { text: money(v, Number.isInteger(v) ? 0 : 2), cls: "right" };
    }
    case "amount":
      return { text: money(line.amountVnd), cls: "right" };
    case "warehouse":
      return { text: esc(line.warehouseText ?? doc.deliveryLocation ?? ""), cls: "center" };
    case "laycan":
      return { text: esc(laycan ?? ""), cls: "center" };
    default:
      return { text: "", cls: "" };
  }
};

/** Dòng "BÊN A: …" / "Đơn vị đặt hàng: …" in đậm phần tên như mẫu. */
const baseLine = (line: string) => {
  const m = line.match(/^(BÊN [AB]\s*:|Đơn vị đặt hàng\s*:)(.*)$/i);
  if (m) return `<p>${esc(m[1])}<b>${markHoles(esc(m[2]))}</b></p>`;
  return `<p>${markHoles(esc(line))}</p>`;
};

export function renderOrderContentHtml(doc: OrderPrintDoc, content: OrderTemplateContent) {
  const cols = content.columns;
  const date = doc.documentDate ? dayjs(doc.documentDate) : dayjs();
  const rows = doc.lines
    .map((line, i) => {
      const cells = cols.map((c) => {
        const v = cellOf(c, line, doc, content.laycan);
        return `<td class="${v.cls}">${v.text}</td>`;
      });
      return `<tr><td class="center">${i + 1}</td>${cells.join("")}</tr>`;
    })
    .join("");
  const totalCells = cols.map((c, i) =>
    c.key === "qty"
      ? `<td class="right">${money(doc.totalQtyLiter)}</td>`
      : c.key === "amount"
        ? `<td class="right">${money(doc.totalAmountVnd)}</td>`
        : i === 0
          ? `<td class="center">Tổng cộng</td>`
          : "<td></td>",
  );
  // Điều khoản có 3 dấu cách trở lên ở giữa: in hai phần trên cùng một dòng (phần sau ở nửa phải, như Excel).
  const clauses = content.clauses
    .map((c) => {
      const parts = c.trim().split(/\s{3,}/);
      if (parts.length === 2) return `<p class="split"><span>${markHoles(esc(parts[0]))}</span><span>${markHoles(esc(parts[1]))}</span></p>`;
      return /^\s*\d+\.\d+/.test(c) || /^[-+•]/.test(c.trim()) ? `<p class="sub">${markHoles(esc(c))}</p>` : `<p>${markHoles(esc(c))}</p>`;
    })
    .join("");
  const sign = (s: string) => esc(s).replace(/\n/g, "<br/>");
  return `
    <section class="page order-custom">
      <div class="top">
        <div>
          <div class="bold">CÔNG TY TNHH VT&TMXD Thiên Phúc</div>
          <div>Số: ${esc(doc.documentNo)}</div>
        </div>
        <div class="national">
          <div class="bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
          <div class="bold">Độc lập - Tự do - Hạnh phúc</div>
        </div>
      </div>
      <div class="date">Thanh Hóa, ngày ${date.format("DD")} tháng ${date.format("MM")} năm ${date.format("YYYY")}</div>
      <h1>${markHoles(esc(content.title)).replace(/\n/g, "<br/>")}</h1>
      <p class="center">Kính gửi: <b>${esc(doc.supplierName)}</b></p>
      ${content.bases.map(baseLine).join("")}
      ${content.intro ? `<p>${markHoles(esc(content.intro))}</p>` : ""}
      <table>
        <thead><tr><th style="width:34px">TT</th>${cols.map((c) => `<th>${esc(c.label)}</th>`).join("")}</tr></thead>
        <tbody>
          ${rows}
          <tr class="bold"><td></td>${totalCells.join("")}</tr>
        </tbody>
      </table>
      ${clauses}
      <div class="signatures">
        <div><div class="bold">${sign(content.signLeft)}</div></div>
        <div><div class="bold">${sign(content.signRight)}</div></div>
      </div>
    </section>`;
}

/** CSS của trang in (dùng chung cho bản in và khung xem trước). */
export const ORDER_PRINT_CSS = `
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: "Times New Roman", serif; color: #000; margin: 0; font-size: 15px; }
  .page { page-break-after: always; padding: 0; }
  .page:last-child { page-break-after: auto; }
  .top { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; text-align: center; }
  .national { text-align: center; }
  .bold { font-weight: 700; }
  .date { text-align: right; font-style: italic; margin: 20px 40px 20px 0; }
  h1 { text-align: center; margin: 0 0 18px; font-size: 26px; }
  p { margin: 4px 0; line-height: 1.3; }
  p.sub { margin-left: 28px; }
  p.split { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .center { text-align: center; }
  .right { text-align: right; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0; }
  th, td { border: 1px solid #000; padding: 5px 7px; vertical-align: middle; }
  th { text-align: center; font-weight: 700; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 48px; margin-top: 24px; text-align: center; min-height: 120px; }
  mark.hole { background: #fde68a; padding: 0 2px; }
  @media print { mark.hole { background: none; } }
`;

/** Thay {cho_dien} bằng giá trị (bản xem trước khi sửa mẫu dùng số liệu mẫu). */
export function fillPlaceholders(text: string, vars: Record<string, string>) {
  return text.replace(/\{([a-z0-9_]+)\}/g, (all, key: string) => vars[key] ?? all);
}

/** Số liệu mẫu cho khung xem trước lúc sửa mẫu. */
export const SAMPLE_VARS: Record<string, string> = {
  hop_dong: "14/HĐMBXD2026",
  ngay_hop_dong: "25/11/2025",
  phu_luc: "08.2026",
  kho_nhan: "Kho xăng dầu Hoàng Huy",
  dia_diem_nhan: "Kho xăng dầu Hoàng Huy, Hải Phòng",
  ngay_nhan: "03/03/2026",
  nha_may: "NMLD Nghi Sơn",
  laycan: "01-03/03/2026",
  tau: "Hải Linh 02",
  bill: "02/03/2026",
  thanh_toan: "Chuyển khoản",
  so_luong: "2.000.000",
  tong_tien: "35.940.000.000",
  tong_tien_105: "37.737.000.000",
  so_don: "08-26/ĐH-TP",
  ngay_don: "28/02/2026",
};

export const SAMPLE_DOC: OrderPrintDoc = {
  documentNo: "08-26/ĐH-TP",
  documentDate: "2026-02-28",
  supplierName: "CÔNG TY TNHH XĂNG DẦU MẪU",
  deliveryLocation: "Kho xăng dầu Hoàng Huy",
  totalQtyLiter: 2000000,
  totalAmountVnd: 35940000000,
  lines: [{ productName: "Dầu Điêzen 0,05S Mức 2", qtyLiter: 2000000, retailPriceVndPerLiter: 19270, discountVndPerLiter: 1300, unitPriceVndPerLiter: 17970, amountVnd: 35940000000, warehouseText: "Kho Hoàng Huy" }],
};
