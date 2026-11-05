import dayjs from "dayjs";
import type { TermPurchaseOrderDetail, TermSettlementAdjustment } from "../types";
import { amountInWords } from "./printTermPaymentRequest";

const BUYER = "CÔNG TY TNHH VT&TMXD Thiên Phúc";

function esc(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "";
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Math.round(Number(value)));
}

function longDate(value?: string | null) {
  const parsed = value ? dayjs(value) : null;
  const d = parsed?.isValid() ? parsed : dayjs();
  return `Thanh Hóa, ngày ${d.format("DD")} tháng ${d.format("MM")} năm ${d.format("YYYY")}`;
}

export type SettlementPrintInput = {
  data: TermPurchaseOrderDetail;
  settlement: TermSettlementAdjustment;
  /** Lít thực tế nhập kho. */
  qtyLiter: number;
  /** Các khoản ngân hàng đã chi cho NCC, theo ngày. */
  payments: Array<{ date?: string | null; text: string; amount: number }>;
  refunded: number;
};

const STYLE = `
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font-family: "Times New Roman", serif; color: #000; margin: 0; font-size: 15px; line-height: 1.45; }
  .top { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; text-align: center; }
  .bold { font-weight: bold; }
  .date { text-align: right; font-style: italic; margin: 14px 0 6px; }
  h1 { text-align: center; font-size: 20px; margin: 10px 0 2px; }
  .sub { text-align: center; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; }
  th, td { border: 1px solid #000; padding: 5px 8px; }
  th { background: #f2f2f2; }
  .r { text-align: right; } .c { text-align: center; }
  tr.b td { font-weight: bold; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; text-align: center; margin-top: 26px; min-height: 140px; }
  .note { font-style: italic; }
`;

function open(title: string, body: string) {
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body>${body}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 200);
  return true;
}

function header(docNo?: string | null) {
  return `
    <div class="top">
      <div><div class="bold">${BUYER}</div><div>Số: ${esc(docNo || "")}</div></div>
      <div><div class="bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div><div class="bold">Độc lập - Tự do - Hạnh phúc</div></div>
    </div>`;
}

