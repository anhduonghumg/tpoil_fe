import { Button, Tag, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { DISCREPANCY_META, qtyText, type Discrepancy } from "./api";

const diffText = (diff: number | null) => {
  if (diff == null || diff === 0) return "";
  return <b style={{ color: "#cf1322" }}>{diff > 0 ? "+" : ""}{qtyText(diff)}</b>;
};

/**
 * Danh sách chỗ lệch hệ thống – MISA: loại lệch, lệch ở đâu (thẻ NCC × kho / dòng sổ MISA), chứng từ,
 * số hai bên và chênh. Bấm "Ở đâu" để mở thẻ kho (khi có thẻ).
 */
export default function DiscrepancyTable({
  tableKey, data, loading, onOpenCard, hideWhere, emptyText,
}: {
  tableKey: string;
  data: Discrepancy[];
  loading?: boolean;
  onOpenCard?: (cardKey: string) => void;
  /** Trong thẻ kho: cột "Ở đâu" bỏ phần thẻ (đã biết), vẫn giữ khi lệch nằm ở nhiều thẻ. */
  hideWhere?: boolean;
  emptyText: string;
}) {
  const columns: ColumnsType<Discrepancy> = [
    {
      title: "Loại lệch", key: "kind", width: 130,
      render: (_, row) => <Tooltip title={DISCREPANCY_META[row.kind].label}><Tag color={DISCREPANCY_META[row.kind].color} style={{ marginInlineEnd: 0 }}>{DISCREPANCY_META[row.kind].tag}</Tag></Tooltip>,
    },
    ...(hideWhere ? [] : [{
      title: "Ở đâu", key: "where", width: 220, ellipsis: { showTitle: false },
      render: (_: unknown, row: Discrepancy) => <Tooltip title={row.where}>
        {onOpenCard && row.cardKeys.length
          ? <Button size="small" type="link" style={{ padding: 0, height: "auto" }} onClick={() => onOpenCard(row.cardKeys[0])}>{row.where}</Button>
          : <span>{row.where}</span>}
      </Tooltip>,
    }] satisfies ColumnsType<Discrepancy>),
    { title: "Mặt hàng", key: "product", width: 170, ellipsis: { showTitle: false }, render: (_, row) => <Tooltip title={row.productName}><span>{row.productName}</span></Tooltip> },
    { title: "Ngày", key: "date", width: 100, render: (_, row) => (row.date ? dayjs(row.date).format("DD/MM/YYYY") : "") },
    { title: "Chứng từ", key: "docs", width: 260, ellipsis: { showTitle: false }, render: (_, row) => <Tooltip title={row.docs}><span>{row.docs}</span></Tooltip> },
    { title: "SL hệ thống", key: "systemQty", width: 100, align: "right", render: (_, row) => (row.systemQty == null ? <span className="ncc-muted">—</span> : qtyText(row.systemQty)) },
    { title: "SL MISA", key: "misaQty", width: 100, align: "right", render: (_, row) => (row.misaQty == null ? <span className="ncc-muted">—</span> : qtyText(row.misaQty)) },
    { title: <Tooltip title="Hệ thống − MISA">Chênh</Tooltip>, key: "diff", width: 96, align: "right", render: (_, row) => diffText(row.diff) },
    { title: "Ghi chú", key: "note", width: 320, ellipsis: { showTitle: false }, render: (_, row) => <Tooltip title={row.note}><span>{row.note}</span></Tooltip> },
  ];
  return <CommonTable<Discrepancy> tableKey={tableKey} rowKey="key" size="small" columns={columns} dataSource={data} loading={loading}
    pagination={data.length > 50 ? { pageSize: 50, showSizeChanger: true } : false}
    rowClassName={(row) => (row.kind === "QTY_VARIANCE" ? "misa-row-variance" : "misa-row-missing")}
    locale={{ emptyText }} />;
}
