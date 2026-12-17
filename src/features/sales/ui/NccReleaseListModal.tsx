import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Checkbox, DatePicker, Empty, Input, Modal, Select, Spin, Tag } from "antd";
import type { TextAreaRef } from "antd/es/input/TextArea";
import { CopyOutlined, WarningFilled } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import { Link } from "react-router-dom";
import { SalesOrdersApi, type NccReleaseOrder } from "../api";
import { extractApiError } from "../../../shared/lib/httpError";
import { notify } from "../../../shared/lib/notification";
import "./ncc-release-list.css";

const qtyText = (qty: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(qty);

/**
 * Lệnh xuất đơn mã NCC: chọn ngày, xem từng chuyến theo kho (bên trái) và copy đoạn chữ gửi nhóm
 * Zalo của kho (bên phải). Gồm cả đơn chưa duyệt; đơn trùng chỉ tô vàng cảnh báo, không bỏ đơn nào.
 */
export function NccReleaseListModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [date, setDate] = useState<Dayjs>(() => dayjs());
  const [includeDraft, setIncludeDraft] = useState(false);
  const [warehouseId, setWarehouseId] = useState<string>();
  const textRef = useRef<TextAreaRef>(null);
  const day = date.format("YYYY-MM-DD");

  const query = useQuery({
    queryKey: ["sales", "ncc-release-list", day, includeDraft],
    queryFn: () => SalesOrdersApi.nccReleaseList({ date: day, includeDraft }),
    enabled: open,
  });
  const groups = useMemo(() => query.data?.groups ?? [], [query.data]);
  const group = groups.find((item) => item.warehouse.id === warehouseId);

  // Chỉ kho có đơn trong ngày: kho đang chọn không còn đơn (đổi ngày) thì chuyển sang kho đầu tiên có đơn.
  useEffect(() => {
    if (!groups.some((item) => item.warehouse.id === warehouseId)) setWarehouseId(groups[0]?.warehouse.id);
  }, [groups, warehouseId]);

  const warehouseOptions = groups.map((item) => ({
    value: item.warehouse.id,
    search: item.warehouse.name,
    label: (
      <span>
        {item.warehouse.name} ({item.orders.length} đơn)
        {item.duplicateCount ? <WarningFilled className="ncc-release-warn-icon" /> : null}
      </span>
    ),
  }));

  const copy = async () => {
    if (!group) return;
    try {
      await navigator.clipboard.writeText(group.text);
    } catch {
      // Trình duyệt chặn clipboard (http, iframe): chọn sẵn chữ để người dùng tự Ctrl+C.
      textRef.current?.resizableTextArea?.textArea.select();
      notify.error("Trình duyệt không cho copy tự động. Chữ đã được chọn sẵn, bấm Ctrl+C.");
      return;
    }
    notify.success(`Đã copy lệnh xuất ${group.warehouse.name} (${group.orders.length} đơn)`);
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={960}
      title="Lệnh xuất đơn mã NCC"
      destroyOnHidden
      className="ncc-release-modal"
    >
      <div className="ncc-release-filters">
        <Select
          size="small"
          showSearch
          placeholder={query.isFetching ? "Đang tải…" : "Không có kho nào có đơn"}
          style={{ width: 260 }}
          loading={query.isFetching}
          disabled={!groups.length}
          value={warehouseId}
          onChange={setWarehouseId}
          options={warehouseOptions}
          optionFilterProp="search"
          notFoundContent="Không có kho"
        />
        <DatePicker
          size="small"
          allowClear={false}
          format="DD/MM/YYYY"
          value={date}
          onChange={(value) => value && setDate(value)}
        />
        <Checkbox checked={includeDraft} onChange={(e) => setIncludeDraft(e.target.checked)}>
          Gồm cả đơn nháp
        </Checkbox>
        <span className="ncc-release-hint">Gồm đơn chờ duyệt và đã duyệt; đơn lô lấy theo lệnh rút trong ngày.</span>
      </div>

      {query.isLoading ? (
        <div className="ncc-release-empty"><Spin /></div>
      ) : query.isError ? (
        <Alert type="error" showIcon message={extractApiError(query.error).message} />
      ) : !group ? (
        <Empty className="ncc-release-empty" description={`Không có đơn mã NCC ngày ${date.format("DD/MM/YYYY")}`} />
      ) : (
        <div className="ncc-release-body">
          <section className="ncc-release-view">
            <div className="ncc-release-view-head">
              <strong>Danh sách đơn – {group.warehouse.name}</strong>
              <span className="ncc-release-muted">Ngày: {date.format("DD/MM/YYYY")}</span>
              {group.duplicateCount ? (
                <span className="ncc-release-dup-note">
                  <WarningFilled /> {group.duplicateCount} đơn trùng (cùng xe, tài xế, kho và hàng/số lượng) — chỉ cảnh báo, kiểm tra trước khi gửi
                </span>
              ) : (
                <em className="ncc-release-muted">Không có đơn trùng</em>
              )}
            </div>
            <div className="ncc-release-cards">
              {group.orders.map((order) => (
                <OrderCard key={`${order.sourceType}:${order.sourceId}:${order.no}`} order={order} warehouseName={group.warehouse.name} />
              ))}
            </div>
          </section>
          <section className="ncc-release-copy">
            <Input.TextArea ref={textRef} readOnly value={group.text} className="ncc-release-text" />
            <Button type="primary" size="small" icon={<CopyOutlined />} onClick={copy} block>
              Copy lệnh xuất ({group.orders.length} đơn)
            </Button>
          </section>
        </div>
      )}
    </Modal>
  );
}

function OrderCard({ order, warehouseName }: { order: NccReleaseOrder; warehouseName: string }) {
  return (
    <div className={`ncc-release-card${order.duplicate ? " is-duplicate" : ""}`}>
      <div className="ncc-release-card-head">
        <strong>Đơn {order.no}</strong>
        {order.status === "DRAFT" ? <Tag>Nháp</Tag> : !order.approved ? <Tag color="orange">Chưa duyệt</Tag> : null}
        {order.sourceType === "WITHDRAWAL" ? <Tag color="blue">Rút lô</Tag> : null}
        {order.duplicate ? <Tag color="gold">Trùng với Đơn {order.duplicateWith.join(", ")}</Tag> : null}
        <span className="ncc-release-source">
          {order.salesOrderId ? (
            <Link to={`/sales/orders/${order.salesOrderId}`} target="_blank">{order.docNo}</Link>
          ) : (
            order.docNo
          )}
          {" · "}
          {order.customerName}
        </span>
      </div>
      <div>BKS: {order.plate || <span className="ncc-release-missing">chưa có</span>}</div>
      <div>Lái xe: {order.driver || <span className="ncc-release-missing">chưa có</span>}</div>
      {order.items.map((item) => (
        <div key={item.productName}>
          {item.productName}: {qtyText(item.qty)}
        </div>
      ))}
      <div>{warehouseName}</div>
    </div>
  );
}
