import { useState } from "react";
import {
  Alert,
  Button,
  Drawer,
  Skeleton,
  Tabs,
  Tag,
  Tooltip,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { DownloadOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { extractApiError } from "../../../shared/lib/httpError";
import { CommonTable } from "../../../shared/ui/CommonTable";
import {
  ISSUE_STATUSES,
  STATUS_META,
  discrepancySummary,
  downloadBlob,
  ledgerFileId,
  misaReconApi,
  qtyText,
  type CardRow,
  type Discrepancy,
  type DiscrepancyKind,
  type LedgerFile,
} from "./api";
import DiscrepancyTable from "./DiscrepancyTable";

const countKinds = (list: Discrepancy[]) =>
  list.reduce<Partial<Record<DiscrepancyKind, number>>>(
    (counts, item) => ({
      ...counts,
      [item.kind]: (counts[item.kind] ?? 0) + 1,
    }),
    {},
  );

/** Thẻ kho một NCC × kho trong tháng: mỗi mặt hàng một tab, từng dòng kèm kết quả ghép với sổ MISA. */
export default function MisaCardDrawer({
  month,
  cardKey,
  ledger,
  onClose,
}: {
  month: string;
  cardKey?: string;
  /** Sổ MISA đang chọn trên trình duyệt (gửi kèm để đối soát, không lưu). */
  ledger: LedgerFile;
  onClose: () => void;
}) {
  const [exporting, setExporting] = useState(false);
  const query = useQuery({
    queryKey: ["misa-reconciliation", month, ledgerFileId(ledger), "card", cardKey],
    queryFn: () => misaReconApi.card(month, cardKey!, ledger),
    enabled: !!cardKey,
  });
  const card = query.data;

  const exportExcel = async () => {
    if (!cardKey) return;
    setExporting(true);
    try {
      const { blob, fileName } = await misaReconApi.cardExcel(month, cardKey, ledger);
      downloadBlob(blob, fileName);
    } catch (error) {
      message.error(extractApiError(error).message);
    } finally {
      setExporting(false);
    }
  };

  const columns: ColumnsType<CardRow> = [
    {
      title: "Ngày",
      key: "date",
      width: 84,
      render: (_, row) => dayjs(row.date).format("DD/MM"),
    },
    {
      title: "Loại",
      key: "kind",
      width: 96,
      render: (_, row) => row.kindLabel,
    },
    {
      title: "Nhập",
      key: "inQty",
      width: 90,
      align: "right",
      render: (_, row) => (row.inQty ? qtyText(row.inQty) : ""),
    },
    {
      title: "Xuất",
      key: "outQty",
      width: 90,
      align: "right",
      render: (_, row) => (row.outQty ? qtyText(row.outQty) : ""),
    },
    {
      title: "Tồn",
      key: "balance",
      width: 100,
      align: "right",
      render: (_, row) => qtyText(row.balance),
    },
    { title: "BKS", key: "plate", width: 96, render: (_, row) => row.plate },
    {
      title: "Lái xe",
      key: "driver",
      width: 130,
      ellipsis: { showTitle: false },
      render: (_, row) => (
        <Tooltip title={row.driver}>
          <span>{row.driver}</span>
        </Tooltip>
      ),
    },
    {
      title: "Đối tác",
      key: "partner",
      width: 110,
      ellipsis: { showTitle: false },
      render: (_, row) => (
        <Tooltip title={row.customerName || row.partnerName}>
          <span>{row.partnerCode || row.partnerName}</span>
        </Tooltip>
      ),
    },
    {
      title: "Mã đơn",
      key: "orderNo",
      width: 170,
      ellipsis: { showTitle: false },
      render: (_, row) => (
        <Tooltip
          title={`${row.orderNo}${row.takeMode ? ` · ${row.takeMode}` : ""} · ${row.docNo}`}
        >
          <span>{row.orderNo || row.docNo}</span>
        </Tooltip>
      ),
    },
    {
      title: "Số HĐ",
      key: "invoiceNos",
      width: 100,
      ellipsis: { showTitle: false },
      render: (_, row) => (
        <Tooltip title={row.invoiceNos.join(", ")}>
          <span>{row.invoiceNos.join(", ")}</span>
        </Tooltip>
      ),
    },
    {
      title: "MISA",
      key: "status",
      width: 130,
      render: (_, row) => (
        <Tag color={STATUS_META[row.status].color}>
          {STATUS_META[row.status].label}
        </Tag>
      ),
    },
    {
      title: "Ghi chú",
      key: "note",
      width: 260,
      ellipsis: { showTitle: false },
      render: (_, row) => (
        <Tooltip title={row.note}>
          <span>{row.note}</span>
        </Tooltip>
      ),
    },
  ];

  return (
    <Drawer
      open={!!cardKey}
      onClose={onClose}
      width={1240}
      destroyOnHidden
      title={
        card ? (
          <span>
            Thẻ kho{" "}
            <b>{card.summary.supplier.code || card.summary.supplier.name}</b> –{" "}
            {card.summary.warehouse.name} · tháng {month.slice(5)}/
            {month.slice(0, 4)}
          </span>
        ) : (
          "Thẻ kho"
        )
      }
      extra={
        <Button
          size="small"
          type="primary"
          icon={<DownloadOutlined />}
          loading={exporting}
          disabled={!card}
          onClick={exportExcel}
        >
          Xuất Excel
        </Button>
      }
    >
      {query.isError ? (
        <Alert
          type="error"
          showIcon
          message={extractApiError(query.error).message}
        />
      ) : null}
      {card?.hasLedger ? (
        card.discrepancies.length ? (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 8 }}
            message={
              <>
                Thẻ này có <b>{card.discrepancies.length}</b> chỗ lệch với sổ
                MISA: {discrepancySummary(countKinds(card.discrepancies))}. Xem
                tab "Cảnh báo lệch"; dòng lệch trong thẻ tô vàng / hồng.
              </>
            }
          />
        ) : (
          <Alert
            type="success"
            showIcon
            style={{ marginBottom: 8 }}
            message="Đã đối soát với sổ MISA: thẻ này không có chỗ lệch."
          />
        )
      ) : null}
      {!card ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : (
        <Tabs
          size="small"
          defaultActiveKey={card.discrepancies.length ? "issues" : undefined}
          items={[
            ...(card.discrepancies.length
              ? [
                  {
                    key: "issues",
                    label: (
                      <span style={{ color: "#cf1322", fontWeight: 600 }}>
                        Cảnh báo lệch ({card.discrepancies.length})
                      </span>
                    ),
                    children: (
                      <DiscrepancyTable
                        tableKey="operations:misa-reconciliation:card-issues"
                        data={card.discrepancies}
                        emptyText="Không có chỗ lệch"
                        hideWhere={card.discrepancies.every(
                          (item) =>
                            item.cardKeys.length <= 1 &&
                            item.cardKeys[0] === card.summary.key,
                        )}
                      />
                    ),
                  },
                ]
              : []),
            ...card.products.map((item) => {
              const issueRows = item.rows.filter((row) =>
                ISSUE_STATUSES.includes(row.status),
              ).length;
              return {
                key: item.product.id,
                label: (
                  <span>
                    {item.product.name}
                    {issueRows ? (
                      <Tag
                        color="red"
                        style={{ marginInlineStart: 6, marginInlineEnd: 0 }}
                      >
                        {issueRows}
                      </Tag>
                    ) : null}
                  </span>
                ),
                children: (
                  <>
                    <div
                      className="ncc-muted"
                      style={{ fontSize: 12, marginBottom: 6 }}
                    >
                      Tồn đầu kỳ <b>{qtyText(item.opening)}</b> · Nhập{" "}
                      <b>{qtyText(item.inQty)}</b> · Xuất{" "}
                      <b>{qtyText(item.outQty)}</b> · Tồn cuối{" "}
                      <b>{qtyText(item.closing)}</b> (lít thực)
                    </div>
                    <CommonTable<CardRow>
                      tableKey="operations:misa-reconciliation:card"
                      rowKey="key"
                      size="small"
                      columns={columns}
                      dataSource={item.rows}
                      pagination={false}
                      scroll={{ y: "calc(100vh - 260px)" }}
                      rowClassName={(row) =>
                        row.status === "VARIANCE"
                          ? "misa-row-variance"
                          : row.status === "NOT_IN_MISA" ||
                              row.status === "NO_INVOICE"
                            ? "misa-row-missing"
                            : ""
                      }
                      locale={{ emptyText: "Không có phát sinh trong tháng" }}
                    />
                  </>
                ),
              };
            }),
          ]}
        />
      )}
    </Drawer>
  );
}
