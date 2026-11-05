import React, { useMemo, useState } from "react";
import { Button, Space, Typography, Modal } from "antd";
import { PlusOutlined } from "@ant-design/icons";
import { UsersTable, UserTableFilters } from "../ui/UsersTable";
import { UserUpsertOverlay } from "../ui/UserUpsertOverlay";
import { useDeleteUser, useUsersList } from "../hooks";
import { ActionKey } from "../../../shared/ui/CommonActionMenu";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { notify } from "../../../shared/lib/notification";
import { UserInfoDrawer } from "../ui/UserInfoDrawer";
import { AssignEmployeeModal } from "../ui/AssignEmployeeModal";
import { ResetPasswordModal } from "../ui/ResetPasswordModal";
import { AssignRolesModal } from "../ui/AssignRolesModal";
import { PermissionGate } from "../../../shared/authz/PermissionGate";
import { PERMS } from "../../../shared/authz/perms";

type ActionModal =
  | { type: "view"; userId: string }
  | { type: "resetPassword"; userId: string }
  | { type: "assignEmployee"; userId: string }
  | { type: "assignRoles"; userId: string }
  | null;

export default function UsersPage() {
  const [filters, setFilters] = useState<UserTableFilters>({});
  const [paging, setPaging] = useState({ page: 1, pageSize: 20 });
  const [upsertOpen, setUpsertOpen] = useState(false);
  const [mode, setMode] = useState<"create" | "edit">("create");
  const [selectedUserId, setSelectedUserId] = useState<string | undefined>();
  const [actionModal, setActionModal] = useState<ActionModal>(null);
  const deleteMut = useDeleteUser();

  const queryParams = useMemo(() => ({
    page: paging.page,
    limit: paging.pageSize,
    ...filters,
  }), [paging, filters]);
  const { data, isFetching, refetch } = useUsersList(queryParams);

  const onFilterChange = (next: UserTableFilters) => {
    setFilters(next);
    setPaging((current) => ({ ...current, page: 1 }));
  };
  const onCreate = () => {
    setMode("create");
    setSelectedUserId(undefined);
    setUpsertOpen(true);
  };
  const onEdit = (id: string) => {
    setMode("edit");
    setSelectedUserId(id);
    setUpsertOpen(true);
  };
  const onAction = (id: string, action: ActionKey) => {
    if (action === "edit") return onEdit(id);
    if (action === "view") return setActionModal({ type: "view", userId: id });
    if (action === "resetPassword") return setActionModal({ type: "resetPassword", userId: id });
    if (action === "assignEmployee") return setActionModal({ type: "assignEmployee", userId: id });
    if (action === "assignRoles") return setActionModal({ type: "assignRoles", userId: id });
    if (action === "delete") {
      Modal.confirm({
        title: "Xóa tài khoản?",
        content: "Thao tác này không thể hoàn tác.",
        okText: "Xóa",
        cancelText: "Hủy",
        okButtonProps: { danger: true, loading: deleteMut.isPending },
        onOk: async () => {
          await deleteMut.mutateAsync(id);
          notify.success("Đã xóa tài khoản");
        },
      });
    }
  };

  const toolbar = <div style={{ display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
    <Typography.Title level={5} style={{ margin: 0 }}>Quản trị / Người dùng</Typography.Title>
    <Space size={6}>
      <RefreshButton loading={isFetching} onClick={() => refetch()} />
      <PermissionGate need={PERMS?.USERS_CREATE}>
        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={onCreate}>Tạo tài khoản</Button>
      </PermissionGate>
    </Space>
  </div>;

  return <>
    <UsersTable
      loading={isFetching}
      data={data?.items ?? []}
      total={data?.total ?? 0}
      page={paging.page}
      pageSize={paging.pageSize}
      filters={filters}
      toolbar={toolbar}
      onFilterChange={onFilterChange}
      onChangePage={(page, pageSize) => setPaging({ page, pageSize })}
      onEdit={onEdit}
      onAction={onAction}
    />
    <UserUpsertOverlay mode={mode} open={upsertOpen} userId={selectedUserId} onClose={() => setUpsertOpen(false)} onSuccess={() => setUpsertOpen(false)} />
    {actionModal?.type === "view" && <UserInfoDrawer open userId={actionModal.userId} onClose={() => setActionModal(null)} />}
    {actionModal?.type === "resetPassword" && <ResetPasswordModal open userId={actionModal.userId} onClose={() => setActionModal(null)} />}
    {actionModal?.type === "assignEmployee" && <AssignEmployeeModal open userId={actionModal.userId} onClose={() => setActionModal(null)} />}
    {actionModal?.type === "assignRoles" && <AssignRolesModal open userId={actionModal.userId} onClose={() => setActionModal(null)} />}
  </>;
}
