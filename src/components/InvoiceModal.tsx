import { Dialog,DialogContent } from "@/components/ui/dialog";
import { TSale,TSaleItem } from "@/types/database";
import { useState,useEffect } from "react";
import { useAppStore } from "@/lib/store";
import { getCustomerDebtSummary } from "@/database/debtors";
import ReceiptPDF from "./pdf/ReceiptPDF";
import { PDFViewer } from "@react-pdf/renderer";
import PrintInvoiceButton from "./PrintInvoiceButton";

interface InvoiceModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sale: Omit<TSale, "updated_at" | "sale_date">;
  items: Pick<
    TSaleItem,
    "product_name" | "quantity" | "unit_price" | "total_price" | "unit_abbrev"
  >[];
}

export function InvoiceModal({
  open,
  onOpenChange,
  sale,
  items,
}: InvoiceModalProps) {
  const { systemSettings, businessInfo, receiptSettings } = useAppStore();
  const [customerDebt, setCustomerDebt] = useState<{
    previousBalance: number;
    currentBalance: number;
    totalBalance: number;
  } | null>(null);

  useEffect(() => {
    if (open && sale.customer_id && sale.customer_id !== "WALK-IN") {
      loadCustomerDebt();
    } else {
      setCustomerDebt(null);
    }
  }, [open, sale.customer_id, sale.id]);

  const loadCustomerDebt = async () => {
    try {
      const debtSummary = await getCustomerDebtSummary(sale.customer_id!, sale.id);
      setCustomerDebt(debtSummary);
    } catch (error) {
      console.error("Failed to load customer debt:", error);
      setCustomerDebt(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[600px] max-h-screen overflow-hidden">
          <PDFViewer className="h-[90vh] w-[500px] bg-transparent">
            <ReceiptPDF
              customerDebt={customerDebt ?? undefined}
              sale={sale}
              items={items}
              settings={{
                businessInfo,
                receiptSettings,
                systemSettings,
              }}
            />
          </PDFViewer>
          <div className="flex justify-end pb-4">
            <PrintInvoiceButton 
              sale={sale as any}
              items={items as any}
              debt
            />
          </div>
      </DialogContent>
    </Dialog>
  );
}
