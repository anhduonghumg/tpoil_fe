import React, { useMemo, useState } from "react";
import { Alert, Button, Empty, Select, Skeleton, Typography } from "antd";
import { FilterOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { http } from "../../../shared/lib/http";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { MobileActiveFilters, MobileListToolbar } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import "./warehouse-tanks.css";
import { coverLevel, coverText, drawnUom, partsTotal, percentText, productColors, qtyText, STATUSES, sumRows, uomText } from "./model";
import { TankDetailDrawer, type TankSelection } from "./TankDetailDrawer";
import { TankPicture } from "./TankPicture";
import type { Tank, TankRow, TankStatus, WarehouseTanks } from "./types";

function TankCard({ tank, colors, onOpen }: { tank: Tank; colors: Map<string, string>; onOpen: (selection: TankSelection) => void }) {
  const uom = drawnUom(tank.rows);
  const rows = tank.rows.filter((row) => row.product.uom === uom);
  const others = tank.rows.filter((row) => row.product.uom !== uom);
  const total = sumRows(rows);
  const { warehouse } = tank;
  const cells = (row: TankRow, productId?: string) =>
    STATUSES.map((status) => (
      <button
        key={status.key}
        type="button"
        className={`wt-num wt-text-${status.key}`}
        aria-label={`${warehouse.name}, ${row.product.shortName}, ${status.label}: ${qtyText(row[status.key])} ${uomText(row.product.uom)}. Xem chi tiết`}
        title={`${percentText(row[status.key], partsTotal(row))} của ${row.product.shortName}. Bấm để xem chi tiết`}
        onClick={() => onOpen({ warehouse, row, productId, status: status.key })}
      >
        <b>{qtyText(row[status.key])}</b>
      </button>
    ));
  return (
    <article className="wt-card">
      <div className="wt-card-body">
        <h2>{warehouse.name}</h2>
        <TankPicture name={warehouse.name} rows={rows} total={total} colors={colors} onOpen={(row, status: TankStatus) => onOpen({ warehouse, row, productId: row.product.id, status })} />
        <div className="wt-list">
          <div className="wt-cells wt-head">{STATUSES.map((status) => <span key={status.key} className={`wt-text-${status.key}`}>{status.label}</span>)}</div>
          {[...rows, ...others].map((row, index) => (
            <div className="wt-row" key={row.product.id}>
              <div className="wt-name">
                <b title={row.product.name} style={{ color: colors.get(row.product.id) }}>{index < rows.length ? `${index + 1}. ${row.product.shortName}` : row.product.shortName}</b>
                {row.coverDays == null ? null : <span className={`wt-cover is-${coverLevel(row.coverDays)}`} title={coverText(row.coverDays)}>{coverText(row.coverDays).replace("đủ bán ", "đủ ")}</span>}
                <small>{row.product.uom === uom ? `tồn ${qtyText(row.parts.onHand)}` : `tồn ${qtyText(row.parts.onHand)} ${uomText(row.product.uom)}, không vẽ`}</small>
              </div>
              <div className="wt-cells">{cells(row, row.product.id)}</div>
            </div>
          ))}
          {others.length || rows.length < 2 ? null : <div className="wt-row is-sum"><div className="wt-name"><b>Cả kho</b></div><div className="wt-cells">{cells(total)}</div></div>}
        </div>
      </div>
    </article>
  );
}

/** Bồn kho: nhìn vào đọc được ngay số từng trạng thái; bấm vào màu hoặc con số để xem đơn và khách. */
export function WarehouseTanksView({ switcher }: { switcher: React.ReactNode }) {
  const mobile = useIsMobile();
  const [warehouseIds, setWarehouseIds] = useState<string[]>([]);
  const [selection, setSelection] = useState<TankSelection | null>(null);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["operations", "warehouse-tanks", "overview"],
    queryFn: async () => {
      const response = await http.get("/operations/warehouse-tanks");
      return (response.data?.data ?? response.data) as WarehouseTanks;
    },
  });
  const data = query.data;
  // Trọn bộ kho đã tải một lần nên lọc tại chỗ vẫn là lọc trên toàn bộ dữ liệu.
  const tanks = useMemo(() => (data?.tanks ?? []).filter((tank) => !warehouseIds.length || warehouseIds.includes(tank.warehouse.id)), [data, warehouseIds]);
  const colors = useMemo(() => productColors((data?.tanks ?? []).flatMap((tank) => tank.rows)), [data]);
  const shown = (id: string) => !warehouseIds.length || warehouseIds.includes(id);

  const problems = [
    ...tanks.flatMap((tank) => tank.rows.filter((row) => coverLevel(row.coverDays) === "danger").map((row) => `${row.product.shortName} ở ${tank.warehouse.name} ${coverText(row.coverDays)}`)),
    ...(data?.negatives ?? []).filter((row) => shown(row.warehouse.id)).map((row) => `${row.product.shortName} ở ${row.warehouse.name} đang tồn âm ${qtyText(Math.abs(row.qty))}, không vẽ trong bồn`),
    ...tanks.flatMap((tank) => tank.rows.filter((row) => row.overCommitted >= 1).map((row) => `${row.product.shortName} ở ${tank.warehouse.name} giữ và khóa vượt tồn ${qtyText(row.overCommitted)}`)),
  ];
  const time = data ? new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(data.generatedAt)) : "";
  const filter = (
    <Select
      mode="multiple"
      size="small"
      allowClear
      maxTagCount={1}
      aria-label="Lọc kho"
      placeholder="Tất cả kho"
      style={{ width: mobile ? "100%" : 220 }}
      optionFilterProp="label"
      value={warehouseIds}
      onChange={setWarehouseIds}
      options={(data?.tanks ?? []).map((tank) => ({ value: tank.warehouse.id, label: tank.warehouse.name }))}
    />
  );
  const refresh = <RefreshButton loading={query.isFetching} onClick={() => void query.refetch()} />;

  return (
    <div className="sales-orders-page daily-stock-page wt-page" style={{ padding: 10 }}>
      {mobile ? switcher : (
        <div className="sales-orders-page-header daily-stock-header">
          <div className="daily-stock-tools">
            <Typography.Title level={4} style={{ margin: 0 }}>Kho <span className="sales-orders-page-separator">/</span> Báo cáo tồn hằng ngày</Typography.Title>
            {switcher}
          </div>
          <div className="daily-stock-tools">{filter}{refresh}</div>
        </div>
      )}
      {mobile ? <MobileActiveFilters items={[warehouseIds.length ? { key: "warehouse", label: `Đang lọc ${warehouseIds.length} kho`, onClear: () => setWarehouseIds([]) } : null]} /> : null}
      <Typography.Text type="secondary" className="daily-stock-caption">
        {data ? `Tồn lúc ${time} · Đơn vị: lít · Chỉ có số hiện tại, không xem được ngày cũ` : query.isError ? "Chưa tải được số liệu." : "Đang tải số liệu…"}
      </Typography.Text>
      {query.isError ? (
        <Alert type={data ? "warning" : "error"} showIcon message={data ? "Chưa làm mới được; đang hiển thị số lần trước." : "Không tải được tồn kho."} action={<Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>Thử lại</Button>} />
      ) : null}
      {!data && query.isPending ? <Skeleton active paragraph={{ rows: 10 }} /> : null}
      {data && !tanks.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có kho nào đang chứa hàng" /> : null}
      {problems.length ? (
        <Alert
          type="error"
          showIcon
          className="wt-alert"
          message={`Cần xử lý (${problems.length})`}
          description={<ul className="wt-problems">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>}
        />
      ) : null}
      {tanks.length ? (
        <>
          <div className="wt-key">
            <span className="wt-text-sellable"><i />Được bán (vòng trong)</span>
            <span className="wt-text-held"><i />Không được bán (vòng trong)</span>
            <span className="wt-text-issuable"><i />Được xuất (vòng ngoài)</span>
            <span className="wt-key-dark"><i />Phần xám vòng ngoài: chưa xuất được</span>
            <span className="wt-key-rim is-danger"><i />Viền: có hàng đủ bán dưới 3 ngày</span>
            <span className="wt-key-rim is-warning"><i />Viền: dưới 7 ngày</span>
          </div>
          <div className="wt-yard">{tanks.map((tank) => <TankCard key={tank.warehouse.id} tank={tank} colors={colors} onOpen={setSelection} />)}</div>
        </>
      ) : null}
      <TankDetailDrawer selection={selection} onClose={() => setSelection(null)} onStatusChange={(status) => setSelection((current) => (current ? { ...current, status } : current))} />
      {mobile ? (
        <MobileListToolbar
          openTool={activeTool}
          onToolChange={setActiveTool}
          tools={[{ key: "filter", label: "Lọc kho", icon: <FilterOutlined />, content: filter, active: warehouseIds.length > 0 }]}
          actions={refresh}
          summary={mobileListSummary(query, tanks.length, warehouseIds.length > 0)}
        />
      ) : null}
    </div>
  );
}
