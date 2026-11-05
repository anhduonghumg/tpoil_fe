import { Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CommonTable } from "../../../shared/ui/CommonTable";
import type { TermPricingSheetRow } from "../types";

function money(v?: number | null, digits = 0) {
  if (v === null || v === undefined) return "";

  return new Intl.NumberFormat("vi-VN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(v));
}

type Props = {
  rows?: TermPricingSheetRow[];
  loading?: boolean;
};

/** Bảng chi tiết các dòng của một bảng giá, theo bảng common (data-grid). */
export default function TermPricingSheetTable({ rows, loading }: Props) {
  const muted = (value?: string | null) =>
    value ? (
      <Tooltip title={value}>
        <span className="data-grid-sub-inline data-grid-clip">{value}</span>
      </Tooltip>
    ) : null;

  const columns: ColumnsType<TermPricingSheetRow> = [
    { title: "STT", dataIndex: "rowNo", width: 56, align: "center", fixed: "left" },
    {
      title: "Nội dung",
      dataIndex: "label",
      width: 300,
      render: (value, row) => (
        <span className={`data-grid-clip ${row.isBold ? "data-grid-strong" : ""}`} style={{ color: row.isHighlighted ? "#1677ff" : undefined }} title={value}>
          {value}
        </span>
      ),
    },
    {
      title: "Giá trị",
      key: "value",
      width: 170,
      align: "right",
      render: (_, row) => (
        <span className={`data-grid-num ${row.isBold ? "data-grid-strong" : ""}`}>
          {money(row.calculatedValue, row.unit?.includes("USD") ? 6 : 0)}
        </span>
      ),
    },
    { title: "ĐVT", dataIndex: "unit", width: 100, render: (value) => <span className="data-grid-clip">{value}</span> },
    { title: "Công thức", dataIndex: "formula", width: 280, render: muted },
    { title: "Ghi chú", dataIndex: "note", width: 220, render: muted },
  ];

  return (
    <CommonTable<TermPricingSheetRow>
      tableKey="purchase-term-pricing-sheet"
      rowKey="id"
      loading={loading}
      columns={columns}
      dataSource={rows || []}
      pagination={false}
    />
  );
}
