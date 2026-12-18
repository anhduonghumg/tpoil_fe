import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Switch,
  Table,
  Tooltip,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { useProductSelect } from "../../products/hooks";
import { usePriceRegionsSelect, useWarehouseSelect } from "../../purchases/hooks";
import { PurchasesApi } from "../../purchases/api";
import type { PriceDayChange, PriceQuoteBatchResult } from "../../purchases/types";
import { PriceDayChangeHint } from "../../price-bulletins/ui/PriceDayChangeHint";
import { useQuery } from "@tanstack/react-query";
import { SupplierLocationsApi } from "../../supplierLocations/api";
import { decodeWarehouseSource, WarehouseSourceSelect } from "../../supplierLocations/ui/WarehouseSourceSelect";
import {
  useCreateInternalSalesOrder,
  useCurrentDiscountBoard,
  useUpdateSalesOrder,
} from "../hooks";
import { InternalSalesApi } from "../api";
import type {
  CreateInternalSalesOrderPayload,
  SalesLotInvoiceMode,
  SalesOrder,
  SalesOrderCreditPreview,
} from "../types";
import {
  CreditLimitWarningModal,
  muteCustomerToday,
  readMutedCustomers,
} from "./CreditLimitWarningModal";
import { formatMoney, ORDER_KIND_LABELS } from "./labels";
import "../sales.css";

type LineForm = {
  key: string;
  productId?: string;
  receivingScope?: string;
  vehiclePlate?: string;
  driverName?: string;
  orderedActualQty?: number;
  unitPrice?: number;
  /** Sale đã gõ giá tay: đổi ngày / vùng giá không tự điền đè lên nữa. */
  priceManual?: boolean;
  /** Ngày đơn trùng ngày đổi giá: cho Sale chọn giá trước/sau giờ đổi. */
  priceDayChange?: PriceDayChange | null;
  /** CK công bố — lấy từ bảng thông báo, không sửa tay. */
  discountBaseAmount?: number;
  /** CK điều chỉnh — phần Sale/người duyệt tự thêm bớt, được phép âm. */
  discountAdjustmentAmount?: number;
  transportFeeUnitPrice?: number;
  supplySource?: "TP" | "NCC";
  note?: string;
};

type PaymentPlanForm = {
  key: string;
  dueDate: dayjs.Dayjs;
  percent: number;
};

/** Payload đã dựng xong, chờ người dùng xác nhận cảnh báo công nợ rồi mới lưu. */
type PendingSave = {
  common: Omit<CreateInternalSalesOrderPayload, "kind" | "customerPartyId">;
  kind: "SINGLE" | "LOT";
  customerPartyId: string;
};

/** Chiết khấu là theo ĐƠN VỊ: thành tiền = SL × (giá − CK chốt). CPVC chỉ ghi nhận, không vào tiền. */
const lineTotalOf = (line: Partial<LineForm>) =>
  Number(line.orderedActualQty ?? 0) *
  (Number(line.unitPrice ?? 0) -
    Number(line.discountBaseAmount ?? 0) -
    Number(line.discountAdjustmentAmount ?? 0));

type FormValues = {
  /** Đối ứng chỉ xuất hiện khi sửa — tạo mới đơn đối ứng đi qua màn nhập nhanh. */
  kind: "SINGLE" | "LOT" | "DAY_TRADE";
  customerPartyId: string;
  orderDate: dayjs.Dayjs;
  lotInvoiceMode: SalesLotInvoiceMode;
  paymentTermType: "SAME_DAY" | "NET_DAYS";
  paymentTermDays?: number;
  note?: string;
  hasTransportFee?: boolean;
  transportVehiclePlate?: string;
  transportDriverName?: string;
  lines: LineForm[];
};

const newKey = () => `${Date.now()}-${Math.random()}`;

/** Vùng giá mặc định khi tra đơn giá — giống màn nhập nhanh; không lưu vào đơn. */
const DEFAULT_PRICE_REGION = "VUNG_I";

const emptyLine = (): LineForm => ({
  key: newKey(),
  orderedActualQty: undefined,
  discountAdjustmentAmount: 0,
  supplySource: "TP",
});

function linesFromOrder(order: SalesOrder): LineForm[] {
  return order.lines.map((line) => ({
    key: line.id,
    productId: line.productId,
    receivingScope: line.issueWarehouseId
      ? `warehouse:${line.issueWarehouseId}`
      : line.receivingWarehouseArea?.id
        ? `area:${line.receivingWarehouseArea.id}`
        : undefined,
    vehiclePlate: line.vehiclePlate ?? undefined,
    driverName: line.driverName ?? undefined,
    orderedActualQty: Number(line.orderedActualQty),
    unitPrice: Number(line.unitPrice),
    discountBaseAmount:
      line.discountBaseAmount == null ? undefined : Number(line.discountBaseAmount),
    discountAdjustmentAmount: Number(line.discountAdjustmentAmount ?? 0),
    transportFeeUnitPrice: Number(line.transportFeeUnitPrice ?? 0),
    supplySource: line.supplySource ?? "TP",
    note: line.note ?? undefined,
  }));
}

/**
 * Tạo/sửa đơn bán nội bộ. Đơn lấy 1 lần bắt buộc BKS + lái xe ngay từ đầu vì
 * xuất luôn; đơn lô thì khai sau ở từng lần rút.
 */
