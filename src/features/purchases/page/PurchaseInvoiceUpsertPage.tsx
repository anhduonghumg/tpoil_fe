import React from "react";
import { Empty } from "antd";
import { useNavigate, useSearchParams } from "react-router-dom";
import { usePurchaseOrderDetail } from "../hooks";
import { purchaseOrderPath } from "../orderPath";
import SupplierInvoiceEditor from "../ui/SupplierInvoiceEditor";

/**
 * Đường dẫn cũ /purchase-invoices/create?poId=…: mở hộp nhập hóa đơn dùng chung
 * (cùng hộp ở màn đơn lô / hồ sơ), đóng thì về đơn, lưu xong sang chi tiết hóa đơn.
 */
export default function PurchaseInvoiceUpsertPage() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const poId = search.get("poId");
  const poQ = usePurchaseOrderDetail(poId ?? undefined);
  const saved = React.useRef(false);
  if (!poId) return <Empty description="Thiếu đơn mua để nhận hóa đơn" />;
  return (
    <SupplierInvoiceEditor
      open
      poId={poId}
      onClose={() => !saved.current && navigate(poQ.data ? `${purchaseOrderPath({ ...(poQ.data as any), id: poId })}?tab=invoices` : "/commercial-purchases/retail")}
      onSaved={(invoice) => {
        saved.current = true;
        navigate(`/purchase-invoices/${invoice.id}`, { replace: true });
      }}
    />
  );
}
