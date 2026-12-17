import React, { useEffect } from "react";
import { type FormInstance } from "antd";
import type { Dayjs } from "dayjs";
import {
  useCreateCustomer,
  useCustomerDetail,
  useUpdateCustomer,
} from "../hooks";
import type {
  Customer,
  PartnerRole,
  PartyType,
} from "../types";
import CustomerCompactForm from "./CustomerCompactForm";
import OverlayForm from "../../employees/ui/OverlayForm";

type Mode = "create" | "edit";

// Merchant classification is stored separately from operational partner roles.
// Older API responses could still expose TNPP/TNDM/TNDL in partnerRoles, so
// filter them before putting values back into the form or sending an update.
const MERCHANT_ROLE_VALUES = new Set(["MERCHANT", "TNPP", "TNDM", "TNDL"]);

interface CustomerUpsertOverlayProps {
  mode: Mode;
  open: boolean;
  customerId?: string;
  onClose: () => void;
  onSuccess?: () => void;
  partyTypeDefault?: PartyType;
  partnerRoleDefault?: PartnerRole;
}

export const CustomerUpsertOverlay: React.FC<CustomerUpsertOverlayProps> = ({
  mode,
  open,
  customerId,
  onClose,
  onSuccess,
  partyTypeDefault,
  partnerRoleDefault,
}) => {
  const isEdit = mode === "edit";

  const { data: detail, isLoading: detailLoading } = useCustomerDetail(
    isEdit ? customerId : undefined
  );
  const createMutation = useCreateCustomer();
  const updateMutation = useUpdateCustomer();

  const loading =
    createMutation.isPending || updateMutation.isPending || detailLoading;

  const title = isEdit
    ? partnerRoleDefault === "SHIP_OWNER" || partnerRoleDefault === "SEA_CARRIER"
      ? "Cập nhật chủ tàu / đơn vị vận tải biển"
      : partyTypeDefault === "SUPPLIER"
      ? "Cập nhật nhà cung cấp"
      : "Cập nhật khách hàng"
    : partnerRoleDefault === "SHIP_OWNER" || partnerRoleDefault === "SEA_CARRIER"
    ? "Thêm chủ tàu / đơn vị vận tải biển"
    : partyTypeDefault === "SUPPLIER"
    ? "Thêm nhà cung cấp"
    : "Thêm khách hàng";

  return (
    <OverlayForm
      title={title}
      open={open}
      onClose={onClose}
      variant="modal"
      size="xtra"
      loading={loading}
      confirmClose={true}
      fullHeight={false}
    >
      {({ form }) => (
        <CustomerUpsertFormContent
          form={form}
          mode={mode}
          open={open}
          customerId={customerId}
          detail={detail?.data}
          partyTypeDefault={partyTypeDefault ?? "CUSTOMER"}
          partnerRoleDefault={partnerRoleDefault}
          onCreate={(values) =>
            createMutation.mutate(values, {
              onSuccess: () => {
                onSuccess?.();
                onClose();
              },
            })
          }
          onUpdate={(values) =>
            updateMutation.mutate(values, {
              onSuccess: () => {
                onSuccess?.();
                onClose();
              },
            })
          }
        />
      )}
    </OverlayForm>
  );
};

interface CustomerUpsertFormContentProps {
  form: FormInstance;
  mode: Mode;
  open: boolean;
  customerId?: string;
  detail?: Customer;
  onCreate: (values: Partial<Customer>) => void;
  onUpdate: (values: Partial<Customer> & { id: string }) => void;
  partyTypeDefault: PartyType;
  partnerRoleDefault?: PartnerRole;
}

