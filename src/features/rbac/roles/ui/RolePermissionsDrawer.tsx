import { Fragment, useEffect, useMemo, useState } from "react";
import { Alert, Button, Checkbox, Drawer, Empty, Input, Modal, Segmented, Select, Space, Spin, Tag, Tooltip } from "antd";
import { SearchOutlined, UndoOutlined } from "@ant-design/icons";
import { useQueryClient } from "@tanstack/react-query";
import { useRoleDetail, useUpdateRolePermissions } from "../hooks";
import { rbacRolesApi } from "../api";
import type { RoleDetailPermission, RoleSummary } from "../types";
import { ADMIN_PERMISSION, moduleRank, permissionRank, sectionize, workspacesUnlocked } from "../lib";
import { notify } from "../../../../shared/lib/notification";
import "../roles.css";

type Group = { code: string; name: string; permissions: RoleDetailPermission[] };

/**
 * Phân quyền cho một vai trò.
 *
 * Quyền gom theo phân hệ, mỗi nhóm có ô chọn cả nhóm; ô tìm lọc theo tên lẫn mã. Đang sửa thì
 * đếm số thay đổi, tô các dòng vừa đổi, và hỏi lại trước khi đóng để không mất việc đang làm.
 * Dòng "Mở phân hệ" cập nhật theo lựa chọn, dùng chung quy tắc với menu bên trái.
 */
