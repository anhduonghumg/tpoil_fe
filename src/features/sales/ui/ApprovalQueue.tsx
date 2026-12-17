import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Button,
  Checkbox,
  DatePicker,
  Dropdown,
  Empty,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  CheckOutlined,
  CloseOutlined,
  EditOutlined,
  EyeOutlined,
  ExportOutlined,
  MoreOutlined,
  RollbackOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import type { Dayjs } from "dayjs";
import { useNavigate } from "react-router-dom";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { useAppSession } from "../../../shared/authz/AppSessionProvider";
import { PERMS } from "../../../shared/authz/perms";
import { FilterButton, FilterTags, RefreshButton } from "../../../shared/ui/TableFilter";
import { CommonTable, DateColumnFilter, TextColumnFilter } from "../../../shared/ui/CommonTable";
import type { CommonColumnTool } from "../../../shared/ui/CommonTable";
import type { ActiveFilterTag } from "../../../shared/ui/TableFilter";
import {
  useAdjustLineDiscount,
  useAdjustLineTransportFee,
  useAdjustLineSupplier,
  useDecideManyApprovals,
  useDecideSalesApproval,
  useReturnSalesApprovalToPending,
  useSalesApprovals,
  useSalesOrderDetail,
} from "../hooks";
import type {
  ApprovalOrderLine,
  SalesApprovalRequest,
  SalesApprovalStatus,
  SalesApprovalType,
  SalesOrderKind,
} from "../types";
import { ApprovalTypeTag, formatMoney, formatQty, ORDER_KIND_FILTER_OPTIONS, OrderKindTag } from "./labels";
import { InternalSalesOrderModal } from "./InternalSalesOrderModal";
import { HoldSourceCell } from "./HoldSourceModal";
import { QuotaOverrideCell } from "./QuotaOverrideCell";
import "../sales.css";

const STATUS_TABS: Array<{ value: SalesApprovalStatus; label: string }> = [
  { value: "PENDING", label: "Chờ duyệt" },
  { value: "APPROVED", label: "Đã duyệt" },
  { value: "REJECTED", label: "Đã từ chối" },
  { value: "STALE", label: "Hết hiệu lực" },
];

const TYPE_OPTIONS: Array<{ value: SalesApprovalType | "ALL"; label: string }> = [
  { value: "ALL", label: "Mọi loại duyệt" },
  { value: "STANDARD", label: "Đơn bán" },
  { value: "PRICE", label: "Giá" },
  { value: "CREDIT", label: "Công nợ" },
  { value: "EXCEPTION", label: "Ngoại lệ" },
];

const KIND_OPTIONS = ORDER_KIND_FILTER_OPTIONS;

const PAGE_SIZE = 30;
const AUTO_FIFO_SUPPLIER = "__AUTO_FIFO__";

/**
 * Một chứng từ có thể sinh nhiều yêu cầu duyệt cùng lúc — vướng công nợ thì kế toán
 * duyệt, vướng giá thì kinh doanh duyệt, mỗi loại một người. Nếu để nguyên như API
 * trả về thì cùng một đơn hiện lại vài lần, kèm cả dòng hàng và ô CK điều chỉnh lặp
 * theo, rất dễ sửa nhầm. Nên ở đây gom tất cả yêu cầu của một chứng từ thành một khối.
 */
type QueueGroup = {
  key: string;
  /** Mọi yêu cầu đang treo của chứng từ này. */
  requests: SalesApprovalRequest[];
  /** Yêu cầu mới nhất, dùng để lấy thông tin đơn/khách/ngày. */
  head: SalesApprovalRequest;
  lines: ApprovalOrderLine[];
  /** Những yêu cầu người dùng hiện tại thực sự bấm duyệt được. */
  decidable: SalesApprovalRequest[];
};

/** Một dòng bảng = một dòng hàng; cột thuộc về chứng từ gộp bằng rowSpan. */
type QueueRow = {
  key: string;
  group: QueueGroup;
  line: ApprovalOrderLine | null;
  /** > 0 ở dòng đầu của khối, = 0 ở các dòng sau (ô bị gộp lên trên). */
  span: number;
  isLast: boolean;
};

function groupRequests(items: SalesApprovalRequest[]): QueueGroup[] {
  const groups = new Map<string, QueueGroup>();
  for (const request of items) {
    // Yêu cầu không gắn chứng từ nào thì tự nó là một khối.
    const key = request.salesOrderId ?? request.withdrawalRequestId ?? request.id;
    const existing = groups.get(key);
    if (existing) {
      existing.requests.push(request);
      if (isDecidable(request)) existing.decidable.push(request);
      continue;
    }
    groups.set(key, {
      key,
      requests: [request],
      head: request,
      lines: request.salesOrder?.lines ?? request.withdrawalRequest?.lines ?? [],
      decidable: isDecidable(request) ? [request] : [],
    });
  }
  return [...groups.values()];
}

function buildRows(groups: QueueGroup[]): QueueRow[] {
  const rows: QueueRow[] = [];
  for (const group of groups) {
    if (!group.lines.length) {
      // Phiếu rút lô (hoặc đơn chưa có dòng): vẫn phải duyệt được.
      rows.push({ key: group.key, group, line: null, span: 1, isLast: true });
      continue;
    }
    group.lines.forEach((line, index) => {
      rows.push({
        key: `${group.key}:${line.id}`,
        group,
        line,
        span: index === 0 ? group.lines.length : 0,
        isLast: index === group.lines.length - 1,
      });
    });
  }
  return rows;
}

/** Chỉ yêu cầu còn treo và người dùng có quyền mới bấm duyệt được. */
function isDecidable(request: SalesApprovalRequest) {
  return request.status === "PENDING" && Boolean(request.canDecide);
}

const isActionable = (group: QueueGroup) => group.decidable.length > 0;

