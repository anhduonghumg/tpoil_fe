import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Card,
  Alert,
  Checkbox,
  Collapse,
  DatePicker,
  Descriptions,
  Empty,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Progress,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  ArrowLeftOutlined,
  CalculatorOutlined,
  CheckCircleFilled,
  CheckOutlined,
  CloseOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  PaperClipOutlined,
  PlusOutlined,
  StopOutlined,
  FileDoneOutlined,
  FileTextOutlined,
  PrinterOutlined,
} from "@ant-design/icons";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { TermOverviewPanel } from "../ui/TermOverviewPanel";
import { HaiLinhFinalModal } from "../ui/HaiLinhFinalModal";
import { TermPurchaseOrdersApi } from "../api";
import { notifyApiError } from "../../../shared/lib/notification";
import { HaiLinhApi, useHaiLinhSheet } from "../haiLinh";
import { printHaiLinhAdjustment, printHaiLinhOfficialSheet } from "../lib/printHaiLinhAdjustment";
import { useWorkflowCase } from "../../workflow/hooks";
import { WORKSPACE_DEPARTMENT } from "../../workflow/lib";
import { useDepartmentWorkspaceContext } from "../../workspaces/context";
import dayjs from "dayjs";
import {
  useCompleteTermPurchaseOrder,
  useConfirmTermLogisticsCost,
  useConfirmTermReceipt,
  useRequestTermReceiptStockIn,
  useCreateTermBillNormalizePricing,
  useCreateTermBossSheetPricing,
  useCreateTermBankInstruction,
  useCreateTermEstimatePricing,
  useCreateTermFinalPricing,
  useGenerateTermOrderDocument,
  useCreateTermLogisticsCost,
  useCreateTermPaymentRequest,
  useResubmitTermPaymentRequest,
  useCreateTermReceipt,
  useUpdateTermReceipt,
  useVoidTermReceipt,
  useCreateTermShipment,
  useMatchTermBankInstruction,
  useTermPurchaseOrderDetail,
  useVoidTermLogisticsCost,
} from "../hooks";
import type {
  TermCharterSummary,
  TermCharterVoyage,
  TermGoodsReceipt,
  GenerateTermOrderDocumentPayload,
  TermOrderDocumentPreview,
  TermPricingStage,
  TermPrintDocument,
  TermPurchaseOrderDetail,
  TermPurchaseOrderLine,
  TermWorkflowStep,
} from "../types";
import { TermReceiptModal } from "../ui/TermReceiptModal";
import { TermReceiptLossComparison } from "../ui/TermReceiptLossComparison";
import { hasVesselTransport } from "../lib/receiptLossComparison";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { TermBossSheetModal, printBossSheet } from "../ui/TermBossSheetModal";
import { BossTab, PaymentOverview, ShipOverview } from "../ui/TermDetailTabs";
import { ShippingCostsSection } from "../ui/TermShippingCosts";
import { TermPricingSheetModal } from "../ui/TermPricingSheetModal";
import TermPricingSheetTable from "../ui/TermPricingSheetTable";
import { TermLogisticsCostModal, TermShipmentModal } from "../ui/TermLogisticsModals";
import { openTermOrderDocumentsPrint } from "../lib/printTermOrderDocuments";
import { openTermPaymentRequestPrint } from "../lib/printTermPaymentRequest";
import {
  AttentionList,
  ContractInfo,
  DossierPanel,
  MoneyFlow,
  PaymentRequestTable,
  PricingCompare,
  Section,
  TermDetailHeader,
  buildAttention,
  termFacts,
  type TermDetailTab,
} from "../ui/TermDetailLayout";

const { Text, Title } = Typography;

type PricingKind = "ESTIMATE" | "BILL_NORMALIZE" | "FINAL" | "BOSS_SHEET";

const SIDE_PANEL_KEY = "tpoil:purchase-term-detail:side-panel";

function fmt(v?: number | null, digits = 0) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "--";
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: digits }).format(Number(v));
}

function date(v?: string | null) {
  return v ? dayjs(v).format("DD/MM/YYYY") : "--";
}

function statusTag(status?: string) {
  const map: Record<string, { color: string; text: string }> = {
    DRAFT: { color: "default", text: "Nháp" },
    APPROVED: { color: "blue", text: "Đã duyệt" },
    IN_PROGRESS: { color: "gold", text: "Đang xử lý" },
    COMPLETED: { color: "green", text: "Hoàn tất" },
    CANCELLED: { color: "red", text: "Đã hủy" },
  };
  const item = map[status || ""] || { color: "default", text: status || "--" };
  return <Tag color={item.color}>{item.text}</Tag>;
}

function stage(data: TermPurchaseOrderDetail, stageType: PricingKind) {
  return data.pricingRuns
    ?.flatMap((run) => run.stages || [])
    .find((item) => item.stageType === stageType);
}

function isAction(action: string | undefined, ...values: string[]) {
  return values.includes(action || "");
}

function stageTitle(kind: PricingKind) {
  const map: Record<PricingKind, string> = {
    ESTIMATE: "Bảng giá tạm tính",
    BILL_NORMALIZE: "Bảng xuất hóa đơn",
    FINAL: "Bảng chính thức",
    BOSS_SHEET: "Bảng sếp",
  };
  return map[kind];
}

