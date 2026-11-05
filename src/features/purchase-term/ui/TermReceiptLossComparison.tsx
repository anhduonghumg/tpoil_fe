import { Alert, Descriptions, Space, Tag, Typography } from "antd";
import type { TermPurchaseOrderDetail } from "../types";
import { compareReceiptLoss, hasVesselTransport } from "../lib/receiptLossComparison";

type Props = {
  order: TermPurchaseOrderDetail;
  receipt: Parameters<typeof compareReceiptLoss>[1];
  compact?: boolean;
};
const number = (value: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 6 }).format(value);
const percent = (value: number | null) => value === null ? "—" : `${number(value)}%`;

export function TermReceiptLossComparison({ order, receipt, compact }: Props) {
  if (!hasVesselTransport(order)) return null;
  const comparison = compareReceiptLoss(order, receipt);
  const difference = comparison.differencePoints === null ? "—" : `${comparison.differencePoints > 0 ? "+" : ""}${number(comparison.differencePoints)} điểm %`;
  const label = comparison.status === "EXCEEDED" ? "Vượt thỏa thuận" : comparison.status === "WITHIN" ? "Trong mức thỏa thuận" : "Chưa đủ cơ sở so sánh";
  const status = <Tag color={comparison.status === "EXCEEDED" ? "red" : comparison.status === "WITHIN" ? "green" : "default"}>{label}</Tag>;
  const source = comparison.voyages.map(voyage => `${voyage.charterOrderNo}${voyage.vesselName ? ` · ${voyage.vesselName}` : ""}`).join("; ");
  if (compact) return <div style={{ overflowWrap: "anywhere", marginTop: 4 }}>
    <div>Thỏa thuận: <strong>{percent(comparison.agreedRatePercent)}</strong> · Thực tế: <strong>{percent(comparison.actualRatePercent)}</strong></div>
    <div>Chênh lệch: {difference}</div>
    {status}
    {comparison.status === "EXCEEDED" && <div style={{ color: "#b91c1c" }}>Vượt {number(comparison.excessQtyV15!)} L15</div>}
    {comparison.reason && <div style={{ color: "#64748b" }}>{comparison.reason}</div>}
    {source && <Typography.Text type="secondary">{source}</Typography.Text>}
  </div>;
  return <section style={{ marginBottom: 12 }} aria-label="So sánh tỷ lệ hao hụt L15">
    <Space wrap style={{ marginBottom: 6 }}><Typography.Text strong>So sánh tỷ lệ hao hụt (L15)</Typography.Text>{status}</Space>
    <Descriptions size="small" column={{ xs: 1, sm: 2, md: 3 }}>
      <Descriptions.Item label="Thỏa thuận với nhà cung cấp">{percent(comparison.agreedRatePercent)}</Descriptions.Item>
      <Descriptions.Item label="Thực tế bill về bồn">{percent(comparison.actualRatePercent)}</Descriptions.Item>
      <Descriptions.Item label="Chênh lệch">{difference}</Descriptions.Item>
      {comparison.status === "EXCEEDED" && <Descriptions.Item label="Lượng vượt thỏa thuận">{number(comparison.excessQtyV15!)} L15</Descriptions.Item>}
    </Descriptions>
    <Typography.Paragraph type="secondary" style={{ marginBottom: 4 }}>Tỷ lệ thực tế = Hao hụt bill về bồn (L15) / Bill nhà máy (L15) × 100%.</Typography.Paragraph>
    {source && <Typography.Paragraph type="secondary" style={{ marginBottom: 4 }}>Theo vận hành: {source}</Typography.Paragraph>}
    {comparison.reason && <Alert type="info" showIcon message={comparison.reason} />}
  </section>;
}
