import { useEffect, useState } from "react";
import { addMonths, addWeeks, format, startOfMonth, startOfWeek, subDays } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getCustomerProductSales, TCustomerProductSales } from "@/database/sales";
import { Button } from "./ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";

type Period = "weekly" | "monthly";

const money = (value: number) =>
  `₦${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

export function CustomerSalesAnalysis({ customerId }: { customerId: string }) {
  const [period, setPeriod] = useState<Period>("weekly");
  // 0 is the current week or month, -1 the one before, and so on.
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<TCustomerProductSales[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const now = new Date();
  const start =
    period === "weekly"
      ? addWeeks(startOfWeek(now, { weekStartsOn: 1 }), offset)
      : addMonths(startOfMonth(now), offset);
  const end = period === "weekly" ? addWeeks(start, 1) : addMonths(start, 1);
  const label =
    period === "weekly"
      ? `${format(start, "MMM d")} – ${format(subDays(end, 1), "MMM d, yyyy")}`
      : format(start, "MMMM yyyy");

  useEffect(() => {
    // Ignore a slow reply for a period the user has already moved away from.
    let stale = false;
    setStatus("loading");
    getCustomerProductSales(customerId, start, end)
      .then((data) => {
        if (stale) return;
        setRows(data);
        setStatus("ready");
      })
      .catch((error) => {
        console.error("Failed to load customer sales analysis:", error);
        if (!stale) setStatus("error");
      });
    return () => {
      stale = true;
    };
  }, [customerId, start.getTime(), end.getTime()]);

  const total = rows.reduce((sum, row) => sum + row.amount, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
        <div className="flex gap-1">
          {(["weekly", "monthly"] as const).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={period === value ? "default" : "outline"}
              className="text-[10px] font-black uppercase tracking-widest"
              onClick={() => {
                setPeriod(value);
                setOffset(0);
              }}
            >
              {value}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" aria-label="Previous period" onClick={() => setOffset(offset - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-40 text-center text-xs font-black text-slate-900">{label}</span>
          <Button variant="outline" size="sm" aria-label="Next period" disabled={offset >= 0} onClick={() => setOffset(offset + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50">
              <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-500 px-4">Product</TableHead>
              <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-500 text-right">Quantity</TableHead>
              <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-500 text-right px-4">Value/Amount Sold</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {status === "ready" && rows.length > 0 ? (
              rows.map((row) => (
                <TableRow key={`${row.product_id}-${row.unit}`}>
                  <TableCell className="text-xs font-bold text-slate-900 px-4">{row.product_name}</TableCell>
                  <TableCell className="text-xs font-bold text-slate-700 text-right">
                    {row.quantity.toLocaleString()} {row.unit}
                  </TableCell>
                  <TableCell className="text-xs font-black text-slate-900 text-right px-4">{money(row.amount)}</TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={3} className="py-10 text-center text-xs font-bold text-slate-400">
                  {status === "loading"
                    ? "Loading..."
                    : status === "error"
                      ? "Could not load sales."
                      : "No purchases in this period."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
          {status === "ready" && rows.length > 0 && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className="text-xs font-black uppercase px-4">Total</TableCell>
                <TableCell className="text-sm font-black text-right px-4">{money(total)}</TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </div>
  );
}
