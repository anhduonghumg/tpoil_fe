import { Alert, Button, Tag, Tooltip } from "antd";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import type { CqtDiff, SalesInvoice } from "../types";

type Source = Pick<SalesInvoice, "misaEnvironment" | "misaMock" | "cqt" | "status" | "invoiceDate" | "issuedAt">;

/**
 * Tình trạng hóa đơn trên cơ quan thuế, đối chiếu từ màn Hóa đơn đầu ra (CQT).
 * Không có bản CQT thì chỉ dám nói "chưa thấy" khi đã đồng bộ quá ngày hóa đơn 2 ngày.
 */
export function cqtState(invoice: Source, syncedAt?: string | null) {
  if (invoice.misaMock) return { color: "default", label: "Giả lập", tip: "Chứng từ giả lập, không gửi MISA." };
  if (invoice.misaEnvironment === "TEST") return { color: "blue", label: "Thử nghiệm", tip: "Không đưa vào đối soát hóa đơn thật." };
  if (invoice.issuedAt && !invoice.misaEnvironment) return { color: "default", label: "Chưa rõ môi trường", tip: "Hóa đơn cũ chưa lưu môi trường phát hành. Cần kiểm tra trước khi đối soát." };
  const c = invoice.cqt;
  if (c) {
    const code = c.cqtCode ? `Mã CQT ${c.cqtCode}` : "Hóa đơn không mã / chưa có mã CQT";
    if (c.status === "REJECTED") return { color: "red", label: "CQT từ chối", tip: code };
    if (c.status === "DELETED") return { color: "red", label: "Đã xóa trên MISA", tip: code };
    if (c.match === "MISMATCH")
      return { color: c.attention ? "red" : "orange", label: c.attention ? "Lệch CQT" : "Lệch CQT · đã xem", tip: code };
    return { color: "green", label: "Khớp CQT", tip: code };
  }
  if (
    syncedAt &&
    (invoice.status === "ISSUED" || invoice.status === "REPLACED") &&
    invoice.issuedAt &&
    !dayjs(invoice.invoiceDate).isAfter(dayjs(syncedAt).subtract(2, "day"), "day")
  )
    return {
      color: "orange",
      label: "Chưa thấy trên CQT",
      tip: `Đã đồng bộ hóa đơn đầu ra lúc ${dayjs(syncedAt).format("HH:mm DD/MM/YYYY")} nhưng chưa thấy hóa đơn này.`,
    };
  return null;
}

export function CqtTag({ invoice, syncedAt, compact }: { invoice: Source; syncedAt?: string | null; compact?: boolean }) {
  const state = cqtState(invoice, syncedAt);
  if (!state) return null;
  return (
    <Tooltip title={state.tip}>
      <Tag
        color={state.color}
        style={compact ? { marginInlineStart: 4, fontSize: 11, lineHeight: "16px", padding: "0 4px" } : { marginInlineEnd: 0 }}
      >
        {state.label}
      </Tag>
    </Tooltip>
  );
}

/** Cảnh báo trong chi tiết hóa đơn: lệch ở đâu, hệ thống ghi gì, CQT ghi gì. */
export function CqtDiffAlert({ invoice }: { invoice: Source }) {
  const navigate = useNavigate();
  const c = invoice.cqt;
  const diffs: CqtDiff[] = c?.discrepancies ?? [];
  if (!c || !diffs.length) return null;
  return (
    <Alert
      type={c.attention ? "error" : "warning"}
      showIcon
      style={{ marginBottom: 12 }}
      message={c.attention ? "Hóa đơn lệch với bản trên cơ quan thuế" : "Hóa đơn lệch với CQT — đã có người xem"}
      description={
        <ul style={{ margin: 0, paddingInlineStart: 18 }}>
          {diffs.map((d, i) => (
            <li key={i}>
              <b>{d.label}</b>: hệ thống {d.system ?? "—"} · CQT {d.cqt ?? "—"}
            </li>
          ))}
        </ul>
      }
      action={
        <Button size="small" onClick={() => navigate(`/sales/output-invoices?open=${c.id}`)}>
          Xem bản CQT
        </Button>
      }
    />
  );
}