export default function TermPurchaseOrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const autoOpenEstimateRef = useRef(false);

  const mobile = useIsMobile();
  const [receiptOpen, setReceiptOpen] = useState(false);
  // Khối nổi Chứng từ & tóm tắt: nhớ trạng thái ẩn/hiện cho lần sau (mặc định ẩn để không che nội dung).
  const [sidePanelOpen, setSidePanelOpen] = useState(() => {
    try {
      // Mặc định mở danh sách hồ sơ; người dùng thu gọn thì nhớ cho lần sau.
      return window.localStorage.getItem(SIDE_PANEL_KEY) !== "0";
    } catch {
      return false;
    }
  });
  const toggleSidePanel = (open: boolean) => {
    setSidePanelOpen(open);
    try {
      window.localStorage.setItem(SIDE_PANEL_KEY, open ? "1" : "0");
    } catch {
      /* Không lưu được (chế độ riêng tư) thì chỉ mất ghi nhớ, không ảnh hưởng thao tác. */
    }
  };
  const dossierOpen = sidePanelOpen;
  const [activeTab, setActiveTab] = useState<TermDetailTab>(() => {
    const fromUrl = searchParams.get("tab") as TermDetailTab | null;
    return fromUrl && ["overview", "contract", "pricing", "ship", "payment", "boss"].includes(fromUrl) ? fromUrl : "overview";
  });
  const [printOpen, setPrintOpen] = useState(false);
  const [receiptTarget, setReceiptTarget] = useState<TermGoodsReceipt | null>(null);
  const [shipmentOpen, setShipmentOpen] = useState(false);
  const [logisticsOpen, setLogisticsOpen] = useState(false);
  const [orderDocumentOpen, setOrderDocumentOpen] = useState(false);
  const [paymentRequestOpen, setPaymentRequestOpen] = useState(false);
  const [pricingKind, setPricingKind] = useState<PricingKind | null>(null);
  const [viewPricingStage, setViewPricingStage] = useState<TermPricingStage | null>(null);

  const detailQuery = useTermPurchaseOrderDetail(id);
  const data = detailQuery.data;

  const completeMutation = useCompleteTermPurchaseOrder();
  const createReceiptMutation = useCreateTermReceipt(data?.id);
  const updateReceiptMutation = useUpdateTermReceipt(data?.id);
  const confirmReceiptMutation = useConfirmTermReceipt(data?.id);
  const requestStockInMutation = useRequestTermReceiptStockIn(data?.id);
  const voidReceiptMutation = useVoidTermReceipt(data?.id);
  const createShipmentMutation = useCreateTermShipment(data?.id);
  const createLogisticsCostMutation = useCreateTermLogisticsCost(data?.id);
  const confirmLogisticsCostMutation = useConfirmTermLogisticsCost(data?.id);
  const voidLogisticsCostMutation = useVoidTermLogisticsCost(data?.id);
  const createEstimatePricing = useCreateTermEstimatePricing(data?.id);
  const createBillPricing = useCreateTermBillNormalizePricing(data?.id);
  const createFinalPricing = useCreateTermFinalPricing(data?.id);
  const createBossSheetPricing = useCreateTermBossSheetPricing(data?.id);
  const generateOrderDocumentMutation = useGenerateTermOrderDocument(data?.id);
  const createPaymentRequestMutation = useCreateTermPaymentRequest(data?.id);
  const createBankInstructionMutation = useCreateTermBankInstruction(data?.id);
  const matchBankInstructionMutation = useMatchTermBankInstruction(data?.id);

  const pricing = useMemo(() => {
    if (!data) return null;
    const estimate = stage(data, "ESTIMATE");
    const bill = stage(data, "BILL_NORMALIZE");
    const final = stage(data, "FINAL");
    const boss = stage(data, "BOSS_SHEET");
    return { estimate, bill, final, boss, latest: final || bill || estimate || boss };
  }, [data]);

  useEffect(() => {
    if (!data || autoOpenEstimateRef.current) return;
    if (searchParams.get("step") !== "estimate") return;
    if (stage(data, "ESTIMATE")) return;

    autoOpenEstimateRef.current = true;
    setPricingKind("ESTIMATE");
    setSearchParams({}, { replace: true });
  }, [data, searchParams, setSearchParams]);

  // Hộp việc của hồ sơ (gọi trước mọi return sớm theo quy tắc hook).
  const workspaceCtx = useDepartmentWorkspaceContext();
  const myDept = WORKSPACE_DEPARTMENT[workspaceCtx?.currentWorkspace.key ?? ""] ?? "PURCHASE";
  const wfCase = useWorkflowCase("TERM_PURCHASE", data?.id);

  if (detailQuery.isLoading) {
    return (
      <div style={{ padding: 24, textAlign: "center" }}>
        <Spin />
      </div>
    );
  }

  if (!data) {
    return <Empty description="Không tìm thấy đơn mua kỳ hạn" />;
  }

  const workflow = data.workflow;
  const currentAction = workflow?.currentAction || data.nextAction;
  // Phiếu đã giao nhận nhưng chưa gửi kho nhập: việc gấp nhất của hồ sơ.
  const pendingStockIn = (data.receipts || []).filter((r) => r.status === "CONFIRMED" && !r.stockInRequestedAt && !r.stockPostedAt);
  const hasConfirmedReceipt = (data.receipts || []).some((item) => item.status === "CONFIRMED");
  const latestReceipt =
    [...(data.receipts || [])]
      .filter((item) => item.status !== "VOID")
      .sort((a, b) => `${b.receiptDate}${b.receiptNo}`.localeCompare(`${a.receiptDate}${a.receiptNo}`))[0] ?? null;

  const openReceipt = (receipt: TermGoodsReceipt | null) => {
    setReceiptTarget(receipt);
    setReceiptOpen(true);
  };
  const closeReceipt = () => {
    setReceiptOpen(false);
    setReceiptTarget(null);
  };
  const hasEstimate = !!pricing?.estimate;
  const hasBill = !!pricing?.bill;
  const hasFinal = !!pricing?.final;

  const runCurrentAction = () => {
    if (isAction(currentAction, "CREATE_ORDER_DOCUMENT")) setOrderDocumentOpen(true);
    else if (isAction(currentAction, "CREATE_PAYMENT_REQUEST")) setPaymentRequestOpen(true);
    else if (isAction(currentAction, "CREATE_BANK_INSTRUCTION")) createBankInstructionMutation.mutate();
    else if (isAction(currentAction, "MATCH_BANK_TRANSACTION")) {
      const instruction = (data.termBankInstructions || []).find((item) => item.status !== "CANCELLED");
      if (!instruction) message.warning("Chưa có ủy nhiệm chi để đối chiếu.");
      else matchBankInstructionMutation.mutate(instruction.id);
    }
    else if (isAction(currentAction, "CREATE_RECEIPT")) openReceipt(latestReceipt);
    else if (isAction(currentAction, "CALCULATE_ESTIMATE", "CALCULATE_TEMP_PRICE")) setPricingKind("ESTIMATE");
    else if (isAction(currentAction, "CALCULATE_BILL_NORMALIZE", "CALCULATE_INVOICE_PRICE")) setPricingKind("BILL_NORMALIZE");
    else if (isAction(currentAction, "CALCULATE_FINAL", "CALCULATE_OFFICIAL_FX")) setPricingKind("FINAL");
    else if (isAction(currentAction, "CREATE_SETTLEMENT_ADJUSTMENT")) goTab("payment");
    else if (isAction(currentAction, "CREATE_BOSS_SHEET")) setPricingKind("BOSS_SHEET");
    else if (isAction(currentAction, "COMPLETE_ORDER")) completeMutation.mutate(data.id);
  };

  // Nút chính theo hộp việc: việc đang mở của phòng ứng với khu vực làm việc đang chọn.
  // Bước nào có sẵn hộp thoại trên màn này thì mở luôn, còn lại chuyển tab / sang màn phụ trách.
  const myOpenStep = wfCase.data?.tracks.flatMap((t) => t.steps).find((st) => st.state === "OPEN" && st.departmentKey === myDept && st.action);
  const runWorkflowStep = (stepKey: string, path: string) => {
    const handlers: Record<string, () => void> = {
      estimate: () => setPricingKind("ESTIMATE"),
      orderDoc: () => setOrderDocumentOpen(true),
      payReq: () => setPaymentRequestOpen(true),
      billPrice: () => setPricingKind("BILL_NORMALIZE"),
      finalPrice: () => setPricingKind("FINAL"),
      boss: () => setPricingKind("BOSS_SHEET"),
      receipt: () => openReceipt(latestReceipt),
      complete: () => completeMutation.mutate(data.id),
    };
    // Hải Linh không có bảng tạm tính (đặt hàng theo giá bán lẻ − CK): bước này mở đơn đặt hàng.
    if (data.pricingMethod === "HAI_LINH" && stepKey === "estimate") return setOrderDocumentOpen(true);
    if (handlers[stepKey]) return handlers[stepKey]();
    const prefix = `/purchase-terms/${data.id}`;
    if (path.startsWith(prefix)) goTab((new URLSearchParams(path.split("?")[1] ?? "").get("tab") as TermDetailTab | null) ?? "overview");
    else navigate(path);
  };

  const currentActionLabel = workflow?.currentActionLabel || "Xem hồ sơ";
  const currentActionDisabled = isAction(currentAction, "VIEW_ONLY") || data.status === "CANCELLED";
  const currentActionLoading =
    completeMutation.isPending ||
    generateOrderDocumentMutation.isPending ||
    createPaymentRequestMutation.isPending ||
    createBankInstructionMutation.isPending ||
    matchBankInstructionMutation.isPending;

  const getPricingStage = (kind: PricingKind) => {
    if (kind === "ESTIMATE") return pricing?.estimate;
    if (kind === "BILL_NORMALIZE") return pricing?.bill;
    if (kind === "FINAL") return pricing?.final;
    return pricing?.boss;
  };

  const openPricing = (kind: PricingKind) => {
    const existingStage = getPricingStage(kind);
    // Bảng sếp mở thẳng màn nhập (có sẵn số đã lưu), không qua màn xem chung.
    if (existingStage && kind !== "BOSS_SHEET") {
      setViewPricingStage(existingStage);
      return;
    }
    setPricingKind(kind);
  };

  const recalculatePricing = (kind: PricingKind) => {
    setViewPricingStage(null);
    setPricingKind(kind);
  };

  const printDocument = (doc: TermPrintDocument) => {
    if (doc.status !== "READY") {
      message.warning("Chứng từ này chưa đủ dữ liệu để in.");
      return;
    }
    if (doc.key === "PAYMENT_REQUEST") {
      if (!openTermPaymentRequestPrint(data)) {
        message.warning("Chưa có phiếu đề nghị thanh toán để in.");
      }
      return;
    }
    if (doc.key === "PURCHASE_ORDER") {
      setOrderDocumentOpen(true);
      return;
    }
    message.info(`Đã sẵn sàng nối mẫu in: ${doc.title}.`);
  };

  const printOrderDocument = async (payload: GenerateTermOrderDocumentPayload) => {
    const document = await generateOrderDocumentMutation.mutateAsync(payload);
    openTermOrderDocumentsPrint([document]);
    setOrderDocumentOpen(false);
  };

  // ===== Khung mới: phần đầu + tab + danh sách hồ sơ =====
  const facts = termFacts(data);
  const attention = buildAttention(data, facts);
  const tabWarn = new Set(attention.map((item) => item.tab));
  const goTab = (next: TermDetailTab) => {
    setActiveTab(next);
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next === "overview") params.delete("tab");
      else params.set("tab", next);
      return params;
    }, { replace: true });
    window.scrollTo({ top: 0 });
  };
  const canCreatePricing = (kind: "ESTIMATE" | "BILL_NORMALIZE" | "FINAL") => {
    if (kind === "ESTIMATE") return { ok: true };
    if (!hasConfirmedReceipt) return { ok: false, reason: "Cần ít nhất một phiếu giao nhận đã xác nhận" };
    return { ok: true };
  };
  const tabLabel = (key: TermDetailTab, text: string) => (
    <span>
      {text}
      {tabWarn.has(key) ? <span className="term-tab-dot" aria-label="có việc cần chú ý" /> : null}
    </span>
  );
  const tabItems = [
    { key: "overview", label: tabLabel("overview", "Tổng quan") },
    { key: "contract", label: tabLabel("contract", "Hợp đồng & đặt hàng") },
    { key: "pricing", label: tabLabel("pricing", "Bảng giá") },
    { key: "ship", label: tabLabel("ship", data.charterVessel ? "Tàu & giao nhận" : "Giao nhận") },
    { key: "payment", label: tabLabel("payment", "Thanh toán & quyết toán") },
    { key: "boss", label: tabLabel("boss", "Bảng sếp") },
    ...(mobile ? [{ key: "dossier", label: "Hồ sơ" }] : []),
  ];
  const moreItems = [
    ...(mobile ? [{ key: "print", label: "In chứng từ", onClick: () => setPrintOpen(true) }] : []),
    { key: "order-doc", label: "Lập / in đơn đặt hàng", onClick: () => setOrderDocumentOpen(true) },
    { key: "payment", label: "Lập đề nghị thanh toán", onClick: () => setPaymentRequestOpen(true) },
    { key: "receipt", label: "Thêm phiếu giao nhận", onClick: () => openReceipt(null) },
    { key: "cost", label: "Thêm chi phí logistics", onClick: () => setLogisticsOpen(true) },
    { key: "shipment", label: "Thêm chuyến vận chuyển", onClick: () => setShipmentOpen(true) },
    ...(hasFinal ? [{ key: "settle", label: "Quyết toán với NCC", onClick: () => goTab("payment") }] : []),
  ];
  const receiptSection = (
    <GoodsAndReceiptSection
      mobile={mobile}
      data={data}
      onReceive={() => openReceipt(null)}
      onOpenReceipt={openReceipt}
      onConfirm={(receiptId) => confirmReceiptMutation.mutate(receiptId)}
      confirmingId={confirmReceiptMutation.isPending ? (confirmReceiptMutation.variables as string) : undefined}
      onRequestStockIn={(receiptId) => requestStockInMutation.mutate(receiptId)}
      requestingId={requestStockInMutation.isPending ? (requestStockInMutation.variables as string) : undefined}
      onVoid={(receiptId) => voidReceiptMutation.mutateAsync(receiptId)}
      voidingId={voidReceiptMutation.isPending ? (voidReceiptMutation.variables as string) : undefined}
    />
  );
  const lossRate = facts.billQty ? (facts.lossQty / facts.billQty) * 100 : 0;
  const tabContent: Record<TermDetailTab, React.ReactNode> = {
    // Tổng quan: tiến độ theo hộp việc + con số chốt; bảng chi tiết ở các tab.
    overview: <TermOverviewPanel data={data} facts={facts} attention={attention} onGoTab={goTab} />,
    contract: (
      <>
        <Section title="Thông tin đơn hàng">
          <ContractInfo data={data} />
        </Section>
        <Section
          title="Đơn đặt hàng"
          sub={(data.termOrderDocuments || []).some((doc) => doc.status === "ACTIVE") ? undefined : "Chưa lập"}
          extra={
            <Button size="small" type="primary" icon={<PrinterOutlined />} loading={generateOrderDocumentMutation.isPending} onClick={() => setOrderDocumentOpen(true)}>
              Lập / in đơn đặt hàng
            </Button>
          }
        >
          {(data.termOrderDocuments || []).length ? (
            <div className="term-table-wrap">
              <table className="term-table">
                <thead>
                  <tr>
                    <th>Số</th>
                    <th>Ngày</th>
                    <th className="r">Số lượng (L)</th>
                    <th className="r">Đơn giá (gồm VAT)</th>
                    <th className="r">Tổng tiền</th>
                    <th>Trạng thái</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {(data.termOrderDocuments || []).map((doc) => (
                    <tr key={doc.id}>
                      <td>{doc.documentNo}</td>
                      <td className="num">{date(doc.documentDate)}</td>
                      <td className="r num">{fmt(doc.totalQtyLiter)}</td>
                      <td className="r num">{fmt(doc.unitPriceVndPerLiter, 2)}</td>
                      <td className="r num">{fmt(doc.totalAmountVnd)}</td>
                      <td>{doc.status === "ACTIVE" ? <Tag color="green">Hiệu lực</Tag> : doc.status === "SUPERSEDED" ? <Tag>Bản cũ</Tag> : doc.status === "CANCELLED" ? <Tag>Đã hủy</Tag> : <Tag>{doc.status}</Tag>}</td>
                      <td>
                        <Button size="small" type="link" onClick={() => openTermOrderDocumentsPrint([doc])}>
                          In
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa lập đơn đặt hàng" />
          )}
        </Section>
      </>
    ),
    pricing: (
      <>
        {data.pricingMethod === "HAI_LINH" ? <HaiLinhGroupNotice orderId={data.id} /> : null}
        <Section title="Bảng giá" sub="Bấm tên bảng để xem chi tiết từng dòng">
          <PricingCompare
            facts={facts}
            onOpen={(kind) => openPricing(kind)}
            onCreate={(kind) => setPricingKind(kind)}
            canCreate={canCreatePricing}
            orderColumn={data.pricingMethod === "HAI_LINH" ? haiLinhOrderColumn(data) : undefined}
          />
        </Section>
      </>
    ),
    ship: (
      <>
        <ShipOverview data={data} facts={facts} onOpenCharter={(charterId) => navigate(`/operations/charter-orders/${charterId}`)} />
        <Section title="Phiếu giao nhận & nhập kho">{receiptSection}</Section>
        {(data.charter?.voyages.length ?? 0) > 1 ? (
          <Section title="Các lệnh thuê tàu" sub={`Bảo hiểm ${fmt(data.charter?.insuranceVnd ?? 0)} · giám định ${fmt(data.charter?.inspectionVnd ?? 0)} đ`}>
            <CharterSection mobile={mobile} charter={data.charter} onOpen={(charterId) => navigate(`/operations/charter-orders/${charterId}`)} />
          </Section>
        ) : null}
        <ShippingCostsSection
          orderId={data.id}
          voyages={data.charter?.voyages ?? []}
          shipments={data.shipments || []}
          costs={data.logisticsCosts || []}
          onCreateShipment={() => setShipmentOpen(true)}
          onCreateCost={() => setLogisticsOpen(true)}
          onConfirmCost={(costId) => confirmLogisticsCostMutation.mutate(costId)}
          onVoidCost={(costId) => voidLogisticsCostMutation.mutate(costId)}
        />
      </>
    ),
    payment: (
      <>
        <PaymentOverview
          data={data}
          facts={facts}
          onCreateRequest={() => setPaymentRequestOpen(true)}
          returnedNode={<ReturnedPaymentRequest data={data} />}
        />
        <Section title="Đề nghị thanh toán & bảng kê ngân hàng">
          <PaymentRequestTable data={data} />
        </Section>
      </>
    ),
    boss: <BossTab data={data} facts={facts} onEdit={() => setPricingKind("BOSS_SHEET")} onPrint={printBossSheet} />,
    dossier: null,
  };
  const dossierSummary = <SummaryPanel data={data} />;

  return (
    <div className="term-detail">
      <TermDetailHeader
        data={data}
        facts={facts}
        mobile={mobile}
        statusTag={statusTag(data.status)}
        primary={
          pendingStockIn.length && data.status !== "CANCELLED"
            ? {
                label: `Yêu cầu nhập kho${pendingStockIn.length > 1 ? ` (${pendingStockIn.length})` : ""}`,
                disabled: false,
                loading: requestStockInMutation.isPending,
                onClick: () => {
                  pendingStockIn.forEach((r) => requestStockInMutation.mutate(r.id));
                  goTab("ship");
                },
              }
            : wfCase.data
              ? myOpenStep && data.status !== "CANCELLED"
                ? { label: myOpenStep.action!.label, disabled: false, loading: currentActionLoading, onClick: () => runWorkflowStep(myOpenStep.stepKey, myOpenStep.action!.path) }
                : null
              : isAction(currentAction, "VIEW_ONLY")
                ? null
                : { label: currentActionLabel, disabled: currentActionDisabled, loading: currentActionLoading, onClick: runCurrentAction }
        }
        moreItems={moreItems}
        onBack={() => navigate("/purchase-terms")}
        onPrint={() => setPrintOpen(true)}
        tabs={<Tabs size="small" activeKey={activeTab} onChange={(key) => goTab(key as TermDetailTab)} items={tabItems} />}
      />
      <div className={`term-detail-body ${dossierOpen || mobile ? "" : "is-collapsed"}`}>
        <div className="term-detail-main">
          {activeTab === "dossier" ? (
            <DossierPanel data={data} facts={facts} open onToggle={() => undefined} onGo={goTab} embedded summary={dossierSummary} />
          ) : (
            tabContent[activeTab]
          )}
        </div>
        {mobile ? null : (
          <DossierPanel data={data} facts={facts} open={dossierOpen} onToggle={toggleSidePanel} onGo={goTab} summary={dossierSummary} />
        )}
      </div>

      <Modal open={printOpen} title="In chứng từ" footer={null} width={380} onCancel={() => setPrintOpen(false)} destroyOnHidden>
        <PrintPanel
          documents={data.printDocuments || fallbackDocuments(data)}
          onPrint={(doc) => {
            setPrintOpen(false);
            printDocument(doc);
          }}
        />
      </Modal>

      <TermReceiptModal
        open={receiptOpen}
        data={data}
        receipt={receiptTarget}
        loading={createReceiptMutation.isPending || updateReceiptMutation.isPending}
        onCancel={closeReceipt}
        onSubmit={(payload) =>
          createReceiptMutation.mutate(payload, { onSuccess: closeReceipt })
        }
        onUpdate={(receiptId, payload) => {
          const { sourceFile: _file, ...rest } = payload;
          updateReceiptMutation.mutate({ id: receiptId, data: rest }, { onSuccess: closeReceipt });
        }}
      />

      <TermOrderDocumentModal
        open={orderDocumentOpen}
        data={data}
        loading={generateOrderDocumentMutation.isPending}
        onCancel={() => setOrderDocumentOpen(false)}
        onSubmit={printOrderDocument}
      />

      <TermPaymentRequestModal
        open={paymentRequestOpen}
        data={data}
        loading={createPaymentRequestMutation.isPending}
        onCancel={() => setPaymentRequestOpen(false)}
        onSubmit={(payload) =>
          createPaymentRequestMutation.mutate(payload, {
            onSuccess: () => setPaymentRequestOpen(false),
          })
        }
      />

      <PricingSheetViewModal
        stage={viewPricingStage}
        data={data}
        onClose={() => setViewPricingStage(null)}
        onRecalculate={(kind) => recalculatePricing(kind)}
      />

      {pricingKind === "FINAL" && data.pricingMethod === "HAI_LINH" ? (
        <HaiLinhFinalModal open data={data} hasSaved={!!pricing?.final} onCancel={() => setPricingKind(null)} />
      ) : null}

      {pricingKind && pricingKind !== "BOSS_SHEET" && !(pricingKind === "FINAL" && data.pricingMethod === "HAI_LINH") ? (
        <TermPricingSheetModal
          open
          kind={pricingKind}
          data={data}
          initialStage={getPricingStage(pricingKind)}
          loading={
            createEstimatePricing.isPending ||
            createBillPricing.isPending ||
            createFinalPricing.isPending
          }
          onCancel={() => setPricingKind(null)}
          onSubmit={(payload) => {
            const done = { onSuccess: () => setPricingKind(null) };
            if (pricingKind === "ESTIMATE") createEstimatePricing.mutate(payload, done);
            else if (pricingKind === "BILL_NORMALIZE") createBillPricing.mutate(payload, done);
            else if (pricing?.final) {
              // Bảng chính thức đã chốt: lưu lại = tạo lần điều chỉnh và đánh giá lại giá vốn lô.
              Modal.confirm({
                title: "Điều chỉnh bảng chính thức đã chốt?",
                content:
                  "Bảng chính thức đã ghi giá vốn vào lô tồn kho. Lưu lại sẽ tạo bản điều chỉnh mới và đánh giá lại giá vốn theo đơn giá mới, gồm cả phần hàng đã xuất bán.",
                okText: "Điều chỉnh",
                cancelText: "Không",
                centered: true,
                onOk: () => createFinalPricing.mutateAsync(payload).then(() => setPricingKind(null)),
              });
            } else createFinalPricing.mutate(payload, done);
          }}
        />
      ) : null}

      {pricingKind === "BOSS_SHEET" ? (
        <TermBossSheetModal
          open
          data={data}
          initialStage={getPricingStage("BOSS_SHEET")}
          loading={createBossSheetPricing.isPending}
          onCancel={() => setPricingKind(null)}
          onSubmit={(payload) => createBossSheetPricing.mutate(payload, { onSuccess: () => setPricingKind(null) })}
        />
      ) : null}

      <TermShipmentModal
        open={shipmentOpen}
        loading={createShipmentMutation.isPending}
        onCancel={() => setShipmentOpen(false)}
        onSubmit={(payload) => createShipmentMutation.mutate(payload, { onSuccess: () => setShipmentOpen(false) })}
      />

      <TermLogisticsCostModal
        open={logisticsOpen}
        data={data}
        loading={createLogisticsCostMutation.isPending}
        onCancel={() => setLogisticsOpen(false)}
        onSubmit={(payload) => createLogisticsCostMutation.mutate(payload, { onSuccess: () => setLogisticsOpen(false) })}
      />
    </div>
  );
}

const charterStatusMap: Record<string, { color: string; text: string }> = {
  DRAFT: { color: "default", text: "Nháp" },
  WAITING_CONFIRMATION: { color: "gold", text: "Chờ xác nhận" },
  CONFIRMED: { color: "blue", text: "Đã xác nhận" },
  APPENDIX_CREATED: { color: "cyan", text: "Đã có phụ lục" },
  IN_PROGRESS: { color: "processing", text: "Đang chạy" },
  COMPLETED: { color: "green", text: "Hoàn tất" },
};

/**
 * Thuê tàu nhìn từ phía mua hàng: chỉ cần tiền bảo hiểm và giám định theo từng chuyến để làm bảng giá.
 * Chi tiết (tàu, hợp đồng, đơn bảo hiểm, chứng thư giám định) do vận hành nhập ở lệnh thuê tàu.
 */
function CharterSection({ mobile, charter, onOpen }: { mobile?: boolean; charter?: TermCharterSummary; onOpen: (id: string) => void }) {
  const voyages = charter?.voyages ?? [];
  if (mobile) {
    return voyages.length ? (
      <MobileList>
        {voyages.map((row) => {
          const status = charterStatusMap[row.status] || { color: "default", text: row.status };
          return (
            <MobileListItem
              key={row.id}
              title={row.charterOrderNo}
              status={<Tag color={status.color}>{status.text}</Tag>}
              description={
                <>
                  <span>{row.vesselName || "Chưa chọn tàu"}</span>
                  {row.laycanFrom || row.laycanTo ? <span>{`${date(row.laycanFrom)} – ${date(row.laycanTo)}`}</span> : null}
                </>
              }
              detailsTitle={row.charterOrderNo}
              moreLabel={`Mở lệnh thuê tàu ${row.charterOrderNo}`}
              details={
                <Button size="small" type="text" icon={<EyeOutlined />} onClick={() => onOpen(row.id)}>
                  Mở lệnh thuê tàu
                </Button>
              }
            >
              <MobileListValues
                items={[
                  { label: "Bảo hiểm", value: row.insuranceCount ? `${fmt(row.insuranceVnd)} đ` : "Chưa đăng ký" },
                  { label: "Giám định", value: row.inspectionCount ? `${fmt(row.inspectionVnd)} đ` : "Chưa đăng ký" },
                ]}
              />
            </MobileListItem>
          );
        })}
      </MobileList>
    ) : (
      <Text type="secondary" style={{ fontSize: 12 }}>Chưa có lệnh thuê tàu cho hồ sơ này</Text>
    );
  }
  const moneyOrPending = (count: number, amount: number) =>
    count ? <span className="data-grid-num">{fmt(amount)}</span> : <span className="data-grid-empty">Chưa đăng ký</span>;
  const columns: ColumnsType<TermCharterVoyage> = [
    {
      title: "Lệnh thuê tàu",
      key: "charter",
      width: 220,
      render: (_, row) => {
        const status = charterStatusMap[row.status] || { color: "default", text: row.status };
        return (
          <div className="data-grid-stack">
            <a className="data-grid-strong data-grid-clip" onClick={() => onOpen(row.id)}>{row.charterOrderNo}</a>
            <span className="data-grid-sub data-grid-clip">{status.text}</span>
          </div>
        );
      },
    },
    {
      title: "Tàu / chủ tàu",
      key: "vessel",
      width: 200,
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-clip">{row.vesselName || <span className="data-grid-empty">Chưa chọn tàu</span>}</span>
          <span className="data-grid-sub data-grid-clip">{row.ownerName || ""}</span>
        </div>
      ),
    },
    {
      title: "Laycan",
      key: "laycan",
      width: 170,
      render: (_, row) =>
        row.laycanFrom || row.laycanTo ? <span className="data-grid-num">{`${date(row.laycanFrom)} – ${date(row.laycanTo)}`}</span> : <span className="data-grid-empty">—</span>,
    },
    { title: "Bảo hiểm (đ)", key: "insurance", width: 140, align: "right", render: (_, row) => moneyOrPending(row.insuranceCount, row.insuranceVnd) },
    { title: "Giám định (đ)", key: "inspection", width: 140, align: "right", render: (_, row) => moneyOrPending(row.inspectionCount, row.inspectionVnd) },
  ];

  return (
    <div>
      <div style={{ fontSize: 12, color: "#64748b", marginBottom: 6 }}>
        Vận hành đăng ký bảo hiểm và giám định theo từng chuyến; bảng giá và Bảng sếp tự lấy tổng tiền này.
      </div>
      <CommonTable<TermCharterVoyage>
        tableKey="purchase-term-detail-charters"
        rowKey="id"
        columns={columns}
        dataSource={voyages}
        pagination={false}
        locale={{ emptyText: "Chưa có lệnh thuê tàu cho hồ sơ này" }}
        summary={() =>
          voyages.length > 1 ? (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0} colSpan={3}>
                <b>Tổng</b>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={3} align="right">
                <b className="data-grid-num">{fmt(charter?.insuranceVnd)}</b>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={4} align="right">
                <b className="data-grid-num">{fmt(charter?.inspectionVnd)}</b>
              </Table.Summary.Cell>
            </Table.Summary.Row>
          ) : null
        }
      />
    </div>
  );
}