const CustomerUpsertFormContent: React.FC<CustomerUpsertFormContentProps> = ({
  form,
  mode,
  open,
  customerId,
  detail,
  onCreate,
  onUpdate,
  partyTypeDefault,
  partnerRoleDefault,
}) => {
  const isEdit = mode === "edit";

  useEffect(() => {
    if (!open) {
      form.resetFields();
      return;
    }

    if (isEdit && detail) {
      // ✅ Build partnerRoles từ flags; fallback từ partyType
      const partnerRoles: PartnerRole[] = [];

      const flagCustomer =
        detail.isCustomer ?? (detail.partyType === "CUSTOMER" ? true : false);
      const flagSupplier =
        detail.isSupplier ?? (detail.partyType === "SUPPLIER" ? true : false);
      const flagInternal =
        detail.isInternal ?? (detail.partyType === "INTERNAL" ? true : false);

      if (flagCustomer) partnerRoles.push("CUSTOMER");
      if (flagSupplier) partnerRoles.push("SUPPLIER");
      if (flagInternal) partnerRoles.push("INTERNAL");
      partnerRoles.push(
        ...(detail.partnerRoles ?? []).filter(
          (role) => !MERCHANT_ROLE_VALUES.has(String(role)),
        ),
      );

      // nếu data cũ thiếu hết flags thì default theo partyTypeDefault
      if (partnerRoles.length === 0) {
        partnerRoles.push(
          partnerRoleDefault
            ? partnerRoleDefault
            : partyTypeDefault === "SUPPLIER"
            ? "SUPPLIER"
            : partyTypeDefault === "INTERNAL"
            ? "INTERNAL"
            : "CUSTOMER"
        );
      }

      form.setFieldsValue({
        code: detail.code,
        taxCode: detail.taxCode,
        name: detail.name,
        billingAddress: detail.billingAddress,
        shippingAddress: detail.shippingAddress,
        contactEmail: detail.contactEmail,
        contactPhone: detail.contactPhone,
        merchantRole: detail.merchantRole ?? undefined,
        // Bỏ trống ngày áp dụng: chỉ khi người dùng đổi loại thương nhân mới cần điền,
        // điền sẵn ngày cũ sẽ khiến kỳ mới bị lùi về quá khứ ngoài ý muốn.
        merchantEffectiveFrom: undefined,
        ownerEffectiveDates: undefined,
        partnerRoles,
        taxVerified: detail.taxVerified,
        taxSource: detail.taxSource,
        salesOwnerEmpId: detail?.salesOwnerEmpId ?? undefined,
        accountingOwnerEmpId: detail?.accountingOwnerEmpId ?? undefined,
        legalOwnerEmpId: detail?.legalOwnerEmpId ?? undefined,
        documentOwnerEmpId: (detail as any)?.documentOwnerEmpId ?? undefined,
        managerOwnerEmpId: detail?.managerOwnerEmpId ?? undefined,
        groupId: (detail as any)?.groupId ?? undefined,
        note: detail?.note ?? "",
      });
    }
  }, [open, isEdit, detail, form, partyTypeDefault, partnerRoleDefault]);

  const handleFinish = (values: any) => {
    const partnerRoles: PartnerRole[] = Array.isArray(values.partnerRoles)
      ? values.partnerRoles
      : [];

    // Đối tác dịch vụ (bảo hiểm, giám định, đại lý…) tạo/sửa ở màn Nhà cung cấp hay Khách hàng vẫn phải
    // giữ vai trò của màn đó, nếu không lưu xong sẽ biến mất khỏi danh sách đang xem.
    const onlyServiceRoles =
      !values.merchantRole && !partnerRoles.some((role) => ["CUSTOMER", "SUPPLIER", "INTERNAL"].includes(role));
    const isCustomer = partnerRoles.includes("CUSTOMER") || (onlyServiceRoles && partyTypeDefault === "CUSTOMER");
    const isSupplier = partnerRoles.includes("SUPPLIER") || (onlyServiceRoles && partyTypeDefault === "SUPPLIER");
    const isInternal = partnerRoles.includes("INTERNAL");
    const specializedRoles = partnerRoles.filter(
      (role) =>
        !["CUSTOMER", "SUPPLIER", "INTERNAL"].includes(role) &&
        !MERCHANT_ROLE_VALUES.has(String(role)),
    ) as Customer["partnerRoles"];

    // ✅ partyType để tương thích data cũ / query cũ
    const partyType: PartyType = (() => {
      if (isInternal) return "INTERNAL";
      if (isSupplier && !isCustomer) return "SUPPLIER";
      return "CUSTOMER";
    })();

    const payload: Partial<Customer> = {
      code: values.code || undefined,
      name: values.name,
      merchantRole: values.merchantRole ?? null,
      // Bỏ trống = backend áp dụng từ hôm nay.
      merchantEffectiveFrom: values.merchantEffectiveFrom
        ? (values.merchantEffectiveFrom as Dayjs).format("YYYY-MM-DD")
        : undefined,
      // Đổi người phụ trách: ngày người mới bắt đầu phụ trách, riêng từng vai trò (trống = hôm nay).
      ownerEffectiveDates: values.ownerEffectiveDates
        ? Object.fromEntries(
            Object.entries(values.ownerEffectiveDates as Record<string, Dayjs | undefined>)
              .filter(([, day]) => !!day)
              .map(([role, day]) => [role, (day as Dayjs).format("YYYY-MM-DD")]),
          )
        : undefined,
      // flags + partyType
      isCustomer,
      isSupplier,
      isInternal,
      partnerRoles: specializedRoles,
      partyType,

      taxCode: values.taxCode || undefined,
      billingAddress: values.billingAddress || undefined,
      shippingAddress: values.shippingAddress || undefined,
      contactEmail: values.contactEmail || undefined,
      contactPhone: values.contactPhone || undefined,
      // Tài khoản ngân hàng có màn quản lý riêng (PartyBankAccountsModal) vì chúng được
      // kế toán sửa theo nhịp khác, và xóa một tài khoản đã gắn chứng từ có ràng buộc
      // riêng — không gộp vào một lần lưu hồ sơ.

      taxVerified: !!values.taxVerified,
      taxSource: values.taxSource || undefined,

      salesOwnerEmpId: values?.salesOwnerEmpId ?? undefined,
      accountingOwnerEmpId: values?.accountingOwnerEmpId ?? undefined,
      legalOwnerEmpId: values?.legalOwnerEmpId ?? undefined,
      // Ô xóa được: khi sửa, xóa trống thì gửi null để bỏ người phụ trách.
      documentOwnerEmpId: values?.documentOwnerEmpId ?? (isEdit ? null : undefined),
      managerOwnerEmpId: values?.managerOwnerEmpId ?? (isEdit ? null : undefined),
      groupId: values?.groupId ?? undefined,

      note: values?.note ?? "",
    };

    if (isEdit && customerId) {
      onUpdate({ id: customerId, ...payload });
    } else {
      onCreate(payload);
    }
  };

  return (
    <CustomerCompactForm
      form={form}
      onFinish={handleFinish}
      partyTypeDefault={partyTypeDefault}
      partnerRoleDefault={partnerRoleDefault}
      merchantHistory={isEdit ? detail?.merchantHistory : undefined}
      ownerBaseline={
        isEdit && detail
          ? {
              salesOwnerEmpId: detail.salesOwnerEmpId ?? null,
              accountingOwnerEmpId: detail.accountingOwnerEmpId ?? null,
              documentOwnerEmpId: (detail as { documentOwnerEmpId?: string | null }).documentOwnerEmpId ?? null,
              legalOwnerEmpId: detail.legalOwnerEmpId ?? null,
              managerOwnerEmpId: detail.managerOwnerEmpId ?? null,
            }
          : undefined
      }
      customerId={isEdit ? customerId : undefined}
    />
  );
};