/** Biên bản quyết toán đơn TERM (mục 15 bộ hồ sơ). Số liệu lấy từ phiếu đã lập/chốt. */
export function printTermSettlement({ data, settlement, qtyLiter, payments, refunded }: SettlementPrintInput) {
  const supplier = data.supplierName || "";
  const finalAmount = Number(settlement.finalAmountVnd ?? 0);
  const paid = Number(settlement.paidAmountVnd ?? 0);
  const amount = Number(settlement.amountVnd ?? 0);
  const type = settlement.adjustmentType;
  const conclusion =
    type === "REFUND"
      ? `Bên bán (<b>${esc(supplier)}</b>) có trách nhiệm hoàn trả cho Bên mua số tiền: <b>${money(amount)} đồng</b> (${esc(amountInWords(amount))}).`
      : type === "ADDITIONAL_PAYMENT"
        ? `Bên mua (<b>Công ty Thiên Phúc</b>) có trách nhiệm thanh toán bổ sung cho Bên bán số tiền: <b>${money(amount)} đồng</b> (${esc(amountInWords(amount))}).`
        : "Hai bên đã thanh toán đủ, không phát sinh chênh lệch.";
  const payRows = payments.length
    ? payments
        .map((p, i) => `<tr><td class="c">${i + 1}</td><td>${p.date ? dayjs(p.date).format("DD/MM/YYYY") : ""}</td><td>${esc(p.text)}</td><td class="r">${money(p.amount)}</td></tr>`)
        .join("")
    : `<tr><td colspan="4" class="c">Chưa có khoản chi</td></tr>`;

  return open(
    `Biên bản quyết toán ${data.orderNo}`,
    `${header(settlement.documentNo)}
    <div class="date">${esc(longDate(settlement.settlementDate))}</div>
    <h1>BIÊN BẢN QUYẾT TOÁN</h1>
    <div class="sub">Đơn hàng TERM số <b>${esc(data.orderNo)}</b></div>

    <p>Căn cứ Hợp đồng mua bán xăng dầu số <b>${esc(data.contractNo || "")}</b> ký giữa hai bên;</p>
    <p>Căn cứ bảng giá thanh toán chính thức và biên bản giao nhận hàng thực tế tại kho;</p>
    <p>Hai bên gồm:</p>
    <p><b>Bên bán:</b> ${esc(supplier)}</p>
    <p><b>Bên mua:</b> ${BUYER}</p>
    <p>Cùng thống nhất quyết toán đơn hàng như sau:</p>

    <table>
      <tbody>
        <tr><td style="width:60%">1. Mặt hàng</td><td class="r">${esc(data.productSummary || data.lines?.[0]?.productName || "")}</td></tr>
        <tr><td>2. Số lượng thực nhận (lít thực tế)</td><td class="r">${money(qtyLiter)}</td></tr>
        <tr class="b"><td>3. Giá trị phải thanh toán theo bảng giá chính thức (đã gồm VAT)</td><td class="r">${money(finalAmount)}</td></tr>
        <tr><td>4. Bên mua đã thanh toán${refunded ? " (đã trừ khoản Bên bán đã hoàn)" : ""}</td><td class="r">${money(paid)}</td></tr>
        <tr class="b"><td>5. Chênh lệch (3) − (4)</td><td class="r">${money(finalAmount - paid)}</td></tr>
      </tbody>
    </table>

    <div class="bold">Chi tiết các khoản đã thanh toán</div>
    <table>
      <thead><tr><th style="width:40px">TT</th><th style="width:110px">Ngày</th><th>Nội dung</th><th style="width:160px">Số tiền (đ)</th></tr></thead>
      <tbody>${payRows}${refunded ? `<tr><td></td><td></td><td>Bên bán đã hoàn trả</td><td class="r">−${money(refunded)}</td></tr>` : ""}</tbody>
    </table>

    <p><b>Kết luận:</b> ${conclusion}</p>
    <p class="note">Biên bản được lập thành 02 bản có giá trị như nhau, mỗi bên giữ 01 bản.</p>

    <div class="signatures">
      <div><div class="bold">ĐẠI DIỆN BÊN BÁN</div><div class="note">(Ký, ghi rõ họ tên, đóng dấu)</div></div>
      <div><div class="bold">ĐẠI DIỆN BÊN MUA</div><div class="note">(Ký, ghi rõ họ tên, đóng dấu)</div></div>
    </div>`,
  );
}

/** Công văn đề nghị NCC hoàn tiền thừa (mục 16 bộ hồ sơ). */
export function printTermRefundLetter({ data, settlement }: Pick<SettlementPrintInput, "data" | "settlement">) {
  const amount = Number(settlement.amountVnd ?? 0);
  return open(
    `Đề nghị hoàn tiền ${data.orderNo}`,
    `${header(`${settlement.documentNo || data.orderNo}/CV`)}
    <div class="date">${esc(longDate(settlement.confirmedAt || settlement.settlementDate))}</div>
    <h1>CÔNG VĂN ĐỀ NGHỊ HOÀN TRẢ TIỀN</h1>
    <div class="sub">V/v hoàn tiền chênh lệch đơn hàng ${esc(data.orderNo)}</div>
    <p>Kính gửi: <b>${esc(data.supplierName || "")}</b></p>
    <p>Căn cứ Hợp đồng mua bán xăng dầu số <b>${esc(data.contractNo || "")}</b> và biên bản quyết toán số <b>${esc(settlement.documentNo || "")}</b>,
      ${BUYER} đã thanh toán <b>${money(settlement.paidAmountVnd)} đồng</b>, trong khi giá trị phải thanh toán theo bảng giá chính thức là
      <b>${money(settlement.finalAmountVnd)} đồng</b>.</p>
    <p>Công ty Thiên Phúc đề nghị Quý công ty hoàn trả số tiền chênh lệch: <b>${money(amount)} đồng</b> (${esc(amountInWords(amount))}).</p>
    <p>Rất mong nhận được sự hợp tác của Quý công ty. Trân trọng cảm ơn!</p>
    <div class="signatures">
      <div></div>
      <div><div class="bold">GIÁM ĐỐC</div><div class="note">(Ký, ghi rõ họ tên, đóng dấu)</div></div>
    </div>`,
  );
}
