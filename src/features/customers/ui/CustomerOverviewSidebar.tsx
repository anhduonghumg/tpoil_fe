import { Alert, Button, Empty, Skeleton, Tag, Tooltip, Typography } from "antd";
import { BankOutlined, ContactsOutlined, EditOutlined, FileTextOutlined, HomeOutlined, PlusOutlined, PrinterOutlined, SettingOutlined, TeamOutlined, WalletOutlined } from "@ant-design/icons";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useIsMobile } from "../../../shared/ui/mobile";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { useSalesPrintMeta } from "../../sales-print-templates/api";
import { CustomerPrintModal } from "../../sales-print-templates/ui/CustomerPrintModal";
import { SALES_PRINT_KIND_ORDER, type SalesPrintKind } from "../../sales-print-templates/types";
import "../../sales-print-templates/sales-print-templates.css";
import { SupplierLocationsApi } from "../../supplierLocations/api";
import PartyWarehousesModal, { partyWarehousesKey } from "./PartyWarehousesModal";
import type { CustomerOverview } from "../types";
import { useCustomerOverview, usePartyBankAccounts } from "../hooks";
import CustomerContractsModal from "./CustomerContractsModal";
import AssignContractsModal from "./AssignContractModal";
import PartyBankAccountsModal from "./PartyBankAccountsModal";
import { extractApiError } from "../../../shared/lib/httpError";
import "../customer-layout.css";

const { Text } = Typography;
type OverviewCustomer = CustomerOverview["customer"] & {
  merchantLabel?: string | null;
  owners?: { sales?: { fullName?: string } | null; accounting?: { fullName?: string } | null; legal?: { fullName?: string } | null; manager?: { fullName?: string } | null };
  credit?: { creditLimit?: number | string | null };
};