type HaiLinhOrderFields = { retail?: number; discount?: number; appendixNo?: string; priceChoice?: boolean };
/** Câu chữ theo mẫu đơn của NCC, sửa riêng cho đơn này trước khi lập. */
type TemplateFields = { laycan?: string; tplTitle?: string; tplBases?: string; tplIntro?: string; tplClauses?: string; tplSignLeft?: string };
const splitLines = (s?: string) => (s ?? "").split("\n").map((x) => x.trimEnd()).filter((x) => x.trim());

function TermOrderDocumentModal({
  open,
  data,
  loading,
  onCancel,
  onSubmit,
}: {
  open: boolean;
  data: TermPurchaseOrderDetail;
  loading?: boolean;
  onCancel: () => void;
  onSubmit: (payload: GenerateTermOrderDocumentPayload) => void;
}) {
  const [form] = Form.useForm<GenerateTermOrderDocumentPayload & HaiLinhOrderFields & TemplateFields>();
  // Hải Linh in theo mẫu "Đề nghị mua hàng" riêng, nhận tại kho NCC; đơn giá = giá bán lẻ − chiết khấu tạm tính.
  const haiLinh = data.pricingMethod === "HAI_LINH";
  const hlSheet = useHaiLinhSheet(data.id, haiLinh && open).data;
  const [savingSetup, setSavingSetup] = useState(false);
  const retail = Form.useWatch("retail", form);
  const discount = Form.useWatch("discount", form);
  // Mẫu đơn của NCC: chọn mẫu, điền sẵn câu chữ, người lập sửa riêng cho đơn này.
  const [tplPreview, setTplPreview] = useState<TermOrderDocumentPreview | null>(null);
  const [tplId, setTplId] = useState<string | undefined>();
  const [tplLoading, setTplLoading] = useState(false);
  const watchedTpl = Form.useWatch([], form) as (TemplateFields & GenerateTermOrderDocumentPayload) | undefined;
  const loadTemplate = async (templateId?: string) => {
    setTplLoading(true);
    try {
      const p = await TermPurchaseOrdersApi.orderDocumentPreview(data.id, {
        templateId,
        originSource: form.getFieldValue("originSource"),
        laycan: form.getFieldValue("laycan")?.trim() || undefined,
      });
      setTplPreview(p);
      setTplId(p.templateId);
      if (p.content) {
        form.setFieldsValue({
          tplTitle: p.content.title,
          tplBases: p.content.bases.join("\n"),
          tplIntro: p.content.intro ?? "",
          tplClauses: p.content.clauses.join("\n"),
          tplSignLeft: p.content.signLeft,
        });
      }
    } catch (error) {
      notifyApiError(error, "Không tải được mẫu đơn của NCC.");
    } finally {
      setTplLoading(false);
    }
  };
  useEffect(() => {
    if (!open) {
      setTplPreview(null);
      setTplId(undefined);
      return;
    }
    void loadTemplate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, data.id]);
  const hasContent = !!tplPreview?.content && tplId !== "SYSTEM";
  // Chỗ điền chưa có số liệu (VD {laycan} chưa nhập) — nhắc người lập.
  const holes = hasContent
    ? [...new Set([watchedTpl?.tplTitle, watchedTpl?.tplBases, watchedTpl?.tplIntro, watchedTpl?.tplClauses, watchedTpl?.tplSignLeft].join("\n").match(/\{[a-z0-9_]+\}/g) ?? [])].filter(
        (h) => !(h === "{laycan}" && watchedTpl?.laycan?.trim()),
      )
    : [];

  useEffect(() => {
    if (!open) return;
    form.setFieldsValue({
      deliveryMode: "WAREHOUSE",
      originSource: haiLinh ? "BINH_SON" : "NGHI_SON",
      paymentMethodText: data.paymentNote || "Chuyển khoản",
    });
  }, [data.paymentNote, form, open, haiLinh]);
  useEffect(() => {
    if (!open || !hlSheet) return;
    form.setFieldsValue({
      retail: hlSheet.retailPriceVndPerLiter ?? undefined,
      discount: hlSheet.provisionalDiscountVndPerLiter ?? undefined,
      appendixNo: hlSheet.appendixNo ?? undefined,
      priceChoice: !!hlSheet.params.priceChoice,
    });
  }, [open, hlSheet, form]);

  return (
    <Modal
      open={open}
      title={haiLinh ? "Thông tin đề nghị mua hàng (Hải Linh)" : "Thông tin đơn đặt hàng"}
      width={hasContent ? 820 : 560}
      onCancel={onCancel}
      okText="Sinh & in đơn"
      cancelText="Hủy"
      confirmLoading={loading || savingSetup || tplLoading}
      onOk={() => {
        form.validateFields().then(async (values) => {
          if (haiLinh) {
            // Lưu giá đặt hàng + phụ lục của hồ sơ trước khi lập đơn.
            setSavingSetup(true);
            try {
              await HaiLinhApi.updateSetup(data.id, {
                retailPriceVndPerLiter: values.retail ?? null,
                provisionalDiscountVndPerLiter: values.discount ?? 0,
                appendixNo: values.appendixNo?.trim() || null,
                params: { priceChoice: !!values.priceChoice },
              });
            } catch (error) {
              notifyApiError(error, "Lưu giá đặt hàng thất bại.");
              return;
            } finally {
              setSavingSetup(false);
            }
          }
          onSubmit({
            deliveryMode: values.deliveryMode,
            originSource: values.originSource,
            paymentMethodText: values.paymentMethodText?.trim() || undefined,
            templateId: tplId,
            laycan: values.laycan?.trim() || undefined,
            content: hasContent
              ? {
                  title: values.tplTitle,
                  bases: splitLines(values.tplBases),
                  intro: values.tplIntro?.trim() || null,
                  clauses: splitLines(values.tplClauses),
                  signLeft: values.tplSignLeft,
                }
              : undefined,
          });
        });
      }}
    >
      <Form layout="vertical" form={form}>
        <div style={{ display: "grid", gridTemplateColumns: haiLinh ? "1fr" : "1fr 1fr", gap: 10 }}>
          <Form.Item name="deliveryMode" label="Giao nhận" hidden={haiLinh} rules={[{ required: true, message: "Chọn hình thức giao nhận" }]}>
            <Select
              options={[
                { value: "FACTORY", label: "Nhà máy" },
                { value: "WAREHOUSE", label: "Kho" },
              ]}
            />
          </Form.Item>
          {/* Hải Linh: nguồn gốc lấy theo danh mục đã chọn ở đơn; đơn cũ chưa chọn thì vẫn chọn tay. */}
          {haiLinh && data.goodsOriginName ? (
            <Form.Item label="Nguồn gốc hàng hóa">
              <Input value={data.goodsOriginName} disabled />
            </Form.Item>
          ) : (
            <Form.Item name="originSource" label="Nguồn gốc" rules={[{ required: true, message: "Chọn nguồn gốc" }]}>
              <Select
                options={[
                  { value: "BINH_SON", label: "Bình Sơn" },
                  { value: "NGHI_SON", label: "Nghi Sơn" },
                  { value: "IMPORT", label: "Nhập khẩu" },
                ]}
              />
            </Form.Item>
          )}
        </div>
        {haiLinh ? (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <Form.Item name="retail" label="Giá bán lẻ (đ/lít)" rules={[{ required: true, message: "Nhập giá bán lẻ" }]}>
                <InputNumber style={{ width: "100%" }} min={0} />
              </Form.Item>
              <Form.Item name="discount" label="Chiết khấu tạm tính">
                <InputNumber style={{ width: "100%" }} min={0} />
              </Form.Item>
              <Form.Item label="Giá đặt hàng">
                <div style={{ fontWeight: 700, paddingTop: 4 }}>{retail ? `${fmt(Number(retail) - Number(discount || 0))} đ/lít` : "—"}</div>
              </Form.Item>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignItems: "end" }}>
              <Form.Item name="appendixNo" label="Số phụ lục hợp đồng">
                <Input placeholder="VD 87.2025" />
              </Form.Item>
              <Form.Item name="priceChoice" valuePropName="checked">
                <Checkbox>Cho chọn 2 phương án giá (in mục 6)</Checkbox>
              </Form.Item>
            </div>
          </>
        ) : null}
        <Form.Item name="paymentMethodText" label="Thanh toán" rules={[{ required: true, message: "Nhập thông tin thanh toán" }]}>
          <Input.TextArea rows={hasContent ? 1 : 3} placeholder="Ví dụ: Chuyển khoản" />
        </Form.Item>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 200px", gap: 10, alignItems: "end" }}>
          <Form.Item label="Mẫu đơn" style={{ marginBottom: 8 }} extra={tplPreview && !tplPreview.templates.length ? "NCC chưa có mẫu riêng — in theo mẫu hệ thống." : undefined}>
            <Space.Compact style={{ width: "100%" }}>
              <Select
                loading={tplLoading}
                value={tplId}
                style={{ width: "100%" }}
                onChange={(v) => void loadTemplate(v)}
                options={[
                  ...(tplPreview?.templates ?? []).map((t) => ({ value: t.id, label: `${t.name}${t.isDefault ? " · mặc định" : ""}` })),
                  { value: "SYSTEM", label: haiLinh ? "Mẫu hệ thống (đề nghị mua hàng Hải Linh)" : "Mẫu hệ thống (đơn đặt hàng chung)" },
                ]}
              />
              <Button onClick={() => window.open("/purchase-order-templates", "_blank")}>Quản lý mẫu</Button>
            </Space.Compact>
          </Form.Item>
          <Form.Item name="laycan" label="Laycan" style={{ marginBottom: 8 }}>
            <Input placeholder="VD 01-03/03/2026" />
          </Form.Item>
        </div>
        {hasContent ? (
          <>
            {holes.length ? (
              <Alert type="warning" showIcon style={{ marginBottom: 8 }} message={`Còn chỗ chưa có số liệu: ${holes.join(", ")} — sửa trong câu chữ hoặc bổ sung ở hồ sơ.`} />
            ) : null}
            <Form.Item name="tplTitle" label="Tiêu đề" style={{ marginBottom: 8 }}>
              <Input />
            </Form.Item>
            <Form.Item name="tplBases" label="Căn cứ & thông tin các bên" style={{ marginBottom: 8 }}>
              <Input.TextArea autoSize={{ minRows: 2, maxRows: 8 }} />
            </Form.Item>
            <Form.Item name="tplIntro" label="Câu mở đầu" style={{ marginBottom: 8 }}>
              <Input.TextArea autoSize={{ minRows: 1, maxRows: 2 }} />
            </Form.Item>
            <Form.Item name="tplClauses" label="Điều khoản (mỗi dòng một điều)" style={{ marginBottom: 8 }} extra="Sửa ở đây chỉ áp cho đơn này; muốn đổi lâu dài thì sửa mẫu ở Quản lý mẫu.">
              <Input.TextArea autoSize={{ minRows: 4, maxRows: 12 }} />
            </Form.Item>
            <Form.Item name="tplSignLeft" label="Ô ký nhà cung cấp" style={{ marginBottom: 0 }}>
              <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} />
            </Form.Item>
          </>
        ) : null}
      </Form>
    </Modal>
  );
}

