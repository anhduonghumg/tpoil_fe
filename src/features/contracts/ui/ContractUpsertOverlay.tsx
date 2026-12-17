import { ArchiveLocation } from "../../../shared/ui/ArchiveLocation";
// features/contracts/ui/ContractUpsertOverlay.tsx
import React, { useEffect, useState } from "react";
import { Form } from "antd";
import type { FormInstance } from "antd";
import dayjs from "dayjs";
import {
  useContractDetail,
  useCreateContract,
  useUpdateContract,
  useContractsForRenewal,
  useCreateContractAttachment, // <-- NEW
} from "../hooks";
import type { Contract, ContractFormValues } from "../types";
import type { ContractUpsertPayload } from "../types";
import OverlayForm from "../../employees/ui/OverlayForm";
import {
  ContractAttachmentsCreateSection,
  ContractAttachmentsEditSection,
  PendingContractAttachment,
} from "./ContractAttachmentsSection";
import { ContractCompactForm } from "./ContractFormCompact";
// import { createContractAttachment } from "../api";

type Mode = "create" | "edit";

interface ContractUpsertOverlayProps {
  mode: Mode;
  open: boolean;
  contractId?: string;
  defaultCustomerId?: string | null;
  /** Lập hợp đồng gia hạn từ hợp đồng này: điền sẵn khách, loại, tên, ngày tiếp nối và "Gia hạn từ HĐ". */
  renewalOfId?: string;
  onClose: () => void;
  onSuccess?: (id: string) => void;
}

export const ContractUpsertOverlay: React.FC<ContractUpsertOverlayProps> = ({
  mode,
  open,
  contractId,
  defaultCustomerId,
  renewalOfId,
  onClose,
  onSuccess,
}) => {
  const isEdit = mode === "edit";

  const { data: detail, isLoading: detailLoading } = useContractDetail(
    isEdit ? contractId : undefined
  );
  const { data: renewalOrigin, isLoading: originLoading } = useContractDetail(
    !isEdit ? renewalOfId : undefined
  );

  const createMutation = useCreateContract();
  const updateMutation = useUpdateContract(contractId || "");
  const createAttachmentMutation = useCreateContractAttachment();

  const loading =
    detailLoading || originLoading || createMutation.isPending || updateMutation.isPending;

  const [pendingAttachments, setPendingAttachments] = useState<
    PendingContractAttachment[]
  >([]);

  const title = isEdit ? "Sửa hợp đồng" : renewalOfId ? "Gia hạn hợp đồng" : "Thêm hợp đồng";

  const handleClose = () => {
    setPendingAttachments([]);
    onClose();
  };

  return (
    <OverlayForm
      title={title}
      open={open}
      onClose={handleClose}
      variant="modal"
      size="xl"
      loading={loading}
      confirmClose={true}
      fullHeight={true}
    >
      {({ form }) => (
        <ContractUpsertFormContent
          form={form}
          mode={mode}
          open={open}
          contractId={contractId}
          detail={detail}
          renewalOrigin={renewalOrigin}
          defaultCustomerId={defaultCustomerId}
          onCreate={async (values, attachments) => {
            const payload = mapFormToPayload(values);

            const created = await createMutation.mutateAsync(payload);
            const contractIdCreated = created?.data?.id;

            // ====== TẠO ATTACHMENTS SAU KHI TẠO HĐ ======
            if (contractIdCreated && attachments.length) {
              await Promise.all(
                attachments.map((att) =>
                  createAttachmentMutation.mutateAsync({
                    contractId: contractIdCreated,
                    fileName: att.fileName,
                    fileUrl: att.fileUrl,
                    category: att.category ?? null,
                    externalUrl: att.externalUrl ?? undefined,
                  })
                )
              );
            }

            setPendingAttachments([]);
            onSuccess?.(contractIdCreated as string);
            handleClose();
          }}
          onUpdate={async (values) => {
            if (!contractId) return;
            const payload = mapFormToPayload(values);
            const updated = await updateMutation.mutateAsync({
              id: contractId,
              body: payload,
            });

            // API sửa trả thẳng hợp đồng (đã bỏ lớp data).
            onSuccess?.(updated?.id ?? contractId);
            handleClose();
          }}
          pendingAttachments={pendingAttachments}
          onPendingAttachmentsChange={setPendingAttachments}
        />
      )}
    </OverlayForm>
  );
};

function mapFormToPayload(values: ContractFormValues): ContractUpsertPayload {
  return {
    customerId: values.customerId ?? null,
    contractTypeId: values.contractTypeId,
    code: values.code,
    name: values.name,
    startDate: values.startDate.format("YYYY-MM-DD"),
    endDate: values.endDate.format("YYYY-MM-DD"),
    status: values.status,
    paymentTermDays:
      typeof values.paymentTermDays === "number"
        ? values.paymentTermDays
        : null,
    creditLimitOverride:
      typeof values.creditLimitOverride === "number"
        ? values.creditLimitOverride
        : null,
    riskLevel: values.riskLevel,
    sla: values.sla ?? null,
    deliveryScope: values.deliveryScope ?? null,
    renewalOfId: values.renewalOfId ?? null,
    approvalRequestId: values.approvalRequestId ?? null,
  };
}

