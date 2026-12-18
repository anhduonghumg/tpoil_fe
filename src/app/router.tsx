import { createBrowserRouter, Navigate, useParams } from "react-router-dom";
import AppLayout from "../shared/components/Layout/AppLayout";
import { PrivateShell } from "./PrivateShell";
import RequireAnonymous from "./RequireAnonymous";
import { RouteGuard } from "../shared/authz/RouteGuard";
import { PERMS } from "../shared/authz/perms";
import type { Need } from "../shared/authz/authz";
import { lazyPage } from "./lazyPage";
import { registerAppRoutes } from "./routeTable";

// Mỗi màn một file riêng, chỉ tải khi mở. Màn mới cũng khai báo bằng lazyPage, không import thẳng.
const InputInvoicesPage = lazyPage(() => import("../features/input-invoices/InputInvoicesPage"));
const SupplierPayablesPage = lazyPage(() => import("../features/supplier-payables/SupplierPayablesPage"));
const DailyStockReconciliationPage = lazyPage(() => import("../features/operations/DailyStockReconciliationPage"));
const MisaReconciliationPage = lazyPage(() => import("../features/operations/MisaReconciliationPage"));
const Login = lazyPage(() => import("../features/auth/pages/Login"));
const ProfilePage = lazyPage(() => import("../features/auth/pages/ProfilePage"));
const Dashboard = lazyPage(() => import("../features/dashboard/pages/Dashboard"));
const MyTasksPage = lazyPage(() => import("../features/workflow/page/MyTasksPage"));
const UsersList = lazyPage(() => import("../features/employees/page/UsersList"));
const DepartmentsPage = lazyPage(() => import("../features/departments/page/DepartmentsPage"));
const ContractsPage = lazyPage(() => import("../features/contracts/page/ContractsPage"));
const ContractTypesPage = lazyPage(() => import("../features/contract-types/page/ContractTypesPage"));
const CustomerPage = lazyPage(() => import("../features/customers/page/CustomersPage").then((m) => ({ default: m.CustomerPage })));
const ContractsExpiryReportPage = lazyPage(() => import("../features/contracts/ui/ContractsExpiryReportPage").then((m) => ({ default: m.ContractsExpiryReportPage })));
const ContractsModuleLayout = lazyPage(() => import("../features/contracts/ui/ContractsModuleLayout").then((m) => ({ default: m.ContractsModuleLayout })));
const ArchivePage = lazyPage(() => import("../features/archive/ArchivePage"));
const BackupPage = lazyPage(() => import("../features/backups/BackupPage"));
const CronJobsPage = lazyPage(() => import("../features/cron/page/CronJobsPage"));
const AuditLogPage = lazyPage(() => import("../features/audit/page/AuditLogPage"));
const RolesPage = lazyPage(() => import("../features/rbac/roles/page/RolesPage"));
const UsersPage = lazyPage(() => import("../features/users/page/UsersPage"));
const MerchantTypesPage = lazyPage(() => import("../features/merchant-types/MerchantTypesPage"));
const CustomerGroupsPage = lazyPage(() => import("../features/customer-groups/page/CustomerGroupsPage").then((m) => ({ default: m.CustomerGroupsPage })));
const PurchaseOrdersPage = lazyPage(() => import("../features/purchases/page/PurchaseOrdersPage"));
const RetailPurchaseCreatePage = lazyPage(() => import("../features/purchases/page/RetailPurchaseCreatePage"));
const RetailPurchaseDetailPage = lazyPage(() => import("../features/purchases/page/RetailPurchaseDetailPage"));
const ProductsPage = lazyPage(() => import("../features/products/page/ProductsPage").then((m) => ({ default: m.ProductsPage })));
const SupplierLocationsPage = lazyPage(() => import("../features/supplierLocations/page/SupplierLocationsPage").then((m) => ({ default: m.SupplierLocationsPage })));
const WarehouseRentalContractsPage = lazyPage(() => import("../features/supplierLocations/page/WarehouseRentalContractsPage").then((m) => ({ default: m.WarehouseRentalContractsPage })));
const PurchaseInvoiceUpsertPage = lazyPage(() => import("../features/purchases/page/PurchaseInvoiceUpsertPage"));
const PurchaseInvoiceDetailPage = lazyPage(() => import("../features/purchases/page/PurchaseInvoiceDetailPage"));
const CommercialLotPurchasesPage = lazyPage(() => import("../features/commercial-lots/page/CommercialLotPurchasesPage"));
const CommercialLotPurchaseCreatePage = lazyPage(() => import("../features/commercial-lots/page/CommercialLotPurchaseCreatePage"));
const CommercialLotPurchaseDetailPage = lazyPage(() => import("../features/commercial-lots/page/CommercialLotPurchaseDetailPage"));
const SalesOrdersPage = lazyPage(() => import("../features/sales/page/SalesOrdersPage"));
const SalesOrderDetailPage = lazyPage(() => import("../features/sales/page/SalesOrderDetailPage"));
const SalesApprovalsPage = lazyPage(() => import("../features/sales/page/SalesApprovalsPage"));
const SalesWithdrawalsPage = lazyPage(() => import("../features/sales/page/SalesWithdrawalsPage"));
const CustomerStockPage = lazyPage(() => import("../features/sales/page/CustomerStockPage"));
const ConsignmentStatementsPage = lazyPage(() => import("../features/sales/page/ConsignmentStatementsPage"));
const DocumentCheckPage = lazyPage(() => import("../features/sales/page/DocumentCheckPage"));
const SalesSigningPage = lazyPage(() => import("../features/signing/SalesSigningPage"));
const SignFilePage = lazyPage(() => import("../features/signing/SignFilePage"));
const SalesInvoiceRegisterPage = lazyPage(() => import("../features/sales/page/SalesInvoiceRegisterPage"));
const SalesQuotasPage = lazyPage(() => import("../features/sales/page/SalesQuotasPage"));
const SalesDeliveriesPage = lazyPage(() => import("../features/sales/page/SalesDeliveriesPage"));
const InvoiceChangeReviewPage = lazyPage(() => import("../features/sales/page/InvoiceChangeReviewPage"));
const SalesInvoicesPage = lazyPage(() => import("../features/sales/page/SalesInvoicesPage"));
const OutputInvoicesPage = lazyPage(() => import("../features/sales/page/OutputInvoicesPage"));
const InvoiceSettingsPage = lazyPage(() => import("../features/sales/page/InvoiceSettingsPage"));
const ReceivablesPage = lazyPage(() => import("../features/sales/page/ReceivablesPage"));
const ReceivableInterestPage = lazyPage(() => import("../features/sales/page/ReceivableInterestPage"));
const Customer360Page = lazyPage(() => import("../features/sales/customer-360/Customer360Page"));
const SalesPaymentPlansPage = lazyPage(() => import("../features/sales/page/SalesPaymentPlansPage"));
const SalesReceiptsPage = lazyPage(() => import("../features/sales/page/SalesReceiptsPage"));
const PurchaseSourceProfitPage = lazyPage(() => import("../features/sales/page/PurchaseSourceProfitPage"));
const SalesManagementReportPage = lazyPage(() => import("../features/sales/page/SalesManagementReportPage"));
const SalesAliasesPage = lazyPage(() => import("../features/sales/page/SalesAliasesPage"));
const CreditConfigPage = lazyPage(() => import("../features/sales/page/CreditConfigPage"));
const BankingPaymentsPage = lazyPage(() => import("../features/banking/page/BankingPaymentsPage"));
const BankingApprovalsPage = lazyPage(() => import("../features/banking/page/BankingApprovalsPage"));
const BankingReconcilePage = lazyPage(() => import("../features/banking/page/BankingReconcilePage"));
const BankingReportsPage = lazyPage(() => import("../features/banking/page/BankingReportsPage"));
const BankAccountsPage = lazyPage(() => import("../features/bank-accounts/page/BankAccountsPage"));
const BankImportTemplatesPage = lazyPage(() => import("../features/bank-import-templates/ui/page/BankImportTemplatesPage"));
const BankPurposesPage = lazyPage(() => import("../features/bank-purposes/page/BankPurposesPage"));
const PlattsPricesPage = lazyPage(() => import("../features/platts-prices/page/PlattsPricesPage"));
const VcbRatesPage = lazyPage(() => import("../features/vcb-rates/page/VcbRatesPage"));
const EnvironmentTaxesPage = lazyPage(() => import("../features/environment-taxes/page/EnvironmentTaxesPage"));
const TaxRatesPage = lazyPage(() => import("../features/tax-rates/page/TaxRatesPage"));
const TermPurchaseOrderCreatePage = lazyPage(() => import("../features/purchase-term/ui/PurchaseTermCreatePage"));
const TermPurchaseOrdersPage = lazyPage(() => import("../features/purchase-term/page/PurchaseTermPage"));
const PurchaseOrderTemplatesPage = lazyPage(() => import("../features/purchase-order-templates/page/PurchaseOrderTemplatesPage"));
const SalesPrintTemplatesPage = lazyPage(() => import("../features/sales-print-templates/page/SalesPrintTemplatesPage"));
const GoodsOriginsPage = lazyPage(() => import("../features/goods-origins/page/GoodsOriginsPage"));
const TermPurchaseOrderDetailPage = lazyPage(() => import("../features/purchase-term/page/TermPurchaseOrderDetailPage"));
const DriverListPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.DriverListPage })));
const DriverDocumentPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.DriverDocumentPage })));
const ExpectedInventoryPage = lazyPage(() => import("../features/operations/ExpectedInventoryPage").then((m) => ({ default: m.ExpectedInventoryPage })));
const InventoryAccountingPage = lazyPage(() => import("../features/operations/pages").then((m) => ({ default: m.InventoryAccountingPage })));
const InventoryAvailabilityPage = lazyPage(() => import("../features/operations/pages").then((m) => ({ default: m.InventoryAvailabilityPage })));
const InventoryMatrixReportPage = lazyPage(() => import("../features/operations/pages").then((m) => ({ default: m.InventoryMatrixReportPage })));
const ShipOwnerListPage = lazyPage(() => import("../features/operations/ship-master-pages").then((m) => ({ default: m.ShipOwnerListPage })));
const SalesTransportRequestDetailPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.SalesTransportRequestDetailPage })));
const SalesTransportRequestListPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.SalesTransportRequestListPage })));
const TransportVehicleSettingPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.TransportVehicleSettingPage })));
const VehicleFuelLogPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.VehicleFuelLogPage })));
const VehicleMaintenanceExpensePage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.VehicleMaintenanceExpensePage })));
const VehicleMonthlyFixedCostPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.VehicleMonthlyFixedCostPage })));
const VehicleEfficiencyReportPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.VehicleEfficiencyReportPage })));
const VehicleDispatchOrderDetailPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.VehicleDispatchOrderDetailPage })));
const VehicleDispatchOrderFormPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.VehicleDispatchOrderFormPage })));
const VehicleDispatchOrderListPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.VehicleDispatchOrderListPage })));
const VehicleListPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.VehicleListPage })));
const VehicleDocumentPage = lazyPage(() => import("../features/operations/road-vehicle-pages").then((m) => ({ default: m.VehicleDocumentPage })));
const VesselListPage = lazyPage(() => import("../features/operations/ship-master-pages").then((m) => ({ default: m.VesselListPage })));
const VesselDetailPage = lazyPage(() => import("../features/operations/ship-master-pages").then((m) => ({ default: m.VesselDetailPage })));
const VesselDocumentListPage = lazyPage(() => import("../features/operations/ship-master-pages").then((m) => ({ default: m.VesselDocumentListPage })));
const WarehouseReservationPage = lazyPage(() => import("../features/operations/WarehouseReservationPage").then((m) => ({ default: m.WarehouseReservationPage })));
const WarehouseTransferDetailPage = lazyPage(() => import("../features/operations/warehouse-transfer-pages").then((m) => ({ default: m.WarehouseTransferDetailPage })));
const WarehouseTransferFormPage = lazyPage(() => import("../features/operations/warehouse-transfer-pages").then((m) => ({ default: m.WarehouseTransferFormPage })));
const WarehouseTransferListPage = lazyPage(() => import("../features/operations/warehouse-transfer-pages").then((m) => ({ default: m.WarehouseTransferListPage })));
const OperationsDashboardPage = lazyPage(() => import("../features/operations/OperationsDashboardPage"));
const WarehouseDashboardPage = lazyPage(() => import("../features/operations/WarehouseDashboardPage"));
const PriceDiscountPage = lazyPage(() => import("../features/operations/PriceDiscountPage"));
const InventoryReceiptsPage = lazyPage(() => import("../features/inventory-receipts/page/InventoryReceiptsPage"));
const StockCardPage = lazyPage(() => import("../features/inventory-receipts/page/StockCardPage"));
const DailyStockReportPage = lazyPage(() => import("../features/operations/DailyStockReportPage"));
const ShipCharterOrderDetailPage = lazyPage(() => import("../features/operations/ship-charter-order-pages").then((m) => ({ default: m.ShipCharterOrderDetailPage })));
const ShipCharterOrderFormPage = lazyPage(() => import("../features/operations/ship-charter-order-pages").then((m) => ({ default: m.ShipCharterOrderFormPage })));
const ShipCharterOrderListPage = lazyPage(() => import("../features/operations/ship-charter-order-pages").then((m) => ({ default: m.ShipCharterOrderListPage })));
const ShipCharterAppendixDetailPage = lazyPage(() => import("../features/operations/ship-charter-master-pages").then((m) => ({ default: m.ShipCharterAppendixDetailPage })));
const ShipCharterAppendixListPage = lazyPage(() => import("../features/operations/ship-charter-master-pages").then((m) => ({ default: m.ShipCharterAppendixListPage })));
const ShipCharterContractDetailPage = lazyPage(() => import("../features/operations/ship-charter-master-pages").then((m) => ({ default: m.ShipCharterContractDetailPage })));
const ShipCharterContractListPage = lazyPage(() => import("../features/operations/ship-charter-master-pages").then((m) => ({ default: m.ShipCharterContractListPage })));
const ShipCharterDashboardPage = lazyPage(() => import("../features/operations/ship-charter-master-pages").then((m) => ({ default: m.ShipCharterDashboardPage })));
const ShipCharterInsuranceListPage = lazyPage(() => import("../features/operations/ship-charter-master-pages").then((m) => ({ default: m.ShipCharterInsuranceListPage })));
const ShipCharterInspectionListPage = lazyPage(() => import("../features/operations/ship-charter-master-pages").then((m) => ({ default: m.ShipCharterInspectionListPage })));
const ShipFreightRatePage = lazyPage(() => import("../features/operations/ship-charter-master-pages").then((m) => ({ default: m.ShipFreightRatePage })));
const ShippingAgentRegistrationListPage = lazyPage(() => import("../features/operations/ship-charter-master-pages").then((m) => ({ default: m.ShippingAgentRegistrationListPage })));
const OpeningBalancesPage = lazyPage(() => import("../features/opening-balances/OpeningBalancesPage"));
const SigningSettingsPage = lazyPage(() => import("../features/signing/SigningSettingsPage"));
const NotificationsCenterPage = lazyPage(() => import("../features/notifications/page/NotificationsCenterPage"));