export function InternalSalesOrderModal({
  open,
  order,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** Có order = sửa đơn nháp; không có = tạo mới. */
  order?: SalesOrder;
  onClose: () => void;
  onSaved?: (salesOrderId: string) => void;
}) {
  const isEdit = Boolean(order);
  const [form] = Form.useForm<FormValues>();
  const [lineKeys, setLineKeys] = useState<string[]>([]);
  const [paymentPlans, setPaymentPlans] = useState<PaymentPlanForm[]>([]);
  const [productKeyword, setProductKeyword] = useState("");
  const [warehouseKeyword, setWarehouseKeyword] = useState("");
  const productsQuery = useProductSelect(productKeyword);
  const warehousesQuery = useWarehouseSelect(warehouseKeyword);
  const areasQuery = useQuery({
    queryKey: ["supplierLocations", "areas", "active"],
    queryFn: () => SupplierLocationsApi.areas(true),
  });
  const selectableAreas = (areasQuery.data ?? []).filter((area) =>
    (warehousesQuery.data ?? []).some((warehouse) => warehouse.areaId === area.id),
  );
  const createMutation = useCreateInternalSalesOrder();
  const updateMutation = useUpdateSalesOrder(order?.id);
  /** Công nợ vượt hạn mức phát hiện lúc bấm Lưu; có giá trị = đang mở hộp cảnh báo. */
  const [creditWarning, setCreditWarning] = useState<SalesOrderCreditPreview | null>(null);
  const [pendingSave, setPendingSave] = useState<PendingSave | null>(null);
  const [muteChecked, setMuteChecked] = useState(false);

  // preserve: đọc cả priceDayChange (không gắn ô nhập nào) để hiện thẻ đổi giá trong ngày.
  const watchedLines = (Form.useWatch("lines", { form, preserve: true }) ?? []) as LineForm[];
  const kind = Form.useWatch("kind", form) ?? "SINGLE";
  const hasTransportFee = Boolean(Form.useWatch("hasTransportFee", form));
  const orderDate = Form.useWatch("orderDate", form) as dayjs.Dayjs | undefined;

  const orderDayKey = orderDate?.format("YYYY-MM-DD");

  // Chiết khấu lấy từ bảng thông báo hiệu lực tại NGÀY ĐƠN (hôm nay = lúc này, ngày khác =
  // đầu ngày), cùng mốc với giá. Sale chỉnh phần lệch ở CKDC.
  const discountBoard = useCurrentDiscountBoard(open && Boolean(orderDayKey), orderDayKey);
  const discountOf = (receivingScope?: string, productId?: string) => {
    if (!receivingScope || !productId) return undefined;
    const receiving = decodeWarehouseSource(receivingScope, (warehousesQuery.data ?? []) as any);
    const warehouseIds = receiving?.warehouseId
      ? [receiving.warehouseId]
      : (warehousesQuery.data ?? [])
          .filter((warehouse) => warehouse.areaId === receiving?.areaId)
          .map((warehouse) => warehouse.id);
    const line = discountBoard.data?.lines.find(
      (row) => warehouseIds.includes(row.warehouseId) && row.productId === productId,
    );
    return line ? Number(line.discountPerUnit) : undefined;
  };

  /**
   * Chọn đủ kho + mặt hàng thì điền chiết khấu công bố. Chỉ điền khi ô còn trống hoặc
   * đang bằng đúng giá trị công bố cũ — không đè lên con số Sale đã tự sửa.
   */
  const applyAnnouncedDiscount = (index: number, patch: Partial<LineForm>) => {
    const current = (form.getFieldValue("lines") ?? []) as LineForm[];
    const line = { ...current[index], ...patch };
    const announced = discountOf(line.receivingScope, line.productId);
    if (announced == null) return;

    const previous = discountOf(
      patch.receivingScope ? current[index]?.receivingScope : line.receivingScope,
      patch.productId ? current[index]?.productId : line.productId,
    );
    const untouched = line.discountBaseAmount == null || line.discountBaseAmount === previous;
    if (!untouched) return;

    const next = [...current];
    next[index] = { ...line, discountBaseAmount: announced };
    form.setFieldsValue({ lines: next });
  };

  /**
   * Đổi ngày đơn: CK của mọi dòng tra lại theo bảng của ngày mới, khi bảng đó tải xong.
   * Không chạy lúc mở form sửa, để không âm thầm đổi CK của đơn nháp đang có.
   */
  const resyncDiscounts = useRef(false);
  useEffect(() => {
    if (!resyncDiscounts.current || !discountBoard.isSuccess) return;
    resyncDiscounts.current = false;
    const current = (form.getFieldValue("lines") ?? []) as LineForm[];
    let changed = false;
    const next = current.map((line) => {
      const announced = discountOf(line.receivingScope, line.productId);
      if (announced == null || announced === line.discountBaseAmount) return line;
      changed = true;
      return { ...line, discountBaseAmount: announced };
    });
    if (changed) form.setFieldsValue({ lines: next });
    // discountOf đọc bảng của ngày hiện tại; chỉ cần chạy lại khi bảng đó đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discountBoard.isSuccess, discountBoard.data, form]);

  // ---- Đơn giá: tra bảng giá theo ngày đơn + vùng giá (như màn nhập nhanh) ----
  const [regionCode, setRegionCode] = useState(DEFAULT_PRICE_REGION);
  const [regionKeyword, setRegionKeyword] = useState("");
  const regionsQuery = usePriceRegionsSelect(regionKeyword);
  /** Chỉ nhận kết quả tra giá mới nhất — đổi ngày/vùng liên tục thì bỏ các lượt cũ. */
  const priceRequest = useRef(0);

  /**
   * Điền giá cho các dòng chưa gõ tay. `onlyIndex`: chỉ dòng vừa đổi mặt hàng. Ngày/vùng mới
   * không có giá thì xoá giá cũ, không để giá của ngày khác nằm lại trên đơn.
   */
  const applyPrices = async (opts: { day?: string; region?: string; onlyIndex?: number } = {}) => {
    const day = opts.day ?? orderDayKey;
    const region = opts.region ?? regionCode;
    const lines = (form.getFieldValue("lines") ?? []) as LineForm[];
    const targets = lines
      .map((line, index) => ({ line, index }))
      .filter(({ line, index }) => line.productId && !line.priceManual && (opts.onlyIndex == null || opts.onlyIndex === index));
    if (!day || !region || !targets.length) return;
    const requestId = ++priceRequest.current;
    let result: PriceQuoteBatchResult;
    try {
      result = await PurchasesApi.quoteBatch({
        productIds: [...new Set(targets.map(({ line }) => line.productId!))],
        regionCode: region,
        onDate: day,
      });
    } catch {
      return; // Chưa có bảng giá cho ngày/vùng đó: để Sale tự nhập.
    }
    if (requestId !== priceRequest.current) return;
    const quotes = new Map(result.items.map((item) => [item.productId, item]));
    const current = (form.getFieldValue("lines") ?? []) as LineForm[];
    const next = current.map((line, index) => {
      if (!targets.some((target) => target.index === index) || line.priceManual) return line;
      if (line.productId !== targets.find((target) => target.index === index)!.line.productId) return line;
      const quote = quotes.get(line.productId!);
      const price = quote?.price == null ? undefined : Number(quote.price);
      return { ...line, unitPrice: price, priceDayChange: price == null ? null : quote?.dayChange ?? null };
    });
    form.setFieldsValue({ lines: next });
  };

  const changeOrderDate = (value: dayjs.Dayjs | null) => {
    if (!value) return;
    resyncDiscounts.current = true;
    void applyPrices({ day: value.format("YYYY-MM-DD") });
  };

  const changeRegion = (value: string) => {
    setRegionCode(value);
    void applyPrices({ region: value });
  };
  const paymentTermType = Form.useWatch("paymentTermType", form);
  const grandTotal = watchedLines.reduce((sum, line) => sum + lineTotalOf(line), 0);

  useEffect(() => {
    if (!open) return;
    if (order) {
      const lines = linesFromOrder(order);
      setLineKeys(lines.map((line) => line.key));
      form.setFieldsValue({
        kind: order.kind,
        customerPartyId: order.customer.id,
        orderDate: dayjs(order.orderDate),
        lotInvoiceMode: order.lotInvoiceMode ?? "ON_WITHDRAWAL",
        paymentTermType: order.paymentTermType ?? "SAME_DAY",
        paymentTermDays: order.paymentTermDays ?? undefined,
        note: order.note ?? undefined,
        hasTransportFee: order.hasTransportFee ?? false,
        transportVehiclePlate: order.transportVehiclePlate ?? undefined,
        transportDriverName: order.transportDriverName ?? undefined,
        lines,
      });
      if (order.kind === "LOT" && order.paymentTermType === "NET_DAYS") {
        setPaymentPlans(
          order.paymentPlans?.length
            ? order.paymentPlans.map((plan) => ({
                key: plan.id ?? newKey(),
                dueDate: dayjs(plan.dueDate),
                percent: Number(plan.percent ?? 0),
              }))
            : [
                {
                  key: newKey(),
                  dueDate: dayjs(order.orderDate).add(order.paymentTermDays ?? 0, "day"),
                  percent: 100,
                },
              ],
        );
      } else {
        setPaymentPlans([]);
      }
    } else {
      const line = emptyLine();
      setLineKeys([line.key]);
      form.setFieldsValue({
        kind: "SINGLE",
        customerPartyId: undefined as unknown as string,
        orderDate: dayjs(),
        lotInvoiceMode: "ON_WITHDRAWAL",
        paymentTermType: "SAME_DAY",
        paymentTermDays: undefined,
        note: undefined,
        hasTransportFee: false,
        transportVehiclePlate: undefined,
        transportDriverName: undefined,
        lines: [line],
      });
      setPaymentPlans([]);
    }
  }, [open, order, form]);

  const addLine = () => {
    const line = emptyLine();
    const current = (form.getFieldValue("lines") ?? []) as LineForm[];
    form.setFieldsValue({ lines: [...current, line] });
    setLineKeys((keys) => [...keys, line.key]);
  };

  const removeLine = (index: number) => {
    const current = (form.getFieldValue("lines") ?? []) as LineForm[];
    if (current.length <= 1) return;
    form.setFieldsValue({ lines: current.filter((_, i) => i !== index) });
    setLineKeys((keys) => keys.filter((_, i) => i !== index));
  };

  const applyPaymentPreset = (preset: "FULL" | "HALF") => {
    const baseDate = orderDate ?? dayjs();
    setPaymentPlans(
      preset === "FULL"
        ? [{ key: newKey(), dueDate: baseDate, percent: 100 }]
        : [
            { key: newKey(), dueDate: baseDate, percent: 50 },
            { key: newKey(), dueDate: baseDate.add(3, "day"), percent: 50 },
          ],
    );
  };

  const addPaymentPlan = () => {
    const assigned = paymentPlans.reduce((sum, plan) => sum + Number(plan.percent || 0), 0);
    const lastDate = paymentPlans.at(-1)?.dueDate ?? orderDate ?? dayjs();
    setPaymentPlans((plans) => [
      ...plans,
      {
        key: newKey(),
        dueDate: lastDate.add(plans.length ? 1 : 0, "day"),
        percent: Math.max(0, 100 - assigned),
      },
    ]);
  };

  const paymentPlanError = (() => {
    if (kind !== "LOT" || paymentTermType !== "NET_DAYS") return undefined;
    if (!paymentPlans.length) return "Cần ít nhất một đợt thanh toán.";
    if (paymentPlans.some((plan) => !plan.dueDate || plan.percent <= 0)) {
      return "Ngày thanh toán và tỷ lệ của mỗi đợt phải hợp lệ.";
    }
    if (
      orderDate &&
      paymentPlans.some((plan) => plan.dueDate.startOf("day").isBefore(orderDate.startOf("day")))
    ) {
      return "Ngày thanh toán không được trước ngày đơn hàng.";
    }
    const total = paymentPlans.reduce((sum, plan) => sum + Number(plan.percent || 0), 0);
    return Math.abs(total - 100) > 0.001 ? "Tổng tỷ lệ các đợt phải bằng 100%." : undefined;
  })();

  const submit = async () => {
    const values = await form.validateFields();
    if (paymentPlanError) {
      Modal.error({ title: "Lịch thanh toán chưa hợp lệ", content: paymentPlanError });
      return;
    }
    if (
      values.kind !== "LOT" &&
      values.hasTransportFee &&
      !values.lines.some((line) => Number(line.transportFeeUnitPrice ?? 0) > 0)
    ) {
      Modal.error({
        title: "Thiếu cước vận chuyển",
        content: "Đơn đã bật cước vận chuyển nhưng chưa có dòng hàng nào có đơn giá cước lớn hơn 0.",
      });
      return;
    }
    // Form không có ô "Đơn KH"; sửa đơn đã gộp thì giữ nguyên số đơn của khách trên dòng
    // cũ (lineKeys của dòng cũ chính là id dòng), dòng thêm mới thì không có.
    const refByLineId = new Map((order?.lines ?? []).map((row) => [row.id, row.customerOrderRef]));
    const lines = values.lines.map((line, index) => {
      const receiving = decodeWarehouseSource(
        line.receivingScope!,
        (warehousesQuery.data ?? []) as any,
      );
      return {
        productId: line.productId!,
        issueWarehouseId: receiving?.warehouseId,
        receivingWarehouseAreaId: receiving?.warehouseId ? undefined : receiving?.areaId,
        orderedActualQty: Number(line.orderedActualQty),
        unitPrice: Number(line.unitPrice ?? 0),
        discountBaseAmount:
          line.discountBaseAmount == null ? undefined : Number(line.discountBaseAmount),
        discountAdjustmentAmount: Number(line.discountAdjustmentAmount ?? 0),
        transportFeeUnitPrice: values.hasTransportFee
          ? Number(line.transportFeeUnitPrice ?? 0)
          : 0,
        isTransportFeeApplicable:
          values.hasTransportFee && Number(line.transportFeeUnitPrice ?? 0) > 0,
        supplySource: line.supplySource ?? "TP",
        vehiclePlate: values.kind === "LOT" ? undefined : line.vehiclePlate?.trim() || undefined,
        driverName: values.kind === "LOT" ? undefined : line.driverName?.trim() || undefined,
        customerOrderRef:
          values.kind === "LOT" ? undefined : refByLineId.get(lineKeys[index]) ?? undefined,
        note: line.note?.trim() || undefined,
      };
    });
    const common = {
      orderDate: values.orderDate.format("YYYY-MM-DD"),
      note: values.note?.trim() || undefined,
      hasTransportFee: values.kind === "LOT" ? false : Boolean(values.hasTransportFee),
      transportVehiclePlate:
        values.kind === "LOT" ? undefined : values.transportVehiclePlate?.trim() || undefined,
      transportDriverName:
        values.kind === "LOT" ? undefined : values.transportDriverName?.trim() || undefined,
      // Chỉ đơn lô mới có khái niệm này; gửi cho đơn lấy 1 lần sẽ bị backend từ chối.
      lotInvoiceMode: values.kind === "LOT" ? values.lotInvoiceMode : undefined,
      paymentTermType: values.paymentTermType,
      paymentTermDays:
        values.paymentTermType === "NET_DAYS"
          ? values.kind === "LOT"
            ? Math.max(
                0,
                ...paymentPlans.map((plan) =>
                  plan.dueDate.startOf("day").diff(values.orderDate.startOf("day"), "day"),
                ),
              )
            : Number(values.paymentTermDays ?? 0)
          : undefined,
      paymentPlans:
        values.kind === "LOT" && values.paymentTermType === "NET_DAYS"
          ? paymentPlans.map((plan, index) => ({
              dueDate: plan.dueDate.format("YYYY-MM-DD"),
              percent: plan.percent,
              sortOrder: index,
            }))
          : undefined,
      lines,
    };
    const payload: PendingSave = {
      common,
      // Loại đơn chỉ gửi lúc tạo mới, mà tạo mới thì không có đối ứng ở form này.
      kind: values.kind === "LOT" ? "LOT" : "SINGLE",
      customerPartyId: values.customerPartyId,
    };

    // Cảnh báo công nợ trước khi lưu. Không chặn: bấm "Vẫn lưu đơn" là đi tiếp, nhưng lúc
    // gửi duyệt đơn sẽ sinh yêu cầu duyệt CREDIT mà chỉ kế toán công nợ ký được.
    if (!readMutedCustomers().includes(values.customerPartyId)) {
      try {
        const preview = await InternalSalesApi.creditPreview({
          customerPartyId: values.customerPartyId,
          orderValue: grandTotal,
          excludeOrderId: order?.id,
        });
        if (preview.exceeded) {
          setMuteChecked(false);
          setCreditWarning(preview);
          setPendingSave(payload);
          return;
        }
      } catch {
        // Không tra được công nợ thì vẫn cho lưu: đây là cảnh báo, không phải chốt chặn.
        // Chốt chặn thật nằm ở bước gửi duyệt, chỗ đó tính lại từ đầu.
      }
    }

    await persist(payload);
  };

  /** Lưu thật. Tách riêng để hộp cảnh báo công nợ gọi lại được sau khi người dùng đồng ý. */
  const persist = async ({ common, kind, customerPartyId }: PendingSave) => {
    const saved = isEdit
      ? await updateMutation.mutateAsync(common)
      : await createMutation.mutateAsync({ ...common, kind, customerPartyId });
    onSaved?.(saved.id);
    onClose();
  };

  const columns: ColumnsType<{ key: string }> = [
    {
      title: "Mặt hàng",
      dataIndex: "productId",
      width: 150,
      render: (_, __, index) => (
        <Form.Item
          name={["lines", index, "productId"]}
          rules={[{ required: true, message: "Chọn mặt hàng" }]}
          noStyle
        >
          <Select
            size="small"
            showSearch
            filterOption={false}
            placeholder="Mặt hàng"
            style={{ width: "100%" }}
            loading={productsQuery.isFetching}
            onSearch={setProductKeyword}
            onChange={(value) => {
              applyAnnouncedDiscount(index, { productId: value });
              // Đổi mặt hàng thì giá cũ (của hàng khác) không còn đúng: tra lại, kể cả dòng đã gõ tay.
              const current = (form.getFieldValue("lines") ?? []) as LineForm[];
              const next = [...current];
              next[index] = { ...current[index], productId: value, priceManual: false, priceDayChange: null };
              form.setFieldsValue({ lines: next });
              void applyPrices({ onlyIndex: index });
            }}
            optionLabelProp="shortLabel"
            options={(productsQuery.data ?? []).map((product) => ({
              value: product.id,
              shortLabel: product.code,
              label: `${product.code} - ${product.name}`,
            }))}
          />
        </Form.Item>
      ),
    },
    {
      title: "Kho nhận",
      dataIndex: "receivingScope",
      width: 170,
      render: (_, __, index) => (
        <Form.Item
          name={["lines", index, "receivingScope"]}
          rules={[{ required: true, message: "Chọn kho nhận" }]}
          noStyle
        >
          <WarehouseSourceSelect
            size="small"
            filterOption={false}
            placeholder="Kho nhận"
            loading={warehousesQuery.isFetching}
            onSearch={setWarehouseKeyword}
            onChange={(value) => applyAnnouncedDiscount(index, { receivingScope: value })}
            areas={selectableAreas}
            warehouses={warehousesQuery.data ?? []}
          />
        </Form.Item>
      ),
    },
    {
      title: "Mã NCC",
      key: "supplierCode",
      width: 110,
      render: () => <Typography.Text type="secondary">Tự động FIFO</Typography.Text>,
    },
    {
      title: "Số lượng",
      dataIndex: "orderedActualQty",
      width: 100,
      align: "right",
      render: (_, __, index) => (
        <Form.Item
          name={["lines", index, "orderedActualQty"]}
          rules={[{ required: true, type: "number", min: 0.001, message: "Nhập SL" }]}
          noStyle
        >
          <InputNumber
            size="small"
            min={0.001}
            precision={3}
            controls={false}
            placeholder="0"
            style={{ width: "100%" }}
          />
        </Form.Item>
      ),
    },
    {
      title: "Đơn giá",
      dataIndex: "unitPrice",
      width: 110,
      align: "right",
      render: (_, __, index) => {
        const dayChange = watchedLines[index]?.priceDayChange;
        const setLine = (patch: Partial<LineForm>) => {
          const current = (form.getFieldValue("lines") ?? []) as LineForm[];
          const next = [...current];
          next[index] = { ...current[index], ...patch };
          form.setFieldsValue({ lines: next });
        };
        return (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
            <Form.Item
              name={["lines", index, "unitPrice"]}
              rules={[{ required: true, type: "number", min: 0, message: "Nhập giá" }]}
              noStyle
            >
              <InputNumber
                size="small"
                min={0}
                controls={false}
                placeholder="Chưa có giá"
                style={{ width: "100%" }}
                // Gõ tay thì giữ nguyên khi đổi ngày/vùng; xoá trắng thì lần sau lại tự điền.
                onChange={(value) => setLine({ unitPrice: value ?? undefined, priceManual: value != null })}
              />
            </Form.Item>
            {dayChange ? (
              <PriceDayChangeHint
                change={dayChange}
                value={watchedLines[index]?.unitPrice}
                onPick={(price) => setLine({ unitPrice: price, priceManual: false })}
              />
            ) : null}
          </div>
        );
      },
    },
    {
      // CK công bố: khóa lại đúng như bảng nhập nhanh. Muốn lệch bảng giá thì ghi vào
      // CKDC, để lúc duyệt còn nhìn ra ai đã điều chỉnh bao nhiêu so với mức công bố.
      title: "CK",
      dataIndex: "discountBaseAmount",
      width: 100,
      align: "right",
      render: (_, __, index) => {
        const line: Partial<LineForm> = watchedLines[index] ?? {};
        const announced = discountOf(line.receivingScope, line.productId);
        const missing = discountBoard.isSuccess && Boolean(line.receivingScope && line.productId && announced == null);
        return (
          <div>
            <Form.Item name={["lines", index, "discountBaseAmount"]} noStyle>
              <InputNumber
                size="small"
                min={0}
                controls={false}
                disabled
                placeholder="0"
                status={missing ? "error" : undefined}
                style={{ width: "100%" }}
              />
            </Form.Item>
            {missing && (
              <Tooltip title="Kho này chưa có thông báo chiết khấu cho mặt hàng — không gửi duyệt được">
                <Typography.Text type="danger" style={{ fontSize: 11 }}>
                  chưa công bố
                </Typography.Text>
              </Tooltip>
            )}
          </div>
        );
      },
    },
    {
      title: "CKDC",
      dataIndex: "discountAdjustmentAmount",
      width: 95,
      align: "right",
      render: (_, __, index) => (
        <Form.Item name={["lines", index, "discountAdjustmentAmount"]} noStyle>
          <InputNumber size="small" controls={false} placeholder="0" style={{ width: "100%" }} />
        </Form.Item>
      ),
    },
    {
      title: "CPVC/đv",
      dataIndex: "transportFeeUnitPrice",
      hidden: kind === "LOT",
      width: 95,
      align: "right",
      render: (_, __, index) => (
        <Form.Item name={["lines", index, "transportFeeUnitPrice"]} noStyle>
          <InputNumber
            size="small"
            min={0}
            controls={false}
            disabled={!hasTransportFee}
            placeholder="0"
            style={{ width: "100%" }}
          />
        </Form.Item>
      ),
    },
    {
      title: "Nguồn",
      dataIndex: "supplySource",
      width: 80,
      render: (_, __, index) => (
        <Form.Item name={["lines", index, "supplySource"]} noStyle>
          <Select
            size="small"
            style={{ width: "100%" }}
            options={[
              { value: "TP", label: "TP" },
              { value: "NCC", label: "NCC" },
            ]}
          />
        </Form.Item>
      ),
    },
    {
      title: "BKS",
      dataIndex: "vehiclePlate",
      hidden: kind === "LOT" || hasTransportFee,
      width: 110,
      render: (_, __, index) => (
        <Form.Item
          name={["lines", index, "vehiclePlate"]}
          rules={
            kind !== "LOT" && !hasTransportFee ? [{ required: true, message: "Đơn phải có BKS" }] : []
          }
          noStyle
        >
          <Input size="small" placeholder="29C-123.45" />
        </Form.Item>
      ),
    },
    {
      title: "Lái xe",
      dataIndex: "driverName",
      hidden: kind === "LOT" || hasTransportFee,
      width: 120,
      render: (_, __, index) => (
        <Form.Item
          name={["lines", index, "driverName"]}
          rules={
            kind !== "LOT" && !hasTransportFee ? [{ required: true, message: "Đơn phải có lái xe" }] : []
          }
          noStyle
        >
          <Input size="small" placeholder="Tên lái xe" />
        </Form.Item>
      ),
    },
    {
      title: "Thành tiền",
      key: "amount",
      width: 110,
      align: "right",
      render: (_, __, index) => (
        <Typography.Text strong>{formatMoney(lineTotalOf(watchedLines[index] ?? {}))}</Typography.Text>
      ),
    },
    {
      title: "",
      key: "action",
      width: 34,
      render: (_, __, index) => (
        <Button
          danger
          size="small"
          type="text"
          icon={<DeleteOutlined />}
          title="Xóa dòng"
          disabled={lineKeys.length === 1}
          onClick={() => removeLine(index)}
        />
      ),
    },
  ];

  const creditWarningModal = (
    <CreditLimitWarningModal
      preview={creditWarning}
      muted={muteChecked}
      onMutedChange={setMuteChecked}
      loading={createMutation.isPending || updateMutation.isPending}
      onCancel={() => {
        setCreditWarning(null);
        setPendingSave(null);
      }}
      onConfirm={async () => {
        if (!pendingSave) return;
        if (muteChecked) muteCustomerToday(pendingSave.customerPartyId);
        const payload = pendingSave;
        setCreditWarning(null);
        setPendingSave(null);
        await persist(payload);
      }}
    />
  );

  return (
    <>
    {creditWarningModal}
    <Modal
      open={open}
      title={isEdit ? `Sửa đơn bán ${order?.orderNo}` : "Tạo đơn bán"}
      width={1180}
      okText={isEdit ? "Lưu thay đổi" : "Lưu nháp"}
      cancelText="Đóng"
      confirmLoading={createMutation.isPending || updateMutation.isPending}
      onOk={submit}
      onCancel={onClose}
      destroyOnClose
    >
      <Form<FormValues> form={form} layout="vertical" size="small">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "210px 240px 130px 130px 150px minmax(0, 1fr)",
            gap: 12,
          }}
        >
          <Form.Item name="kind" label="Loại đơn" rules={[{ required: true }]}>
            <Radio.Group size="small" disabled={isEdit} optionType="button" buttonStyle="solid">
              <Radio.Button value="SINGLE">{ORDER_KIND_LABELS.SINGLE}</Radio.Button>
              <Radio.Button value="LOT">{ORDER_KIND_LABELS.LOT}</Radio.Button>
              {kind === "DAY_TRADE" ? (
                <Radio.Button value="DAY_TRADE">{ORDER_KIND_LABELS.DAY_TRADE}</Radio.Button>
              ) : null}
            </Radio.Group>
          </Form.Item>
          <Form.Item
            name="customerPartyId"
            label="Khách hàng"
            rules={[{ required: true, message: "Chọn khách hàng" }]}
          >
            <PartySelect
              partyRole="SELLABLE"
              effectiveAt={orderDate?.format("YYYY-MM-DD")}
              disabled={isEdit}
              // Không có nhãn dự phòng thì ô sửa đơn hiện trơ ra UUID của khách.
              fallbackLabel={order ? (order.customer.code ?? order.customer.name) : undefined}
              placeholder="Chọn khách hàng"
            />
          </Form.Item>
          <Form.Item
            name="orderDate"
            label="Ngày đơn"
            rules={[{ required: true, message: "Chọn ngày" }]}
          >
            <DatePicker size="small" format="DD/MM/YYYY" style={{ width: "100%" }} onChange={changeOrderDate} />
          </Form.Item>
          <Form.Item label="Vùng giá" tooltip="Dùng để tự điền đơn giá theo bảng giá của ngày đơn. Không lưu vào đơn.">
            <Select
              size="small"
              showSearch
              filterOption={false}
              aria-label="Vùng giá"
              value={regionCode}
              loading={regionsQuery.isFetching}
              onSearch={setRegionKeyword}
              onChange={changeRegion}
              options={(regionsQuery.data ?? []).map((region) => ({ value: region.code, label: `${region.code} - ${region.name}` }))}
            />
          </Form.Item>
          <Form.Item label="Điều khoản TT" required style={{ marginBottom: 0 }}>
            <Input.Group compact>
              <Form.Item name="paymentTermType" noStyle rules={[{ required: true }]}>
                <Select
                  size="small"
                  style={{
                    width: paymentTermType === "NET_DAYS" && kind !== "LOT" ? "60%" : "100%",
                  }}
                  onChange={(value) => {
                    if (kind === "LOT" && value === "NET_DAYS" && !paymentPlans.length) {
                      applyPaymentPreset("FULL");
                    }
                    if (value === "SAME_DAY") setPaymentPlans([]);
                  }}
                  options={[
                    { value: "SAME_DAY", label: "Trong ngày" },
                    { value: "NET_DAYS", label: kind === "LOT" ? "Theo lịch" : "Công nợ" },
                  ]}
                />
              </Form.Item>
              {paymentTermType === "NET_DAYS" && kind !== "LOT" && (
                <Form.Item
                  name="paymentTermDays"
                  noStyle
                  rules={[{ required: true, type: "number", min: 1, message: "Số ngày" }]}
                >
                  <InputNumber size="small" min={1} controls={false} style={{ width: "40%" }} placeholder="ngày" />
                </Form.Item>
              )}
            </Input.Group>
          </Form.Item>
          <Form.Item name="note" label="Ghi chú">
            <Input size="small" placeholder="Ghi chú nội bộ (nếu có)" />
          </Form.Item>
        </div>

        {kind !== "LOT" && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: hasTransportFee ? "190px 180px 220px minmax(0, 1fr)" : "190px minmax(0, 1fr)",
              gap: 12,
              alignItems: "end",
              padding: "8px 10px",
              marginBottom: 10,
              border: "1px solid #d9e5f5",
              borderRadius: 8,
              background: "#f8fbff",
            }}
          >
            <Form.Item name="hasTransportFee" label="CPVC (cước vận chuyển)" valuePropName="checked" style={{ marginBottom: 0 }}>
              <Switch
                checkedChildren="Có cước"
                unCheckedChildren="Không cước"
                onChange={(checked) => {
                  if (!checked) {
                    const lines = (form.getFieldValue("lines") ?? []) as LineForm[];
                    form.setFieldsValue({
                      lines: lines.map((line) => ({ ...line, transportFeeUnitPrice: 0 })),
                    });
                  }
                }}
              />
            </Form.Item>
            {hasTransportFee && (
              <>
                <Form.Item
                  name="transportVehiclePlate"
                  label="Biển số xe"
                  rules={[{ required: true, message: "Nhập biển số xe" }]}
                  style={{ marginBottom: 0 }}
                >
                  <Input size="small" placeholder="98R-034.51" />
                </Form.Item>
                <Form.Item
                  name="transportDriverName"
                  label="Lái xe"
                  rules={[{ required: true, message: "Nhập lái xe" }]}
                  style={{ marginBottom: 0 }}
                >
                  <Input size="small" placeholder="Tên lái xe" />
                </Form.Item>
                <Typography.Text type="secondary" style={{ fontSize: 12, paddingBottom: 4 }}>
                  Cước chỉ nhập tại đúng dòng hàng cần thu; khi lưu hệ thống gửi việc cho quản lý xe nhưng không chặn đơn bán.
                </Typography.Text>
              </>
            )}
          </div>
        )}

        {kind === "LOT" && (
          <>
            <Form.Item
              name="lotInvoiceMode"
              label="Thời gian xuất hóa đơn"
              rules={[{ required: true, message: "Chọn cách xuất hóa đơn" }]}
              style={{ marginBottom: 8 }}
            >
              <Radio.Group>
                <Radio value="ON_CONFIRMATION">
                  Ngay sau khi xác nhận đơn hàng (một hóa đơn cho cả lô)
                </Radio>
                <Radio value="ON_WITHDRAWAL">
                  Theo tiến độ rút hàng (xuất hóa đơn nhiều lần)
                </Radio>
              </Radio.Group>
            </Form.Item>
            {paymentTermType === "NET_DAYS" && (
              <div
                style={{
                  border: "1px solid #d9e5f5",
                  borderRadius: 8,
                  background: "#f8fbff",
                  padding: 10,
                  marginBottom: 10,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <div>
                    <Typography.Text strong>Lịch thanh toán</Typography.Text>
                    <Typography.Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                      Chọn ngày thực tế, tổng tỷ lệ phải bằng 100%
                    </Typography.Text>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <Button size="small" onClick={() => applyPaymentPreset("FULL")}>
                      100% một lần
                    </Button>
                    <Button size="small" onClick={() => applyPaymentPreset("HALF")}>
                      50% - 50%
                    </Button>
                    <Button size="small" icon={<PlusOutlined />} onClick={addPaymentPlan}>
                      Thêm đợt
                    </Button>
                  </div>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "140px 110px minmax(140px, 1fr) 32px",
                    gap: 8,
                    padding: "0 4px 4px",
                    color: "#64748b",
                    fontSize: 12,
                  }}
                >
                  <span>Ngày thanh toán</span>
                  <span>Tỷ lệ</span>
                  <span>Thành tiền dự kiến</span>
                  <span />
                </div>
                {paymentPlans.map((plan, index) => (
                  <div
                    key={plan.key}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "140px 110px minmax(140px, 1fr) 32px",
                      alignItems: "center",
                      gap: 8,
                      marginBottom: index === paymentPlans.length - 1 ? 0 : 6,
                    }}
                  >
                    <DatePicker
                      size="small"
                      value={plan.dueDate}
                      minDate={orderDate?.startOf("day")}
                      format="DD/MM/YYYY"
                      style={{ width: "100%" }}
                      onChange={(dueDate) =>
                        setPaymentPlans((plans) =>
                          plans.map((item) =>
                            item.key === plan.key
                              ? { ...item, dueDate: dueDate ?? item.dueDate }
                              : item,
                          ),
                        )
                      }
                    />
                    <InputNumber
                      size="small"
                      min={0.001}
                      max={100}
                      precision={3}
                      controls={false}
                      addonAfter="%"
                      value={plan.percent}
                      style={{ width: "100%" }}
                      onChange={(percent) =>
                        setPaymentPlans((plans) =>
                          plans.map((item) =>
                            item.key === plan.key
                              ? { ...item, percent: Number(percent ?? 0) }
                              : item,
                          ),
                        )
                      }
                    />
                    <Typography.Text strong>
                      {formatMoney((grandTotal * Number(plan.percent || 0)) / 100)} đ
                    </Typography.Text>
                    <Button
                      danger
                      type="text"
                      size="small"
                      icon={<DeleteOutlined />}
                      title="Xóa đợt"
                      onClick={() =>
                        setPaymentPlans((plans) =>
                          plans.filter((item) => item.key !== plan.key),
                        )
                      }
                    />
                  </div>
                ))}
                <div style={{ textAlign: "right", marginTop: 7 }}>
                  <Typography.Text type={paymentPlanError ? "danger" : "success"}>
                    {paymentPlanError ?? "Lịch thanh toán hợp lệ"}
                  </Typography.Text>
                  <Typography.Text strong style={{ marginLeft: 12 }}>
                    Tổng: {paymentPlans.reduce((sum, plan) => sum + Number(plan.percent || 0), 0)}%
                  </Typography.Text>
                </div>
              </div>
            )}
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message="Đơn lô không có hạn rút. Sau khi duyệt, khách rút dần bằng phiếu rút lô — không tạo đơn bán mới."
            />
          </>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 8,
          }}
        >
          <Typography.Text strong>Hàng bán</Typography.Text>
          <Button size="small" icon={<PlusOutlined />} htmlType="button" onClick={addLine}>
            Thêm dòng
          </Button>
        </div>

        <Table<{ key: string }>
          className="sales-order-lines"
          rowKey="key"
          size="small"
          pagination={false}
          tableLayout="fixed"
          columns={columns}
          dataSource={lineKeys.map((key) => ({ key }))}
          scroll={{ x: 1190 }}
          footer={() => (
            <div style={{ textAlign: "right" }}>
              <Typography.Text type="secondary">Tổng tiền chưa thuế: </Typography.Text>
              <Typography.Text strong>{formatMoney(grandTotal)} đ</Typography.Text>
            </div>
          )}
        />
      </Form>
    </Modal>
    </>
  );
}