interface ContractUpsertFormContentProps {
  form: FormInstance;
  mode: Mode;
  open: boolean;
  contractId?: string;
  detail?: Contract;
  renewalOrigin?: Contract;
  defaultCustomerId?: string | null;
  onCreate: (
    values: ContractFormValues,
    attachments: PendingContractAttachment[]
  ) => void | Promise<void>;
  onUpdate: (
    values: ContractFormValues & { id?: string }
  ) => void | Promise<void>;

  pendingAttachments: PendingContractAttachment[];
  onPendingAttachmentsChange: (next: PendingContractAttachment[]) => void;
}

const ContractUpsertFormContent: React.FC<ContractUpsertFormContentProps> = ({
  form,
  mode,
  open,
  detail,
  renewalOrigin,
  defaultCustomerId,
  onCreate,
  onUpdate,
  pendingAttachments,
  onPendingAttachmentsChange,
}) => {
  const isEdit = mode === "edit";

  const watchedCustomerId =
    Form.useWatch("customerId", form) ?? defaultCustomerId ?? null;

  const { data: renewalContracts = [], isLoading: renewalLoading } =
    useContractsForRenewal(watchedCustomerId ?? undefined, detail?.id);

  useEffect(() => {
    if (!open) {
      form.resetFields();
      return;
    }

    if (isEdit && detail) {
      form.setFieldsValue({
        customerId: detail.customerId ?? defaultCustomerId,
        contractTypeId: detail.contractTypeId,
        code: detail.code,
        name: detail.name,
        startDate: dayjs(detail.startDate),
        endDate: dayjs(detail.endDate),
        status: detail.status,
        paymentTermDays: detail.paymentTermDays ?? undefined,
        creditLimitOverride: detail.creditLimitOverride ?? undefined,
        riskLevel: detail.riskLevel,
        sla: detail.sla ?? undefined,
        deliveryScope: detail.deliveryScope ?? undefined,
        renewalOfId: detail.renewalOfId ?? undefined,
        approvalRequestId: detail.approvalRequestId ?? undefined,
      });
    } else {
      form.resetFields();
      form.setFieldsValue({
        status: "Active",
        riskLevel: "Low",
        paymentTermDays: 15,
      });
      if (renewalOrigin) {
        // HĐ gia hạn nối tiếp ngay sau HĐ gốc, cùng thời hạn; backend bắt ngày bắt đầu phải sau ngày hết hạn gốc.
        const start = dayjs(renewalOrigin.endDate).add(1, "day");
        const months = Math.max(1, dayjs(renewalOrigin.endDate).diff(dayjs(renewalOrigin.startDate), "month") + 1);
        form.setFieldsValue({
          customerId: renewalOrigin.customerId ?? defaultCustomerId,
          contractTypeId: renewalOrigin.contractTypeId,
          name: renewalOrigin.name,
          startDate: start,
          endDate: start.add(months, "month").subtract(1, "day"),
          paymentTermDays: renewalOrigin.paymentTermDays ?? 15,
          riskLevel: renewalOrigin.riskLevel,
          renewalOfId: renewalOrigin.id,
        });
      }
    }
  }, [open, isEdit, detail, renewalOrigin, defaultCustomerId, form]);

  const handleFinish = (values: ContractFormValues) => {
    const payload: ContractFormValues = {
      customerId: values.customerId ?? null,
      contractTypeId: values.contractTypeId,
  
      code: values.code,
      name: values.name,

      startDate: values.startDate,
      endDate: values.endDate,

      status: values.status,
      paymentTermDays:
        values.paymentTermDays !== undefined
          ? Number(values.paymentTermDays)
          : null,
      creditLimitOverride:
        values.creditLimitOverride !== undefined
          ? Number(values.creditLimitOverride)
          : null,

      riskLevel: values.riskLevel,
      sla: values.sla ?? null,
      deliveryScope: values.deliveryScope ?? null,

      renewalOfId: values.renewalOfId ?? null,
      approvalRequestId: values.approvalRequestId ?? null,
    };
    if (isEdit) {
      onUpdate({ id: detail?.id, ...payload });
    } else {
      onCreate(payload, pendingAttachments);
    }
  };

  return (
    <>
      <ArchiveLocation source="contract" id={isEdit ? detail?.id : undefined} />
      <ContractCompactForm
        form={form}
        onFinish={handleFinish}
        renewalOptions={renewalContracts}
        renewalLoading={renewalLoading}
      />

      {mode === "create" && (
        <ContractAttachmentsCreateSection
          attachments={pendingAttachments}
          onChange={onPendingAttachmentsChange}
        />
      )}

      {isEdit && detail?.id && (
        <ContractAttachmentsEditSection
          contractId={detail.id}
          initialAttachments={detail.attachments ?? []}
        />
      )}
    </>
  );
};
