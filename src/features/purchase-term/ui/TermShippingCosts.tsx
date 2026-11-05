import React, { useState } from "react";
import { Button, Popconfirm, Tag, Tooltip } from "antd";
import { CheckOutlined, PlusOutlined, StopOutlined, SyncOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useSyncCharterCosts } from "../hooks";
import type { TermCharterVoyage, TermLogisticsCost, TermShipment } from "../types";

const fmt = (v?: number | null) =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? "—" : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Number(v));
const date = (v?: string | null) => (v ? dayjs(v).format("DD/MM/YYYY") : "—");

const COST_TYPE: Record<string, string> = {
  FREIGHT: "Cước tàu",
  INSURANCE: "Bảo hiểm",
  INSPECTION: "Giám định",
  PORT_FEE: "Phí cảng",
  HANDLING: "Đại lý / bốc xếp",
  PIPELINE_FEE: "Phí đường ống",
  STORAGE: "Lưu kho",
  LOSS: "Hao hụt",
  OTHER: "Khác",
};
const STATUS: Record<string, { color: string; text: string }> = {
  DRAFT: { color: "default", text: "Nháp" },
  CONFIRMED: { color: "blue", text: "Đã duyệt" },
  ALLOCATED: { color: "cyan", text: "Đã phân bổ" },
  POSTED: { color: "green", text: "Đã ghi sổ" },
  VOID: { color: "red", text: "Đã hủy" },
};
/** Lệnh thuê tàu đã xác nhận thì chi phí mới được đẩy sang TERM. */
const CHARTER_CONFIRMED = ["CONFIRMED", "APPENDIX_CREATED", "IN_PROGRESS", "COMPLETED"];

type Props = {
  orderId: string;
  voyages: TermCharterVoyage[];
  shipments: TermShipment[];
  costs: TermLogisticsCost[];
  onCreateShipment: () => void;
  onCreateCost: () => void;
  onConfirmCost: (id: string) => void;
  onVoidCost: (id: string) => void;
};

/**
 * Chi phí vận chuyển của hồ sơ TERM. Có thuê tàu thì cước/bảo hiểm/giám định/đại lý tự sang từ lệnh
 * thuê tàu (sửa ở lệnh, trạng thái theo lệnh); chi phí khác nhập tay. Bảng chuyến chỉ dùng khi không thuê tàu.
 */
