import { useMemo, useState } from "react";
import { Button, Dropdown, Input, Modal, Tabs, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import type { MenuProps } from "antd";
import { DeleteOutlined, EditOutlined, MoreOutlined, PlusOutlined, SafetyCertificateOutlined, SearchOutlined } from "@ant-design/icons";
import { useDeleteRole, useRolesList } from "../hooks";
import type { RoleSummary } from "../types";
import { RoleUpsertOverlay } from "../ui/RoleUpsertOverlay";
import { RolePermissionsDrawer } from "../ui/RolePermissionsDrawer";
import { ADMIN_PERMISSION, leadRank, splitRoleDesc, workspaceAccess, type WorkspaceAccessLevel } from "../lib";
import { DEFAULT_WORKSPACES } from "../../../workspaces/defaults";
import { RefreshButton } from "../../../../shared/ui/TableFilter";
import { CommonTable } from "../../../../shared/ui/CommonTable";
import { notify } from "../../../../shared/lib/notification";
import "../../../../shared/ui/data-grid.css";
import "../../../sales/sales.css";
import "../roles.css";

type RoleTab = "ALL" | "IN_USE" | "EMPTY";
/** Dòng tiêu đề nhóm phòng ban chen giữa các vai trò. */
type GroupRow = { kind: "group"; id: string; label: string; count: number };
type Row = (RoleSummary & { kind?: undefined }) | GroupRow;
const isGroup = (row: Row): row is GroupRow => row.kind === "group";
/** Số cột lá của bảng: vai trò + các phân hệ + quyền + người dùng + thao tác. */
const LEAF_COLUMNS = 1 + DEFAULT_WORKSPACES.length + 3;
const hideOnGroup = (row: Row) => (isGroup(row) ? { colSpan: 0 } : {});

const ACCESS_LABEL: Record<WorkspaceAccessLevel, string> = {
  act: "thao tác được",
  view: "chỉ xem",
  none: "không vào được",
};

/**
 * Vai trò & quyền. Bố cục cùng kiểu các màn bán hàng: tiêu đề nhỏ, tab có số đếm, bảng gọn.
 * Mỗi dòng là một vai trò, xếp theo phòng ban; các cột phân hệ là ma trận chấm cho thấy vai trò
 * thao tác được, chỉ xem hay không vào được từng phân hệ, khỏi phải mở từng vai trò ra mới biết.
 */
export default function RolesPage() {
  // Số vai trò ít (vài chục), tải một lần rồi lọc tại chỗ cho tab và ô tìm phản hồi tức thì.
  const query = useRolesList({ page: 1, pageSize: 200 });
  const deleteMut = useDeleteRole();
  const [tab, setTab] = useState<RoleTab>("ALL");
  const [keyword, setKeyword] = useState("");
  const [upsert, setUpsert] = useState<{ mode: "create" | "edit"; role: RoleSummary | null } | null>(null);
  const [permissionRole, setPermissionRole] = useState<RoleSummary | null>(null);

  const roles = query.data?.items ?? [];
  const counts = useMemo(
    () => ({
      ALL: roles.length,
      IN_USE: roles.filter((role) => role.userCount > 0).length,
      EMPTY: roles.filter((role) => role.permissionCount === 0).length,
    }),
    [roles],
  );
  const rows = useMemo(() => {
    const text = keyword.trim().toLocaleLowerCase("vi");
    const filtered = roles.filter((role) => {
      if (tab === "IN_USE" && role.userCount === 0) return false;
      if (tab === "EMPTY" && role.permissionCount > 0) return false;
      if (!text) return true;
      return [role.code, role.name, role.desc, ...role.users.map((user) => `${user.name ?? ""} ${user.username}`)]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("vi")
        .includes(text);
    });
    const groups = new Map<string, { rank: number; roles: RoleSummary[] }>();
    for (const role of filtered) {
      const { department, rank } = splitRoleDesc(role.desc);
      const label = department || "Khác";
      const group = groups.get(label) ?? { rank, roles: [] };
      group.roles.push(role);
      groups.set(label, group);
    }
    return [...groups.entries()]
      .sort(([, a], [, b]) => a.rank - b.rank)
      .flatMap(([label, group]): Row[] => [
        { kind: "group", id: `group-${label}`, label, count: group.roles.length },
        ...group.roles.sort(
          (a, b) => leadRank(b.name) - leadRank(a.name) || a.name.localeCompare(b.name, "vi"),
        ),
      ]);
  }, [roles, tab, keyword]);
  const accessByRole = useMemo(
    () => new Map(roles.map((role) => [role.id, workspaceAccess(role.permissionCodes)])),
    [roles],
  );

  const confirmDelete = (role: RoleSummary) => {
    if (role.userCount > 0) {
      notify.info(`Vai trò đang gán cho ${role.userCount} tài khoản. Gỡ vai trò khỏi các tài khoản đó trước khi xóa.`);
      return;
    }
    Modal.confirm({
      title: `Xóa vai trò "${role.name}"?`,
      content: "Vai trò và toàn bộ quyền đã gán sẽ bị xóa. Thao tác không hoàn tác được.",
      okText: "Xóa",
      okButtonProps: { danger: true, size: "small" },
      cancelText: "Đóng",
      cancelButtonProps: { size: "small" },
      onOk: async () => {
        await deleteMut.mutateAsync(role.id);
        notify.success("Đã xóa vai trò");
      },
    });
  };

  const workspaceColumns: ColumnsType<Row> = DEFAULT_WORKSPACES.map((workspace, index) => ({
    title: <span className="roles-ws-head">{workspace.name}</span>,
    key: `ws-${workspace.key}`,
    width: 52,
    align: "center" as const,
    className: index === 0 ? "roles-ws-cell roles-ws-first" : "roles-ws-cell",
    onCell: hideOnGroup,
    render: (_: unknown, role: Row) => {
      if (isGroup(role)) return null;
      const all = role.permissionCodes.includes(ADMIN_PERMISSION);
      const access = accessByRole.get(role.id)?.[index];
      const level = access?.level ?? "none";
      const detail = all
        ? "toàn quyền"
        : level !== "none" && access?.count
          ? `${ACCESS_LABEL[level]}, ${access.count} quyền`
          : ACCESS_LABEL[level];
      return (
        <Tooltip title={`${workspace.name}: ${detail}`} mouseEnterDelay={0.2}>
          <span className={`roles-dot is-${all ? "all" : level}`} />
        </Tooltip>
      );
    },
  }));

  const columns: ColumnsType<Row> = [
    {
      title: "Vai trò",
      key: "role",
      // Không đặt độ rộng: cột vai trò nhận phần còn lại, bảng luôn vừa khung, không cuộn ngang.
      onCell: (row) => (isGroup(row) ? { colSpan: LEAF_COLUMNS, className: "roles-group-cell" } : {}),
      render: (_, role) => {
        if (isGroup(role)) {
          return (
            <span className="roles-group-title">
              {role.label}
              <span className="roles-group-total">{role.count}</span>
            </span>
          );
        }
        const { subUnit, summary } = splitRoleDesc(role.desc);
        return (
          <Tooltip
            title={
              <>
                <div className="roles-tip-code">{role.code}</div>
                {role.desc}
              </>
            }
            placement="topLeft"
            mouseEnterDelay={0.4}
          >
            <div className="data-grid-stack roles-role">
              <span className="data-grid-strong data-grid-clip">{role.name}</span>
              <span className="data-grid-sub data-grid-clip">
                {subUnit && <span className="roles-role-unit">{subUnit}</span>}
                {subUnit && summary ? " · " : ""}
                {summary || (!subUnit && "Chưa có mô tả")}
              </span>
            </div>
          </Tooltip>
        );
      },
    },
    { title: "Phân hệ", key: "workspaces", className: "roles-ws-group", children: workspaceColumns },
    {
      title: "Quyền",
      key: "permissions",
      width: 60,
      align: "right",
      onCell: hideOnGroup,
      render: (_, role) =>
        isGroup(role) ? null : role.permissionCodes.includes(ADMIN_PERMISSION) ? (
          <span className="data-grid-num">Tất cả</span>
        ) : role.permissionCount ? (
          <span className="data-grid-num">{role.permissionCount}</span>
        ) : (
          <span className="roles-warn">Chưa có</span>
        ),
    },
    {
      title: "Người dùng",
      key: "users",
      width: 160,
      onCell: hideOnGroup,
      render: (_, role) => {
        if (isGroup(role)) return null;
        if (!role.userCount) return <span className="roles-muted">Chưa gán ai</span>;
        const names = role.users.map((user) => user.name || user.username);
        const more = role.userCount - names.length;
        const text = names.join(", ") + (more > 0 ? ` +${more}` : "");
        return (
          <Tooltip title={text}>
            <span className="roles-users">
              <span className="roles-user-count">{role.userCount}</span>
              <span className="data-grid-clip">{text}</span>
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: "",
      key: "actions",
      width: 72,
      align: "right",
      onCell: hideOnGroup,
      render: (_, role) => {
        if (isGroup(role)) return null;
        const items: MenuProps["items"] = [
          { key: "permissions", icon: <SafetyCertificateOutlined />, label: "Phân quyền" },
          { key: "edit", icon: <EditOutlined />, label: "Sửa tên, mô tả" },
          { type: "divider" },
          { key: "delete", icon: <DeleteOutlined />, label: "Xóa vai trò", danger: true },
        ];
        return (
          <div className="roles-actions" onClick={(event) => event.stopPropagation()}>
            <Tooltip title="Phân quyền">
              <Button size="small" icon={<SafetyCertificateOutlined />} onClick={() => setPermissionRole(role)} aria-label="Phân quyền" />
            </Tooltip>
            <Dropdown
              trigger={["click"]}
              placement="bottomRight"
              menu={{
                items,
                onClick: ({ key }) =>
                  key === "permissions"
                    ? setPermissionRole(role)
                    : key === "edit"
                      ? setUpsert({ mode: "edit", role })
                      : confirmDelete(role),
              }}
            >
              <Button size="small" type="text" icon={<MoreOutlined />} aria-label="Thêm thao tác" />
            </Dropdown>
          </div>
        );
      },
    },
  ];

  const tabItems = [
    { key: "ALL", label: `Tất cả (${counts.ALL})` },
    { key: "IN_USE", label: `Đang dùng (${counts.IN_USE})` },
    {
      key: "EMPTY",
      label: <span className={counts.EMPTY ? "sales-tab-attention" : undefined}>Chưa phân quyền ({counts.EMPTY})</span>,
    },
  ];

  return (
    <div className="sales-orders-page" style={{ padding: 10 }}>
      <div className="sales-orders-page-header roles-page-header">
        <Typography.Title level={4} style={{ margin: 0 }}>
          Quản trị <span className="sales-orders-page-separator">/</span> Vai trò & quyền
        </Typography.Title>
        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setUpsert({ mode: "create", role: null })}>
          Tạo vai trò
        </Button>
      </div>

      <div className="sales-orders-tabs">
        <Tabs
          activeKey={tab}
          items={tabItems}
          onChange={(key) => setTab(key as RoleTab)}
          tabBarExtraContent={{
            right: (
              <div className="sales-orders-tabs-extra">
                <span className="roles-legend">
                  <span className="roles-legend-item">
                    <span className="roles-dot is-act" /> Thao tác
                  </span>
                  <span className="roles-legend-item">
                    <span className="roles-dot is-view" /> Chỉ xem
                  </span>
                  <span className="roles-legend-item">
                    <span className="roles-dot is-none" /> Không vào
                  </span>
                </span>
                <Input
                  size="small"
                  allowClear
                  prefix={<SearchOutlined />}
                  placeholder="Tìm vai trò, mã, người dùng"
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  style={{ width: 240 }}
                />
                <RefreshButton loading={query.isFetching} onClick={() => query.refetch()} />
              </div>
            ),
          }}
        />
      </div>

      <CommonTable<Row>
        tableKey="rbac-roles"
        className="data-grid roles-table"
        rowKey="id"
        size="small"
        loading={query.isLoading}
        columns={columns}
        dataSource={rows}
        tableLayout="fixed"
        pagination={false}
        rowClassName={(row) => (isGroup(row) ? "roles-group-row" : "roles-row-clickable")}
        // Bấm vào dòng là mở phân quyền; nút trong cột thao tác chặn lan sự kiện nên không mở trùng.
        onRow={(row) => (isGroup(row) ? {} : { onClick: () => setPermissionRole(row) })}
        locale={{
          emptyText:
            tab === "EMPTY" ? "Mọi vai trò đều đã có quyền" : keyword ? "Không có vai trò nào khớp" : "Chưa có vai trò nào",
        }}
      />

      <RoleUpsertOverlay
        open={Boolean(upsert)}
        mode={upsert?.mode ?? "create"}
        role={upsert?.role ?? null}
        onClose={() => setUpsert(null)}
        onDone={() => setUpsert(null)}
      />
      <RolePermissionsDrawer role={permissionRole} roles={roles} onClose={() => setPermissionRole(null)} />
    </div>
  );
}
