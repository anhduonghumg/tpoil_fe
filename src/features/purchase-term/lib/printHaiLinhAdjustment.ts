import dayjs from "dayjs";
import type { TermPurchaseOrderDetail } from "../types";
import type { HaiLinhInvoice, HaiLinhSheet } from "../haiLinh";

/** Bên mua trên biên bản (theo mẫu Hải Linh). */
const BUYER = {
  name: "Công ty TNHH Vận tải và TM xăng dầu Thiên Phúc",
  address: "SN 09 Triệu Quốc Đạt, Phường Hạc Thành, Tỉnh Thanh Hóa, Việt Nam",
  taxCode: "2802198911",
};

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const nf = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? "" : Number(v).toLocaleString("vi-VN", { maximumFractionDigits: digits });
const day = (v?: string | null) => (v ? dayjs(v).format("DD/MM/YYYY") : "……");

const STYLE = `
  @page { size: A4; margin: 15mm 16mm; }
  * { box-sizing: border-box; }
  body { font-family: "Times New Roman", serif; color: #000; margin: 0; font-size: 14.5px; line-height: 1.45; }
  .c { text-align: center; } .r { text-align: right; } .b { font-weight: bold; } .i { font-style: italic; }
  h1 { text-align: center; font-size: 19px; margin: 14px 0 10px; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0 10px; }
  th, td { border: 1px solid #000; padding: 4px 6px; }
  th { font-weight: bold; text-align: center; }
  .sig { display: grid; grid-template-columns: 1fr 1fr; text-align: center; margin-top: 22px; min-height: 130px; font-weight: bold; }
  p { margin: 3px 0; }
`;

function table(rows: { name: string; unit: string; qty: string; price: string; amount: string }[], beforeVat: number, vat: number | null, vatRate: number, extra?: { invoiceNo: string; date: string }) {
  const head = extra
    ? `<tr><th>Hóa đơn số</th><th>Ngày hóa đơn</th><th>Tên hàng hóa, dịch vụ</th><th>Đơn vị tính</th><th>Số lượng</th><th>Đơn giá (VND)</th><th>Thành tiền (VND)</th></tr>`
    : `<tr><th colspan="2">Tên hàng hóa, dịch vụ</th><th>Đơn vị tính</th><th colspan="2">Số lượng</th><th>Đơn giá (VND)</th><th>Thành tiền (VND)</th></tr>`;
  const body = rows
    .map((r) =>
      extra
        ? `<tr><td class="c">${esc(extra.invoiceNo)}</td><td class="c">${esc(extra.date)}</td><td>${esc(r.name)}</td><td class="c">${r.unit}</td><td class="r">${r.qty}</td><td class="r">${r.price}</td><td class="r">${r.amount}</td></tr>`
        : `<tr><td colspan="2">${esc(r.name)}</td><td class="c">${r.unit}</td><td colspan="2" class="r">${r.qty}</td><td class="r">${r.price}</td><td class="r">${r.amount}</td></tr>`,
    )
    .join("");
  const vatText = vatRate ? `Thuế suất GTGT: ${nf(vatRate * 100, 2)}%` : "Thuế suất GTGT: KKKNT";
  return `<table>${head}${body}
    <tr><td colspan="6" class="r">Thành tiền trước thuế GTGT:</td><td class="r">${nf(beforeVat)}</td></tr>
    <tr><td colspan="3">${vatText}</td><td colspan="3" class="r">Tiền thuế GTGT:</td><td class="r">${vatRate ? nf(vat ?? 0) : ""}</td></tr>
    <tr><td colspan="6" class="b">Tổng tiền:</td><td class="r b">${nf(beforeVat + (vat ?? 0))}</td></tr>
  </table>`;
}