export function ShippingCostsSection({ orderId, voyages, shipments, costs, onCreateShipment, onCreateCost, onConfirmCost, onVoidCost }: Props) {
  const [showVoid, setShowVoid] = useState(false);
  const hasCharter = voyages.length > 0;
  const confirmedVoyages = voyages.filter((v) => CHARTER_CONFIRMED.includes(v.status));
  const charterNo = (cost: TermLogisticsCost) => (cost.note?.match(/CH-[^\s]+/)?.[0] ?? null);
  const fromCharter = (cost: TermLogisticsCost) => cost.lines.some((line) => !!line.operationsSourceType);

  const sync = useSyncCharterCosts(orderId);

  const active = costs.filter((c) => c.status !== "VOID");
  const voided = costs.filter((c) => c.status === "VOID");
  const shown = showVoid ? costs : active;
  const total = (pick: (c: TermLogisticsCost) => number | null | undefined) => active.reduce((s, c) => s + Number(pick(c) ?? 0), 0);
  const waitingCharter = hasCharter && !confirmedVoyages.length;

  return (
    <div className="term-section">
      <div className="term-section-head">
        <div>
          <span className="term-section-title">Chi phí vận chuyển</span>
          <span className="term-section-sub">
            {active.length ? `Tổng sau VAT ${fmt(total((c) => c.totalAfterVat))} đ` : "Chưa có chi phí"}
          </span>
        </div>
        <div className="term-section-extra">
          {confirmedVoyages.length ? (
            <Tooltip title="Lấy lại cước (theo số bill khi đã giao nhận), bảo hiểm, giám định, đại lý từ lệnh thuê tàu">
              <Button size="small" icon={<SyncOutlined />} loading={sync.isPending} onClick={() => sync.mutate(confirmedVoyages.map((v) => v.id))}>
                Cập nhật từ lệnh thuê tàu
              </Button>
            </Tooltip>
          ) : null}
          {!hasCharter ? (
            <Button size="small" icon={<PlusOutlined />} onClick={onCreateShipment}>
              Thêm chuyến
            </Button>
          ) : null}
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={onCreateCost}>
            Chi phí khác
          </Button>
        </div>
      </div>

      {waitingCharter ? (
        <div className="term-note">
          Lệnh thuê tàu {voyages.map((v) => v.charterOrderNo).join(", ")} chưa xác nhận — xác nhận xong, cước tàu, bảo hiểm, giám định tự chuyển sang đây.
        </div>
      ) : null}

      {shown.length ? (
        <div className="term-table-wrap">
          <table className="term-table">
            <thead>
              <tr>
                <th>Khoản</th>
                <th>NCC dịch vụ</th>
                <th className="r">Trước VAT</th>
                <th className="r">Sau VAT</th>
                <th>Trạng thái</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((cost) => {
                const charter = fromCharter(cost);
                const type = cost.lines[0]?.costType;
                const vatRate = cost.lines[0]?.vatRate;
                const status =
                  charter && cost.status === "DRAFT" ? { color: "gold", text: "Chờ lệnh xác nhận" } : STATUS[cost.status] ?? { color: "default", text: cost.status };
                const lineNote = cost.lines.map((l) => l.note).filter(Boolean)[0];
                return (
                  <tr key={cost.id} style={cost.status === "VOID" ? { opacity: 0.5 } : undefined}>
                    <td style={{ whiteSpace: "normal", minWidth: 200 }}>
                      <b>{cost.lines.length > 1 ? "Nhiều khoản" : COST_TYPE[type ?? ""] ?? type ?? "—"}</b>{" "}
                      {charter ? (
                        <Tooltip title={`Tự sang từ lệnh thuê tàu ${charterNo(cost) ?? ""}`}>
                          <Tag color="geekblue" style={{ marginInlineEnd: 0, fontSize: 11 }}>
                            Từ lệnh thuê tàu
                          </Tag>
                        </Tooltip>
                      ) : (
                        <Tag style={{ marginInlineEnd: 0, fontSize: 11 }}>Nhập tay</Tag>
                      )}
                      <div className="term-muted">
                        {[charter ? null : cost.documentNo, date(cost.documentDate)].filter(Boolean).join(" · ")}
                        {charter && lineNote ? ` · ${lineNote}` : ""}
                      </div>
                    </td>
                    <td style={{ whiteSpace: "normal", minWidth: 150 }}>{cost.vendorName || <span className="term-muted">—</span>}</td>
                    <td className="r num">{fmt(cost.totalBeforeVat)}</td>
                    <td className="r num">
                      <b>{fmt(cost.totalAfterVat)}</b>
                      <div className="term-muted">{vatRate ? `VAT ${fmt(vatRate)}% · ${fmt(cost.totalVat)}` : "không VAT"}</div>
                    </td>
                    <td>
                      <Tag color={status.color}>{status.text}</Tag>
                    </td>
                    <td>
                      {charter ? (
                        <Tooltip title="Chi phí theo lệnh thuê tàu: sửa ở lệnh rồi bấm 'Cập nhật từ lệnh thuê tàu'. Hủy lệnh thì chi phí tự hủy.">
                          <span className="term-muted">theo lệnh</span>
                        </Tooltip>
                      ) : (
                        <>
                          {cost.status === "DRAFT" ? (
                            <Tooltip title="Duyệt chi phí">
                              <Button size="small" type="text" icon={<CheckOutlined />} style={{ color: "#16a34a" }} onClick={() => onConfirmCost(cost.id)} />
                            </Tooltip>
                          ) : null}
                          {cost.status !== "POSTED" && cost.status !== "VOID" ? (
                            <Popconfirm title="Hủy chi phí này?" okText="Hủy chi phí" cancelText="Thôi" okButtonProps={{ danger: true }} onConfirm={() => onVoidCost(cost.id)}>
                              <Tooltip title="Hủy chi phí">
                                <Button size="small" type="text" danger icon={<StopOutlined />} />
                              </Tooltip>
                            </Popconfirm>
                          ) : null}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {active.length > 1 ? (
                <tr className="is-strong">
                  <td colSpan={2}>Tổng</td>
                  <td className="r num">{fmt(total((c) => c.totalBeforeVat))}</td>
                  <td className="r num">{fmt(total((c) => c.totalAfterVat))}</td>
                  <td colSpan={2} />
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : waitingCharter ? null : (
        <div className="term-note">Chưa có chi phí vận chuyển.</div>
      )}
      {voided.length ? (
        <Button type="link" size="small" style={{ paddingLeft: 0 }} onClick={() => setShowVoid((v) => !v)}>
          {showVoid ? "Ẩn chi phí đã hủy" : `Xem ${voided.length} chi phí đã hủy`}
        </Button>
      ) : null}

      {/* Chuyến nhập tay: chỉ khi không thuê tàu (thông tin tàu đã nằm ở lệnh thuê tàu), hoặc còn dữ liệu cũ. */}
      {!hasCharter || shipments.length ? (
        <>
          <div className="term-section-head" style={{ marginTop: 12 }}>
            <div>
              <span className="term-section-title" style={{ fontSize: 13 }}>
                Chuyến vận chuyển
              </span>
              <span className="term-section-sub">{hasCharter ? "Dữ liệu cũ — thông tin tàu nay lấy từ lệnh thuê tàu" : "NCC giao / không thuê tàu"}</span>
            </div>
          </div>
          {shipments.length ? (
            <div className="term-table-wrap">
              <table className="term-table">
                <thead>
                  <tr>
                    <th>Chuyến</th>
                    <th>B/L</th>
                    <th>Nơi đi → nơi nhận</th>
                    <th>ETD</th>
                    <th>ETA</th>
                  </tr>
                </thead>
                <tbody>
                  {shipments.map((s) => (
                    <tr key={s.id}>
                      <td>{[s.vesselName, s.voyageNo].filter(Boolean).join(" · ") || "—"}</td>
                      <td>{s.blNo || "—"}</td>
                      <td>{`${s.loadingPort || "—"} → ${s.dischargePort || "—"}`}</td>
                      <td className="num">{date(s.etd)}</td>
                      <td className="num">{date(s.eta)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="term-note">Chưa có chuyến. Bấm "Thêm chuyến" để ghi B/L, cảng, ETD/ETA.</div>
          )}
        </>
      ) : null}
    </div>
  );
}