/** Đặt ô xin / duyệt vượt hạn mức bán lên trên nội dung ô khi dòng đơn chờ duyệt vượt hạn mức. */
function withQuotaCell(row: { line?: ApprovalOrderLine | null; group: QueueGroup }, base: React.ReactNode) {
  const order = row.group.head.salesOrder;
  if (!row.line?.quotaExceeded || !order || order.status !== "PENDING_REVIEW") return base;
  return (
    <div style={{ display: "grid", gap: 2 }}>
      <QuotaOverrideCell order={order} exceeded={row.line.quotaExceeded} />
      {base}
    </div>
  );
}

function violationsOf(request: SalesApprovalRequest) {
  return request.reasonDetail?.violations ?? [];
}

/**
 * Ô sửa tại chỗ lưu cả khi Enter lẫn khi rời ô. Bấm Enter thì lưu, ô bị khóa trong lúc
 * lưu nên mất focus và kích hoạt lưu lần hai — cùng một giá trị, hai lần gọi API, hai
 * thông báo. Nhớ giá trị đang gửi để chỉ gửi một lần; dữ liệu mới về thì mở khóa lại.
 */
function useCommitOnce(stored: number) {
  const sent = React.useRef<number | null>(null);
  React.useEffect(() => {
    sent.current = null;
  }, [stored]);
  return {
    /** true nếu được gửi giá trị này; false nếu không đổi hoặc đang gửi đúng giá trị đó. */
    take: (next: number) => {
      if (next === stored || next === sent.current) return false;
      sent.current = next;
      return true;
    },
    /** Gửi lỗi: cho phép gửi lại. */
    release: () => {
      sent.current = null;
    },
  };
}

/**
 * Ô CK chốt sửa được tại chỗ: người duyệt gõ thẳng mức chiết khấu cuối cùng, không phải
 * tự tính phần chênh so với CK gốc. Hệ thống vẫn lưu tách gốc + điều chỉnh (= chốt − gốc)
 * để báo cáo biết đã điều chỉnh bao nhiêu. Chỉ gọi API khi rời ô hoặc Enter và số đổi.
 */