/** Biên bản điều chỉnh hóa đơn của một hóa đơn NCC kiểu Hải Linh (mẫu "dc7599" của NCC). */
export function printHaiLinhAdjustment(data: TermPurchaseOrderDetail, sheet: HaiLinhSheet, invoice: HaiLinhInvoice) {
  const r = invoice.result;
  if (!r) return false;
  const product = data.lines?.[0]?.productName || data.productSummary || "";
  const qty = invoice.qtyActual;
  const vatRate = sheet.params.vatRate;
  const provisional = invoice.provisionalAmountBeforeVat ?? 0;
  const provisionalVat = invoice.provisionalVatAmount ?? Math.round(provisional * vatRate);
  const diff = r.amountBeforeVat - provisional;
  const diffVat = r.vatAmount - provisionalVat;
  const invoiceRef = `${invoice.invoiceNo ?? "……"}, ký hiệu ${invoice.invoiceSymbol ?? "……"} ngày ${day(invoice.invoiceDate)}`;
  const today = dayjs();
  const body = `
    <div class="c b">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
    <div class="c b">Độc lập – Tự do – Hạnh Phúc</div>
    <p class="r i" style="margin-top:8px">Phú Thọ, ngày ….. tháng ${today.format("MM")} năm ${today.format("YYYY")}</p>
    <h1>BIÊN BẢN ĐIỀU CHỈNH HÓA ĐƠN</h1>
    <p class="i">Căn cứ Nghị định 123/2020/NĐ-CP ngày 19/10/2020 của Chính phủ quy định về hóa đơn, chứng từ;</p>
    <p class="i">Căn cứ Thông tư 78/2021/TT-BTC ngày 17/09/2021 hướng dẫn thực hiện một số điều của Luật quản lý thuế, Nghị định 123/2020/NĐ-CP quy định về hóa đơn, chứng từ.</p>
    <p>Hôm nay, ngày …. tháng ${today.format("MM")} năm ${today.format("YYYY")}, hai Bên chúng tôi gồm có:</p>
    <p class="b">Bên bán: ${esc(data.supplierName ?? "")}</p>
    <p>Đại diện: ……………………………… &nbsp;&nbsp;&nbsp; Chức vụ: ………………………</p>
    <p>Địa chỉ: ${esc(data.supplierAddress ?? "")}</p>
    <p>Mã số thuế: ${esc(data.supplierTaxCode ?? "")}</p>
    <p class="b">Bên mua: ${BUYER.name}</p>
    <p>Đại diện: ……………………………… &nbsp;&nbsp;&nbsp; Chức vụ: ………………………</p>
    <p>Địa chỉ: ${BUYER.address}</p>
    <p>Mã số thuế: ${BUYER.taxCode}</p>
    <p>Hai bên thống nhất lập biên bản điều chỉnh hoá đơn GTGT số ${esc(invoiceRef)}, cụ thể như sau:</p>
    <p class="b">1. Hóa đơn GTGT theo giá tạm tính:</p>
    ${table([{ name: product, unit: "Lít TT", qty: nf(qty), price: nf(provisional / qty, 2), amount: nf(provisional) }], provisional, provisionalVat, vatRate, { invoiceNo: invoice.invoiceNo ?? "", date: day(invoice.invoiceDate) })}
    <p class="b">2. Giá chính thức:</p>
    ${table([{ name: product, unit: "Lít TT", qty: nf(qty), price: nf(r.unitVndPerLiter, 2), amount: nf(r.amountBeforeVat) }], r.amountBeforeVat, r.vatAmount, vatRate)}
    <p class="b">3. Hóa đơn điều chỉnh:</p>
    ${table([{ name: product, unit: "Lít TT", qty: "0", price: nf(diff / qty, 2), amount: nf(diff) }], diff, diffVat, vatRate)}
    <p>4. Nội dung điều chỉnh: Điều chỉnh ${diff < 0 ? "giảm" : "tăng"} đơn giá cho hóa đơn GTGT số ${esc(invoiceRef)}</p>
    <p>5. Lý do điều chỉnh: Do chênh lệch giữa giá tạm tính của hóa đơn đã phát hành và giá chính thức như các bảng tính nêu trên.</p>
    <p style="margin-top:6px">Biên bản này được lập thành 04 bản có giá trị pháp lý như nhau làm cơ sở để Bên bán phát hóa đơn điều chỉnh cho Bên mua theo quy định của Hợp đồng, mỗi bên giữ 02 bản.</p>
    <div class="sig"><div>ĐẠI DIỆN BÊN BÁN</div><div>ĐẠI DIỆN BÊN MUA</div></div>`;
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>BB điều chỉnh HĐ ${esc(invoice.invoiceNo ?? "")}</title><style>${STYLE}</style></head><body>${body}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 200);
  return true;
}

