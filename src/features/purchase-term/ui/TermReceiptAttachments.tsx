import { useState } from "react";
import { Button, Space, Upload } from "antd";
import type { UploadFile } from "antd";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TermPurchaseOrdersApi } from "../api";
import type { TermGoodsReceipt } from "../types";
import { notifyApiError } from "../../../shared/lib/notification";

export function TermReceiptAttachments({ receipt, orderId, readOnly }: { receipt: TermGoodsReceipt; orderId: string; readOnly: boolean }) {
  const qc = useQueryClient();
  const [pending, setPending] = useState<UploadFile[]>([]);
  const key = ["purchase-terms", "receipt-files", receipt.id];
  const files = useQuery({ queryKey: key, queryFn: () => TermPurchaseOrdersApi.receiptFiles(receipt.id) });
  const upload = useMutation({
    mutationFn: () => TermPurchaseOrdersApi.addReceiptFiles(receipt.id, pending.map((file) => file.originFileObj!).filter(Boolean)),
    onSuccess: (result) => {
      qc.setQueryData(key, result);
      setPending([]);
      qc.invalidateQueries({ queryKey: ["purchase-terms", "detail", orderId] });
      qc.invalidateQueries({ queryKey: ["purchase-terms", "receipt-files", receipt.id] });
    },
    onError: (error) => notifyApiError(error, "Không thêm được file. Các file cũ vẫn được giữ nguyên."),
  });
  const visible = files.data ?? (receipt.sourceFileUrl ? [{ id: "source", fileName: receipt.sourceFileName || "Chứng từ gốc", fileUrl: receipt.sourceFileUrl }] : []);
  return <div style={{ marginBottom: 12 }}>
    <div style={{ fontWeight: 600, marginBottom: 4 }}>Chứng từ đính kèm</div>
    {visible.map((file) => <div key={file.id} style={{ overflowWrap: "anywhere", marginBottom: 3 }}><a href={file.fileUrl} target="_blank" rel="noreferrer">{file.fileName}</a></div>)}
    {files.isError ? <Space size="small"><span style={{ color: "#b91c1c" }}>Chưa tải được danh sách file.</span><Button size="small" onClick={() => files.refetch()}>Thử lại</Button></Space> : null}
    {!readOnly ? <>
      <Upload multiple maxCount={10} accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp" fileList={pending}
        disabled={upload.isPending} beforeUpload={(file) => {
          if (file.size > 20 * 1024 * 1024) { notifyApiError(new Error("Mỗi file tối đa 20 MB.")); return Upload.LIST_IGNORE; }
          return false;
        }} onChange={({ fileList }) => setPending(fileList)}>
        <Button size="small" disabled={upload.isPending}>Chọn thêm file</Button>
      </Upload>
      {pending.length ? <Button size="small" type="primary" style={{ marginTop: 6 }} loading={upload.isPending} onClick={() => upload.mutate()}>Tải lên {pending.length} file</Button> : null}
      <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>Có thể thêm nhiều file, tối đa 20 MB/file. File đã có được giữ nguyên.</div>
    </> : null}
  </div>;
}
