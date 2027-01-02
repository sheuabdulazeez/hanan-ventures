import { Document,Page,StyleSheet,Text,View } from "@react-pdf/renderer";
import { format } from "date-fns";
import { TProduct } from "@/types/database";
import { useAppStore } from "@/lib/store";

interface StockReportPDFProps {
  products: TProduct[];
  businessName?: string;
  /** Set when printing on a receipt printer: a narrow page with fewer columns. */
  paperWidth?: 58 | 80;
  /** Only for admins and managers. */
  showCost: boolean;
}

const styles = StyleSheet.create({
  page: {
    padding: 24,
    fontFamily: "Helvetica",
    fontSize: 9,
    color: "#111",
  },
  header: { marginBottom: 12 },
  title: { fontSize: 14, fontFamily: "Helvetica-Bold" },
  subtitle: { fontSize: 9, color: "#555", marginTop: 4 },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#ddd",
    paddingBottom: 6,
    marginTop: 8,
  },
  row: {
    flexDirection: "row",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f1f1",
  },
  colName: { width: "34%" },
  colCategory: { width: "20%" },
  colQty: { width: "12%", textAlign: "right" },
  colCost: { width: "17%", textAlign: "right" },
  colPrice: { width: "17%", textAlign: "right" },
  bold: { fontFamily: "Helvetica-Bold" },
  receiptPage: { padding: 8, fontSize: 8 },
  receiptName: { width: "40%", paddingRight: 2 },
  receiptQty: { width: "14%", textAlign: "right" },
  receiptMoney: { width: "23%", textAlign: "right" },
});

export default function StockReportPDF({ products, businessName, paperWidth, showCost }: StockReportPDFProps) {
  // Not the hook form: react-pdf's renderer can't run store subscriptions.
  const { currencySymbol } = useAppStore.getState().systemSettings;

  const name = paperWidth ? styles.receiptName : styles.colName;
  const qty = paperWidth ? styles.receiptQty : styles.colQty;
  const cost = paperWidth ? styles.receiptMoney : styles.colCost;
  const price = paperWidth ? styles.receiptMoney : styles.colPrice;

  return (
    <Document>
      <Page
        // PDF units are points (72 per inch); the height only decides where pages break.
        size={paperWidth ? [(paperWidth / 25.4) * 72, 842] : "A4"}
        style={paperWidth ? [styles.page, styles.receiptPage] : styles.page}
      >
        <View style={styles.header}>
          <Text style={styles.title}>Stock Inventory Report</Text>
          <Text style={styles.subtitle}>
            {businessName ? `${businessName} • ` : ""}{format(new Date(), "PPP")}
          </Text>
        </View>

        <View style={styles.tableHeader}>
          <Text style={[name, styles.bold]}>Product</Text>
          {!paperWidth && <Text style={[styles.colCategory, styles.bold]}>Category</Text>}
          <Text style={[qty, styles.bold]}>Qty</Text>
          {showCost && <Text style={[cost, styles.bold]}>Cost</Text>}
          <Text style={[price, styles.bold]}>Price</Text>
        </View>

        {products.map((p) => (
          <View key={p.id} style={styles.row} wrap={false}>
            <Text style={name}>{p.name}</Text>
            {!paperWidth && <Text style={styles.colCategory}>{p.category || "-"}</Text>}
            <Text style={qty}>{p.quantity_on_hand}</Text>
            {showCost && <Text style={cost}>{currencySymbol}{p.cost_price.toLocaleString()}</Text>}
            <Text style={price}>{currencySymbol}{p.selling_price.toLocaleString()}</Text>
          </View>
        ))}
      </Page>
    </Document>
  );
}
