import { useEffect, useMemo, useState } from "react";
import { Checkbox, Divider, Input, Modal, Spin, Tooltip } from "antd";
import { SearchOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SupplierLocationsApi } from "../../supplierLocations/api";
import type { PartyWarehouse } from "../../supplierLocations/types";
import { notify } from "../../../shared/lib/notification";

export const partyWarehousesKey = (partyId?: string) => ["customers", partyId, "warehouses"] as const;

/**
 * Chọn kho đối tác vận hành — chiều ngược của "Đối tác vận hành kho" ở màn Kho; hai
 * phía cùng ghi một bảng nên chọn ở đâu cũng thấy ở bên kia. Chỉ kho đang hoạt động
 * hiện ở đây; gán vào kho đã ngừng được backend giữ nguyên.
 */
export default function PartyWarehousesModal({ open, onClose, partyId, partyName, current }: {
  open: boolean;
  onClose: () => void;
  partyId: string;
  partyName?: string;
  current: PartyWarehouse[];
}) {
  const qc = useQueryClient();
  const [keyword, setKeyword] = useState("");
  const [selected, setSelected] = useState<string[]>([]);

  const warehouses = useQuery({
    queryKey: ["supplierLocations", "list", { isActive: true, pageSize: 500, purpose: "party-warehouses" }],
    queryFn: () => SupplierLocationsApi.list({ isActive: true, page: 1, pageSize: 500 }),
    enabled: open,
  });

  useEffect(() => {
    if (open) setSelected(current.filter((item) => item.isActive).map((item) => item.id));
  }, [open, current]);

  const visible = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const items = warehouses.data?.items ?? [];
    return q
      ? items.filter((item) => [item.code, item.name, item.area?.name].some((text) => text?.toLowerCase().includes(q)))
      : items;
  }, [warehouses.data, keyword]);

  const save = useMutation({
    mutationFn: () => SupplierLocationsApi.setPartyWarehouses(partyId, selected),
    onSuccess: (rows) => {
      qc.setQueryData(partyWarehousesKey(partyId), rows);
      void qc.invalidateQueries({ queryKey: ["supplierLocations"] });
      notify.success("Đã cập nhật kho vận hành.");
      onClose();
    },
  });

  const visibleIds = visible.map((item) => item.id);
  const inactiveCount = current.filter((item) => !item.isActive).length;

  return (
    <Modal
      open={open}
      title={partyName ? `Kho vận hành — ${partyName}` : "Kho vận hành"}
      width={640}
      okText="Lưu"
      cancelText="Hủy"
      onOk={() => save.mutate()}
      confirmLoading={save.isPending}
      onCancel={onClose}
      destroyOnClose
      maskClosable={false}
      centered
    >
      <Input
        size="small"
        allowClear
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
        prefix={<SearchOutlined />}
        placeholder="Tìm mã / tên kho / khu vực"
      />
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
        <a onClick={() => setSelected(Array.from(new Set([...selected, ...visibleIds])))}>Chọn tất cả</a>
        <Divider type="vertical" />
        <a onClick={() => setSelected(selected.filter((id) => !visibleIds.includes(id)))}>Bỏ chọn</a>
        <span style={{ marginLeft: "auto", color: "#666" }}>Đã chọn: {selected.length}</span>
      </div>
      <Spin spinning={warehouses.isLoading}>
        <div style={{ marginTop: 8, border: "1px solid #f0f0f0", borderRadius: 6, padding: 8, maxHeight: 300, minHeight: 60, overflowY: "auto", overflowX: "hidden" }}>
          <Checkbox.Group style={{ width: "100%" }} value={selected} onChange={(values) => setSelected(values as string[])}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "6px 12px" }}>
              {visible.map((item) => (
                <Checkbox key={item.id} value={item.id} style={{ marginInlineStart: 0, minWidth: 0 }}>
                  <Tooltip title={[item.name, item.area?.name].filter(Boolean).join(" — ")} placement="topLeft">
                    <span style={{ display: "inline-block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", verticalAlign: "bottom" }}>
                      {item.code}
                    </span>
                  </Tooltip>
                </Checkbox>
              ))}
            </div>
          </Checkbox.Group>
          {!warehouses.isLoading && !visible.length ? <div style={{ color: "#999" }}>Không có kho phù hợp.</div> : null}
        </div>
      </Spin>
      {inactiveCount > 0 && (
        <div style={{ marginTop: 6, color: "#999", fontSize: 12 }}>
          Còn {inactiveCount} kho đã ngừng hoạt động vẫn giữ gán, không sửa ở đây.
        </div>
      )}
    </Modal>
  );
}
