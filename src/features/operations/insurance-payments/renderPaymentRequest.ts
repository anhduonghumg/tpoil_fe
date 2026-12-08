import dayjs from "dayjs";
import { amountInWords } from "../../purchase-term/lib/printTermPaymentRequest";
import type { PaymentPrintContent, PaymentPrintHeader } from "./types";

/**
 * Phiếu đề nghị thanh toán, bố cục chép theo sheet "BH" của "File Đề nghị tt.xlsx":
 * tiêu đề, nơi/ngày, Kính gửi, người đề nghị, nội dung, bảng 8 cột, bằng chữ, tài khoản thụ hưởng,
 * cam đoan, 4 ô ký. Dùng chung cho xem trước trong hộp lập đề nghị và cho bản in.
 */
const esc = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const money = (value?: number | null) =>
  value === null || value === undefined || !Number.isFinite(Number(value)) || Number(value) === 0
    ? ""
    : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Math.round(Number(value)));

/** "Mười tám triệu, sáu trăm..." như file Excel: bằng chữ kết thúc "đồng chẵn". */
const words = (value: number) => {
  const text = amountInWords(value);
  return /đồng$/.test(text) ? `${text} chẵn` : text;
};

function dateLine(place: string, value?: string | null) {
  const d = value ? dayjs(value) : null;
  const ok = d?.isValid();
  const day = ok ? d!.format("DD") : "……";
  const month = ok ? d!.format("MM") : "……";
  const year = ok ? d!.format("YYYY") : dayjs().format("YYYY");
  return `${place ? `${place}, ` : ""}ngày ${day} tháng ${month} năm ${year}`;
}