function EmployeeDetailRedirect() {
  const { id } = useParams();
  const to = id === "new" ? "/employees?new=1" : `/employees?edit=${encodeURIComponent(id ?? "")}`;
  return <Navigate to={to} replace />;
}

/** Đối soát MISA: người kho, kế toán đối chiếu hoặc kế toán hóa đơn đều xem được (một trong các quyền). */
const MISA_RECONCILIATION_NEED: Need = ({ permissions }) =>
  [PERMS.OPERATIONS_VIEW, PERMS.SALES_RECONCILE, PERMS.SALES_INVOICE_VIEW].some((permission) => permissions.has(permission));

export const router = createBrowserRouter([
  {
    path: "/login",
    element: (
      <RequireAnonymous>
        <Login />
      </RequireAnonymous>
    ),
  },
  {
    path: "/",
    element: <PrivateShell />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <Dashboard /> },
          { path: "dashboard", element: <Dashboard /> },
          { path: "my-tasks", element: <MyTasksPage /> },
          { path: "profile", element: <ProfilePage /> },
          { path: "notifications", element: <NotificationsCenterPage /> },
          {
            path: "purchase-orders",
            children: [
              {
                index: true,
                element: <Navigate to="/commercial-purchases/retail" replace />,
              },
              {
                path: "/purchase-orders/:id",
                element: <RouteGuard need={PERMS.PURCHASES_VIEW}><RetailPurchaseDetailPage /></RouteGuard>,
              },
            ],
            // element: <PurchaseOrdersPage />,
          },
          {
            path: "/sales/orders",
            element: (
              <RouteGuard need={PERMS.SALES_VIEW}>
                <SalesOrdersPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/orders/:id",
            element: (
              <RouteGuard need={PERMS.SALES_VIEW}>
                <SalesOrderDetailPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/approvals",
            element: (
              <RouteGuard need={PERMS.SALES_VIEW}>
                <SalesApprovalsPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/withdrawals",
            element: (
              <RouteGuard need={PERMS.SALES_VIEW}>
                <SalesWithdrawalsPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/deliveries",
            element: (
              // Nhân viên kho có thể chỉ có quyền xác nhận xuất, không có sales.view —
              // backend cũng chỉ đòi một trong hai (PermissionsGuard là ANY-of).
              <RouteGuard
                need={(ctx) =>
                  ctx.permissions.has(PERMS.SALES_VIEW) ||
                  ctx.permissions.has(PERMS.SALES_DELIVERY_CONFIRM)
                }
              >
                <SalesDeliveriesPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/invoices/settings",
            element: (
              <RouteGuard
                need={(ctx) =>
                  ctx.permissions.has(PERMS.SALES_INVOICE_VIEW) ||
                  ctx.permissions.has(PERMS.SALES_INVOICE_ISSUE)
                }
              >
                <InvoiceSettingsPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/invoice-changes/:id",
            element: <InvoiceChangeReviewPage />,
          },
          {
            path: "/sales/invoices",
            element: (
              <RouteGuard
                need={(ctx) =>
                  ctx.permissions.has(PERMS.SALES_INVOICE_VIEW) ||
                  ctx.permissions.has(PERMS.SALES_INVOICE_ISSUE)
                }
              >
                <SalesInvoicesPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/output-invoices",
            element: (
              <RouteGuard
                need={(ctx) =>
                  ctx.permissions.has(PERMS.SALES_INVOICE_VIEW) ||
                  ctx.permissions.has(PERMS.SALES_INVOICE_ISSUE) ||
                  ctx.permissions.has(PERMS.INPUT_SYNC)
                }
              >
                <OutputInvoicesPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/receivables",
            element: (
              <RouteGuard need={PERMS.SALES_RECEIVABLE_VIEW}>
                <ReceivablesPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/customer-360/:id?",
            element: (
              <RouteGuard need={PERMS.SALES_PROFITABILITY_VIEW}>
                <Customer360Page />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/payment-plans",
            element: (
              <RouteGuard need={PERMS.SALES_RECEIVABLE_VIEW}>
                <SalesPaymentPlansPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/receivable-interest",
            element: (
              <RouteGuard need={PERMS.SALES_RECEIVABLE_VIEW}>
                <ReceivableInterestPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/receipts",
            element: (
              <RouteGuard need={PERMS.SALES_RECEIVABLE_VIEW}>
                <SalesReceiptsPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/quotas",
            element: (
              <RouteGuard need={PERMS.SALES_VIEW}>
                <SalesQuotasPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/invoice-register",
            element: (
              <RouteGuard
                need={(ctx) =>
                  ctx.permissions.has(PERMS.SALES_INVOICE_VIEW) ||
                  ctx.permissions.has(PERMS.SALES_INVOICE_ISSUE)
                }
              >
                <SalesInvoiceRegisterPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/reports",
            element: (
              <RouteGuard need={PERMS.SALES_PROFITABILITY_VIEW}>
                <SalesManagementReportPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/profitability",
            element: (
              <RouteGuard need={PERMS.SALES_PROFITABILITY_VIEW}>
                <PurchaseSourceProfitPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/aliases",
            element: (
              <RouteGuard
                need={(ctx) =>
                  ctx.permissions.has(PERMS.SALES_ALIAS_MANAGE) ||
                  ctx.permissions.has(PERMS.SALES_VIEW)
                }
              >
                <SalesAliasesPage />
              </RouteGuard>
            ),
          },
          {
            // Đã gộp vào màn "Giá bán & chiết khấu" của vận hành — giữ link cũ cho khỏi gãy.
            path: "/sales/discounts",
            element: (
              <Navigate to="/operations/price-discounts?tab=discount" replace />
            ),
          },
          {
            path: "/sales/credit",
            element: (
              // Kế toán chỉ có quyền xem công nợ vẫn vào được, nhưng không sửa hạn mức.
              <RouteGuard
                need={(ctx) =>
                  ctx.permissions.has(PERMS.SALES_CREDIT_MANAGE) ||
                  ctx.permissions.has(PERMS.SALES_RECEIVABLE_VIEW)
                }
              >
                <CreditConfigPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/customer-stock",
            element: (
              <RouteGuard need={PERMS.SALES_VIEW}>
                <CustomerStockPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/consignment-statements",
            element: (
              <RouteGuard need={PERMS.SALES_VIEW}>
                <ConsignmentStatementsPage />
              </RouteGuard>
            ),
          },
          {
            path: "/sales/document-check",
            element: (
              <RouteGuard need={PERMS.SALES_VIEW}>
                <DocumentCheckPage />
              </RouteGuard>
            ),
          },
          { path: "/sales/signing", element: <Navigate to="/signing/queue" replace /> },
          { path: "/signing", element: <Navigate to="/signing/queue" replace /> },
          {
            // Module Ký số: danh sách chờ ký (yêu cầu từ các màn khác) và tự ký file.
            path: "/signing/queue",
            element: (
              <RouteGuard need={PERMS.SALES_VIEW}>
                <SalesSigningPage />
              </RouteGuard>
            ),
          },
          { path: "/signing/upload", element: <SignFilePage /> },
          {
            path: "/commercial-purchases/lots",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><CommercialLotPurchasesPage /></RouteGuard>,
          },
          {
            path: "/commercial-purchases/lots/create",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><CommercialLotPurchaseCreatePage /></RouteGuard>,
          },
          {
            path: "/commercial-purchases/lots/:id/edit",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><CommercialLotPurchaseCreatePage /></RouteGuard>,
          },
          {
            path: "/commercial-purchases/lots/:id",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><CommercialLotPurchaseDetailPage /></RouteGuard>,
          },
          {
            path: "/commercial-purchases/retail",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><PurchaseOrdersPage /></RouteGuard>,
          },
          {
            path: "/commercial-purchases/retail/create",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><RetailPurchaseCreatePage /></RouteGuard>,
          },
          {
            path: "/commercial-purchases/retail/:id/edit",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><RetailPurchaseCreatePage /></RouteGuard>,
          },
          {
            path: "/purchase/platts-prices",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><PlattsPricesPage /></RouteGuard>,
          },
          {
            path: "/purchase/vcb-rates",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><VcbRatesPage /></RouteGuard>,
          },
          {
            path: "/purchase/environment-taxes",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><EnvironmentTaxesPage /></RouteGuard>,
          },
          {
            path: "/purchase/tax-rates",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><TaxRatesPage /></RouteGuard>,
          },
          {
            path: "/purchase-terms",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><TermPurchaseOrdersPage /></RouteGuard>,
          },
          {
            path: "/purchase/goods-origins",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><GoodsOriginsPage /></RouteGuard>,
          },
          {
            path: "/purchase-order-templates",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><PurchaseOrderTemplatesPage /></RouteGuard>,
          },
          {
            path: "/sales/print-templates",
            element: <RouteGuard need={PERMS.SALES_VIEW}><SalesPrintTemplatesPage /></RouteGuard>,
          },
          {
            path: "/purchase-terms/:id",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><TermPurchaseOrderDetailPage /></RouteGuard>,
          },
          {
            path: "/purchase-terms/create",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><TermPurchaseOrderCreatePage /></RouteGuard>,
          },
          {
            path: "/purchase-invoices/create",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><PurchaseInvoiceUpsertPage /></RouteGuard>,
          },
          {
            path: "/purchase-invoices/:id",
            element: <RouteGuard need={PERMS.PURCHASES_VIEW}><PurchaseInvoiceDetailPage /></RouteGuard>,
          },
          { path: "inventory", element: <InventoryAvailabilityPage /> },
          {
            path: "operations",
            element: (
              <RouteGuard need={PERMS.OPERATIONS_VIEW}>
                <OperationsDashboardPage />
              </RouteGuard>
            ),
          },
          { path: "operations/charter-orders", element: <ShipCharterOrderListPage /> },
          { path: "operations/ship-charters/dashboard", element: <ShipCharterDashboardPage /> },
          { path: "operations/ship-owners", element: <ShipOwnerListPage /> },
          { path: "operations/charter-orders/create", element: <ShipCharterOrderFormPage /> },
          { path: "operations/charter-orders/:id/edit", element: <ShipCharterOrderFormPage /> },
          { path: "operations/charter-orders/:id", element: <ShipCharterOrderDetailPage /> },
          { path: "operations/vessels", element: <VesselListPage /> },
          { path: "operations/vessel-documents", element: <VesselDocumentListPage /> },
          { path: "operations/vessels/:id", element: <VesselDetailPage /> },
          { path: "operations/charter-contracts", element: <ShipCharterContractListPage /> },
          { path: "operations/charter-contracts/:id", element: <ShipCharterContractDetailPage /> },
          { path: "operations/charter-appendices", element: <ShipCharterAppendixListPage /> },
          { path: "operations/charter-appendices/:id", element: <ShipCharterAppendixDetailPage /> },
          { path: "operations/freight-rates", element: <ShipFreightRatePage /> },
          { path: "operations/charter-insurances", element: <ShipCharterInsuranceListPage /> },
          { path: "operations/charter-inspections", element: <ShipCharterInspectionListPage /> },
          { path: "operations/shipping-agent-registrations", element: <ShippingAgentRegistrationListPage /> },
           { path: "operations/storage-contracts", element: <WarehouseRentalContractsPage /> },
          { path: "operations/warehouse-dashboard", element: <WarehouseDashboardPage /> },
          {
            // Gộp bảng giá bán + thông báo chiết khấu về một màn (2 tab) của vận hành.
            path: "operations/price-discounts",
            element: (
              <RouteGuard
                need={(ctx) =>
                  ctx.permissions.has(PERMS.OPERATIONS_VIEW) ||
                  ctx.permissions.has(PERMS.SALES_DISCOUNT_MANAGE) ||
                  ctx.permissions.has(PERMS.SALES_VIEW)
                }
              >
                <PriceDiscountPage />
              </RouteGuard>
            ),
          },
          { path: "operations/inventory-availability", element: <InventoryAvailabilityPage /> },
          { path: "operations/inventory-receipts", element: <InventoryReceiptsPage /> },
          { path: "operations/stock-card", element: <StockCardPage /> },
          { path: "operations/daily-stock-report", element: <DailyStockReportPage /> },
          { path: "operations/inventory-accounting", element: <InventoryAccountingPage /> },
          {
            path: "operations/daily-stock-reconciliation",
            element: (
              <RouteGuard need={PERMS.OPERATIONS_WAREHOUSE_MANAGE}>
                <DailyStockReconciliationPage />
              </RouteGuard>
            ),
          },
          {
            path: "operations/misa-reconciliation",
            element: (
              <RouteGuard need={MISA_RECONCILIATION_NEED}>
                <MisaReconciliationPage />
              </RouteGuard>
            ),
          },
          { path: "operations/inventory-matrix", element: <InventoryMatrixReportPage /> },
          { path: "operations/expected-inventory", element: <ExpectedInventoryPage /> },
          { path: "operations/reservations", element: <WarehouseReservationPage /> },
          { path: "operations/warehouse-transfers", element: <WarehouseTransferListPage /> },
          { path: "operations/warehouse-transfers/create", element: <WarehouseTransferFormPage /> },
          { path: "operations/warehouse-transfers/:id/edit", element: <WarehouseTransferFormPage /> },
          { path: "operations/warehouse-transfers/:id", element: <WarehouseTransferDetailPage /> },
          { path: "operations/vehicles", element: <VehicleListPage /> },
          { path: "operations/vehicle-documents", element: <VehicleDocumentPage /> },
          { path: "operations/drivers", element: <DriverListPage /> },
          { path: "operations/driver-documents", element: <DriverDocumentPage /> },
          { path: "operations/sales-transport-requests", element: <SalesTransportRequestListPage /> },
          { path: "operations/sales-transport-requests/:id", element: <SalesTransportRequestDetailPage /> },
          { path: "operations/transport-vehicle-settings", element: <TransportVehicleSettingPage /> },
          { path: "operations/vehicle-fuel-logs", element: <VehicleFuelLogPage /> },
          { path: "operations/vehicle-maintenance-expenses", element: <VehicleMaintenanceExpensePage /> },
          { path: "operations/vehicle-monthly-fixed-costs", element: <VehicleMonthlyFixedCostPage /> },
          { path: "operations/vehicle-efficiency-report", element: <VehicleEfficiencyReportPage /> },
          { path: "operations/vehicle-dispatches", element: <VehicleDispatchOrderListPage /> },
          { path: "operations/vehicle-dispatches/create", element: <VehicleDispatchOrderFormPage /> },
          { path: "operations/vehicle-dispatches/:id", element: <VehicleDispatchOrderDetailPage /> },
          { path: "operations/vehicle-dispatches/:id/edit", element: <VehicleDispatchOrderFormPage /> },
          {
            path: "users",
            element: (
              <RouteGuard need={PERMS.USERS_VIEW}>
                <UsersPage />
              </RouteGuard>
            ),
          },
          /* Ngân hàng: Số dư (trang đầu) · Chi tiền · Đối soát sao kê · Duyệt chi (GĐ). Đường dẫn cũ chuyển về màn mới. */
          {
            path: "/banking",
            element: <RouteGuard need={PERMS.BANKING_VIEW}><BankingReportsPage /></RouteGuard>,
          },
          {
            path: "/banking/payments",
            element: <RouteGuard need={PERMS.BANKING_VIEW}><BankingPaymentsPage /></RouteGuard>,
          },
          {
            path: "/banking/approvals",
            element: <RouteGuard need={(ctx) => ctx.permissions.has(PERMS.BANKING_VIEW) || ctx.permissions.has(PERMS.PURCHASES_PAYMENT_REQUESTS_APPROVE) || ctx.permissions.has(PERMS.OPERATIONS_PAYMENT_REQUESTS_APPROVE)}><BankingApprovalsPage /></RouteGuard>,
          },
          {
            path: "/banking/reconcile",
            element: <RouteGuard need={PERMS.BANKING_VIEW}><BankingReconcilePage /></RouteGuard>,
          },
          { path: "/banking/payment-approvals", element: <Navigate to="/banking/approvals" replace /> },
          { path: "/banking/term-batches", element: <Navigate to="/banking/payments?stage=PAY&source=TERM" replace /> },
          { path: "/banking/statements", element: <Navigate to="/banking/reconcile" replace /> },
          { path: "/banking/receipts", element: <Navigate to="/banking/reconcile?direction=in" replace /> },
          { path: "/banking/reports", element: <Navigate to="/banking" replace /> },
          {
            path: "/bank-accounts",
            element: <RouteGuard need={PERMS.BANKING_VIEW}><BankAccountsPage /></RouteGuard>,
          },
          {
            path: "/bank-import-templates",
            element: <RouteGuard need={PERMS.BANKING_VIEW}><BankImportTemplatesPage /></RouteGuard>,
          },
          {
            path: "/bank-purposes",
            element: <RouteGuard need={PERMS.BANKING_VIEW}><BankPurposesPage /></RouteGuard>,
          },
          { path: "employees", element: <UsersList /> },
          // Trang chi tiết cũ đã bỏ: đường dẫn cũ mở thẳng cửa sổ sửa/tạo trên danh sách nhân viên.
          { path: "employees/:id", element: <EmployeeDetailRedirect /> },
          { path: "department", element: <DepartmentsPage /> },
          {
            path: "customers",
            element: <CustomerPage partyTypeDefault="CUSTOMER" />,
          },
          {
            path: "customer-groups",
            element: <CustomerGroupsPage />,
          },
          {
            path: "/purchase/input-invoices", element: <RouteGuard need={(ctx) => ctx.permissions.has(PERMS.INPUT_VIEW) || ctx.permissions.has(PERMS.INPUT_SYNC)}><InputInvoicesPage /></RouteGuard> }, {
            path: "/purchase/payables",
            element: <RouteGuard need={(ctx) => ctx.permissions.has(PERMS.PURCHASES_VIEW) || ctx.permissions.has(PERMS.BANKING_VIEW)}><SupplierPayablesPage /></RouteGuard>,
          },
          {
            path: "suppliers",
            element: <CustomerPage partyTypeDefault="SUPPLIER" />,
          },
          {
            path: "contracts",
            element: <ContractsModuleLayout />,
            children: [
              { index: true, element: <ContractsPage /> },
              { path: "expiry-report", element: <ContractsExpiryReportPage /> },
            ],
          },
          { path: "archive", element: <RouteGuard need={({permissions})=>permissions.has("archive.view") || permissions.has("archive.manage")}><ArchivePage /></RouteGuard> },
          { path: "contractTypes", element: <ContractTypesPage /> },
          { path: "cron", element: <CronJobsPage /> },
          { path: "settings/audit-logs", element: <AuditLogPage /> },
          { path: "settings/roles", element: <RolesPage /> },
          { path: "settings/backups", element: <RouteGuard need={PERMS.SYSTEM_RBAC_ADMIN}><BackupPage /></RouteGuard> },
          { path: "settings/customer-groups", element: <CustomerGroupsPage /> },
          { path: "settings/merchant-types", element: <MerchantTypesPage /> },
          { path: "settings/products", element: <ProductsPage /> },
          { path: "settings/inventory", element: <SupplierLocationsPage /> },
          {
            // Đã gộp vào màn "Giá bán & chiết khấu" của vận hành — giữ link cũ cho khỏi gãy.
            path: "settings/price-bulletins",
            element: (
              <Navigate to="/operations/price-discounts?tab=price" replace />
            ),
          },
          {
            path: "settings/signing",
            element: (
              <RouteGuard
                need={(ctx) =>
                  ctx.permissions.has(PERMS.SYSTEM_SIGNING_CONFIGURE) ||
                  ctx.permissions.has(PERMS.SYSTEM_RBAC_ADMIN)
                }
              >
                <SigningSettingsPage />
              </RouteGuard>
            ),
          },
          {
            path: "settings/opening-balances",
            element: (
              <RouteGuard
                need={(ctx) =>
                  ctx.permissions.has(PERMS.SYSTEM_OPENING_BALANCES_VIEW) ||
                  ctx.permissions.has(PERMS.SYSTEM_RBAC_ADMIN)
                }
              >
                <OpeningBalancesPage />
              </RouteGuard>
            ),
          },
        ],
      },
    ],
  },
]);

registerAppRoutes(router.routes);