export function RolePermissionsDrawer({
  role,
  roles,
  onClose,
}: {
  role: RoleSummary | null;
  roles: RoleSummary[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const detail = useRoleDetail(role?.id);
  const mutation = useUpdateRolePermissions(role?.id);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [keyword, setKeyword] = useState("");
  const [onlyAssigned, setOnlyAssigned] = useState(false);
  const [copying, setCopying] = useState(false);

  const permissions = detail.data?.permissions ?? [];
  const original = useMemo(() => new Set(permissions.filter((p) => p.assigned).map((p) => p.id)), [permissions]);

  /* Chỉ nạp lựa chọn khi mở một vai trò. Dữ liệu tải lại ngầm (quay lại tab, có thông báo mới)
     không được xóa những gì đang sửa dở; sau khi lưu thì lựa chọn đã trùng dữ liệu mới. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!role) {
      setLoadedFor(null);
      return;
    }
    if (detail.data?.id !== role.id || loadedFor === role.id) return;
    setSelected(new Set(original));
    setLoadedFor(role.id);
    setKeyword("");
    setOnlyAssigned(false);
  }, [role, detail.data?.id, loadedFor, original]);

  const changedIds = useMemo(() => {
    const changed = new Set<string>();
    for (const p of permissions) if (original.has(p.id) !== selected.has(p.id)) changed.add(p.id);
    return changed;
  }, [permissions, original, selected]);
  const dirty = changedIds.size > 0;

  const groups = useMemo<Group[]>(() => {
    const byModule = new Map<string, Group>();
    for (const p of permissions) {
      const group = byModule.get(p.moduleCode) ?? { code: p.moduleCode, name: p.moduleName, permissions: [] };
      group.permissions.push(p);
      byModule.set(p.moduleCode, group);
    }
    return [...byModule.values()]
      .sort((a, b) => moduleRank(a.code) - moduleRank(b.code) || a.name.localeCompare(b.name, "vi"))
      .map((group) => ({
        ...group,
        permissions: group.permissions.sort((a, b) => permissionRank(a.code) - permissionRank(b.code) || a.code.localeCompare(b.code)),
      }));
  }, [permissions]);

  const text = keyword.trim().toLocaleLowerCase("vi");
  const visibleGroups = useMemo(
    () =>
      groups
        .map((group) => ({
          ...group,
          visible: group.permissions.filter(
            (p) =>
              (!onlyAssigned || selected.has(p.id)) &&
              (!text || `${p.name} ${p.code} ${group.name}`.toLocaleLowerCase("vi").includes(text)),
          ),
        }))
        .filter((group) => group.visible.length),
    [groups, onlyAssigned, selected, text],
  );

  const selectedCodes = useMemo(() => permissions.filter((p) => selected.has(p.id)).map((p) => p.code), [permissions, selected]);
  const unlocked = workspacesUnlocked(selectedCodes);
  const isAdminRole = selectedCodes.includes(ADMIN_PERMISSION);

  const toggle = (ids: string[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const copyFrom = async (sourceId: string) => {
    setCopying(true);
    try {
      const source = await queryClient.fetchQuery({
        queryKey: ["rbac", "roles", "detail", sourceId],
        queryFn: () => rbacRolesApi.getRoleDetail(sourceId),
      });
      setSelected(new Set(source.permissions.filter((p) => p.assigned).map((p) => p.id)));
      notify.success(`Đã chép quyền của "${source.name}". Kiểm tra lại rồi bấm Lưu.`);
    } finally {
      setCopying(false);
    }
  };

  const save = async () => {
    await mutation.mutateAsync([...selected]);
    notify.success(`Đã lưu quyền cho vai trò "${role?.name}"`);
  };

  const close = () => {
    if (!dirty || mutation.isPending) return onClose();
    Modal.confirm({
      title: "Đóng mà không lưu?",
      content: `Có ${changedIds.size} quyền vừa thay đổi chưa được lưu.`,
      okText: "Bỏ thay đổi",
      okButtonProps: { danger: true, size: "small" },
      cancelText: "Ở lại",
      cancelButtonProps: { size: "small" },
      onOk: onClose,
    });
  };

  return (
    <Drawer
      open={Boolean(role)}
      onClose={close}
      width={960}
      destroyOnHidden
      className="roles-drawer"
      title={
        <Space size={8}>
          <span>Phân quyền</span>
          <span className="roles-drawer-role">{role?.name}</span>
          <Tag className="roles-code-tag">{role?.code}</Tag>
        </Space>
      }
      extra={
        <Space size={6}>
          {dirty ? <span className="roles-dirty">{changedIds.size} thay đổi chưa lưu</span> : null}
          <Button size="small" icon={<UndoOutlined />} disabled={!dirty || mutation.isPending} onClick={() => setSelected(new Set(original))}>
            Hoàn tác
          </Button>
          <Button size="small" type="primary" disabled={!dirty} loading={mutation.isPending} onClick={save}>
            Lưu quyền
          </Button>
        </Space>
      }
    >
      <div className="roles-toolbar">
        <Input
          size="small"
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Tìm quyền theo tên hoặc mã"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          style={{ width: 260 }}
        />
        <Segmented
          size="small"
          value={onlyAssigned ? "on" : "all"}
          onChange={(value) => setOnlyAssigned(value === "on")}
          options={[
            { label: "Tất cả quyền", value: "all" },
            { label: "Đang bật", value: "on" },
          ]}
        />
        <Select
          size="small"
          placeholder="Sao chép quyền từ vai trò…"
          style={{ width: 220 }}
          value={null}
          loading={copying}
          showSearch
          optionFilterProp="label"
          options={roles
            .filter((item) => item.id !== role?.id && item.permissionCount > 0)
            .map((item) => ({ value: item.id, label: `${item.name} (${item.permissionCount} quyền)` }))}
          onChange={(value) => value && copyFrom(value)}
        />
        <span className="roles-toolbar-count">
          Đã chọn <b>{selected.size}</b>/{permissions.length}
        </span>
      </div>

      <div className="roles-unlocked">
        <span className="roles-unlocked-label">Mở phân hệ:</span>
        {unlocked.all ? (
          <Tag color="gold">Toàn quyền hệ thống</Tag>
        ) : unlocked.names.length ? (
          unlocked.names.map((name) => <Tag key={name}>{name}</Tag>)
        ) : (
          <span className="roles-warn">chưa vào được phân hệ nào — bật ít nhất quyền "Xem" của một phân hệ</span>
        )}
      </div>

      {isAdminRole ? (
        <Alert
          type="warning"
          showIcon
          className="roles-alert"
          message="Vai trò có Toàn quyền quản trị hệ thống: người mang vai trò này làm được mọi việc, các quyền khác chỉ để tham khảo."
        />
      ) : null}

      <Spin spinning={detail.isLoading}>
        {visibleGroups.length ? (
          <div className="roles-groups">
            {visibleGroups.map((group) => {
              const ids = group.permissions.map((p) => p.id);
              const on = ids.filter((id) => selected.has(id)).length;
              return (
                <section key={group.code} className="roles-group">
                  <header className="roles-group-header">
                    <Checkbox
                      checked={on === ids.length}
                      indeterminate={on > 0 && on < ids.length}
                      onChange={(event) => toggle(ids, event.target.checked)}
                    >
                      <span className="roles-group-name">{group.name}</span>
                    </Checkbox>
                    <span className={on ? "roles-group-count is-on" : "roles-group-count"}>
                      {on}/{ids.length}
                    </span>
                  </header>
                  <div className="roles-group-body">
                    {sectionize(group.code, group.visible).map((section) => (
                      <Fragment key={section.label || "all"}>
                        {section.label ? <div className="roles-section-label">{section.label}</div> : null}
                        {section.permissions.map((p) => (
                          <label key={p.id} className={changedIds.has(p.id) ? "roles-perm is-changed" : "roles-perm"}>
                            <Checkbox checked={selected.has(p.id)} onChange={(event) => toggle([p.id], event.target.checked)} />
                            <span className="roles-perm-text">
                              <Tooltip title={p.name} mouseEnterDelay={0.6}>
                                <span className="roles-perm-name">{p.name}</span>
                              </Tooltip>
                              <span className="roles-perm-code">{p.code}</span>
                            </span>
                          </label>
                        ))}
                      </Fragment>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={onlyAssigned ? "Vai trò chưa có quyền nào" : "Không có quyền nào khớp"} />
        )}
      </Spin>
    </Drawer>
  );
}
