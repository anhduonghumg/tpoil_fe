import React, { useMemo, useState } from "react";
import { Button, DatePicker, Dropdown, Empty, Form, Input, Modal, Pagination, Select, Space, Tabs, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { FilterOutlined, MoreOutlined, PlusOutlined, SearchOutlined, SyncOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useSearchParams } from "react-router-dom";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { FilterTags, RefreshButton, type ActiveFilterTag } from "../../../shared/ui/TableFilter";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { notify } from "../../../shared/lib/notification";
import { useBankAccountsOptions, useCreateTermPaymentBatch, useGeneralPaymentRequests, usePaymentPlanAction, usePaymentPlanRequests, usePaymentQueue } from "../hooks";
import type { PaymentQueueRow, QueueSource, QueueStage } from "../types";
import { SOURCE_META, STAGE_META, accountText, dateText, flagChips, formatMoney, sourceTag } from "../lib/format";
import { PaymentPlanDrawer, type PaymentPlanDrawerMode } from "./PaymentPlanDrawer";
import { CommercialPaymentModal } from "./CommercialPaymentModal";
import { GeneralDecisionModal, GeneralPaymentModal, type GeneralDecisionAction } from "./GeneralPaymentModals";
import { InsurancePaymentModal } from "../../operations/insurance-payments/InsurancePaymentModal";
import { GeneralPaymentCreateModal } from "./GeneralPaymentCreateModal";
import { TermBatchDrawer } from "./TermBatchDrawer";
import { TargetMatchDrawer } from "./TargetMatchDrawer";
import { PaymentsListModal } from "./PaymentsListModal";
import { UndoReasonModal, type UndoRequest } from "./UndoReasonModal";
import "../../../shared/ui/data-grid.css";
import "../banking.css";

const BANK_STAGES: QueueStage[] = ["PLAN", "APPROVAL", "PAY", "MATCH", "RETURNED", "DONE"];
/** Bước có việc của ngân hàng: tô cam khi còn tồn. */
const ATTENTION: QueueStage[] = ["PLAN", "PAY", "MATCH"];
const CANCELLABLE = ["PENDING_BANK_PLAN", "PENDING_DIRECTOR_APPROVAL", "DIRECTOR_REJECTED", "BANK_RETURNED", "BANK_VERIFIED", "APPROVED"];
/* Đề nghị còn chờ chi: ngân hàng lập / sửa kế hoạch được bất cứ lúc nào (kế hoạch không chặn chi). */
const PLANNABLE = ["APPROVED", "PARTIALLY_PAID", "BANK_VERIFIED", "PENDING_BANK_PLAN", "PENDING_DIRECTOR_APPROVAL", "DIRECTOR_REJECTED", "IN_BATCH", "SENT_TO_BANK"];

const isOverdue = (row: PaymentQueueRow) => row.flags.includes("OVERDUE");

/** Số tiền đúng nghĩa của từng bước: chờ chi = còn phải chi; chờ khớp = đã chi chưa khớp. */
const stageAmount = (row: PaymentQueueRow, stage: QueueStage) =>
  stage === "PAY" ? row.remainingAmount : stage === "MATCH" ? row.unmatchedAmount : row.amount;

/**
 * Chi tiền: một bảng cho mọi nguồn (TM lô, TM lẻ, TERM, chi khác), mỗi dòng một đợt chi, tab theo
 * bước. mode="approval" là màn Duyệt chi của giám đốc (chỉ bước chờ duyệt).
 */
export function PaymentQueueView({ mode = "bank" }: { mode?: "bank" | "approval" }) {
  const mobile = useIsMobile();
  const { can } = useCan();
  const canApprove = can(PERMS.PURCHASES_PAYMENT_REQUESTS_APPROVE);
  // Kế toán trưởng duyệt đề nghị thanh toán phí bảo hiểm (đề nghị chi khác có nguồn là dòng bảo hiểm).
  const canApproveInsurance = can(PERMS.OPERATIONS_PAYMENT_REQUESTS_APPROVE);
  const isInsurance = (row: PaymentQueueRow) => row.source === "GENERAL" && row.sourceType === "SHIP_CHARTER_INSURANCE";
  const canApproveRow = (row: PaymentQueueRow) => (isInsurance(row) ? canApprove || canApproveInsurance : canApprove);
  const [insuranceView, setInsuranceView] = useState<string | null>(null);
  const canOperate = can(PERMS.BANKING_UPDATE) || can(PERMS.BANKING_CREATE);
  const [searchParams, setSearchParams] = useSearchParams();
  const queueQuery = usePaymentQueue();
  const plansQuery = usePaymentPlanRequests();
  const generalQuery = useGeneralPaymentRequests();
  const planAction = usePaymentPlanAction();
  const createBatch = useCreateTermPaymentBatch();

  const [searchText, setSearchText] = useState("");
  const [keyword, setKeyword] = useState("");
  const [mobilePage, setMobilePage] = useState(1);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchDate, setBatchDate] = useState(dayjs());
  const [batchAccountId, setBatchAccountId] = useState<string>();
  const companyAccountsQuery = useBankAccountsOptions();
  const [createOpen, setCreateOpen] = useState(false);
  const [planTarget, setPlanTarget] = useState<{ id: string; mode: PaymentPlanDrawerMode } | null>(null);
  const [payTarget, setPayTarget] = useState<{ requestId: string; lineId: string | null } | null>(null);
  const [generalPayId, setGeneralPayId] = useState<string | null>(null);
  const [decision, setDecision] = useState<{ id: string; action: GeneralDecisionAction } | null>(null);
  const [batchId, setBatchId] = useState<string>();
  const [matchRow, setMatchRow] = useState<PaymentQueueRow | null>(null);
  const [paymentsOf, setPaymentsOf] = useState<PaymentQueueRow | null>(null);
  const [undo, setUndo] = useState<UndoRequest | null>(null);
  const [reason, setReason] = useState<{ row: PaymentQueueRow; action: "return" | "revise" } | null>(null);
  const [reasonForm] = Form.useForm();

  const counts = queueQuery.data?.counts;
  const stages = mode === "approval" ? (["APPROVAL"] as QueueStage[]) : BANK_STAGES;
  const stageParam = searchParams.get("stage") as QueueStage | null;
  const stage: QueueStage =
    mode === "approval"
      ? "APPROVAL"
      : stageParam && stages.includes(stageParam)
        ? stageParam
        : (ATTENTION.find((item) => (counts?.[item] ?? 0) > 0) ?? "PAY");
  /* Link cũ còn dùng source=commercial / term: chỉ nhận đúng mã nguồn, không thì bỏ lọc. */
  const sourceParam = searchParams.get("source")?.toUpperCase();
  const sourceFilter = sourceParam && SOURCE_META[sourceParam] ? (sourceParam as QueueSource) : undefined;
  const accountFilter = searchParams.get("account") ?? undefined;

  const setParam = (key: string, value?: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
    setSelectedKeys([]);
    setMobilePage(1);
  };

  const allRows = queueQuery.data?.rows ?? [];
  const rows = useMemo(() => {
    const word = keyword.trim().toLocaleLowerCase("vi");
    return allRows.filter((row) => {
      if (!row.stages.includes(stage)) return false;
      // Màn Duyệt chi: người chỉ có quyền duyệt bảo hiểm (KTT) chỉ thấy đề nghị bảo hiểm.
      if (mode === "approval" && !canApprove && canApproveInsurance && !isInsurance(row)) return false;
      if (sourceFilter && row.source !== sourceFilter) return false;
      if (accountFilter && row.sourceAccount?.id !== accountFilter) return false;
      if (!word) return true;
      return [row.orderNo, row.requestNo, row.partyCode, row.partyName, row.content, row.batch?.batchNo].filter(Boolean).join(" ").toLocaleLowerCase("vi").includes(word);
    });
  }, [allRows, stage, sourceFilter, accountFilter, keyword, mode, canApprove, canApproveInsurance]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalAmount = rows.reduce((sum, row) => sum + stageAmount(row, stage), 0);
  const accountOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of allRows) if (row.sourceAccount) map.set(row.sourceAccount.id, accountText(row.sourceAccount));
    return [...map].map(([value, label]) => ({ value, label }));
  }, [allRows]);

  const planRequest = planTarget ? (plansQuery.data ?? []).find((item) => item.id === planTarget.id) ?? null : null;
  const payRequest = payTarget ? (plansQuery.data ?? []).find((item) => item.id === payTarget.requestId) ?? null : null;
  const generalOf = (id?: string | null) => (id ? (generalQuery.data ?? []).find((item) => item.id === id) ?? null : null);
  const commercialOf = (id?: string | null) => (id ? (plansQuery.data ?? []).find((item) => item.id === id) ?? null : null);

  /* Lập bảng kê TERM từ các đợt đã chọn ở tab Chờ chi. */
  const batchable = (row: PaymentQueueRow) => stage === "PAY" && row.source === "TERM" && !row.batch;
  const selectedRows = rows.filter((row) => selectedKeys.includes(row.key));
  const openBatch = (picked: PaymentQueueRow[]) => {
    // Tài khoản trong kế hoạch chỉ là dự kiến: mặc định theo đợt nếu cùng một tài khoản, người dùng đổi được.
    const accounts = [...new Set(picked.map((row) => row.sourceAccount?.id).filter(Boolean))] as string[];
    setBatchAccountId(accounts.length === 1 ? accounts[0] : undefined);
    setSelectedKeys(picked.map((row) => row.key));
    setBatchDate(dayjs());
    setBatchOpen(true);
  };
  const submitBatch = async () => {
    if (!batchAccountId) return void notify.error("Chọn tài khoản chi cho bảng kê");
    await createBatch.mutateAsync({
      bankAccountId: batchAccountId,
      planLineIds: selectedRows.filter((row) => row.lineId).map((row) => row.lineId!),
      paymentRequestIds: selectedRows.filter((row) => !row.lineId).map((row) => row.requestId),
      batchDate: batchDate.format("YYYY-MM-DD"),
    });
    setBatchOpen(false);
    setSelectedKeys([]);
  };

  const submitReason = async (values: { reason: string }) => {
    if (!reason) return;
    await planAction.mutateAsync({ requestId: reason.row.requestId, action: reason.action, data: { reason: values.reason } });
    const { row, action } = reason;
    setReason(null);
    if (action === "revise") setPlanTarget({ id: row.requestId, mode: "edit" });
    else notify.success("Đã trả đề nghị lại cho mua hàng");
  };

  const cancelRequest = (row: PaymentQueueRow): UndoRequest =>
    row.source === "GENERAL"
      ? { title: "Hủy hồ sơ chi", description: `Hủy hồ sơ ${row.requestNo} (${formatMoney(row.amount)} đ).`, okText: "Hủy hồ sơ", successText: "Đã hủy hồ sơ chi", route: "generalPaymentRequests.cancel", params: { id: row.requestId } }
      : { title: "Hủy đề nghị thanh toán", description: `Hủy đề nghị ${row.requestNo} của đơn ${row.orderNo}. Mua hàng phải lập đề nghị mới nếu vẫn cần thanh toán.`, okText: "Hủy đề nghị", successText: "Đã hủy đề nghị thanh toán", route: "paymentPlans.cancel", params: { requestId: row.requestId } };

  /** Một nút chính đúng việc phải làm tiếp; còn lại vào menu "⋯". */
  const actionsOf = (row: PaymentQueueRow) => {
    const general = row.source === "GENERAL";
    const commercialReq = commercialOf(row.requestId);
    const generalReq = general ? generalOf(row.requestId) : null;
    const hasPayments = general ? Boolean(generalReq?.payments.length) : Boolean(commercialReq?.payments.length);
    let primary: { label: string; onClick: () => void } | null = null;
    const menu: { key: string; label: string; danger?: boolean; onClick: () => void }[] = [];

    if (stage === "PLAN" && canOperate) {
      primary = { label: "Lập kế hoạch", onClick: () => setPlanTarget({ id: row.requestId, mode: "edit" }) };
      if (!hasPayments) menu.push({ key: "return", label: "Trả lại mua hàng", danger: true, onClick: () => { reasonForm.resetFields(); setReason({ row, action: "return" }); } });
    } else if (stage === "APPROVAL") {
      if (canApproveRow(row)) primary = general ? { label: "Duyệt", onClick: () => setDecision({ id: row.requestId, action: "approve" }) } : { label: "Xem và duyệt", onClick: () => setPlanTarget({ id: row.requestId, mode: "review" }) };
      else if (!general) primary = { label: "Xem", onClick: () => setPlanTarget({ id: row.requestId, mode: "view" }) };
      if (canApproveRow(row) && general) menu.push({ key: "reject", label: "Từ chối", danger: true, onClick: () => setDecision({ id: row.requestId, action: "reject" }) });
    } else if (stage === "PAY" && canOperate) {
      if (row.source === "TERM") primary = row.batch ? { label: "Mở bảng kê", onClick: () => setBatchId(row.batch!.id) } : { label: "Lập bảng kê", onClick: () => openBatch([row]) };
      else if (general) primary = { label: "Kiểm tra & chi", onClick: () => setGeneralPayId(row.requestId) };
      else primary = { label: "Ghi nhận chi", onClick: () => setPayTarget({ requestId: row.requestId, lineId: row.lineId }) };
      // Ngân hàng chi trước rồi mới up sao kê (chưa ghi nhận / chưa lập bảng kê): khớp thẳng, hệ thống tự ghi nhận.
      const statementKeys = row.matchKeys.filter((key) => key.startsWith("CL:") || key.startsWith("GR:") || key.startsWith("TR:"));
      if (statementKeys.length) menu.push({ key: "statement", label: "Đã có trên sao kê — khớp luôn", onClick: () => setMatchRow({ ...row, matchKeys: statementKeys }) });
      if (general && row.requestStatus === "APPROVED") menu.push({ key: "bankReturn", label: "Trả lại hồ sơ", danger: true, onClick: () => setDecision({ id: row.requestId, action: "bankReturn" }) });
    } else if (stage === "MATCH" && canOperate) {
      primary = { label: "Tìm trên sao kê", onClick: () => setMatchRow({ ...row, matchKeys: row.matchKeys.filter((key) => !key.startsWith("CL:") && !key.startsWith("GR:") && !key.startsWith("TR:")) }) };
      if (row.batch) menu.push({ key: "batch", label: `Mở bảng kê ${row.batch.batchNo}`, onClick: () => setBatchId(row.batch!.id) });
    } else if (stage === "RETURNED" && general && canOperate) {
      primary = { label: "Bổ sung & gửi lại", onClick: () => setDecision({ id: row.requestId, action: "resubmit" }) };
    }

    if (!general && commercialReq?.plan && !(stage === "PLAN" || (stage === "APPROVAL" && primary))) menu.push({ key: "plan", label: "Xem kế hoạch", onClick: () => setPlanTarget({ id: row.requestId, mode: "view" }) });
    // Sửa kế hoạch lúc nào cũng được (tiền không đủ, đổi ngày / tài khoản…): không ảnh hưởng chi tiền.
    if (!general && canOperate && commercialReq?.plan && stage !== "PLAN" && PLANNABLE.includes(row.requestStatus)) {
      menu.push({ key: "edit-plan", label: commercialReq.plan.status === "PENDING_APPROVAL" ? "Sửa kế hoạch (rút lại để sửa)" : "Sửa kế hoạch", onClick: () => setPlanTarget({ id: row.requestId, mode: "edit" }) });
    }
    if (row.batch && stage !== "MATCH" && !(stage === "PAY" && row.source === "TERM")) menu.push({ key: "batch", label: `Mở bảng kê ${row.batch.batchNo}`, onClick: () => setBatchId(row.batch!.id) });
    if (hasPayments && row.source !== "TERM") menu.push({ key: "payments", label: "Các lần chi đã ghi nhận", onClick: () => setPaymentsOf(row) });
    if (isInsurance(row) && row.sourceId) menu.unshift({ key: "insurance", label: "Xem / in phiếu đề nghị", onClick: () => setInsuranceView(row.sourceId!) });
    if (!general) menu.push({ key: "print", label: "In đề nghị", onClick: () => window.open(`/api/purchase-orders/payment-requests/${row.requestId}/print`, "_blank") });
    // Đề nghị bảo hiểm chỉ người lập hủy (ở màn Bảo hiểm hàng hóa); KTT từ chối, ngân hàng trả lại.
    const cancellable = general
      ? !isInsurance(row) && !hasPayments && !["PAID", "PARTIALLY_PAID", "CANCELLED"].includes(row.requestStatus)
      : CANCELLABLE.includes(row.requestStatus) && !hasPayments && !allRows.some((item) => item.requestId === row.requestId && item.batch);
    if (cancellable && (canOperate || canApproveRow(row))) menu.push({ key: "cancel", label: general ? "Hủy hồ sơ" : "Hủy đề nghị", danger: true, onClick: () => setUndo(cancelRequest(row)) });
    return { primary, menu };
  };

  const renderActions = (row: PaymentQueueRow) => {
    const { primary, menu } = actionsOf(row);
    return (
      <Space size={2}>
        {primary ? <Button size="small" type="primary" onClick={primary.onClick}>{primary.label}</Button> : null}
        {menu.length ? (
          <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items: menu.map(({ key, label, danger, onClick }) => ({ key, label, danger, onClick })) }}>
            <Button size="small" type="text" icon={<MoreOutlined />} aria-label="Thêm thao tác" />
          </Dropdown>
        ) : null}
      </Space>
    );
  };

  const amountTitle = stage === "PAY" ? "Còn phải chi" : stage === "MATCH" ? "Chờ khớp" : "Số tiền";
  const columns: ColumnsType<PaymentQueueRow> = [
    {
      title: stage === "PLAN" || stage === "APPROVAL" ? "Hạn TT" : "Ngày chi", key: "due", width: 92,
      render: (_, row) => <span style={isOverdue(row) ? { color: "#b42318", fontWeight: 600 } : undefined}>{dateText(row.dueDate)}</span>,
    },
    { title: "Nguồn", key: "source", width: 82, render: (_, row) => sourceTag(row.source) },
    {
      title: "Mã đơn / hồ sơ", key: "order", width: 160,
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-clip data-grid-strong">{row.orderNo ?? row.requestNo}</span>
          <span className="data-grid-clip data-grid-sub">{[row.orderNo ? row.requestNo : row.content, row.lineNo ? `đợt ${row.lineNo}/${row.lineCount}` : row.lineCount ? `${row.lineCount} đợt` : null].filter(Boolean).join(" · ")}</span>
        </div>
      ),
    },
    {
      title: "NCC / người nhận", key: "party", width: 130,
      render: (_, row) => <Tooltip title={row.partyName}><span className="data-grid-clip data-grid-strong">{row.partyCode ?? row.partyName}</span></Tooltip>,
    },
    {
      title: amountTitle, key: "amount", width: 135, align: "right",
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-num data-grid-strong">{formatMoney(stageAmount(row, stage))}</span>
          <span className="data-grid-sub">{row.paidAmount > 0 && stage !== "DONE" ? `Đã chi ${formatMoney(row.paidAmount)}` : row.lineNo ? `Đợt ${formatMoney(row.amount)}` : " "}</span>
        </div>
      ),
    },
    {
      title: "Chuyển từ → đến", key: "accounts", width: 220,
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-clip">{row.sourceAccount ? accountText(row.sourceAccount) : <span className="data-grid-sub">Chưa chọn TK chi</span>}{row.method === "DISBURSEMENT" ? " · giải ngân" : ""}</span>
          <span className="data-grid-clip data-grid-sub">→ {row.beneficiary?.accountNo ? `${row.beneficiary.bankName ?? ""} · ${row.beneficiary.accountNo}` : "chưa có TK nhận"}</span>
        </div>
      ),
    },
    {
      title: "Tình trạng", key: "status", width: 230,
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-clip">{flagChips(row.flags)}{row.batch ? <span className="bank-note">Bảng kê {row.batch.batchNo}</span> : null}{!row.flags.length && !row.batch ? <span className="bank-note">{STAGE_META[stage].label}</span> : null}</span>
          <Tooltip title={row.note}><span className="data-grid-clip data-grid-sub">{row.note || " "}</span></Tooltip>
        </div>
      ),
    },
    { title: "", key: "actions", width: 160, align: "right", fixed: "right", render: (_, row) => renderActions(row) },
  ];

  const columnTools = {
    source: {
      label: "Lọc nguồn",
      active: Boolean(sourceFilter),
      render: (close: () => void) => (
        <Select size="small" style={{ width: 160 }} allowClear placeholder="Mọi nguồn" value={sourceFilter} options={Object.entries(SOURCE_META).map(([value, meta]) => ({ value, label: meta.label }))} onChange={(value) => { setParam("source", value); close(); }} />
      ),
    },
    accounts: {
      label: "Lọc tài khoản chi",
      active: Boolean(accountFilter),
      render: (close: () => void) => (
        <Select size="small" style={{ width: 200 }} allowClear placeholder="Mọi tài khoản" value={accountFilter} options={accountOptions} onChange={(value) => { setParam("account", value); close(); }} />
      ),
    },
  };

  const filterTags: ActiveFilterTag[] = [
    sourceFilter ? { key: "source", label: `Nguồn: ${SOURCE_META[sourceFilter]?.label ?? sourceFilter}`, onClear: () => setParam("source") } : null,
    accountFilter ? { key: "account", label: `TK chi: ${accountOptions.find((item) => item.value === accountFilter)?.label ?? ""}`, onClear: () => setParam("account") } : null,
  ].filter(Boolean) as ActiveFilterTag[];

  const tabItems = stages.map((key) => {
    const count = counts?.[key] ?? 0;
    const label = `${mode === "approval" ? "Chờ duyệt" : STAGE_META[key].label}${count ? ` (${count})` : ""}`;
    return { key, label: count && (ATTENTION.includes(key) || mode === "approval") ? <span className="bank-tab-attention">{label}</span> : label };
  });

  const toolbar = (
    <div className="bank-tabs-extra">
      <Input
        allowClear size="small" style={{ width: 240 }} prefix={<SearchOutlined />} placeholder="Mã đơn, số hồ sơ, NCC, bảng kê"
        value={searchText}
        onChange={(event) => { setSearchText(event.target.value); if (!event.target.value) setKeyword(""); }}
        onPressEnter={() => setKeyword(searchText)}
      />
      <RefreshButton loading={queueQuery.isFetching} onClick={() => queueQuery.refetch()} />
    </div>
  );

  const selectedTotal = selectedRows.reduce((sum, row) => sum + row.remainingAmount, 0);

  return (
    <div className="bank-page">
      <div className="bank-page-header">
        <Typography.Title level={4}>
          Ngân hàng <span className="bank-page-separator">/</span> {mode === "approval" ? "Duyệt chi" : "Chi tiền"}
        </Typography.Title>
        {mode === "bank" && canOperate ? (
          <div className="bank-page-actions">
            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>Tạo hồ sơ chi khác</Button>
          </div>
        ) : null}
      </div>

      {mobile ? null : (
        <div className="bank-tabs">
          <Tabs activeKey={stage} items={tabItems} onChange={(key) => setParam("stage", key)} tabBarExtraContent={{ right: toolbar }} />
        </div>
      )}
      {mobile ? (
        <Select size="small" style={{ width: "100%", marginBottom: 8 }} value={stage} onChange={(key) => setParam("stage", key)} options={stages.map((key) => ({ value: key, label: `${STAGE_META[key].label} (${counts?.[key] ?? 0})` }))} />
      ) : null}

      {!mobile ? <FilterTags items={filterTags} /> : <MobileActiveFilters items={[keyword ? { key: "keyword", label: `Tìm: ${keyword}`, onClear: () => { setKeyword(""); setSearchText(""); } } : null, ...filterTags]} />}

      {selectedRows.length ? (
        <div className="banking-bulkbar">
          <span className="banking-bulkbar-count">Đã chọn {selectedRows.length} đợt TERM · {formatMoney(selectedTotal)} đ</span>
          <Button size="small" type="primary" onClick={() => openBatch(selectedRows)}>Lập bảng kê</Button>
          <Button size="small" type="text" onClick={() => setSelectedKeys([])}>Bỏ chọn</Button>
        </div>
      ) : rows.length ? (
        <div className="bank-note" style={{ marginBottom: 6 }}>
          {rows.length} {stage === "PLAN" || stage === "APPROVAL" || stage === "RETURNED" ? "đề nghị" : "đợt"} · {formatMoney(totalAmount)} đ
          {stage === "PAY" ? " · TERM: tick các đợt cùng tài khoản rồi Lập bảng kê. Chưa kịp bấm Ghi nhận chi cũng được — import sao kê rồi khớp sẽ tự ghi nhận." : null}
        </div>
      ) : null}

      {mobile ? (
        <>
          {rows.length ? (
            <MobileList>
              {rows.slice((mobilePage - 1) * 20, mobilePage * 20).map((row) => (
                <MobileListItem
                  key={row.key}
                  title={row.orderNo ?? row.requestNo}
                  status={sourceTag(row.source)}
                  description={<><span>{row.partyCode ?? row.partyName}{row.lineNo ? ` · đợt ${row.lineNo}/${row.lineCount}` : ""}</span><span>{flagChips(row.flags)}{row.note ?? ""}</span></>}
                  moreLabel={`Thao tác ${row.requestNo}`}
                  details={renderActions(row)}
                >
                  <MobileListValues items={[{ label: amountTitle, value: `${formatMoney(stageAmount(row, stage))} đ` }, { label: "Ngày", value: dateText(row.dueDate) }]} />
                </MobileListItem>
              ))}
            </MobileList>
          ) : !queueQuery.isLoading ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có việc ở bước này" /> : null}
          <MobileListToolbar
            openTool={activeTool}
            onToolChange={setActiveTool}
            tools={[
              { key: "search", label: "Tìm", icon: <SearchOutlined />, active: Boolean(keyword), content: <Input.Search size="small" allowClear aria-label="Tìm đợt chi" value={searchText} onChange={(event) => { setSearchText(event.target.value); if (!event.target.value) setKeyword(""); }} onSearch={(value) => { setKeyword(value); setActiveTool(null); }} /> },
              { key: "filter", label: "Lọc nguồn", icon: <FilterOutlined />, active: Boolean(sourceFilter), content: <Select size="small" aria-label="Nguồn" allowClear style={{ width: "100%" }} placeholder="Mọi nguồn" value={sourceFilter} options={Object.entries(SOURCE_META).map(([value, meta]) => ({ value, label: meta.label }))} onChange={(value) => { setParam("source", value); setActiveTool(null); }} /> },
            ]}
            actions={<Button size="small" type="text" aria-label="Tải lại" icon={<SyncOutlined />} onClick={() => queueQuery.refetch()} />}
            summary={queueQuery.isLoading ? "Đang tải…" : `${rows.length} · ${formatMoney(totalAmount)} đ`}
            pagination={rows.length > 20 ? <Pagination size="small" simple current={mobilePage} pageSize={20} total={rows.length} onChange={setMobilePage} /> : null}
          />
        </>
      ) : (
        <CommonTable<PaymentQueueRow>
          tableKey={`banking-payment-queue:${mode}`}
          className="data-grid"
          rowKey="key"
          size="small"
          loading={queueQuery.isLoading}
          columns={columns}
          columnTools={columnTools}
          dataSource={rows}
          rowClassName={(row) => (isOverdue(row) ? "bank-row-overdue" : "")}
          rowSelection={stage === "PAY" && canOperate ? { selectedRowKeys: selectedKeys, onChange: setSelectedKeys, getCheckboxProps: (row) => ({ disabled: !batchable(row) }) } : undefined}
          pagination={{ pageSize: 30, hideOnSinglePage: true, showSizeChanger: false }}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={queueQuery.isError ? "Không tải được hàng đợi chi" : "Không có việc ở bước này"} /> }}
        />
      )}

      <PaymentPlanDrawer request={planRequest} mode={planTarget?.mode ?? "view"} onClose={() => setPlanTarget(null)} />
      <CommercialPaymentModal request={payRequest} lineId={payTarget?.lineId} onClose={() => setPayTarget(null)} />
      <GeneralPaymentModal request={generalOf(generalPayId)} onClose={() => setGeneralPayId(null)} />
      <InsurancePaymentModal insuranceId={insuranceView} readOnly onClose={() => setInsuranceView(null)} />
      <GeneralDecisionModal request={generalOf(decision?.id)} action={decision?.action ?? "approve"} onClose={() => setDecision(null)} />
      <GeneralPaymentCreateModal open={createOpen} onClose={() => setCreateOpen(false)} />
      <TermBatchDrawer batchId={batchId} onClose={() => setBatchId(undefined)} />
      <TargetMatchDrawer row={matchRow} onClose={() => setMatchRow(null)} />
      <UndoReasonModal request={undo} onClose={() => setUndo(null)} />
      <PaymentsListModal
        open={Boolean(paymentsOf)}
        title={`Các lần chi · ${paymentsOf?.orderNo ?? paymentsOf?.requestNo ?? ""}`}
        payments={paymentsOf ? ((paymentsOf.source === "GENERAL" ? generalOf(paymentsOf.requestId)?.payments : commercialOf(paymentsOf.requestId)?.payments) ?? []) as any[] : []}
        removeRoute={canOperate && paymentsOf ? (payment) => paymentsOf.source === "GENERAL"
          ? { title: "Xóa lần chi ghi nhận sai", description: `Xóa lần chi ${formatMoney(payment.amountVnd)} đ ngày ${dateText(payment.paidAt)}. Lần chi đang khớp sao kê thì phải đảo khớp trước.`, okText: "Xóa lần chi", successText: "Đã xóa lần chi", route: "generalPaymentRequests.removePayment", params: { id: paymentsOf.requestId, paymentId: payment.id } }
          : { title: "Xóa lần chi ghi nhận sai", description: `Xóa lần chi ${formatMoney(payment.amountVnd)} đ ngày ${dateText(payment.paidAt)}. Công nợ phải trả được hoàn lại, đợt quay về chưa chi. Lần chi đang khớp sao kê thì phải đảo khớp trước.`, okText: "Xóa lần chi", successText: "Đã xóa lần chi và hoàn lại công nợ", route: "commercialPayments.removePayment", params: { id: paymentsOf.purchaseOrderId ?? "", requestId: paymentsOf.requestId, paymentId: payment.id } }
          : undefined}
        onClose={() => setPaymentsOf(null)}
      />

      <Modal className="banking-modal" open={batchOpen} title="Lập bảng kê chi TERM" okText="Tạo bảng kê" cancelText="Đóng" onCancel={() => setBatchOpen(false)} onOk={submitBatch} confirmLoading={createBatch.isPending} width={460} destroyOnHidden>
        <div className="bank-note" style={{ marginBottom: 10 }}>
          {selectedRows.length} đợt · <b>{formatMoney(selectedTotal)} đ</b>
        </div>
        <div className="banking-field-label">Tài khoản chi</div>
        <Select
          size="small"
          showSearch
          optionFilterProp="label"
          placeholder="Chọn tài khoản công ty chi tiền"
          value={batchAccountId}
          onChange={setBatchAccountId}
          options={((companyAccountsQuery.data ?? []) as any[]).filter((item) => item.isActive !== false).map((item) => ({ value: item.id, label: `${item.bankCode} · ${item.accountNo}${item.accountName ? ` — ${item.accountName}` : ""}` }))}
          style={{ width: "100%", marginBottom: 8 }}
        />
        <div className="banking-field-label">Ngày bảng kê</div>
        <DatePicker size="small" value={batchDate} onChange={(value) => setBatchDate(value || dayjs())} format="DD/MM/YYYY" allowClear={false} style={{ width: "100%" }} />
      </Modal>

      <Modal className="banking-modal" open={Boolean(reason)} title={reason?.action === "revise" ? "Điều chỉnh kế hoạch đã duyệt" : "Trả đề nghị lại cho mua hàng"} okText={reason?.action === "revise" ? "Mở lại để sửa" : "Trả lại"} okButtonProps={reason?.action === "return" ? { danger: true } : undefined} cancelText="Đóng" onCancel={() => setReason(null)} confirmLoading={planAction.isPending} onOk={() => reasonForm.submit()} destroyOnHidden width={460}>
        {reason ? <div className="bank-note" style={{ marginBottom: 10 }}>{reason.row.requestNo} · {reason.row.orderNo} · {reason.row.partyCode ?? reason.row.partyName}{reason.action === "revise" ? " — kế hoạch quay về nháp, phải gửi GĐ duyệt lại; đợt đã chi giữ nguyên." : ""}</div> : null}
        <Form className="banking-form" form={reasonForm} layout="vertical" onFinish={submitReason}>
          <Form.Item name="reason" label="Lý do" rules={[{ required: true, min: 3, message: "Nhập lý do" }]}>
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