/** Định dạng một dòng của bảng tính theo đơn vị (giống bảng của NCC). */
function rowText(unit: string, _code: string, value: number | null | undefined) {
  if (value === null || value === undefined) return "";
  if (unit.startsWith("USD") || unit === "Thùng") return nf(value, 3);
  // Đơn giá luôn 2 số lẻ (14.953,70); tiền và số lít làm tròn đồng/lít như bảng của NCC.
  if (unit.startsWith("đ/")) return Number(value).toLocaleString("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return nf(Math.round(value));
}

/**
 * Bảng tính giá chính thức lô hàng của một hóa đơn NCC, theo mẫu Hải Linh gửi
 * (cột Giá chính thức · Giá tạm tính · Điều chỉnh tăng/giảm), để hai bên ký.
 */
function officialPage(data: TermPurchaseOrderDetail, sheet: HaiLinhSheet, invoice: HaiLinhInvoice) {
  const r = invoice.result!;
  const product = data.lines?.[0]?.productName || data.productSummary || "";
  const vatRate = sheet.params.vatRate;
  const provisional = invoice.provisionalAmountBeforeVat ?? 0;
  const provisionalVat = invoice.provisionalVatAmount ?? Math.round(provisional * vatRate);
  const qty = invoice.qtyActual || 0;
  // Các dòng cuối có số tạm tính để so (tiền trước VAT, VAT, tổng, đơn giá).
  const provisionalOf: Record<string, number> = {
    amount: provisional,
    vat: provisionalVat,
    total: provisional + provisionalVat,
    unitPerLiter: qty ? provisional / qty : 0,
  };
  const body = r.rows
    .map((row) => {
      const temp = provisionalOf[row.code];
      const hasTemp = temp !== undefined;
      const diff = hasTemp ? row.value - temp : null;
      const label = row.code === "vat" ? `Thuế GTGT ${vatRate ? `${nf(vatRate * 100, 2)}%` : "(KKKNT)"}` : row.label;
      return `<tr class="${row.strong || hasTemp ? "b" : ""}">
        <td>${esc(label)}</td><td class="c">${esc(row.unit)}</td>
        <td class="r">${rowText(row.unit, row.code, row.value)}</td>
        <td class="r">${hasTemp ? rowText(row.unit, row.code, temp) : ""}</td>
        <td class="r">${diff === null ? "" : rowText(row.unit, row.code, diff)}</td>
      </tr>`;
    })
    .join("");
  return `<section class="page">
    <div class="c b">${esc((data.supplierName ?? "").toUpperCase())}</div>
    <div class="c b">Địa chỉ: ${esc(data.supplierAddress ?? "")}</div>
    <h1>BẢNG TÍNH GIÁ CHÍNH THỨC LÔ HÀNG</h1>
    <table class="info">
      <tr><td>1. Khách hàng :</td><td>${BUYER.name}</td></tr>
      <tr><td>2. Mặt hàng :</td><td>${esc(product)}</td></tr>
      <tr><td>3. Số lượng:</td><td>${nf(qty)} Lít thực tế${invoice.invoiceNo ? ` · HĐ số ${esc(invoice.invoiceNo)} ngày ${day(invoice.invoiceDate)}` : ""}</td></tr>
      <tr><td>4. Tàu vận chuyển:</td><td>${esc(sheet.cargo.vesselName ?? "")}</td></tr>
      <tr><td>5. Ngày nhận hàng theo bill:</td><td>${day(sheet.cargo.billDate)}</td></tr>
      <tr><td>6. Bảng tính giá chính thức:</td><td></td></tr>
    </table>
    <table class="grid">
      <tr><th>Diễn giải</th><th>ĐVT</th><th>Giá chính thức</th><th>Giá tạm tính</th><th>Điều chỉnh tăng/giảm</th></tr>
      ${body}
    </table>
    <p class="r i">Phú Thọ, ngày ….. tháng ….. năm ${dayjs().format("YYYY")}</p>
    <div class="sig"><div>CÔNG TY TNHH VẬN TẢI<br/>VÀ TM XĂNG DẦU THIÊN PHÚC</div><div>${esc((data.supplierName ?? "").toUpperCase())}</div></div>
  </section>`;
}

/** In bảng tính chính thức của các hóa đơn đã tính được, mỗi hóa đơn một trang. */
export function printHaiLinhOfficialSheet(data: TermPurchaseOrderDetail, sheet: HaiLinhSheet, invoices: HaiLinhInvoice[]) {
  const priced = invoices.filter((x) => x.result);
  if (!priced.length) return false;
  const html = priced.map((x) => officialPage(data, sheet, x)).join("");
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Bảng tính giá chính thức ${esc(data.orderNo ?? "")}</title><style>${STYLE}
    .info td { border: none; padding: 1px 6px; } .info td:first-child { width: 34%; }
    .page { page-break-after: always; } .page:last-child { page-break-after: auto; }
    .grid { font-size: 13px; } .grid td, .grid th { padding: 2px 6px; }
  </style></head><body>${html}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 200);
  return true;
}
