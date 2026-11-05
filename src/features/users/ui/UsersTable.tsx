import React, { useMemo } from "react";
import { Select, Space, Table, Tag } from "antd";
import type { ReactNode } from "react";
import type { ColumnsType } from "antd/es/table";
import {
  ActionKey,
  CommonActionMenu,
} from "../../../shared/ui/CommonActionMenu";
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  KeyOutlined,
  SafetyCertificateOutlined,
  UserSwitchOutlined,
} from "@ant-design/icons";
import { PERMS } from "../../../shared/authz/perms";
import { CommonTable, TextColumnFilter } from "../../../shared/ui/CommonTable";

interface UserRow {
  id: string;
  username: string;
  email: string;
  name?: string | null;
  isActive: boolean;
  employee?: { id: string; fullName: string } | null;
  rolesGlobal?: { id: string; name: string; code?: string }[];
}

export interface UserTableFilters {
  username?: string;
  email?: string;
  name?: string;
  employee?: string;
  role?: string;
  isActive?: 0 | 1;
}

interface Props {
  loading?: boolean;
  data: UserRow[];
  total: number;
  page: number;
  pageSize: number;
  filters: UserTableFilters;
  toolbar?: ReactNode;
  onFilterChange: (filters: UserTableFilters) => void;
  onChangePage: (page: number, pageSize: number) => void;
  onEdit: (id: string) => void;
  onAction: (id: string, action: ActionKey) => void;
}

export const UsersTable: React.FC<Props> = ({
  loading, data, total, page, pageSize, filters, toolbar, onFilterChange,
  onChangePage, onEdit, onAction,
}) => {
  const columnTools = useMemo(() => {
    const textTool = (key: keyof UserTableFilters, label: string) => ({
      label: `Tìm ${label.toLocaleLowerCase("vi")}`,
      active: Boolean(filters[key]),
      render: (close: () => void) => (
        <TextColumnFilter
          label={`Tìm ${label.toLocaleLowerCase("vi")}`}
          value={filters[key] as string | undefined}
          onApply={(value) => onFilterChange({ ...filters, [key]: value })}
          close={close}
        />
      ),
    });
    return {
      username: textTool("username", "tài khoản"),
      email: textTool("email", "email"),
      name: textTool("name", "tên"),
      employee: textTool("employee", "nhân viên"),
      rolesGlobal: textTool("role", "vai trò"),
      isActive: {
        label: "Lọc trạng thái tài khoản",
        active: filters.isActive !== undefined,
        render: (close: () => void) => (
          <div className="common-table-filter-fields">
            <Select
              size="small"
              aria-label="Trạng thái tài khoản"
              allowClear
              placeholder="Tất cả trạng thái"
              value={filters.isActive}
              options={[{ value: 1, label: "Đang hoạt động" }, { value: 0, label: "Ngừng hoạt động" }]}
              onChange={(value) => onFilterChange({ ...filters, isActive: value })}
              style={{ width: 190 }}
            />
            <Space>
              <span />
              <button type="button" className="ant-btn ant-btn-sm" onClick={close}>Đóng</button>
            </Space>
          </div>
        ),
      },
    };
  }, [filters, onFilterChange]);

  const columns: ColumnsType<UserRow> = [
    { title: "Tài khoản", dataIndex: "username", key: "username", width: 150, fixed: "left" },
    { title: "Email", dataIndex: "email", key: "email", width: 220, ellipsis: true },
    { title: "Tên", dataIndex: "name", key: "name", width: 180, render: (value) => value || "—" },
    { title: "Nhân viên", dataIndex: "employee", key: "employee", width: 200, render: (employee) => employee?.fullName || <Tag>Chưa gán</Tag> },
    {
      title: "Vai trò", dataIndex: "rolesGlobal", key: "rolesGlobal", width: 240,
      render: (roles: UserRow["rolesGlobal"] = []) => roles.length ? <Space wrap size={4}>{roles.map((role) => <Tag key={role.id}>{role.name}</Tag>)}</Space> : "—",
    },
    { title: "Trạng thái", dataIndex: "isActive", key: "isActive", width: 140, render: (active) => active ? <Tag color="green">Đang hoạt động</Tag> : <Tag>Ngừng hoạt động</Tag> },
    {
      title: "Thao tác", key: "actions", width: 120, fixed: "right",
      render: (_, row) => <CommonActionMenu items={[
        { key: "view", label: "Xem thông tin", icon: <EyeOutlined />, need: PERMS.USERS_VIEW },
        { key: "edit", label: "Sửa thông tin", icon: <EditOutlined />, need: PERMS.USERS_UPDATE },
        { key: "resetPassword", label: "Cấp mật khẩu mới", icon: <KeyOutlined />, need: PERMS.USERS_RESET_PASSWORD },
        { key: "assignEmployee", label: "Gán nhân viên", icon: <UserSwitchOutlined />, need: PERMS.USERS_ASSIGN_EMPLOYEE },
        { key: "assignRoles", label: "Gán vai trò", icon: <SafetyCertificateOutlined />, need: PERMS.USERS_ASSIGN_ROLES },
        { key: "delete", label: "Xóa", icon: <DeleteOutlined />, danger: true, need: PERMS.USERS_DELETE },
      ]} onAction={(action) => onAction(row.id, action)} />,
    },
  ];

  return <CommonTable<UserRow>
    tableKey="users-admin"
    rowKey="id"
    loading={loading}
    columns={columns}
    dataSource={data}
    columnTools={columnTools}
    toolbar={toolbar}
    pagination={{ current: page, pageSize, total, showSizeChanger: true, onChange: onChangePage }}
  />;
};
