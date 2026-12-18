// features/customers/page/CustomerPage.tsx
import React, { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { Alert, Button, Drawer, Pagination, Space, Tooltip } from "antd";
import { EditOutlined, LeftOutlined, RightOutlined } from "@ant-design/icons";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import { extractApiError } from "../../../shared/lib/httpError";
import "../customer-layout.css";
import { CustomerImportOverlay } from "../ui/CustomerImportOverlay";
import { useCan } from "../../../shared/authz/useCan";
import { useSearchParams } from "react-router-dom";
import { CustomerFilters } from "../ui/CustomerFilters";
import { CustomerTable } from "../ui/CustomerTable";
import { CustomerUpsertOverlay } from "../ui/CustomerUpsertOverlay";
import { CustomerPrintMenu } from "../../sales-print-templates/ui/CustomerPrintMenu";
import { PERMS } from "../../../shared/authz/perms";
import {
  useCustomerList,
  useCustomerOverview,
  useDeleteCustomer,
} from "../hooks";
import type { CustomerListQuery, PartyType } from "../types";
import { notify } from "../../../shared/lib/notification";
import { confirmDialog } from "../../../shared/lib/confirm";
import CustomerOverviewSidebar from "../ui/CustomerOverviewSidebar";
import CustomerAddressHistoryModal from "../ui/CustomerAddressHistoryModal";
import { OwnerHistoryModal, type OwnerRole } from "../ui/OwnerHistory";
import CustomerPurchaseDefaultsModal from "../ui/CustomerPurchaseDefaultsModal";
import CustomerBulkEditModal from "../ui/CustomerBulkEditModal";

const EMPTY_ARRAY: any[] = [];

export const CustomerPage: React.FC<{
  partyTypeDefault?: PartyType;
}> = ({ partyTypeDefault }) => {
  const { can } = useCan();
  const [importOpen, setImportOpen] = useState(false);
  const isMobile = useIsMobile();
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try { return window.localStorage.getItem("tpoil:customers:sidebar-open") !== "false"; } catch { return true; }
  });
  useEffect(() => {
    try { window.localStorage.setItem("tpoil:customers:sidebar-open", String(sidebarOpen)); } catch { /* Storage must not block the screen. */ }
  }, [sidebarOpen]);

  const [searchParams, setSearchParams] = useSearchParams();
  const selectedCustomerId = searchParams.get("customerId");

  const listRole: CustomerListQuery["role"] =
    partyTypeDefault === "SUPPLIER" ? "SUPPLIER" : "CUSTOMER";

  const [addrModal, setAddrModal] = useState<{
    open: boolean;
    customerId: string | null;
    customerName?: string;
  }>({ open: false, customerId: null, customerName: undefined });
  /** Popup lịch sử người phụ trách mở từ menu thao tác của dòng. */
  const [ownerHistory, setOwnerHistory] = useState<{ customerId: string; code: string; role: OwnerRole } | null>(null);
  /** Đối tác đã tick để sửa nhiều (giữ qua các trang); chỉ máy tính và người có quyền sửa. */
  const [checked, setChecked] = useState<{ id: string; code: string }[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const canBulkEdit = !isMobile && can("customers.update");

  const [filters, setFilters] = useState<CustomerListQuery>({
    keyword: "",
    status: undefined,
    page: 1,
    pageSize: 20,
    role: listRole,
    salesOwnerEmpId: undefined,
    accountingOwnerEmpId: undefined,
    documentOwnerEmpId: undefined,
    managerOwnerEmpId: undefined,
  });

  const [upsertState, setUpsertState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    id: string | null;
  }>({
    open: false,
    mode: "create",
    id: null,
  });

  const [selectedCustomer, setSelectedCustomer] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const listQuery = useCustomerList(filters);
  const { data: listData, isLoading: listLoading } = listQuery;

  const deleteMutation = useDeleteCustomer();

  // Khách đang chọn có thể không nằm ở trang danh sách hiện tại nên lấy theo id, không tìm trong bảng.
  const showPrint = listRole === "CUSTOMER" && !isMobile && can(PERMS.SALES_VIEW);
  const selectedOverview = useCustomerOverview(showPrint ? selectedCustomerId ?? undefined : undefined);
  const printCustomer = selectedCustomerId && selectedOverview.data?.customer.id === selectedCustomerId ? selectedOverview.data.customer : null;

  const previousRole = useRef(listRole);
  useEffect(() => {
    if (previousRole.current === listRole) return;
    previousRole.current = listRole;
    setChecked([]);
    setFilters((prev) => ({
      ...prev,
      role: listRole,
      page: 1,
    }));

    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("customerId");
      return next;
    });
  }, [listRole, setSearchParams]);

  useEffect(() => {
    if (
      !listLoading &&
      listData?.items?.length &&
      !selectedCustomerId &&
      !isMobile
    ) {
      const firstId = listData.items[0].id;
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set("customerId", firstId);
        return next;
      });
    }
  }, [listData, listLoading, selectedCustomerId, isMobile, setSearchParams]);

  const handlePageChange = useCallback((page: number, pageSize: number) => {
    setFilters((prev) => ({ ...prev, page, pageSize }));
  }, []);

  const handleFilterChange = useCallback((next: Partial<CustomerListQuery>) => {
    const {
      role: _ignoreRole,
      partyType: _ignorePartyType,
      ...safe
    } = (next as any) ?? {};

    setFilters((prev) => ({
      ...prev,
      ...safe,
      role: prev.role,
      page: 1,
    }));
  }, []);

  const handleSelectCustomer = useCallback(
    (id: string) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set("customerId", id);
        else next.delete("customerId");
        return next;
      });
    },
    [setSearchParams],
  );

  const openCreate = useCallback(() => {
    setUpsertState({ open: true, mode: "create", id: null });
  }, []);

  const openEdit = useCallback((id: string) => {
    setUpsertState({ open: true, mode: "edit", id: id });
  }, []);

  const closeUpsert = useCallback(() => {
    setUpsertState((prev) => ({ ...prev, open: false }));
  }, []);

  const handleUpsertSuccess = useCallback(() => {
    notify.success(
      upsertState.mode === "create"
        ? partyTypeDefault === "SUPPLIER"
          ? "Tạo nhà cung cấp thành công"
          : "Tạo khách hàng thành công"
        : partyTypeDefault === "SUPPLIER"
        ? "Cập nhật nhà cung cấp thành công"
        : "Cập nhật khách hàng thành công",
    );
    closeUpsert();
  }, [upsertState.mode, closeUpsert, partyTypeDefault]);

  const handleDelete = useCallback(
    (id: string) => {
      const title =
        partyTypeDefault === "SUPPLIER" ? "Xóa nhà cung cấp" : "Xóa khách hàng";
      const content =
        partyTypeDefault === "SUPPLIER"
          ? "Bạn có chắc chắn muốn xóa nhà cung cấp này?"
          : "Bạn có chắc chắn muốn xóa khách hàng này?";

      confirmDialog.delete(title, content, () => {
        deleteMutation.mutate(id, {
          onSuccess: () => {
            notify.success(
              partyTypeDefault === "SUPPLIER"
                ? "Xóa nhà cung cấp thành công"
                : "Xóa khách hàng thành công",
            );
            if (selectedCustomerId === id) {
              handleSelectCustomer("");
            }
          },
        });
      });
    },
    [
      deleteMutation,
      selectedCustomerId,
      handleSelectCustomer,
      partyTypeDefault,
    ],
  );

  const handleSelectPurchaseDefaults = useCallback(
    (customerId: string, customerName: string) => {
      setSelectedCustomer({
        id: customerId,
        name: customerName,
      });
    },
    [],
  );

  const filterProps = useMemo(
    () => ({
      code: filters.code,
      name: filters.name,
      taxCode: filters.taxCode,
      billingAddress: filters.billingAddress,
      keyword: filters.keyword,
      status: filters.status,
      salesOwnerEmpId: filters.salesOwnerEmpId,
      accountingOwnerEmpId: filters.accountingOwnerEmpId,
      documentOwnerEmpId: filters.documentOwnerEmpId,
      managerOwnerEmpId: filters.managerOwnerEmpId,
    }),
    [
      filters.code,
      filters.name,
      filters.taxCode,
      filters.billingAddress,
      filters.keyword,
      filters.status,
      filters.salesOwnerEmpId,
      filters.accountingOwnerEmpId,
      filters.documentOwnerEmpId,
      filters.managerOwnerEmpId,
    ],
  );

  const tableProps = {
    data: listData?.items ?? EMPTY_ARRAY,
    loading: listLoading,
    error: listQuery.isError,
    partyKind: listRole,
    filters,
    onFilterChange: handleFilterChange,
    total: listData?.total ?? 0,
    page: filters.page ?? 1,
    pageSize: filters.pageSize ?? 20,
    selectedCustomerId: selectedCustomerId ?? undefined,
    onPageChange: handlePageChange,
    onSelect: handleSelectCustomer,
    onView: (id: string) => { handleSelectCustomer(id); setSidebarOpen(true); },
    onEdit: can("customers.update") ? openEdit : undefined,
    onDelete: can("customers.delete") ? handleDelete : undefined,
    onOpenAddressHistory: (id: string, name: string) => {
      setAddrModal({ open: true, customerId: id, customerName: name });
    },
    onOpenOwnerHistory: (id: string, code: string) => setOwnerHistory({ customerId: id, code, role: "SALES" }),
    onSelectPurchaseDefaults: handleSelectPurchaseDefaults,
    checkedIds: canBulkEdit ? checked.map((item) => item.id) : undefined,
    onCheckedChange: canBulkEdit ? (rows: { id: string; code: string }[]) => setChecked(rows.map(({ id, code }) => ({ id, code }))) : undefined,
  };
  const bulkAction = canBulkEdit && checked.length > 0 ? <Space size={4}>
    <Button size="small" type="primary" icon={<EditOutlined />} onClick={() => setBulkOpen(true)}>Sửa nhiều ({checked.length})</Button>
    <Button size="small" type="link" onClick={() => setChecked([])}>Bỏ chọn</Button>
  </Space> : undefined;

  const pageTitle =
    partyTypeDefault === "SUPPLIER" ? "Nhà cung cấp" : "Khách hàng";

  const hasFilters = Object.values(filterProps).some(Boolean);
  const pagination = listData && listData.total > 0 ? <div className="customer-mobile-footer-pagination"><Pagination size="small" simple current={filters.page ?? 1} pageSize={filters.pageSize ?? 20} total={listData.total} onChange={handlePageChange} /></div> : undefined;
  const partyKind = listRole;
  return <>
    <div className="customer-page">
      <main className="customer-page-main" aria-label={pageTitle}>
        <CustomerFilters value={filterProps} onChange={handleFilterChange}
          onCreate={can("customers.create") ? openCreate : undefined}
          onImport={can("customers.create") ? () => setImportOpen(true) : undefined}
          loading={listQuery.isFetching} sidebarOpen={sidebarOpen} onToggleSidebar={listRole === "SUPPLIER" ? () => setSidebarOpen(value => !value) : undefined}
          bulkAction={bulkAction}
          printMenu={showPrint ? <CustomerPrintMenu key={selectedCustomerId ?? "empty"} customer={printCustomer ? { id: printCustomer.id, code: printCustomer.code, name: printCustomer.name } : null} /> : undefined}
          summary={mobileListSummary(listQuery, listData?.total ?? 0, hasFilters)} pagination={pagination} />
        {listQuery.isError && <Alert className="customer-page-alert" showIcon type="error" message="Chưa tải được danh sách đối tác" description={extractApiError(listQuery.error).message} action={<Button size="small" onClick={() => void listQuery.refetch()}>Thử lại</Button>} />}
        <div className="customer-page-table"><CustomerTable {...tableProps} /></div>
      </main>
      {!isMobile && (sidebarOpen ? <aside className="customer-sidebar" id="customer-overview-sidebar" aria-label={`Thông tin ${pageTitle.toLowerCase()}`}>
        <div className="customer-sidebar-header"><Tooltip title="Thu gọn bảng thông tin"><Button size="small" type="text" icon={<RightOutlined />} aria-label="Thu gọn bảng thông tin" aria-controls="customer-overview-sidebar" aria-expanded onClick={() => setSidebarOpen(false)} /></Tooltip></div>
        <CustomerOverviewSidebar key={selectedCustomerId ?? "empty"} customerId={selectedCustomerId} partyKind={partyKind} />
      </aside> : <aside className="customer-sidebar-rail" id="customer-overview-sidebar"><Tooltip title="Mở bảng thông tin" placement="left"><button type="button" aria-label="Mở bảng thông tin" aria-controls="customer-overview-sidebar" aria-expanded={false} onClick={() => setSidebarOpen(true)}><LeftOutlined /><span>Thông tin</span></button></Tooltip></aside>)}
    </div>
    {isMobile && <Drawer className="customer-detail-drawer" placement="right" open={Boolean(selectedCustomerId)} width="100%" onClose={() => handleSelectCustomer("")} title={`Thông tin ${pageTitle.toLowerCase()}`}>
      <CustomerOverviewSidebar key={selectedCustomerId ?? "empty"} customerId={selectedCustomerId} partyKind={partyKind} />
    </Drawer>}
    {importOpen && <CustomerImportOverlay kind={partyKind} onClose={() => setImportOpen(false)} />}
    {upsertState.open && <CustomerUpsertOverlay mode={upsertState.mode} open customerId={upsertState.mode === "edit" ? upsertState.id ?? undefined : undefined} onClose={closeUpsert} onSuccess={handleUpsertSuccess} partyTypeDefault={partyTypeDefault} />}
    <CustomerAddressHistoryModal open={addrModal.open} onClose={() => setAddrModal({ open: false, customerId: null, customerName: undefined })} customerId={addrModal.customerId ?? ""} customerName={addrModal.customerName} />
    {ownerHistory && (
      <OwnerHistoryModal
        customerId={ownerHistory.customerId}
        customerLabel={ownerHistory.code}
        role={ownerHistory.role}
        onRoleChange={(role) => setOwnerHistory({ ...ownerHistory, role })}
        onClose={() => setOwnerHistory(null)}
      />
    )}
    {bulkOpen && <CustomerBulkEditModal open selected={checked} partyKind={partyKind} onClose={() => setBulkOpen(false)} onDone={() => { setBulkOpen(false); setChecked([]); }} />}
    <CustomerPurchaseDefaultsModal open={Boolean(selectedCustomer)} customerId={selectedCustomer?.id} customerName={selectedCustomer?.name} onClose={() => setSelectedCustomer(null)} />
  </>;
};
