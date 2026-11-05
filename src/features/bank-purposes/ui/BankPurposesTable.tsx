import { Button, Empty, Popconfirm, Space, Switch, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import type { BankTransactionPurposeItem } from "../types";
import { useDeleteBankPurpose, useUpdateBankPurpose } from "../hooks";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { MobileList, MobileListItem, MobileListValues } from "../../../shared/ui/MobileList";

interface Props {
  loading?: boolean;
  mobile: boolean;
  data: BankTransactionPurposeItem[];
  total: number;
  page: number;
  pageSize: number;
  onChangePage: (page: number, pageSize: number) => void;
  onEdit: (row: BankTransactionPurposeItem) => void;
}

function directionTag(value?: string | null) {
  if (value === "IN") return <Tag color="green">Thu</Tag>;
  if (value === "OUT") return <Tag color="orange">Chi</Tag>;
  return value || "—";
}

export function BankPurposesTable({ loading, mobile, data, total, page, pageSize, onChangePage, onEdit }: Props) {
  const deleteMut = useDeleteBankPurpose();
  const updateMut = useUpdateBankPurpose();
  const toggle = (row: BankTransactionPurposeItem, value: boolean) => updateMut.mutate({ id: row.id, payload: { isActive: value } });
  const actions = (row: BankTransactionPurposeItem, includeSwitch = false) => <Space wrap>
    <Button size="small" onClick={() => onEdit(row)}>Sửa</Button>
    <Popconfirm title="Xác nhận xóa?" okText="Xóa" cancelText="Hủy" onConfirm={() => deleteMut.mutate(row.id)}>
      <Button size="small" danger>Xóa</Button>
    </Popconfirm>
    {includeSwitch && <span>Hoạt động <Switch size="small" aria-label={`Hoạt động ${row.name}`} checked={row.isActive} loading={updateMut.isPending} onChange={(value) => toggle(row, value)} /></span>}
  </Space>;
  const columns: ColumnsType<BankTransactionPurposeItem> = [
    { title: "Mã", dataIndex: "code", key: "code", width: 140, fixed: "left" },
    { title: "Tên mục đích", dataIndex: "name", key: "name", width: 240 },
    { title: "Chiều GD", dataIndex: "direction", key: "direction", width: 110, render: directionTag },
    { title: "Hoạt động", dataIndex: "isActive", key: "isActive", width: 110, render: (_, row) => <Switch size="small" aria-label={`Hoạt động ${row.name}`} checked={row.isActive} loading={updateMut.isPending} onChange={(value) => toggle(row, value)} /> },
    { title: "Thao tác", key: "actions", width: 220, render: (_, row) => actions(row) },
  ];
  if (mobile) return data.length ? <MobileList>{data.map((row) => <MobileListItem key={row.id}
    title={row.name} status={<Tag color={row.isActive ? "green" : "default"}>{row.isActive ? "Đang dùng" : "Ngưng dùng"}</Tag>}
    description={<span>{row.code}</span>} moreLabel={`Thông tin ${row.name}`} detailsTitle={row.name} details={actions(row, true)}>
    <MobileListValues items={[{ label: "Chiều giao dịch", value: directionTag(row.direction) }]} />
  </MobileListItem>)}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có mục đích giao dịch" />;
  return <CommonTable<BankTransactionPurposeItem> tableKey="bank-purposes" bordered rowKey="id" loading={loading}
    columns={columns} dataSource={data} pagination={{ current: page, pageSize, total, showSizeChanger: true, onChange: onChangePage }} />;
}