export default function CustomerOverviewSidebar({ customerId, partyKind = "CUSTOMER" }: {
  customerId?: string | null;
  partyKind?: "CUSTOMER" | "SUPPLIER";
}) {
  const [contractsOpen, setContractsOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const overviewQuery = useCustomerOverview(customerId || undefined);
  const bankAccounts = usePartyBankAccounts(customerId || undefined);
  const [warehousesOpen, setWarehousesOpen] = useState(false);
  const [printKind, setPrintKind] = useState<SalesPrintKind | null>(null);
  const { can } = useCan();
  // Máy tính in từ nút "In" trên thanh công cụ; điện thoại không có nút đó nên giữ mục in ở đây.
  const mobile = useIsMobile();
  const canPrint = mobile && partyKind === "CUSTOMER" && can(PERMS.SALES_VIEW);
  const printMeta = useSalesPrintMeta(canPrint);
  const navigate = useNavigate();
  const warehouses = useQuery({
    queryKey: partyWarehousesKey(customerId || undefined),
    queryFn: () => SupplierLocationsApi.partyWarehouses(customerId!),
    enabled: Boolean(customerId),
  });
  const warehouseList = warehouses.data ?? [];
  const noun = partyKind === "SUPPLIER" ? "nhà cung cấp" : "khách hàng";

  if (!customerId) return <div className="customer-sidebar-state"><Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`Chọn ${noun} để xem thông tin`} /></div>;
  if (overviewQuery.isLoading) return <div className="customer-sidebar-content"><Skeleton active avatar paragraph={{ rows: 8 }} /></div>;
  if (!overviewQuery.data) return <div className="customer-sidebar-state"><Alert type="error" showIcon message="Không tải được thông tin" description={overviewQuery.error ? extractApiError(overviewQuery.error).message : "Vui lòng thử lại."} action={<Button size="small" onClick={() => void overviewQuery.refetch()}>Thử lại</Button>} /></div>;

  const overview = overviewQuery.data;
  const customer = overview.customer as OverviewCustomer;
  const groups = overview.contracts;
  const totalContracts = Object.values(groups ?? {}).reduce((total, items) => total + (Array.isArray(items) ? items.length : 0), 0);
  const activeContracts = groups?.active?.length ?? 0;
  const activeAccounts = (bankAccounts.list.data ?? []).filter(account => account.isActive !== false);
  const defaultAccount = activeAccounts.find(account => account.isDefault) ?? activeAccounts[0];
  const creditLimit = customer.credit?.creditLimit ?? customer.creditLimit;
  const creditValue = creditLimit != null && Number.isFinite(Number(creditLimit)) ? `${Number(creditLimit).toLocaleString("vi-VN")} ₫` : "Chưa thiết lập";
  const status = customer.status === "Active" ? { label: "Đang hoạt động", color: "green" } : customer.status === "Blacklisted" ? { label: "Danh sách đen", color: "red" } : { label: "Ngừng hoạt động", color: "default" };

  return <>
    <div className="customer-sidebar-content">
      {overviewQuery.isError && <Alert type="warning" showIcon message="Chưa làm mới được thông tin; đang hiển thị dữ liệu gần nhất." action={<Button size="small" onClick={() => void overviewQuery.refetch()}>Thử lại</Button>} />}
      <div className="customer-profile">
        <div className="customer-profile-identity">
          <div className="customer-profile-name" title={customer.name}>{customer.name}</div>
          <div className="customer-profile-meta"><Text className="customer-profile-code" copyable={customer.code ? { text: customer.code } : false}>{customer.code || "Chưa có mã"}</Text><Tag color={status.color}>{status.label}</Tag></div>
          {partyKind === "CUSTOMER" && can(PERMS.SALES_PROFITABILITY_VIEW) ? <Button size="small" type="link" style={{ padding: 0 }} onClick={() => navigate(`/sales/customer-360/${customer.id}`)}>Xem khách hàng 360°</Button> : null}
        </div>
      </div>

      <SidebarSection title="Thông tin liên hệ" icon={<ContactsOutlined />}>
        <InfoRow label="Mã số thuế" value={customer.taxCode} copyable />
        <InfoRow label="Điện thoại" value={customer.contactPhone ? <a href={`tel:${customer.contactPhone}`}>{customer.contactPhone}</a> : null} />
        <InfoRow label="Email" value={customer.contactEmail ? <a href={`mailto:${customer.contactEmail.split(/[;,\s]+/).filter(Boolean).join(",")}`}>{customer.contactEmail}</a> : null} />
        <InfoRow label="Địa chỉ xuất HĐ" value={customer.billingAddress} stacked />
        {customer.shippingAddress && <InfoRow label="Địa chỉ giao hàng" value={customer.shippingAddress} stacked />}
      </SidebarSection>

      <SidebarSection title="Thông tin giao dịch" icon={<WalletOutlined />}>
        <InfoRow label="Loại thương nhân" value={customer.merchantRole ? <Tooltip title={customer.merchantLabel}><Tag color="cyan">{customer.merchantRole}</Tag>{customer.merchantLabel && <span className="customer-merchant-label">{customer.merchantLabel}</span>}</Tooltip> : "Chưa phân loại"} stacked />
        <div className="customer-credit-summary"><span>Hạn mức công nợ</span><strong>{creditValue}</strong></div>
        {customer.paymentTermDays != null && <InfoRow label="Kỳ thanh toán" value={`${customer.paymentTermDays} ngày`} />}
      </SidebarSection>

      <SidebarSection title="Người phụ trách" icon={<TeamOutlined />}>
        <InfoRow label="Kinh doanh" value={customer.owners?.sales?.fullName ?? customer.salesOwnerName} />
        <InfoRow label="Kế toán" value={customer.owners?.accounting?.fullName ?? customer.accountingOwnerName} />
        {customer.owners?.legal?.fullName && <InfoRow label="Pháp chế" value={customer.owners.legal.fullName} />}
        {(customer.owners?.manager?.fullName ?? customer.managerOwnerName) && <InfoRow label="Người quản lý" value={customer.owners?.manager?.fullName ?? customer.managerOwnerName} />}
      </SidebarSection>

      <SidebarSection title="Kho vận hành" icon={<HomeOutlined />} action={<Button size="small" type="text" icon={warehouseList.length ? <EditOutlined /> : <PlusOutlined />} aria-label="Chọn kho vận hành" onClick={() => setWarehousesOpen(true)}>{warehouseList.length ? "Sửa" : "Gán"}</Button>}>
        {warehouses.isLoading ? <Skeleton active paragraph={{ rows: 1 }} title={false} /> : warehouses.isError ? <Alert type="warning" showIcon message="Chưa tải được kho" action={<Button size="small" onClick={() => void warehouses.refetch()}>Thử lại</Button>} /> : warehouseList.length ? <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {warehouseList.map(item => <Tooltip key={item.id} title={[item.name, item.area?.name, item.isActive ? null : "Ngừng hoạt động"].filter(Boolean).join(" — ")}><Tag style={{ marginInlineEnd: 0 }} color={item.isActive ? "blue" : undefined}>{item.code}</Tag></Tooltip>)}
        </div> : <div className="customer-sidebar-summary"><Text type="secondary">Chưa gán kho</Text><Button size="small" type="link" onClick={() => setWarehousesOpen(true)}>Gán kho</Button></div>}
      </SidebarSection>

      <SidebarSection title="Hợp đồng" icon={<FileTextOutlined />} action={<Button size="small" type="text" icon={<PlusOutlined />} aria-label="Gán hợp đồng" onClick={() => setAssignOpen(true)}>Gán</Button>}>
        <div className="customer-sidebar-summary"><div><strong>{totalContracts}</strong><span>hợp đồng</span>{activeContracts > 0 && <Tag color="green">{activeContracts} hiệu lực</Tag>}</div>
          {totalContracts > 0 ? <Button size="small" type="link" onClick={() => setContractsOpen(true)}>Xem tất cả</Button> : <Button size="small" type="link" onClick={() => setAssignOpen(true)}>Gán hợp đồng</Button>}
        </div>
      </SidebarSection>

      <SidebarSection title="Tài khoản ngân hàng" icon={<BankOutlined />} action={<Button size="small" type="text" icon={<PlusOutlined />} aria-label="Quản lý tài khoản ngân hàng" onClick={() => setBankOpen(true)} />}>
        {bankAccounts.list.isLoading ? <Skeleton active paragraph={{ rows: 1 }} title={false} /> : bankAccounts.list.isError ? <Alert type="warning" showIcon message="Chưa tải được tài khoản ngân hàng" action={<Button size="small" onClick={() => void bankAccounts.list.refetch()}>Thử lại</Button>} /> : defaultAccount ? <div className="customer-bank-summary">
          <div className="customer-bank-heading"><strong>{defaultAccount.bankName}</strong><Tag color="cyan">Mặc định</Tag></div>
          <Text className="customer-bank-number" copyable={{ text: defaultAccount.accountNo }}>{defaultAccount.accountNo}</Text>
          <div className="customer-bank-owner">{defaultAccount.accountName}</div>
          <Button size="small" type="link" onClick={() => setBankOpen(true)}>{activeAccounts.length > 1 ? `Xem ${activeAccounts.length} tài khoản` : "Quản lý tài khoản"}</Button>
        </div> : <div className="customer-sidebar-summary"><Text type="secondary">Chưa có tài khoản</Text><Button size="small" type="link" onClick={() => setBankOpen(true)}>Thêm mới</Button></div>}
      </SidebarSection>

      {canPrint && <SidebarSection title="Mẫu in" icon={<PrinterOutlined />} action={<Tooltip title="Quản lý mẫu in bán hàng"><Button size="small" type="text" icon={<SettingOutlined />} aria-label="Quản lý mẫu in bán hàng" onClick={() => navigate("/sales/print-templates")} /></Tooltip>}>
        <div className="customer-print-list">
          {SALES_PRINT_KIND_ORDER.filter(kind => kind !== "DEBT_RECONCILIATION" || can(PERMS.SALES_RECEIVABLE_VIEW)).map(kind => <Button key={kind} size="small" type="text" icon={<PrinterOutlined />} onClick={() => setPrintKind(kind)}>{printMeta.data?.kinds.find(item => item.kind === kind)?.label ?? kind}</Button>)}
        </div>
      </SidebarSection>}

      {customer.note && <SidebarSection title="Ghi chú" icon={<FileTextOutlined />}><div className="customer-sidebar-note">{customer.note}</div></SidebarSection>}
    </div>
    {printKind && <CustomerPrintModal open kind={printKind} customer={{ id: customer.id, code: customer.code, name: customer.name }} onClose={() => setPrintKind(null)} />}
    {contractsOpen && <CustomerContractsModal open onClose={() => setContractsOpen(false)} customerId={customer.id} customerName={customer.name} contractsGroups={groups} />}
    {assignOpen && <AssignContractsModal open onClose={() => setAssignOpen(false)} customerId={customer.id} customerName={customer.name} />}
    {warehousesOpen && <PartyWarehousesModal open onClose={() => setWarehousesOpen(false)} partyId={customer.id} partyName={customer.name} current={warehouseList} />}
    {bankOpen &&<PartyBankAccountsModal open onClose={() => setBankOpen(false)} customerId={customer.id} customerName={customer.name} partyKind={partyKind} />}
  </>;
}

function SidebarSection({ title, icon, action, children }: { title: string; icon: ReactNode; action?: ReactNode; children: ReactNode }) {
  return <section className="customer-sidebar-section"><div className="customer-sidebar-section-heading"><h3>{icon}<span>{title}</span></h3>{action}</div><div className="customer-sidebar-section-body">{children}</div></section>;
}

function InfoRow({ label, value, copyable = false, stacked = false }: { label: string; value?: ReactNode; copyable?: boolean; stacked?: boolean }) {
  return <div className={`customer-info-row${stacked ? " customer-info-row-stacked" : ""}`}><span className="customer-info-label">{label}</span><div className="customer-info-value">{value == null || value === "" ? <Text type="secondary">Chưa có</Text> : copyable && typeof value === "string" ? <Text copyable={{ text: value }}>{value}</Text> : value}</div></div>;
}