const DiscountFinalCell: React.FC<{
  line: ApprovalOrderLine;
  editable: boolean;
  onCommit: (lineId: string, adjustment: number) => Promise<unknown>;
}> = ({ line, editable, onCommit }) => {
  const base = Number(line.discountBaseAmount ?? 0);
  const stored = Number(line.discountAmount ?? base);
  const [draft, setDraft] = useState<number | null>(stored);
  const [saving, setSaving] = useState(false);
  const claim = useCommitOnce(stored);

  // Dữ liệu mới về sau khi refetch thì bỏ bản nháp đi.
  React.useEffect(() => {
    setDraft(stored);
  }, [stored]);

  // Chốt khác gốc thì tô màu để người duyệt thấy dòng nào đã được điều chỉnh.
  const changed = stored !== base;
  const hint = changed ? `CK gốc ${formatMoney(base)} · điều chỉnh ${formatMoney(stored - base)}` : undefined;

  if (!editable) {
    return (
      <Tooltip title={hint}>
        <span className={changed ? "approval-discount-changed" : undefined}>{formatMoney(stored)}</span>
      </Tooltip>
    );
  }

  const commit = async () => {
    const next = draft ?? 0;
    if (!claim.take(next)) return;
    setSaving(true);
    try {
      await onCommit(line.id, next - base);
    } catch {
      claim.release();
      setDraft(stored);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Tooltip title={hint}>
    <InputNumber
      size="small"
      variant="outlined"
      className={`approval-discount-input${draft !== stored ? " approval-discount-dirty" : ""}${changed ? " approval-discount-changed" : ""}`}
      value={draft}
      min={0}
      disabled={saving}
      controls={false}
      formatter={(value) =>
        value === undefined || value === null
          ? ""
          : `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
      }
      parser={(value) => Number((value ?? "").replace(/\./g, "")) || 0}
      onChange={(value) => setDraft(value as number | null)}
      onBlur={commit}
      onPressEnter={commit}
    />
    </Tooltip>
  );
};

/** Gom BKS về một dạng để "29C-222.22" và "29c 22222" là cùng một xe. */
const vehicleKey = (plate?: string | null) => (plate ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/**
 * Đơn có cước là một chuyến xe riêng. Ở đơn chở bằng nhiều xe, nhập cước cho một dòng
 * thì cả xe đó tách thành đơn riêng — báo trước ngay trên ô để người duyệt không bất ngờ.
 */
const TransportFeeAdjustCell: React.FC<{
  line: ApprovalOrderLine;
  editable: boolean;
  /** Đơn có dòng của xe khác: nhập cước sẽ tách xe này ra. */
  splitsVehicle: boolean;
  onCommit: (lineId: string, value: number) => Promise<unknown>;
}> = ({ line, editable, splitsVehicle, onCommit }) => {
  const stored = Number(line.transportFeeUnitPrice ?? 0);
  const [draft, setDraft] = useState<number | null>(stored);
  const [saving, setSaving] = useState(false);
  const claim = useCommitOnce(stored);
  React.useEffect(() => setDraft(stored), [stored]);
  if (!editable) return <span>{formatMoney(stored)}</span>;
  const commit = async () => {
    const next = draft ?? 0;
    if (!claim.take(next)) return;
    setSaving(true);
    try { await onCommit(line.id, next); } catch { claim.release(); setDraft(stored); } finally { setSaving(false); }
  };
  const hint =
    splitsVehicle && stored === 0
      ? `Nhập cước sẽ tách xe ${line.vehiclePlate ?? "này"} thành đơn riêng (đơn có cước), cả hai đơn duyệt lại`
      : undefined;
  return (
    <Tooltip title={hint}>
    <InputNumber
      size="small"
      variant="outlined"
      className={`approval-discount-input${draft !== stored ? " approval-discount-dirty" : ""}`}
      value={draft}
      min={0}
      disabled={saving}
      controls={false}
      formatter={(value) => value === undefined || value === null ? "" : `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}
      parser={(value) => Number((value ?? "").replace(/\./g, "")) || 0}
      onChange={(value) => setDraft(value as number | null)}
      onBlur={commit}
      onPressEnter={commit}
    />
    </Tooltip>
  );
};

/**
 * Hàng đợi phê duyệt dùng chung: màn "Phê duyệt đơn bán" mở đầy đủ, còn tab "Chờ duyệt"
 * trong màn đơn bán nhúng lại đúng bảng này nên người duyệt thấy một giao diện duy nhất.
 */
export function ApprovalQueue({
  embedded = false,
  toolbarSlot,
}: {
  embedded?: boolean;
  /**
   * Chỗ neo do màn ngoài dựng sẵn (thường là cuối thanh tab). Có nó thì ô tìm kiếm,
   * bộ lọc và nút tải lại nhảy lên đó thay vì ăn thêm một dòng ngay trên bảng.
   */
  toolbarSlot?: HTMLElement | null;
}) {
  const navigate = useNavigate();
  /** Người duyệt kiêm kho được chọn duyệt xong xuất kho luôn, khỏi vào màn Xuất kho bấm lần hai. */
  const canIssue = useAppSession().permissions.has(PERMS.SALES_DELIVERY_CONFIRM);
  const [status, setStatus] = useState<SalesApprovalStatus>("PENDING");
  const [type, setType] = useState<SalesApprovalType | "ALL">("ALL");
  const [kind, setKind] = useState<SalesOrderKind | "ALL">("ALL");
  const [customerPartyId, setCustomerPartyId] = useState<string>();
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(null);
  const [keywordInput, setKeywordInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  /** Quyết định đang chờ xác nhận, tính theo khối chứng từ chứ không theo từng yêu cầu. */
  const [decision, setDecision] = useState<{
    groups: QueueGroup[];
    action: "APPROVE" | "REJECT";
  } | null>(null);
  const [note, setNote] = useState("");
  /** Đơn đang mở để sửa ngay trên hàng đợi; phải tải bản đầy đủ vì payload duyệt rút gọn. */
  const [editOrderId, setEditOrderId] = useState<string>();

  const query = useSalesApprovals({
    status,
    type: type === "ALL" ? undefined : type,
    kind: kind === "ALL" ? undefined : kind,
    customerPartyId,
    keyword: keyword || undefined,
    dateFrom: range?.[0]?.format("YYYY-MM-DD"),
    dateTo: range?.[1]?.format("YYYY-MM-DD"),
    page,
    limit: PAGE_SIZE,
  });
  const decideMutation = useDecideSalesApproval();
  const decideManyMutation = useDecideManyApprovals();
  const returnToPendingMutation = useReturnSalesApprovalToPending();
  const adjustMutation = useAdjustLineDiscount();
  const adjustTransportFeeMutation = useAdjustLineTransportFee();
  const adjustSupplierMutation = useAdjustLineSupplier();
  const editOrderQuery = useSalesOrderDetail(editOrderId);

  const items = query.data?.items ?? [];
  const groups = useMemo(() => groupRequests(items), [items]);
  const rows = useMemo(() => buildRows(groups), [groups]);
  const actionable = useMemo(() => groups.filter(isActionable), [groups]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedGroups = useMemo(
    () => groups.filter((group) => selectedSet.has(group.key)),
    [groups, selectedSet],
  );

  /** Mutation dùng chung cho cả bảng, nhưng spinner phải bám đúng yêu cầu/đơn đang xử lý. */
  const isGroupApproving = (group: QueueGroup) => {
    const requestIds = new Set(group.decidable.map((request) => request.id));
    if (
      decideMutation.isPending &&
      decideMutation.variables?.decision === "APPROVE" &&
      requestIds.has(decideMutation.variables.id)
    ) {
      return true;
    }
    return Boolean(
      decideManyMutation.isPending &&
        decideManyMutation.variables?.decision === "APPROVE" &&
        decideManyMutation.variables.ids.some((id) => requestIds.has(id)),
    );
  };

  /** Đơn lẻ mới sinh lệnh xuất ngay khi duyệt; đơn lô chờ khách rút, đối ứng chờ mua về. */
  const isIssuable = (group: QueueGroup) =>
    canIssue &&
    group.decidable.length > 0 &&
    group.head.salesOrder?.kind === "SINGLE";

  const isGroupIssuing = (group: QueueGroup) => {
    const requestIds = new Set(group.decidable.map((request) => request.id));
    return Boolean(
      decideManyMutation.isPending &&
        decideManyMutation.variables?.issue &&
        decideManyMutation.variables.ids.some((id) => requestIds.has(id)),
    );
  };

  /** Đổi điều kiện lọc thì trang và lựa chọn cũ không còn đúng nữa. */
  const resetView = () => {
    setPage(1);
    setSelected([]);
  };

  const toggleOne = (id: string, checked: boolean) =>
    setSelected((prev) => (checked ? [...prev, id] : prev.filter((row) => row !== id)));

  const allSelected = actionable.length > 0 && selected.length === actionable.length;

  const closeDecision = () => {
    setDecision(null);
    setNote("");
  };

  const filterTags: ActiveFilterTag[] = [
    type !== "ALL" && {
      key: "type",
      label: `Loại duyệt: ${TYPE_OPTIONS.find((row) => row.value === type)?.label}`,
      onClear: () => {
        setType("ALL");
        resetView();
      },
    },
    kind !== "ALL" && {
      key: "kind",
      label: `Loại đơn: ${KIND_OPTIONS.find((row) => row.value === kind)?.label}`,
      onClear: () => {
        setKind("ALL");
        resetView();
      },
    },
    customerPartyId && {
      key: "customer",
      label: "Đang lọc theo khách hàng",
      onClear: () => {
        setCustomerPartyId(undefined);
        resetView();
      },
    },
    range && {
      key: "range",
      label: `Ngày ${range[0].format("DD/MM")} – ${range[1].format("DD/MM/YYYY")}`,
      onClear: () => {
        setRange(null);
        resetView();
      },
    },
  ].filter(Boolean) as ActiveFilterTag[];

  const filterPanel = (
    <div className="table-filter-panel">
      <div style={{ marginBottom: 10 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Loại duyệt
        </Typography.Text>
        <Select
          style={{ width: "100%" }}
          size="small"
          value={type}
          options={TYPE_OPTIONS}
          onChange={(value) => {
            setType(value);
            resetView();
          }}
        />
      </div>
      <div style={{ marginBottom: 10 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Loại đơn
        </Typography.Text>
        <Select
          style={{ width: "100%" }}
          size="small"
          value={kind}
          options={KIND_OPTIONS}
          onChange={(value) => {
            setKind(value);
            resetView();
          }}
        />
      </div>
      <div style={{ marginBottom: 10 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Khách hàng
        </Typography.Text>
        <PartySelect
          partyRole="SELLABLE"
          allowClear
          size="small"
          style={{ width: "100%" }}
          value={customerPartyId ?? null}
          onChange={(value) => {
            setCustomerPartyId(value ?? undefined);
            resetView();
          }}
          placeholder="Tất cả khách hàng"
        />
      </div>
      <div style={{ marginBottom: 10 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Ngày chứng từ
        </Typography.Text>
        <DatePicker.RangePicker
          style={{ width: "100%" }}
          size="small"
          format="DD/MM/YYYY"
          value={range}
          onChange={(value) => {
            setRange(value && value[0] && value[1] ? [value[0], value[1]] : null);
            resetView();
          }}
        />
      </div>
    </div>
  );

  /** Ô thuộc về đơn: gộp theo số dòng hàng, dòng sau bị ẩn đi. */
  const orderCell = (row: QueueRow) => ({ rowSpan: row.span });

  /**
   * Lọc trên tiêu đề cột theo chuẩn bảng chung; dùng chung state với nút Bộ lọc nên hai
   * chỗ luôn khớp nhau, và backend lọc trước khi phân trang.
   */
  const columnTools: Record<string, CommonColumnTool> = {
    orderNo: {
      label: "Lọc số đơn",
      active: Boolean(keyword),
      render: (close) => (
        <TextColumnFilter
          label="Số đơn, mã hoặc tên khách"
          value={keyword}
          onApply={(value) => {
            setKeyword(value ?? "");
            setKeywordInput(value ?? "");
            resetView();
          }}
          close={close}
        />
      ),
    },
    date: {
      label: "Lọc ngày chứng từ",
      active: Boolean(range),
      render: (close) => (
        <DateColumnFilter
          from={range?.[0]?.format("YYYY-MM-DD")}
          to={range?.[1]?.format("YYYY-MM-DD")}
          onApply={(from, to) => {
            setRange(from && to ? [dayjs(from), dayjs(to)] : null);
            resetView();
          }}
          close={close}
        />
      ),
    },
    customer: {
      label: "Lọc khách hàng",
      active: Boolean(customerPartyId),
      render: (close) => (
        <PartySelect
          partyRole="SELLABLE"
          size="small"
          displayMode="code"
          optionDisplayMode="code"
          allowClear
          value={customerPartyId ?? null}
          placeholder="Mọi khách hàng"
          onChange={(value) => {
            setCustomerPartyId(value ?? undefined);
            resetView();
            close();
          }}
        />
      ),
    },
    kind: {
      label: "Lọc loại đơn",
      active: kind !== "ALL",
      render: (close) => (
        <Select
          size="small"
          value={kind}
          options={KIND_OPTIONS}
          onChange={(value) => {
            setKind(value);
            resetView();
            close();
          }}
        />
      ),
    },
  };

  const columns: ColumnsType<QueueRow> = [
    {
      title: (
        <Checkbox
          checked={allSelected}
          indeterminate={selected.length > 0 && !allSelected}
          disabled={!actionable.length}
          onChange={(e) => setSelected(e.target.checked ? actionable.map((row) => row.key) : [])}
        />
      ),
      key: "select",
      width: 32,
      fixed: "left",
      onCell: orderCell,
      render: (_, row) =>
        isActionable(row.group) ? (
          <Checkbox
            checked={selectedSet.has(row.group.key)}
            onChange={(e) => toggleOne(row.group.key, e.target.checked)}
          />
        ) : null,
    },
    {
      title: "Số đơn",
      key: "orderNo",
      width: 150,
      fixed: "left",
      onCell: orderCell,
      render: (_, { group }) => {
        const order = group.head.salesOrder;
        const withdrawal = group.head.withdrawalRequest;
        // Gộp lý do của mọi yêu cầu trong khối, bỏ trùng theo mã.
        const violations = [
          ...new Map(
            group.requests.flatMap(violationsOf).map((violation) => [violation.code, violation]),
          ).values(),
        ];
        const no = order?.orderNo ?? withdrawal?.requestNo ?? "—";
        return (
          <div className="sales-grid-stack">
            <div className="sales-grid-clip">
              <Tooltip title={no}>
                <Button
                  type="link"
                  className="sales-grid-link"
                  onClick={() =>
                    order ? navigate(`/sales/orders/${order.id}`) : navigate("/sales/withdrawals")
                  }
                >
                  {no}
                </Button>
              </Tooltip>
            </div>
            <div className="sales-grid-clip sales-grid-sub">
              {/* Mỗi loại duyệt là một người khác nhau ký; hiện đủ để biết đơn còn vướng gì. */}
              {group.requests.map((request) => (
                <ApprovalTypeTag key={request.id} type={request.type} />
              ))}
              {group.head.approvalCycle > 0 && <span> vòng {group.head.approvalCycle}</span>}
              {violations.length > 0 && (
                <Tooltip
                  title={
                    <ul style={{ margin: 0, paddingInlineStart: 16 }}>
                      {violations.map((violation) => (
                        <li key={violation.code}>{violation.message}</li>
                      ))}
                    </ul>
                  }
                >
                  <WarningOutlined style={{ color: "#faad14", marginInlineStart: 4 }} />
                </Tooltip>
              )}
            </div>
          </div>
        );
      },
    },
    {
      title: "Ngày",
      key: "date",
      width: 62,
      onCell: orderCell,
      render: (_, { group }) => {
        const value =
          group.head.salesOrder?.orderDate ?? group.head.withdrawalRequest?.requestDate;
        return value ? dayjs(value).format("DD/MM/YY") : "—";
      },
    },
    {
      // Chỉ mã khách; tên đầy đủ để ở tooltip cho khỏi chiếm chỗ.
      title: "Khách",
      key: "customer",
      width: 88,
      onCell: orderCell,
      render: (_, { group }) => {
        const customer =
          group.head.salesOrder?.customer ?? group.head.withdrawalRequest?.customer;
        if (!customer) return <span className="sales-grid-empty">—</span>;
        return (
          <Tooltip title={customer.name}>
            <span className="sales-grid-clip sales-grid-strong">
              {customer.code ?? customer.name}
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: <Tooltip title="Loại đơn">Loại</Tooltip>,
      key: "kind",
      width: 74,
      onCell: orderCell,
      render: (_, { group }) =>
        group.head.salesOrder ? (
          <OrderKindTag kind={group.head.salesOrder.kind} short />
        ) : (
          <Tag color="purple" style={{ marginInlineEnd: 0 }}>
            Rút lô
          </Tag>
        ),
    },
    {
      title: "Mặt hàng",
      key: "product",
      width: 80,
      render: (_, { line }) => {
        if (!line) return <span className="sales-grid-empty">—</span>;
        const receivingName = line.issueWarehouse?.name ?? line.receivingWarehouseArea?.name;
        const title = receivingName
          ? line.product.name + " · kho " + receivingName
          : line.product.name;
        return (
          <Tooltip title={title}>
            <span className="sales-grid-clip">{line.product.code ?? line.product.name}</span>
          </Tooltip>
        );
      },
    },
    {
      title: "Số lượng",
      key: "quantity",
      width: 64,
      align: "right",
      render: (_, { line }) =>
        line ? <span className="sales-grid-num">{formatQty(line.orderedActualQty)}</span> : "—",
    },
    {
      // Kho nhận kèm xe chở dòng đó: cước nhập theo xe nên người duyệt cần thấy BKS.
      title: "Kho nhận / xe",
      key: "issueWarehouse",
      width: 100,
      render: (_, { line }) => {
        const name = line?.issueWarehouse?.name ?? line?.receivingWarehouseArea?.name;
        const truck = [line?.vehiclePlate, line?.driverName].filter(Boolean).join(" · ");
        return (
          <div className="sales-grid-stack">
            <Tooltip title={name}>
              <span className="sales-grid-clip">{name ?? "—"}</span>
            </Tooltip>
            {line?.vehiclePlate ? (
              <Tooltip title={[truck, line.customerOrderRef].filter(Boolean).join(" · ")}>
                <span className="sales-grid-clip sales-grid-sub">{line.vehiclePlate}</span>
              </Tooltip>
            ) : null}
          </div>
        );
      },
    },
    {
      title: "Mã NCC",
      key: "supplierCode",
       // Ưu tiên phần giá/CK/CPVC nằm cùng khung; mã dài vẫn xem được qua tooltip.
      width: 112,
      // Đơn vượt hạn mức bán (lúc khan hàng): ô xin / duyệt vượt đứng trên ô nguồn hàng.
      render: (_, row) => withQuotaCell(row, (({ line, group }: typeof row) => {
        if (!line) return "—";
        if (group.head.salesOrder?.kind === "DAY_TRADE") {
          return <Tooltip title="Nhà cung cấp và mã TP/NCC được chọn trên đơn mua đối ứng"><Tag>Chọn ở đơn mua</Tag></Tooltip>;
        }
        const codes = [
          ...new Set(
            (line.supplierAllocations ?? [])
              .map((allocation) => allocation.supplier?.code)
              .filter((code): code is string => Boolean(code)),
          ),
        ];
        if (codes.length) {
          const value = codes.join(", ");
          return <Tooltip title={value}><span className="sales-grid-clip">{value}</span></Tooltip>;
        }
        const preview = line.supplierPreview;
        // Thiếu tồn bán được (hoặc đã chọn nguồn): cho lấy hàng đang giữ của đơn đã duyệt
        // nhưng chưa xuất kho/hóa đơn. Hàng chuyển sang đơn này khi đơn được duyệt xong.
        const holdPlans = line.holdPlans ?? [];
        const shortageQty = Number(preview?.shortageQty ?? 0);
        // Sale thấy ô này để xin bán vượt; người duyệt thấy để duyệt / chọn hàng mượn.
        const order = group.head.salesOrder;
        if (
          (holdPlans.length > 0 || shortageQty > 0) &&
          order &&
          order.status === "PENDING_REVIEW" &&
          !group.head.withdrawalRequest
        ) {
          return <HoldSourceCell line={line} order={order} shortageQty={shortageQty} plans={holdPlans} />;
        }
        const fifoCodes = [
          ...new Set((preview?.fifoAllocations ?? []).map((allocation) => allocation.supplierCode)),
        ];
        const fifoSupplierKeys = [
          ...new Set(
            (preview?.fifoAllocations ?? []).map(
              (allocation) => `${allocation.supplierPartyId}|${allocation.releaseCode}`,
            ),
          ),
        ];
        const fifoLabel = fifoCodes.length ? fifoCodes.join(" + ") : "Không có tồn";
        // Khi FIFO chỉ chọn một NCC, dùng luôn option NCC đó để không hiển thị hai dòng
        // giống nhau (AUTO và cố định). DB vẫn giữ null nên lúc duyệt vẫn chạy FIFO.
        const singleFifoSupplierKey = fifoSupplierKeys.length === 1 ? fifoSupplierKeys[0] : null;
        const selectValue =
          (line.preferredSupplierPartyId
            ? `${line.preferredSupplierPartyId}|${line.supplySource}`
            : null) ?? singleFifoSupplierKey ?? AUTO_FIFO_SUPPLIER;
        const preferredLabel = line.preferredSupplier?.code
          ? `${line.preferredSupplier.code} (${line.supplySource})`
          : `${fifoLabel} (${line.supplySource})`;
        if (!isActionable(group) || Boolean(group.head.withdrawalRequest)) {
          return (
            <Tooltip title={line.preferredSupplier?.name ?? `FIFO: ${fifoLabel}`}>
              <span className="sales-grid-clip">{preferredLabel}</span>
            </Tooltip>
          );
        }

        return (
          <Tooltip
            title={
              line.preferredSupplier
                ? `${line.preferredSupplier.code} (${line.supplySource}) — ${line.preferredSupplier.name}`
                : `Tự động FIFO (${line.supplySource}): ${fifoLabel}`
            }
          >
            <Select
              size="small"
              value={selectValue}
              style={{ width: "100%" }}
              popupMatchSelectWidth={230}
              loading={
                adjustSupplierMutation.isPending &&
                adjustSupplierMutation.variables?.lineId === line.id
              }
              options={[
                ...(singleFifoSupplierKey
                  ? []
                  : [
                      {
                        value: AUTO_FIFO_SUPPLIER,
                        label: `FIFO (${line.supplySource}): ${fifoLabel}`,
                        title: `Tự động FIFO${fifoCodes.length > 1 ? " (tách nhiều mã)" : ""}`,
                      },
                    ]),
                ...(preview?.supplierOptions ?? []).map((option) => ({
                  value: `${option.supplierPartyId}|${option.supplySource}`,
                  label: `${option.supplierCode} (${option.supplySource})`,
                  title: `${option.supplierName} — mã ${option.supplySource} — còn ${formatQty(option.availableQty)}`,
                  disabled: Number(option.availableQty) < Number(line.orderedActualQty),
                })),
              ]}
              onChange={(value) => {
                const [supplierPartyId, supplySource] =
                  value === AUTO_FIFO_SUPPLIER ? [null, undefined] : value.split("|");
                void adjustSupplierMutation
                  .mutateAsync({
                    lineId: line.id,
                    supplierPartyId,
                    supplySource: supplySource as "TP" | "NCC" | undefined,
                  })
                  .catch(() => undefined);
              }}
            />
          </Tooltip>
        );
      })(row)),
    },
    {
      title: "Đơn giá",
      key: "unitPrice",
      width: 58,
      align: "right",
      render: (_, { line }) =>
        line ? <span className="sales-grid-num">{formatMoney(line.unitPrice)}</span> : "—",
    },
    {
      title: <Tooltip title="Chiết khấu gốc">CK gốc</Tooltip>,
      key: "discountBase",
      width: 48,
      align: "right",
      render: (_, { line }) =>
        line ? (
          <span className="sales-grid-num">{formatMoney(line.discountBaseAmount)}</span>
        ) : (
          "—"
        ),
    },
    {
      title: (
        <Tooltip title="Chiết khấu chốt — CK cuối cùng của dòng, gõ thẳng số chốt. CK gốc chỉ để tham khảo.">
          CK chốt
        </Tooltip>
      ),
      key: "discountFinal",
      width: 60,
      align: "right",
      render: (_, { group, line }) =>
        line ? (
          <DiscountFinalCell
            line={line}
            editable={isActionable(group) && Boolean(group.head.salesOrder)}
            onCommit={(lineId, adjustment) =>
              adjustMutation.mutateAsync({ lineId, discountAdjustmentAmount: adjustment })
            }
          />
        ) : (
          "—"
        ),
    },
    {
      title: <Tooltip title="Chi phí vận chuyển trên mỗi đơn vị — chỉ ghi nhận chuyến xe, không cộng vào thành tiền (CK chốt đã là cuối cùng). Đơn có cước là một đơn riêng.">CPVC/đv</Tooltip>,
      key: "transportFee",
      width: 56,
      align: "right",
      render: (_, { group, line }) => {
        if (!line) return "—";
        const vehicles = new Set(group.lines.map((row) => vehicleKey(row.vehiclePlate)));
        return (
          <TransportFeeAdjustCell
            line={line}
            editable={isActionable(group) && Boolean(group.head.salesOrder)}
            splitsVehicle={vehicles.size > 1}
            onCommit={(lineId, value) => adjustTransportFeeMutation.mutateAsync({ lineId, transportFeeUnitPrice: value })}
          />
        );
      },
    },
    {
      title: "Thành tiền",
      key: "netAmount",
      width: 96,
      align: "right",
      render: (_, { group, line }) => {
        if (!line) return "—";
        const order = group.head.salesOrder;
        const documentLines = order?.lines ?? group.head.withdrawalRequest?.lines ?? [];
        const multiLine = documentLines.length > 1;
        const isLastLine = line.lineNo === documentLines[documentLines.length - 1]?.lineNo;
        const documentTotal =
          order?.orderNetAmount ?? group.head.withdrawalRequest?.requestNetAmount ?? 0;
        return (
          <div className="sales-grid-stack">
            <div className="sales-grid-num">{formatMoney(line.lineNetAmount)}</div>
            {multiLine && isLastLine && (
              <div className="sales-grid-num sales-grid-sub">
                tổng: {formatMoney(documentTotal)}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: "",
      key: "actions",
      // Rộng theo số nút của tab: chờ duyệt có duyệt + từ chối + ⋮, đã duyệt có trả về + ⋮,
      // các tab còn lại chỉ còn ⋮. Hẹp hơn mức này là nút ⋮ bị cắt thành "...".
      width: status === "PENDING" ? (canIssue ? 124 : 96) : status === "APPROVED" ? 68 : 40,
      fixed: "right",
      className: "data-grid-actions",
      onCell: orderCell,
      render: (_, { group }) => {
        const order = group.head.salesOrder;
        const canDecide = isActionable(group);
        return (
          <Space size={2}>
            {canDecide && (
              <>
                <Tooltip title="Duyệt">
                  <Button
                    type="primary"
                    size="small"
                    icon={<CheckOutlined />}
                    loading={isGroupApproving(group)}
                    onClick={() => void approveGroups([group]).catch(() => undefined)}
                  />
                </Tooltip>
                {isIssuable(group) && (
                  <Tooltip title="Duyệt + xuất kho (theo số kế hoạch, lô FIFO đề xuất)">
                    <Button
                      size="small"
                      icon={<ExportOutlined />}
                      loading={isGroupIssuing(group)}
                      onClick={() =>
                        void approveGroups([group], { issue: true }).catch(() => undefined)
                      }
                    />
                  </Tooltip>
                )}
                <Tooltip title="Từ chối">
                  <Button
                    danger
                    size="small"
                    icon={<CloseOutlined />}
                    onClick={() => setDecision({ groups: [group], action: "REJECT" })}
                  />
                </Tooltip>
              </>
            )}
            {group.head.status === "APPROVED" && order && group.head.canDecide && (
              <Tooltip title={group.head.returnToPendingBlockedReason ?? "Trả về chờ duyệt"}>
                <Button
                  size="small"
                  icon={<RollbackOutlined />}
                  disabled={Boolean(group.head.returnToPendingBlockedReason)}
                  loading={
                    returnToPendingMutation.isPending &&
                    returnToPendingMutation.variables === group.head.id
                  }
                  onClick={() => returnToPendingMutation.mutate(group.head.id)}
                />
              </Tooltip>
            )}
            <Dropdown
              trigger={["click"]}
              placement="bottomRight"
              menu={{
                items: [
                  {
                    key: "detail",
                    icon: <EyeOutlined />,
                    label: "Xem chi tiết",
                    disabled: !order && !group.head.withdrawalRequest,
                  },
                  {
                    key: "edit",
                    icon: <EditOutlined />,
                    label: "Sửa thông tin đơn",
                    disabled: !order || !canDecide,
                  },
                ],
                onClick: ({ key }) => {
                  if (key === "detail") {
                    if (order) navigate(`/sales/orders/${order.id}`);
                    else if (group.head.withdrawalRequest) navigate("/sales/withdrawals");
                  }
                  if (key === "edit" && order) setEditOrderId(order.id);
                },
              }}
            >
              <Button size="small" type="text" icon={<MoreOutlined />} />
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  const isReject = decision?.action === "REJECT";
  const isBulk = (decision?.groups.length ?? 0) > 1;
  /** Một khối có thể mang nhiều yêu cầu; quyết định áp cho tất cả những cái duyệt được. */
  const decisionRequests = (decision?.groups ?? []).flatMap((group) => group.decidable);
  const selectedTotal = selectedGroups.reduce(
    (sum, group) =>
      sum +
      Number(
        group.head.salesOrder?.orderNetAmount ??
          group.head.withdrawalRequest?.requestNetAmount ??
          0,
      ),
    0,
  );

  const submitDecision = async () => {
    if (!decision || !decisionRequests.length) return;
    const trimmed = note.trim();
    if (decisionRequests.length === 1) {
      await decideMutation.mutateAsync({
        id: decisionRequests[0].id,
        decision: decision.action,
        note: trimmed || undefined,
      });
    } else {
      await decideManyMutation.mutateAsync({
        ids: decisionRequests.map((request) => request.id),
        decision: decision.action,
        note: trimmed || undefined,
      });
    }
    setSelected([]);
    closeDecision();
  };

  const approveGroups = async (
    groupsToApprove: QueueGroup[],
    options: { issue?: boolean } = {},
  ) => {
    const requests = groupsToApprove.flatMap((group) => group.decidable);
    if (!requests.length) return;
    if (options.issue) {
      await decideManyMutation.mutateAsync({
        ids: requests.map((request) => request.id),
        decision: "APPROVE",
        issue: true,
      });
    } else if (requests.length === 1) {
      await decideMutation.mutateAsync({ id: requests[0].id, decision: "APPROVE" });
    } else {
      await decideManyMutation.mutateAsync({
        ids: requests.map((request) => request.id),
        decision: "APPROVE",
      });
    }
    setSelected([]);
  };

  /** Cụm tìm kiếm + lọc dùng chung, đặt được cả trên bảng lẫn trên thanh tab. */
  const toolbarControls = (
    <>
      <Input.Search
        size="small"
        allowClear
        style={{ width: 230 }}
        placeholder="Số đơn, mã hoặc tên khách"
        value={keywordInput}
        onChange={(e) => setKeywordInput(e.target.value)}
        onSearch={(value) => {
          setKeyword(value.trim());
          resetView();
        }}
      />
      <FilterButton
        count={filterTags.length}
        open={filterOpen}
        onOpenChange={setFilterOpen}
        content={filterPanel}
      />
      <RefreshButton loading={query.isFetching} onClick={() => query.refetch()} />
    </>
  );

  return (
    <div className={embedded ? undefined : "approval-queue-page"}>
      {/* Không có chỗ neo ngoài thì thanh lọc vẫn nằm ngay trên bảng như cũ. */}
      {(!embedded || !toolbarSlot) && (
        <div className="table-filter-toolbar">
          <div className="table-filter-toolbar-left">
            {/* Nhúng trong tab "Chờ duyệt" thì tiêu đề và dải trạng thái đã nằm ở màn ngoài. */}
            {!embedded && (
              <>
                <Typography.Title level={5} style={{ margin: 0 }}>
                  Phê duyệt đơn bán
                </Typography.Title>
                <Segmented
                  size="small"
                  value={status}
                  options={STATUS_TABS}
                  onChange={(value) => {
                    setStatus(value as SalesApprovalStatus);
                    resetView();
                  }}
                />
              </>
            )}
          </div>
          {!toolbarSlot && <div className="table-filter-toolbar-right">{toolbarControls}</div>}
        </div>
      )}

      {toolbarSlot ? createPortal(toolbarControls, toolbarSlot) : null}

      <FilterTags items={filterTags} />

      {selected.length > 0 && (
        <div className="approval-queue-bulkbar">
          <Typography.Text strong>Đã chọn {selected.length} đơn</Typography.Text>
          <Typography.Text type="secondary">
            Tổng thành tiền {formatMoney(selectedTotal)}
          </Typography.Text>
          <Space size={6} style={{ marginInlineStart: "auto" }}>
            <Button size="small" onClick={() => setSelected([])}>
              Bỏ chọn
            </Button>
            <Button
              danger
              size="small"
              icon={<CloseOutlined />}
              onClick={() => setDecision({ groups: selectedGroups, action: "REJECT" })}
            >
              Từ chối {selected.length}
            </Button>
            <Button
              type="primary"
              size="small"
              icon={<CheckOutlined />}
              loading={selectedGroups.some(isGroupApproving)}
              onClick={() => void approveGroups(selectedGroups).catch(() => undefined)}
            >
              Duyệt {selected.length}
            </Button>
            {selectedGroups.some(isIssuable) && (
              <Button
                size="small"
                icon={<ExportOutlined />}
                loading={selectedGroups.some(isGroupIssuing)}
                onClick={() =>
                  void approveGroups(selectedGroups, { issue: true }).catch(() => undefined)
                }
              >
                Duyệt + xuất kho {selected.length}
              </Button>
            )}
          </Space>
        </div>
      )}

      {/* Bảng chung: kéo đổi độ rộng cột (nhớ theo máy), lọc trên tiêu đề cột, khôi phục cột. */}
      <CommonTable<QueueRow>
        tableKey="sales-approvals"
        className="sales-grid approval-queue"
        rowKey="key"
        size="small"
        bordered
        loading={query.isLoading}
        columns={columns}
        columnTools={columnTools}
        dataSource={rows}
        rowClassName={(row) =>
          [
            row.isLast ? "approval-row-group-end" : "",
            selectedSet.has(row.group.key) ? "approval-row-selected" : "",
          ]
            .filter(Boolean)
            .join(" ")
        }
        locale={{ emptyText: <Empty description="Không có yêu cầu nào" /> }}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: query.data?.total ?? 0,
          showSizeChanger: false,
          size: "small",
          showTotal: (total) => `${total} yêu cầu`,
          onChange: (next) => {
            setPage(next);
            setSelected([]);
          },
        }}
      />

      <Modal
        open={Boolean(decision)}
        title={
          isBulk
            ? `${isReject ? "Từ chối" : "Duyệt"} ${decision?.groups.length} chứng từ`
            : `${isReject ? "Từ chối" : "Duyệt"} ${
                decision?.groups[0]?.head.salesOrder?.orderNo ??
                decision?.groups[0]?.head.withdrawalRequest?.requestNo ??
                "yêu cầu"
              }`
        }
        okText={isReject ? "Từ chối" : "Duyệt"}
        cancelText="Đóng"
        okButtonProps={{ danger: isReject, disabled: isReject && !note.trim() }}
        confirmLoading={decideMutation.isPending || decideManyMutation.isPending}
        onCancel={closeDecision}
        onOk={submitDecision}
      >
        {isBulk ? (
          <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
            {(decision?.groups ?? [])
              .map(
                (group) =>
                  group.head.salesOrder?.orderNo ?? group.head.withdrawalRequest?.requestNo,
              )
              .filter(Boolean)
              .join(", ")}
          </Typography.Paragraph>
        ) : (
          <ul style={{ marginTop: 0, paddingInlineStart: 18 }}>
            {[
              ...new Map(
                (decision?.groups[0]?.requests ?? [])
                  .flatMap(violationsOf)
                  .map((violation) => [violation.code, violation] as const),
              ).values(),
            ].map((violation) => (
              <li key={violation.code}>{violation.message}</li>
            ))}
          </ul>
        )}
        {/* Một đơn có thể vướng nhiều loại duyệt; nói rõ lần bấm này ký được những loại nào. */}
        <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
          Áp cho {decisionRequests.length} yêu cầu:{" "}
          {decisionRequests.map((request) => request.typeLabel ?? request.type).join(", ")}
        </Typography.Paragraph>
        <Input.TextArea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={isReject ? "Lý do từ chối (bắt buộc)" : "Ghi chú (không bắt buộc)"}
        />
      </Modal>

      {/* Sửa đơn ngay trên hàng đợi. Payload duyệt chỉ có phần rút gọn nên phải tải
          bản đầy đủ; sửa xong backend tự gửi lại duyệt, hàng đợi refetch theo. */}
      <InternalSalesOrderModal
        key={editOrderId}
        open={Boolean(editOrderId) && Boolean(editOrderQuery.data)}
        order={editOrderQuery.data}
        onClose={() => setEditOrderId(undefined)}
        onSaved={() => {
          setEditOrderId(undefined);
          query.refetch();
        }}
      />
    </div>
  );
}