function TermPaymentRequestModal({
  open,
  data,
  loading,
  onCancel,
  onSubmit,
}: {
  open: boolean;
  data: TermPurchaseOrderDetail;
  loading?: boolean;
  onCancel: () => void;
  onSubmit: (payload: Record<string, unknown>) => void;
}) {
  const [form] = Form.useForm();
  const latestStage = stage(data, "ESTIMATE") || stage(data, "FINAL") || stage(data, "BILL_NORMALIZE");
  const activeDocument = (data.termOrderDocuments || []).find((item) => item.status === "ACTIVE");
  // Đề nghị mặc định lấy số "Thu bảo lãnh" của bảng giá; bảng chưa có thu bảo lãnh thì lấy giá trị
  // thanh toán theo đơn hàng. Các số khác chọn nhanh ở dưới ô số tiền.
  const amountOptions = [
    { key: "guarantee", label: "Thu bảo lãnh", value: Number(latestStage?.bankGuaranteeFeeVnd ?? 0) },
    { key: "contract", label: "Giá trị thanh toán theo ĐH", value: Number(latestStage?.contractPaymentAmountVnd ?? 0) },
    { key: "total", label: "Tổng sau VAT", value: Number(latestStage?.totalAmountVnd ?? 0) },
    { key: "order", label: "Đơn đặt hàng", value: Number(activeDocument?.totalAmountVnd ?? 0) },
  ].filter((option) => option.value > 0);
  const defaultOption = amountOptions[0];
  const defaultAmount = defaultOption?.value || data.totalAmount || 0;
  const watchedAmount = Form.useWatch("amountVnd", form);

  useEffect(() => {
    if (!open) return;
    form.setFieldsValue({
      requestNo: `${data.orderNo}-DNTT`,
      requestDate: dayjs(),
      amountVnd: Math.round(Number(defaultAmount || 0)),
      content: `Công ty Thiên Phúc thanh toán tiền hàng cho công ty ${data.supplierName || ""} theo đơn hàng ${data.orderNo}`,
    });
  }, [open, data.orderNo, defaultAmount, form]);

  return (
    <Modal
      open={open}
      title="Lập đề nghị thanh toán"
      width={720}
      onCancel={onCancel}
      okText="Lưu đề nghị"
      cancelText="Hủy"
      confirmLoading={loading}
      onOk={() => {
        form.validateFields().then((values) => {
          onSubmit({
            ...values,
            requestDate: values.requestDate?.format("YYYY-MM-DD"),
            paymentDeadline: values.paymentDeadline?.format("YYYY-MM-DD"),
          });
        });
      }}
    >
      <Space direction="vertical" size={10} style={{ width: "100%" }}>
        <Descriptions size="small" bordered column={2}>
          <Descriptions.Item label="Hồ sơ">{data.orderNo}</Descriptions.Item>
          <Descriptions.Item label="Nhà cung cấp">{data.supplierName || "--"}</Descriptions.Item>
          <Descriptions.Item label="Đơn đặt hàng">{activeDocument?.documentNo || "Chưa có"}</Descriptions.Item>
          <Descriptions.Item label="Số tiền mặc định">
            {fmt(defaultAmount)} đ{defaultOption ? <div style={{ fontSize: 11, color: "#64748b" }}>{defaultOption.label}</div> : null}
          </Descriptions.Item>
        </Descriptions>

        <Form layout="vertical" form={form}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 180px 180px", gap: 8 }}>
            <Form.Item name="requestNo" label="Số đề nghị" rules={[{ required: true, message: "Nhập số đề nghị" }]}>
              <Input />
            </Form.Item>
            <Form.Item name="requestDate" label="Ngày đề nghị" rules={[{ required: true, message: "Chọn ngày" }]}>
              <DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} />
            </Form.Item>
            <Form.Item name="paymentDeadline" label="Hạn thanh toán">
              <DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} />
            </Form.Item>
          </div>
          <Form.Item
            name="amountVnd"
            label="Số tiền đề nghị"
            rules={[{ required: true, message: "Nhập số tiền" }]}
            extra={
              amountOptions.length ? (
                <Space size={[4, 4]} wrap style={{ marginTop: 4 }}>
                  {amountOptions.map((option) => (
                    <Tag.CheckableTag
                      key={option.key}
                      checked={Math.round(Number(watchedAmount ?? 0)) === Math.round(option.value)}
                      onChange={() => form.setFieldValue("amountVnd", Math.round(option.value))}
                    >
                      {option.label}: {fmt(option.value)}
                    </Tag.CheckableTag>
                  ))}
                </Space>
              ) : null
            }
          >
            <InputNumber<number>
              min={0}
              precision={0}
              style={{ width: "100%" }}
              addonAfter="VND"
              formatter={(value) => (value == null || `${value}` === "" ? "" : `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, "."))}
              parser={(value) => Number(String(value || "").replace(/[^\d]/g, ""))}
            />
          </Form.Item>
          <Form.Item name="content" label="Nội dung thanh toán">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Space>
    </Modal>
  );
}

/** Giao nhận xong (CONFIRMED) chưa phải đã vào tồn: kho xác nhận nhập thì mới có stockPostedAt. */
function receiptStatusOf(r: TermGoodsReceipt): { color: string; tone: string; text: string } {
  if (r.status === "VOID") return { color: "red", tone: "#dc2626", text: "Đã hủy" };
  if (r.status === "DRAFT") return { color: "default", tone: "#64748b", text: "Nháp" };
  if (r.stockPostedAt && r.issueHeld) return { color: "gold", tone: "#ca8a04", text: "Đã nhập · chờ mở xuất" };
  if (r.stockPostedAt) return { color: "green", tone: "#16a34a", text: "Đã nhập kho" };
  if (r.stockInRequestedAt) return { color: "orange", tone: "#d97706", text: "Chờ kho nhập" };
  return { color: "blue", tone: "#2563eb", text: "Đã giao nhận" };
}

/** Bước nhập kho của một phiếu giao nhận: xác nhận → yêu cầu nhập kho → kho nhập (→ mở xuất). */
function StockInCell({
  r,
  onConfirm,
  confirming,
  onRequest,
  requesting,
}: {
  r: TermGoodsReceipt;
  onConfirm: (id: string) => void;
  confirming?: boolean;
  onRequest: (id: string) => void;
  requesting?: boolean;
}) {
  if (r.status === "VOID") return <span className="data-grid-empty">—</span>;
  if (r.status === "DRAFT") {
    return (
      <Button size="small" icon={<CheckOutlined />} loading={confirming} onClick={() => onConfirm(r.id)}>
        Xác nhận giao nhận
      </Button>
    );
  }
  if (r.stockPostedAt) {
    return (
      <div className="data-grid-stack">
        <Tag color={r.issueHeld ? "gold" : "green"} style={{ marginInlineEnd: 0, width: "fit-content" }}>
          {r.issueHeld ? "Đã nhập · chờ mở xuất" : "Đã nhập kho"}
        </Tag>
        <span className="data-grid-sub">{date(r.stockPostedAt)}</span>
      </div>
    );
  }
  if (r.stockInRequestedAt) {
    return (
      <div className="data-grid-stack">
        <Tag color="orange" style={{ marginInlineEnd: 0, width: "fit-content" }}>
          Chờ kho nhập
        </Tag>
        <span className="data-grid-sub">
          Gửi {date(r.stockInRequestedAt)} ·{" "}
          <a onClick={() => onRequest(r.id)}>{requesting ? "đang gửi…" : "Nhắc kho"}</a>
        </span>
      </div>
    );
  }
  return (
    <Button size="small" type="primary" icon={<DownloadOutlined />} loading={requesting} style={{ background: "#d97706" }} onClick={() => onRequest(r.id)}>
      Yêu cầu nhập kho
    </Button>
  );
}

function QtyCell({ value, tone }: { value?: number | null; tone?: "loss" }) {
  if (value === null || value === undefined) return <span className="data-grid-empty">—</span>;
  const n = Number(value);
  const color = tone === "loss" && n > 0 ? "#b45309" : undefined;
  return <span className="data-grid-num" style={{ color }}>{fmt(n, 3)}</span>;
}

function DateCell({ value }: { value?: string | null }) {
  return value ? <span className="data-grid-num">{date(value)}</span> : <span className="data-grid-empty">—</span>;
}

function GoodsAndReceiptSection({ mobile, data, onReceive, onOpenReceipt, onConfirm, confirmingId, onRequestStockIn, requestingId, onVoid, voidingId }: { mobile?: boolean; data: TermPurchaseOrderDetail; onReceive: () => void; onOpenReceipt: (receipt: TermGoodsReceipt) => void; onConfirm: (id: string) => void; confirmingId?: string; onRequestStockIn: (id: string) => void; requestingId?: string; onVoid: (id: string) => Promise<unknown>; voidingId?: string }) {
  const receiptByLine = useMemo(() => {
    const map = new Map<string, number>();
    (data.receipts || []).forEach((receipt) => {
      if (!receipt.purchaseOrderLineId || receipt.status !== "CONFIRMED") return;
      map.set(receipt.purchaseOrderLineId, (map.get(receipt.purchaseOrderLineId) || 0) + Number(receipt.qty || 0));
    });
    return map;
  }, [data.receipts]);

  const lineColumns: ColumnsType<TermPurchaseOrderLine> = [
    {
      title: "Sản phẩm",
      key: "product",
      width: 150,
      render: (_, r) => (
        <Tooltip title={r.productName}>
          <span className="data-grid-strong data-grid-clip">{r.productCode || r.productName || "--"}</span>
        </Tooltip>
      ),
    },
    { title: "Kho nhận", dataIndex: "supplierLocationName", width: 140, render: (v) => <span className="data-grid-clip">{v || "--"}</span> },
    { title: "Đặt hàng (L)", dataIndex: "orderedQty", width: 120, align: "right", render: (v) => <QtyCell value={v} /> },
    { title: "Đã lên bồn (L)", key: "received", width: 120, align: "right", render: (_, r) => <QtyCell value={receiptByLine.get(r.id) || 0} /> },
    { title: "Giá tạm (đ/L)", dataIndex: "unitPrice", width: 110, align: "right", render: (v) => <QtyCell value={v} /> },
  ];

  const multiLine = (data.lines?.length || 0) > 1;

  const stockInCell = (r: TermGoodsReceipt) => (
    <StockInCell r={r} onConfirm={onConfirm} confirming={confirmingId === r.id} onRequest={onRequestStockIn} requesting={requestingId === r.id} />
  );
  // Phiếu đã giao nhận mà chưa gửi kho: nhắc nổi bật, bấm một lần gửi hết.
  const notRequested = (data.receipts || []).filter((r) => r.status === "CONFIRMED" && !r.stockInRequestedAt && !r.stockPostedAt);
  const requestAllButton = (
    <Button size="small" type="primary" icon={<DownloadOutlined />} style={{ background: "#d97706" }} onClick={() => notRequested.forEach((r) => onRequestStockIn(r.id))}>
      Yêu cầu nhập kho{notRequested.length > 1 ? ` (${notRequested.length})` : ""}
    </Button>
  );
  const stockInBanner = notRequested.length ? (
    <Alert
      type="warning"
      showIcon
      style={{ margin: "0 0 8px" }}
      message={`${notRequested.length} phiếu đã giao nhận nhưng chưa gửi kho — kho chưa nhập thì hàng chưa vào tồn để bán.`}
      description={mobile ? <div style={{ marginTop: 6 }}>{requestAllButton}</div> : undefined}
      action={mobile ? undefined : requestAllButton}
    />
  ) : null;

  /** Thao tác của một phiếu: desktop dùng icon có tooltip, mobile có chữ để bấm dễ và đọc được. */
  const receiptActions = (r: TermGoodsReceipt, withLabels = false) => {
    const confirmVoid = () =>
      Modal.confirm({
        title: `Hủy phiếu ${r.receiptNo}?`,
        content:
          r.stockPostedAt
            ? "Kho đã nhập phiếu này: hủy sẽ đảo lại tồn kho của phiếu. Sau đó lập phiếu mới với số liệu đúng."
            : r.stockInRequestedAt
              ? "Phiếu đang chờ kho nhập: hủy sẽ rút yêu cầu khỏi hàng chờ của kho."
              : "Phiếu sẽ chuyển sang Đã hủy.",
        okText: "Hủy phiếu",
        okButtonProps: { danger: true },
        cancelText: "Không",
        onOk: () => onVoid(r.id),
      });
    const items = [
      { key: "open", label: r.status === "VOID" ? "Xem phiếu" : "Sửa phiếu", icon: r.status === "VOID" ? <EyeOutlined /> : <EditOutlined />, onClick: () => onOpenReceipt(r) },
      r.sourceFileUrl ? { key: "file", label: "Xem chứng từ", icon: <PaperClipOutlined />, onClick: () => window.open(r.sourceFileUrl!, "_blank") } : null,
      r.status !== "VOID" ? { key: "void", label: "Hủy phiếu", icon: <StopOutlined />, danger: true, loading: voidingId === r.id, onClick: confirmVoid } : null,
    ].filter((item): item is NonNullable<typeof item> => Boolean(item));

    if (withLabels) {
      return (
        <Space direction="vertical" size={4} style={{ alignItems: "flex-start" }}>
          {items.map((item) => (
            <Button key={item.key} size="small" type="text" icon={item.icon} danger={"danger" in item && item.danger} loading={"loading" in item && item.loading} onClick={item.onClick}>
              {item.label}
            </Button>
          ))}
        </Space>
      );
    }
    return (
      <Space size={0}>
        {items.map((item) => (
          <Tooltip key={item.key} title={item.label}>
            <Button size="small" type="text" aria-label={item.label} icon={item.icon} danger={"danger" in item && item.danger} loading={"loading" in item && item.loading} onClick={item.onClick} />
          </Tooltip>
        ))}
      </Space>
    );
  };

  const receiptColumns: ColumnsType<TermGoodsReceipt> = [
    {
      title: "Phiếu",
      key: "receipt",
      fixed: "left",
      width: 150,
      render: (_, r) => {
        const status = receiptStatusOf(r);
        return (
          <div className="data-grid-stack">
            <a className="data-grid-strong data-grid-clip" onClick={() => onOpenReceipt(r)}>{r.receiptNo}</a>
            <span className="data-grid-sub data-grid-clip">
              {date(r.receiptDate)} · <span style={{ color: status.tone }}>{status.text}</span>
              {multiLine && r.productCode ? ` · ${r.productCode}` : ""}
            </span>
          </div>
        );
      },
    },
    {
      title: "Bill nhà máy",
      children: [
        { title: "Ngày", dataIndex: "billDate", width: 90, render: (v) => <DateCell value={v} /> },
        { title: "Thùng", dataIndex: "factoryBarrelQty", width: 90, align: "right", render: (v) => <QtyCell value={v} /> },
        { title: "Thực tế (L)", dataIndex: "billQty", width: 100, align: "right", render: (v, r) => <QtyCell value={v ?? r.qty} /> },
        { title: "15°C (L15)", dataIndex: "billQtyV15", width: 100, align: "right", render: (v) => <QtyCell value={v} /> },
      ],
    },
    {
      title: "Lên bồn kho",
      children: [
        { title: "Ngày", dataIndex: "tankDate", width: 90, render: (v) => <DateCell value={v} /> },
        { title: "Thực tế (L)", dataIndex: "tankQty", width: 100, align: "right", render: (v, r) => <QtyCell value={v ?? r.qty} /> },
        { title: "15°C (L15)", dataIndex: "tankQtyV15", width: 100, align: "right", render: (v) => <QtyCell value={v} /> },
      ],
    },
    {
      title: "Hao hụt bill → bồn",
      children: [
        {
          title: "Thực tế (L)",
          dataIndex: "billToTankLossQty",
          width: 95,
          align: "right",
          render: (v, r) => <QtyCell tone="loss" value={v ?? Math.max(Number(r.billQty ?? r.qty) - Number(r.tankQty ?? r.qty), 0)} />,
        },
        { title: "15°C (L15)", dataIndex: "billToTankLossQtyV15", width: 95, align: "right", render: (v) => <QtyCell tone="loss" value={v} /> },
      ],
    },
    {
      title: "Rút tạm tính (L)",
      dataIndex: "temporaryWithdrawQty",
      width: 115,
      align: "right",
      render: (v, r) => (
        <span className="data-grid-strong">
          <QtyCell value={v ?? r.standardQtyV15 ?? r.qty} />
        </span>
      ),
    },
    ...(hasVesselTransport(data) ? [{
      title: "So sánh hao hụt (L15)", key: "lossRateComparison", width: 310,
      render: (_: unknown, receipt: TermGoodsReceipt) => <TermReceiptLossComparison order={data} receipt={receipt} compact />,
    }] : []),
    {
      title: "Nhập kho",
      key: "stockIn",
      fixed: "right",
      width: 170,
      render: (_, r) => stockInCell(r),
    },
    {
      title: "",
      key: "actions",
      fixed: "right",
      width: 84,
      align: "center",
      render: (_, r) => receiptActions(r),
    },
  ];

  if (mobile) {
    return (
      <div>
        <MobileList>
          {(data.lines || []).map((line) => (
            <MobileListItem
              key={line.id}
              title={line.productCode || line.productName || "--"}
              description={<span>{line.supplierLocationName || "--"}</span>}
            >
              <MobileListValues
                items={[
                  { label: "Đặt hàng", value: `${fmt(line.orderedQty)} L` },
                  { label: "Đã lên bồn", value: `${fmt(receiptByLine.get(line.id) || 0)} L` },
                  { label: "Giá tạm", value: line.unitPrice == null ? "--" : `${fmt(line.unitPrice, 2)} đ/L` },
                ]}
              />
            </MobileListItem>
          ))}
        </MobileList>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "10px 0 6px" }}>
          <span style={{ fontWeight: 600 }}>Phiếu giao nhận ({data.receipts?.length || 0})</span>
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={onReceive}>
            Tạo phiếu
          </Button>
        </div>
        {stockInBanner}
        {(data.receipts || []).length ? (
          <MobileList>
            {(data.receipts || []).map((r) => {
              const status = receiptStatusOf(r);
              return (
                <MobileListItem
                  key={r.id}
                  title={r.receiptNo}
                  status={<Tag color={status.color}>{status.text}</Tag>}
                  description={
                    <>
                      <span>{date(r.receiptDate)}</span>
                      {r.billDate ? <span>Bill {date(r.billDate)}</span> : null}
                      {r.tankDate ? <span>Bồn {date(r.tankDate)}</span> : null}
                    </>
                  }
                  detailsTitle={`Phiếu ${r.receiptNo}`}
                  moreLabel={`Thao tác phiếu ${r.receiptNo}`}
                  details={receiptActions(r, true)}
                >
                  <MobileListValues
                    items={[
                      { label: "Thùng tại NM", value: r.factoryBarrelQty == null ? "--" : fmt(r.factoryBarrelQty, 3) },
                      { label: "Bill (L)", value: fmt(r.billQty ?? r.qty, 3) },
                      { label: "Bill (L15)", value: r.billQtyV15 == null ? "--" : fmt(r.billQtyV15, 3) },
                      { label: "Lên bồn (L)", value: fmt(r.tankQty ?? r.qty, 3) },
                      { label: "Lên bồn (L15)", value: r.tankQtyV15 == null ? "--" : fmt(r.tankQtyV15, 3) },
                      { label: "Hao hụt (L)", value: fmt(r.billToTankLossQty, 3) },
                      { label: "Hao hụt (L15)", value: r.billToTankLossQtyV15 == null ? "--" : fmt(r.billToTankLossQtyV15, 3) },
                      { label: "Rút tạm tính (L)", value: fmt(r.temporaryWithdrawQty ?? r.standardQtyV15 ?? r.qty, 3) },
                    ]}
                  />
                  <TermReceiptLossComparison order={data} receipt={r} compact />
                  <div style={{ marginTop: 6 }}>{stockInCell(r)}</div>
                </MobileListItem>
              );
            })}
          </MobileList>
        ) : (
          <Text type="secondary" style={{ fontSize: 12 }}>Chưa có phiếu giao nhận</Text>
        )}
      </div>
    );
  }

  return (
    <div>
      <CommonTable<TermPurchaseOrderLine>
        tableKey="purchase-term-detail-lines"
        rowKey="id"
        columns={lineColumns}
        dataSource={data.lines || []}
        pagination={false}
      />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "10px 0 6px" }}>
        <span style={{ fontWeight: 600 }}>
          Phiếu giao nhận{" "}
          <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
            ({data.receipts?.length || 0})
          </Text>
        </span>
        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={onReceive}>
          Tạo phiếu giao nhận
        </Button>
      </div>
      {stockInBanner}
      <CommonTable<TermGoodsReceipt>
        tableKey="purchase-term-detail-receipts"
        rowKey="id"
        columns={receiptColumns}
        dataSource={data.receipts || []}
        pagination={false}
        locale={{ emptyText: "Chưa có phiếu giao nhận" }}
      />
    </div>
  );
}

type PricingStageRow = { kind: PricingKind; title: string; stage?: TermPricingStage; disabled?: boolean };

function PricingSection({ mobile, estimate, bill, final, boss, latest, hasConfirmedReceipt, canSkipEstimate, onCreate }: { mobile?: boolean; estimate?: TermPricingStage; bill?: TermPricingStage; final?: TermPricingStage; boss?: TermPricingStage; latest?: TermPricingStage; hasConfirmedReceipt: boolean; canSkipEstimate?: boolean; onCreate: (kind: PricingKind) => void }) {
  const rows: PricingStageRow[] = [
    { kind: "ESTIMATE", title: "Bảng tạm tính", stage: estimate },
    { kind: "BILL_NORMALIZE", title: "Bảng xuất hóa đơn", stage: bill, disabled: (!estimate && !canSkipEstimate) || !hasConfirmedReceipt },
    { kind: "FINAL", title: "Bảng chính thức", stage: final, disabled: !bill },
    { kind: "BOSS_SHEET", title: "Bảng sếp", stage: boss, disabled: !hasConfirmedReceipt },
  ];
  const actionButton = (row: PricingStageRow) => (
    <Button size="small" type={row.stage ? "default" : "primary"} ghost={!row.stage && !row.disabled} disabled={row.disabled} onClick={() => onCreate(row.kind)}>
      {row.stage ? "Xem" : "Lập"}
    </Button>
  );

  const columns: ColumnsType<PricingStageRow> = [
    {
      title: "Bảng giá",
      key: "title",
      width: 190,
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-strong data-grid-clip">{row.title}</span>
          <span className="data-grid-sub" style={{ color: row.stage ? "#16a34a" : undefined }}>
            {row.stage ? "Đã lập" : row.disabled ? "Chưa đủ điều kiện" : "Chưa lập"}
          </span>
        </div>
      ),
    },
    { title: "Đơn giá (đ/L)", key: "unit", width: 130, align: "right", render: (_, row) => <QtyCell value={row.stage?.unitVndPerLiter == null ? null : Math.round(row.stage.unitVndPerLiter * 100) / 100} /> },
    { title: "Tổng tiền (đ)", key: "total", width: 160, align: "right", render: (_, row) => <QtyCell value={row.stage?.totalAmountVnd == null ? null : Math.round(row.stage.totalAmountVnd)} /> },
    { title: "Tỷ giá", key: "fx", width: 110, align: "right", render: (_, row) => <QtyCell value={row.stage?.fxRate} /> },
    { title: "MOPS (USD/thùng)", key: "mops", width: 140, align: "right", render: (_, row) => <QtyCell value={row.stage?.mopsAvgUsdPerBbl} /> },
    { title: "", key: "action", width: 80, align: "center", render: (_, row) => actionButton(row) },
  ];

  const latestTitle = latest ? `Bảng giá mới nhất: ${stageTitle(latest.stageType as PricingKind)}` : null;

  if (mobile) {
    return (
      <div>
        <MobileList>
          {rows.map((row) => (
            <MobileListItem
              key={row.kind}
              title={row.title}
              status={row.stage ? <Tag color="green">Đã lập</Tag> : <Tag>{row.disabled ? "Chưa đủ điều kiện" : "Chưa lập"}</Tag>}
            >
              {row.stage ? (
                <MobileListValues
                  items={[
                    { label: "Đơn giá", value: row.stage.unitVndPerLiter == null ? "--" : `${fmt(row.stage.unitVndPerLiter, 2)} đ/L` },
                    { label: "Tổng tiền", value: row.stage.totalAmountVnd == null ? "--" : `${fmt(row.stage.totalAmountVnd)} đ` },
                    { label: "Tỷ giá", value: row.stage.fxRate == null ? "--" : fmt(row.stage.fxRate, 2) },
                  ]}
                />
              ) : null}
              <div style={{ marginTop: 4 }}>{actionButton(row)}</div>
            </MobileListItem>
          ))}
        </MobileList>
        {latest ? (
          <div style={{ marginTop: 10 }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{latestTitle}</div>
            <MobileList>
              <MobileListItem title={stageTitle(latest.stageType as PricingKind)}>
                <MobileListValues
                  items={(latest.sheetRows || []).map((row) => ({
                    label: row.label,
                    value: row.calculatedValue == null ? "--" : `${fmt(row.calculatedValue, row.unit?.includes("USD") ? 6 : 0)}${row.unit ? ` ${row.unit}` : ""}`,
                  }))}
                />
              </MobileListItem>
            </MobileList>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <CommonTable<PricingStageRow> tableKey="purchase-term-detail-pricing" rowKey="kind" columns={columns} dataSource={rows} pagination={false} />
      {latest ? (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>{latestTitle}</div>
          <TermPricingSheetTable rows={latest.sheetRows || []} />
        </div>
      ) : null}
    </div>
  );
}

function PricingSheetViewModal({
  stage,
  data,
  onClose,
  onRecalculate,
}: {
  stage: TermPricingStage | null;
  data: TermPurchaseOrderDetail;
  onClose: () => void;
  onRecalculate: (kind: PricingKind) => void;
}) {
  if (!stage) return null;

  const kind = stage.stageType as PricingKind;
  // Bảng chính thức Hải Linh: in theo mẫu NCC (bảng tính giá chính thức lô hàng, biên bản điều chỉnh hóa đơn).
  const hl = haiLinhPrintable(data, stage);

  return (
    <Modal
      open
      width="min(1180px, calc(100vw - 32px))"
      title={stageTitle(kind)}
      onCancel={onClose}
      footer={[
        ...(hl
          ? [
              <Button key="hl-print" icon={<PrinterOutlined />} onClick={() => printHaiLinhOfficialSheet(data, hl.sheet, [hl.invoice])}>
                In theo mẫu NCC
              </Button>,
              <Button
                key="hl-adj"
                icon={<PrinterOutlined />}
                disabled={!hl.invoice.result?.diffBeforeVat}
                onClick={() => printHaiLinhAdjustment(data, hl.sheet, hl.invoice)}
              >
                In BB điều chỉnh HĐ
              </Button>,
            ]
          : []),
        <Button key="close" onClick={onClose}>
          Đóng
        </Button>,
        <Button key="recalculate" type="primary" onClick={() => onRecalculate(kind)}>
          {kind === "FINAL" ? "Điều chỉnh bảng chính thức" : "Sửa bảng giá"}
        </Button>,
      ]}
      centered
      styles={{ body: { paddingTop: 8, maxHeight: "calc(100vh - 220px)", overflowY: "auto", overflowX: "hidden" } }}
    >
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <Tag color="blue">Đơn giá {stage.unitVndPerLiter == null ? "--" : `${fmt(stage.unitVndPerLiter, 2)} đ/L`}</Tag>
        <Tag color="green">Tổng tiền {stage.totalAmountVnd == null ? "--" : `${fmt(stage.totalAmountVnd)} đ`}</Tag>
        {stage.fxRate ? <Tag>Tỷ giá {fmt(stage.fxRate, 2)}</Tag> : null}
        {stage.mopsAvgUsdPerBbl ? <Tag>MOPS {fmt(stage.mopsAvgUsdPerBbl, 3)} USD/bbl</Tag> : null}
      </div>

      {stage.sheetRows?.length ? (
        <TermPricingSheetTable rows={stage.sheetRows} />
      ) : (
        <Empty description="Bảng giá này chưa có dòng chi tiết để hiển thị." />
      )}
    </Modal>
  );
}

function PrintPanel({ documents, onPrint }: { documents: TermPrintDocument[]; onPrint: (doc: TermPrintDocument) => void }) {
  return (
    <div>
      <Space direction="vertical" size={5} style={{ width: "100%" }}>
        {documents.map((doc) => (
          <Button key={doc.key} block icon={<PrinterOutlined />} disabled={doc.status !== "READY"} onClick={() => onPrint(doc)} size="small" style={{ height: 36, textAlign: "left", justifyContent: "flex-start", paddingInline: 8 }}>
            <span>
              <span style={{ display: "block", fontWeight: 800 }}>{doc.title}</span>
              <span style={{ fontSize: 11, color: "#64748b" }}>{doc.status === "READY" ? "Sẵn sàng in" : "Chưa đủ dữ liệu"}</span>
            </span>
          </Button>
        ))}
      </Space>
    </div>
  );
}

function termPaymentStatus(data: TermPurchaseOrderDetail) {
  const requests = (data.termPaymentRequests || []).filter(
    (request) => request.status !== "CANCELLED",
  );
  if (!requests.length) {
    return { text: "Chưa lập đề nghị thanh toán", color: "default" };
  }

  const batchItems = requests.flatMap((request) => request.batchItems || []);
  if (requests.some((request) => request.status === "PAID")) {
    return { text: "Đã thanh toán", color: "green" };
  }
  if (requests.some((request) => request.status === "PARTIALLY_PAID")) {
    return { text: "Thanh toán một phần", color: "gold" };
  }
  if (
    batchItems.some(
      (item) =>
        item.status === "PAID" ||
        item.status === "PARTIALLY_PAID" ||
        !!item.bankTransactionId,
    )
  ) {
    return { text: "Đã có sao kê thanh toán", color: "green" };
  }
  /* Đề nghị có kế hoạch thanh toán giữ trạng thái "đã duyệt" trong lúc chi từng đợt, nên tiến độ
     bảng kê đọc từ trạng thái dòng bảng kê chứ không chỉ từ trạng thái đề nghị. */
  if (requests.some((request) => request.status === "SENT_TO_BANK") || batchItems.some((item) => item.status === "SENT")) {
    return { text: "Đã gửi ngân hàng, chưa thanh toán", color: "blue" };
  }
  if (requests.some((request) => request.status === "IN_BATCH") || batchItems.some((item) => item.status === "PENDING")) {
    return { text: "Đã vào bảng kê, chờ gửi ngân hàng", color: "cyan" };
  }
  if (requests.some((request) => request.status === "BANK_RETURNED")) {
    return { text: "Ngân hàng trả lại, cần gửi lại", color: "red" };
  }
  // Chi tiền không chờ kế hoạch; kế hoạch chi của ngân hàng chỉ ghi kèm để biết.
  const open = requests.filter((request) => !["PAID", "CANCELLED", "BANK_RETURNED"].includes(request.status));
  const planNote = open.some((request) => !request.plan || request.plan.status === "DRAFT" || request.plan.status === "REJECTED")
    ? " · ngân hàng chưa gửi kế hoạch chi"
    : open.some((request) => request.plan?.status === "PENDING_APPROVAL")
      ? " · kế hoạch chi chờ GĐ duyệt"
      : "";
  return { text: `Chờ ngân hàng chi (lập bảng kê)${planNote}`, color: "orange" };
}

/* Đề nghị bị ngân hàng trả lại hoặc giám đốc từ chối: hiện lý do và cho mua hàng gửi lại. */
function ReturnedPaymentRequest({ data }: { data: TermPurchaseOrderDetail }) {
  const resubmit = useResubmitTermPaymentRequest(data.id);
  const request = (data.termPaymentRequests || []).find(
    (item) => item.status === "BANK_RETURNED" || item.status === "DIRECTOR_REJECTED",
  );
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState("");
  if (!request) return null;
  const reason = request.status === "BANK_RETURNED" ? request.returnedReason : request.approvalNote;
  const openModal = () => {
    setAmount(Number(request.amountVnd));
    setNote("");
    setOpen(true);
  };
  return (
    <div style={{ marginTop: 6 }}>
      {reason ? <div style={{ color: "#c0392b", fontSize: 12, marginBottom: 4 }}>Lý do: {reason}</div> : null}
      <Button size="small" onClick={openModal}>
        Gửi lại đề nghị
      </Button>
      <Modal
        open={open}
        title={`Gửi lại đề nghị ${request.requestNo}`}
        okText="Gửi lại"
        cancelText="Đóng"
        confirmLoading={resubmit.isPending}
        onCancel={() => setOpen(false)}
        onOk={() => {
          if (!amount || amount <= 0) return void message.error("Nhập số tiền đề nghị");
          resubmit.mutate(
            { requestId: request.id, amountVnd: amount, note: note.trim() || undefined },
            { onSuccess: () => setOpen(false) },
          );
        }}
        width={440}
        destroyOnHidden
      >
        <div style={{ marginBottom: 4, fontSize: 12 }}>Số tiền đề nghị (đ)</div>
        <InputNumber
          min={0}
          precision={0}
          value={amount}
          onChange={(value) => setAmount(value == null ? null : Number(value))}
          formatter={(value) => (value == null || `${value}` === "" ? "" : fmt(Number(value)))}
          parser={(value) => Number(String(value || "").replace(/[^\d-]/g, ""))}
          style={{ width: "100%", marginBottom: 10 }}
        />
        <div style={{ marginBottom: 4, fontSize: 12 }}>Ghi chú cho ngân hàng</div>
        <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Đã bổ sung / chỉnh sửa gì so với lần trước" />
        <div style={{ marginTop: 8, fontSize: 12, color: "#8a8f98" }}>
          Đổi số tiền thì ngân hàng phải chỉnh lại các đợt của kế hoạch cho khớp trước khi trình duyệt.
        </div>
      </Modal>
    </div>
  );
}

function SummaryPanel({ data }: { data: TermPurchaseOrderDetail }) {
  const paymentStatus = termPaymentStatus(data);
  return (
    <div>
      <Descriptions size="small" column={1}>
        <Descriptions.Item label="Nhà cung cấp">{data.supplierName || "--"}</Descriptions.Item>
        <Descriptions.Item label="Mã NCC">{data.supplierCode || "--"}</Descriptions.Item>
        <Descriptions.Item label="Kho nhận">{data.supplierLocationName || data.deliveryLocation || "--"}</Descriptions.Item>
        <Descriptions.Item label="Tổng lượng">{fmt(data.totalQty)} L</Descriptions.Item>
        <Descriptions.Item label="Tạm tính">{fmt(data.totalAmount)} đ</Descriptions.Item>
        <Descriptions.Item label="Thanh toán">
          <div>
            <Tag color={paymentStatus.color}>{paymentStatus.text}</Tag>
            <ReturnedPaymentRequest data={data} />
          </div>
        </Descriptions.Item>
        <Descriptions.Item label="Premium">{data.termPremiumUsdPerBbl == null ? "--" : fmt(data.termPremiumUsdPerBbl, 6) + " USD/bbl"}</Descriptions.Item>
        <Descriptions.Item label="Ghi chú">{data.note || "--"}</Descriptions.Item>
      </Descriptions>
    </div>
  );
}
function fallbackDocuments(data: TermPurchaseOrderDetail): TermPrintDocument[] {
  const hasEstimate = !!stage(data, "ESTIMATE");
  const hasBill = !!stage(data, "BILL_NORMALIZE");
  const hasFinal = !!stage(data, "FINAL");
  const hasReceipt = (data.receipts || []).some((x) => x.status === "CONFIRMED");
  const isOrderGenerated = (data.termOrderDocuments || []).some((doc) => doc.status === "ACTIVE") || data.status !== "DRAFT";
  const hasPaymentRequest = (data.termPaymentRequests || []).some((request) => request.status !== "CANCELLED");
  return [
    { key: "APPENDIX", title: "Phụ lục hợp đồng", status: data.contractNo ? "READY" : "WAITING" },
    { key: "ESTIMATE_PRICE", title: "Bảng giá tạm tính", status: hasEstimate ? "READY" : "WAITING" },
    { key: "PURCHASE_ORDER", title: "Đơn đặt hàng", status: isOrderGenerated ? "READY" : "WAITING" },
    { key: "BILL_PRICE", title: "Bảng xuất hóa đơn", status: hasBill ? "READY" : "WAITING" },
    { key: "OFFICIAL_PRICE", title: "Bảng chính thức", status: hasFinal ? "READY" : "WAITING" },
    { key: "PAYMENT_REQUEST", title: "Phiếu đề nghị thanh toán", status: hasPaymentRequest ? "READY" : "WAITING" },
    { key: "DELIVERY_MINUTES", title: "Biên bản giao nhận", status: hasReceipt ? "READY" : "WAITING" },
  ];
}

/** Cột "Đơn đặt hàng" của khung Bảng giá (Hải Linh không có tạm tính lần 1/2). */
function haiLinhOrderColumn(data: TermPurchaseOrderDetail): TermPricingStage | null {
  const doc = (data.termOrderDocuments || []).find((d) => d.status === "ACTIVE");
  if (!doc) return null;
  const qty = Number(doc.totalQtyLiter) || 0;
  const total = Number(doc.totalAmountVnd) || 0;
  const vat = Number(doc.vatRate) || 0;
  return {
    stageType: "ESTIMATE",
    tankQtyLiter: qty,
    unitVndPerLiter: qty ? total / (1 + vat / 100) / qty : null,
    totalAmountVnd: total,
    contractPaymentAmountVnd: total,
  } as unknown as TermPricingStage;
}

/** Dữ liệu in theo mẫu Hải Linh từ bảng chính thức đã lưu (các dòng bảng + số tạm tính lúc lưu). */
function haiLinhPrintable(data: TermPurchaseOrderDetail, stage: TermPricingStage) {
  const snap = (stage.inputSnapshot ?? {}) as Record<string, any>;
  if (stage.stageType !== "FINAL" || snap.source !== "HAI_LINH" || !stage.sheetRows?.length) return null;
  const rows = stage.sheetRows.map((r) => ({ code: r.code ?? "", label: r.label, unit: r.unit ?? "", value: r.calculatedValue == null ? 0 : Number(r.calculatedValue) }));
  const val = (code: string) => rows.find((r) => r.code === code)?.value ?? 0;
  const lot = snap.lot ?? {};
  const provisional = snap.provisionalBeforeVat ?? null;
  const amount = val("amount");
  const sheet = { params: { vatRate: Number(snap.vatRate ?? 0) }, cargo: { vesselName: snap.vesselName ?? null, billDate: snap.billDate ?? null } } as any;
  const invoice = {
    id: stage.id,
    invoiceNo: null,
    invoiceSymbol: null,
    invoiceDate: null,
    qtyActual: Number(lot.qtyActual ?? stage.tankQtyLiter ?? 0),
    provisionalAmountBeforeVat: provisional,
    provisionalVatAmount: snap.provisionalVat ?? null,
    result: {
      rows,
      amountBeforeVat: amount,
      vatAmount: val("vat"),
      totalAmount: val("total"),
      unitVndPerLiter: val("unitPerLiter"),
      diffBeforeVat: provisional == null || snap.keepDiscount ? null : amount - provisional,
    },
  } as any;
  return { sheet, invoice };
}

/** Hải Linh: các hồ sơ khác cùng một đề nghị mua hàng (mỗi sản phẩm một hồ sơ). */
function HaiLinhGroupNotice({ orderId }: { orderId: string }) {
  const sheet = useHaiLinhSheet(orderId).data;
  if (!sheet?.groupOrders?.length) return null;
  return (
    <Alert
      type="info"
      showIcon
      style={{ marginBottom: 8 }}
      message={
        <span>
          Cùng đề nghị mua hàng với:{" "}
          {sheet.groupOrders.map((o, i) => (
            <span key={o.id}>
              {i ? ", " : ""}
              <a href={`/purchase-terms/${o.id}`}>{o.orderNo}</a> ({o.productName} · {fmt(o.qty)} L)
            </span>
          ))}
        </span>
      }
    />
  );
}
