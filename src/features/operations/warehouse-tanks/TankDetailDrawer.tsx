import React from "react";
import { Alert, Button, Drawer, Skeleton } from "antd";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { http } from "../../../shared/lib/http";
import { GROUPS, itemText, qtyText, STATUSES, uomText } from "./model";
import type { TankDetails, TankRow, TankStatus } from "./types";

export type TankSelection = { warehouse: { id: string; name: string }; row: TankRow; productId?: string; status: TankStatus };

/** Đứng sau con số vừa bấm: lô nào, đơn nào của khách nào, vì sao khóa. Cuối bảng cộng lại đúng số đó. */
export function TankDetailDrawer({ selection, onClose, onStatusChange }: { selection: TankSelection | null; onClose: () => void; onStatusChange: (status: TankStatus) => void }) {
  const warehouseId = selection?.warehouse.id;
  const productId = selection?.productId;
  const query = useQuery({
    queryKey: ["operations", "warehouse-tanks", "details", warehouseId, productId],
    queryFn: async () => {
      const response = await http.get("/operations/warehouse-tanks/details", { params: { warehouseId, productId } });
      return (response.data?.data ?? response.data) as TankDetails;
    },
    enabled: Boolean(selection),
  });
  const status = STATUSES.find((item) => item.key === selection?.status) ?? STATUSES[0];
  const uom = uomText(selection?.row.product.uom ?? "LITER");
  const groups = query.data?.groups;
  const total = groups ? status.groups.reduce((sum, group) => sum + groups[group].reduce((part, item) => part + item.qty, 0), 0) : 0;
  // Tồn đổi giữa lúc vẽ bồn và lúc mở chi tiết thì nói rõ, không để người xem tự thấy lệch.
  const changed = selection && groups && Math.abs(total - selection.row[status.key]) >= 1;

  return (
    <Drawer
      title={selection ? (selection.productId ? `${selection.row.product.shortName} ở ${selection.warehouse.name}` : selection.warehouse.name) : ""}
      open={Boolean(selection)}
      onClose={onClose}
      width="min(520px, 100vw)"
      destroyOnHidden
      className="wt-drawer"
    >
      {selection ? (
        <>
          <div className="wt-seg" role="group" aria-label="Trạng thái tồn">
            {STATUSES.map((item) => (
              <button key={item.key} type="button" className={`wt-text-${item.key}`} aria-pressed={item.key === status.key} onClick={() => onStatusChange(item.key)}>
                {item.label}
                <b>{qtyText(selection.row[item.key])}</b>
              </button>
            ))}
          </div>
          {query.isError ? (
            <Alert type="error" showIcon message="Không tải được chi tiết." action={<Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>Thử lại</Button>} />
          ) : null}
          {query.isPending ? <Skeleton active paragraph={{ rows: 6 }} /> : null}
          {groups ? (
            <>
              {changed ? <Alert type="info" showIcon message="Tồn vừa thay đổi; chi tiết bên dưới là số mới nhất. Làm mới màn để cập nhật bồn." /> : null}
              {status.groups.filter((group) => groups[group].length).map((group) => (
                <section key={group} className="wt-group">
                  <h3>
                    <span>{`${GROUPS[group].title} (${groups[group].length})`}</span>
                    <span>{qtyText(groups[group].reduce((sum, item) => sum + item.qty, 0))}</span>
                  </h3>
                  <p>{GROUPS[group].hint}</p>
                  <ul>
                    {groups[group].map((item) => (
                      <li key={`${item.key}:${item.product}`}>
                        {item.salesOrderId ? <Link to={`/sales/orders/${item.salesOrderId}`}>{item.title}</Link> : <span>{item.title}</span>}
                        <b>{qtyText(item.qty)}</b>
                        <small>{itemText(item, group, !selection.productId)}</small>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {total < 0.5 ? <p className="wt-empty">Không có hàng ở trạng thái này.</p> : null}
              <p className="wt-total"><span>{`Cộng ${status.label.toLowerCase()}`}</span><span>{`${qtyText(total)} ${uom}`}</span></p>
              {!query.data?.canSeeCustomer ? <p className="wt-empty">Tên khách chỉ hiện với người có quyền xem đơn bán hoặc xác nhận xuất kho.</p> : null}
            </>
          ) : null}
        </>
      ) : null}
    </Drawer>
  );
}
