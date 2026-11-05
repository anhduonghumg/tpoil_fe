import React from "react";
import { Button, Space, Switch, Tag } from "antd";
import { CommonTable } from "../../../shared/ui/CommonTable";
import type { ColumnsType } from "antd/es/table";
import type { BankAccount } from "../types";

type Props = {
  data: BankAccount[];
  loading?: boolean;
  onEdit: (row: BankAccount) => void;
  onToggleActive: (row: BankAccount) => void;
};

export default function BankAccountTable({
  data,
  loading,
  onEdit,
  onToggleActive,
}: Props) {
  const columns: ColumnsType<BankAccount> = [
    {
      title: "Mã NH",
      dataIndex: "bankCode",
      key: "bankCode",
      width: 120,
    },
    {
      title: "Ngân hàng",
      dataIndex: "bankName",
      key: "bankName",
      width: 220,
      render: (v) => v || "-",
    },
    {
      title: "Số tài khoản",
      dataIndex: "accountNo",
      key: "accountNo",
      width: 180,
    },
    {
      title: "Tên tài khoản",
      dataIndex: "accountName",
      key: "accountName",
      width: 220,
      render: (v) => v || "-",
    },
    {
      title: "Tiền tệ",
      dataIndex: "currency",
      key: "currency",
      width: 100,
    },
    {
      title: "Trạng thái",
      key: "isActive",
      width: 120,
      render: (_, row) =>
        row.isActive ? (
          <Tag color="green">Đang dùng</Tag>
        ) : (
          <Tag>Ngưng dùng</Tag>
        ),
    },
    {
      title: "Thao tác",
      key: "actions",
      width: 180,
      fixed: "right",
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => onEdit(row)}>
            Sửa
          </Button>
          <Switch size="small" aria-label={`Hoạt động tài khoản ${row.accountNo}`} checked={row.isActive} onChange={() => onToggleActive(row)} />
        </Space>
      ),
    },
  ];

  return (
    <CommonTable<BankAccount>
      tableKey="bank-accounts"
      className="data-grid"
      size="small"
      bordered
      rowKey="id"
      loading={loading}
      columns={columns}
      dataSource={data}
      scroll={{ x: 980 }}
      pagination={{ pageSize: 20, showSizeChanger: false }}
    />
  );
}