export function renderPaymentRequestHtml(content: PaymentPrintContent, header: PaymentPrintHeader, options: { forPrint?: boolean } = {}) {
  const lines = content.lines.length ? content.lines : [];
  // Excel để sẵn 4 dòng; ít dòng thì chừa dòng trống cho người duyệt ghi tay.
  const blankRows = Math.max(0, 4 - lines.length);
  const sum = (key: "amount" | "vatAmount" | "total") => lines.reduce((total, line) => total + Number(line[key] || 0), 0);
  const total = sum("total");
  const account = [header.beneficiaryAccountNo, header.beneficiaryBankName ? `Ngân hàng ${header.beneficiaryBankName.replace(/^ngân hàng\s*/i, "")}` : ""]
    .filter(Boolean)
    .join(" - ");
  const [firstRecipient, ...otherRecipients] = content.recipients;

  return `<!doctype html>
<html><head><meta charset="utf-8" />
<title>${esc(content.title)} ${esc(header.requestNo ?? "")}</title>
<style>
  @page { size: A4; margin: 15mm 14mm 15mm 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: ${options.forPrint ? "0" : "18px 22px"}; color: #000; background: #fff; font-family: "Times New Roman", Times, serif; font-size: 13.5px; line-height: 1.35; }
  .title { margin: 0; text-align: center; font-size: 19px; font-weight: 700; letter-spacing: .2px; }
  .date { margin: 2px 0 14px; text-align: center; font-style: italic; }
  .to { display: grid; grid-template-columns: 90px auto; justify-content: center; column-gap: 6px; margin-bottom: 12px; }
  .to b { font-style: italic; }
  p { margin: 4px 0; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 6px; }
  th, td { border: 1px solid #000; padding: 4px 5px; vertical-align: middle; }
  th { font-weight: 700; text-align: center; font-size: 12.5px; }
  td { font-size: 12.5px; }
  td.c { text-align: center; } td.r { text-align: right; white-space: nowrap; }
  tr.blank td { height: 22px; }
  tr.sum td { font-weight: 700; }
  .words { margin-top: 6px; }
  .words span { font-style: italic; font-weight: 700; }
  .commit { margin-top: 6px; font-style: italic; }
  .signs { display: grid; grid-template-columns: repeat(${Math.max(content.signers.length, 1)}, 1fr); margin-top: 14px; text-align: center; }
  .signs .t { font-weight: 700; }
  .signs .h { font-style: italic; font-size: 11.5px; }
  .signs .n { margin-top: 78px; font-weight: 700; min-height: 18px; }
</style></head>
<body>
  <h1 class="title">${esc(content.title)}</h1>
  <div class="date">${esc(dateLine(content.place, header.requestDate))}</div>
  ${firstRecipient ? `<div class="to"><b>Kính gửi:</b><div>${[firstRecipient, ...otherRecipients].map(esc).join("<br/>")}</div></div>` : ""}
  <p>Người đề nghị: ${esc(header.requesterName ?? "")}${header.requesterDepartment ? `&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Bộ phận: ${esc(header.requesterDepartment)}` : ""}</p>
  <p>Đề nghị thanh toán nội dung như sau : ${esc(content.summary)}</p>
  <table>
    <thead><tr>
      <th style="width:5%">STT</th><th>Nội dung</th><th style="width:6%">SL</th><th style="width:9%">Đơn giá</th>
      <th style="width:12%">Thành tiền</th><th style="width:10%">Thuế VAT</th><th style="width:13%">Tổng tiền thanh toán</th><th style="width:13%">Ghi chú</th>
    </tr></thead>
    <tbody>
      ${lines
        .map(
          (line, index) => `<tr>
        <td class="c">${index + 1}</td><td>${esc(line.content)}</td><td class="c">${line.qty ?? ""}</td><td class="r">${money(line.unitPrice)}</td>
        <td class="r">${money(line.amount)}</td><td class="r">${money(line.vatAmount)}</td><td class="r">${money(line.total)}</td><td class="c">${esc(line.note)}</td>
      </tr>`,
        )
        .join("")}
      ${Array.from({ length: blankRows }, (_, index) => `<tr class="blank"><td class="c">${lines.length + index + 1}</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`).join("")}
      <tr class="sum"><td colspan="4" class="c">Tổng cộng : VNĐ</td><td class="r">${money(sum("amount"))}</td><td class="r">${money(sum("vatAmount"))}</td><td class="r">${money(total)}</td><td></td></tr>
    </tbody>
  </table>
  <p class="words">Số tiền bằng chữ : <span>${esc(words(total))}</span></p>
  <p>Tên tài khoản thụ hưởng :&nbsp; <b>${esc(header.beneficiaryName ?? "")}</b></p>
  <p>Số tài khoản thụ hưởng : <b>${esc(account)}</b></p>
  ${content.commitment ? `<p class="commit">${esc(content.commitment)}</p>` : ""}
  <div class="signs">
    ${content.signers.map((signer) => `<div><div class="t">${esc(signer.title)}</div><div class="h">(Ký, ghi rõ họ tên)</div><div class="n">${esc(signer.name)}</div></div>`).join("")}
  </div>
</body></html>`;
}

/**
 * In qua một khung ẩn ngay trong trang, không mở cửa sổ mới: cửa sổ bật lên dùng chung luồng với
 * trang chính nên in xong (đóng hộp thoại in) trang chính có thể bị treo/mất con trỏ, không gõ được.
 * In xong thì gỡ khung và trả con trỏ về ô đang nhập.
 */
export function printPaymentRequest(content: PaymentPrintContent, header: PaymentPrintHeader) {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.appendChild(frame);
  const win = frame.contentWindow;
  const doc = frame.contentDocument;
  if (!win || !doc) {
    frame.remove();
    return false;
  }
  doc.open();
  doc.write(renderPaymentRequestHtml(content, header, { forPrint: true }));
  doc.close();

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    window.removeEventListener("focus", cleanup);
    setTimeout(() => {
      frame.remove();
      previousFocus?.focus();
    }, 100);
  };
  win.addEventListener("afterprint", cleanup);
  setTimeout(() => {
    win.focus();
    win.print();
    // Trình duyệt không bắn afterprint: trang chính lấy lại focus là lúc hộp thoại in đã đóng.
    window.addEventListener("focus", cleanup);
  }, 250);
  return true;
}
