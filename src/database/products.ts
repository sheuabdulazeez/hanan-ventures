import { TProduct, TProductPriceHistory, TInventoryAdjustment, InventoryAdjustmentType, TCommonUnit, TProductUnit } from "@/types/database";
import { initDatabase } from ".";

export async function getCommonUnits() {
  const db = await initDatabase();
  const result = await db.select<any[]>('SELECT * FROM common_units ORDER BY name ASC');
  return result.map(u => ({
    ...u,
    related_units: JSON.parse(u.related_units || '[]')
  })) as TCommonUnit[];
}

export async function getProductUnits(productId: string) {
  const db = await initDatabase();
  const result = await db.select<any[]>(`
        SELECT pu.*, cu.name as unit_name, cu.abbrev as unit_abbrev, cu.related_units as unit_related_units
        FROM product_units pu
        JOIN common_units cu ON pu.unit_id = cu.id
        WHERE pu.product_id = $1
    `, [productId]);

  return result.map(u => ({
    ...u,
    is_primary: Boolean(u.is_primary),
    unit: {
      id: u.unit_id,
      name: u.unit_name,
      abbrev: u.unit_abbrev,
      related_units: JSON.parse(u.unit_related_units || '[]'),
      created_at: u.created_at,
      updated_at: u.updated_at
    }
  })) as TProductUnit[];
}

export async function getProducts() {
  const db = await initDatabase();
  const products = await db.select<TProduct[]>('SELECT * FROM products ORDER BY name ASC');

  // Attach units to each product
  for (const product of products) {
    product.product_units = await getProductUnits(product.id);
  }

  return products;
}

export async function getProductById(id: string) {
  const db = await initDatabase();
  const product = await db.selectOne<TProduct>('SELECT * FROM products WHERE id = $1', [id]);

  if (product) {
    product.product_units = await getProductUnits(id);
  }

  return product;
}

export async function createProduct(
  product: Omit<TProduct, "id" | "created_at" | "updated_at" | "reorder_level" | "description" | "product_units"> & {
    reorder_level?: number;
    description?: string;
    product_units?: Omit<TProductUnit, "id" | "product_id" | "created_at" | "updated_at">[];
  }
) {
  const db = await initDatabase();

  try {
    const { id } = await db.selectOne<{ id: string }>(
      `SELECT lower(hex(randomblob(16))) as id`
    );

    await db.beginTransaction();

    await db.executeQuery(
      'INSERT INTO products (id, name, category, cost_price, selling_price, quantity_on_hand, reorder_level, description, base_unit) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
      [
        id,
        product.name,
        product.category,
        product.cost_price,
        product.selling_price,
        product.quantity_on_hand,
        product.reorder_level || 5,
        product.description || "",
        product.base_unit || null
      ]
    );

    if (product.product_units && product.product_units.length > 0) {
      validateProductUnits(product.product_units);
      for (const pu of product.product_units) {
        await db.executeQuery(
          'INSERT INTO product_units (product_id, unit_id, conversion_to_base, selling_price, is_primary) VALUES ($1, $2, $3, $4, $5)',
          [id, pu.unit_id, pu.conversion_to_base, pu.selling_price, pu.is_primary ? 1 : 0]
        );
      }
    }

    await db.commit();
    console.log('[DB] Transaction committed successfully');

    return id;
  } catch (error) {
    // Only rollback if transaction was started
    try { await db.rollback(); } catch { }
    throw error;
  }
}

export async function updateProduct(id: string, product: Partial<Omit<TProduct, "id" | "created_at" | "updated_at">>) {
  const db = await initDatabase();
  const filteredEntries = Object.entries(product)
    .filter(([_, value]) => value !== undefined);

  if (filteredEntries.length === 0) return;

  const setClause = filteredEntries
    .map(([key, _], index) => `${key} = $${index + 1}`)
    .join(', ');

  const values = filteredEntries.map(([_, value]) => value);
  values.push(id);

  await db.execute(
    `UPDATE products SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = $${values.length}`,
    values
  );
}

type UnitInput = Omit<TProductUnit, "id" | "product_id" | "created_at" | "updated_at">;

/** Throws a readable error if the unit list can't be saved as-is. */
export function validateProductUnits(units: UnitInput[]) {
  const seen = new Set<string>();
  for (const u of units) {
    if (!u.unit_id) {
      throw new Error("Every unit row needs a unit selected. Pick one or remove the empty row.");
    }
    if (seen.has(u.unit_id)) {
      throw new Error("The same unit is listed more than once. Each unit can only appear once per product.");
    }
    seen.add(u.unit_id);
    if (!Number.isFinite(Number(u.conversion_to_base)) || Number(u.conversion_to_base) <= 0) {
      throw new Error("Each unit needs a conversion greater than zero (e.g. 1 pack = 12 pieces).");
    }
    if (!Number.isFinite(Number(u.selling_price)) || Number(u.selling_price) < 0) {
      throw new Error("Each unit needs a valid selling price.");
    }
  }
  if (units.length > 0 && units.filter(u => u.is_primary).length !== 1) {
    throw new Error("Exactly one unit must be the main selling unit.");
  }
}

export async function updateProductUnits(productId: string, units: UnitInput[]) {
  validateProductUnits(units);
  const db = await initDatabase();
  try {
    await db.beginTransaction();

    const existing = await db.select<{ id: string; unit_id: string }[]>(
      'SELECT id, unit_id FROM product_units WHERE product_id = $1',
      [productId]
    );

    // Update rows in place so purchase orders that point at a unit keep working;
    // only units that were actually removed get deleted.
    for (const pu of units) {
      const match = existing.find(e => e.unit_id === pu.unit_id);
      if (match) {
        await db.executeQuery(
          `UPDATE product_units
             SET conversion_to_base = $1, selling_price = $2, is_primary = $3, updated_at = CURRENT_TIMESTAMP
           WHERE id = $4`,
          [Number(pu.conversion_to_base), Number(pu.selling_price), pu.is_primary ? 1 : 0, match.id]
        );
      } else {
        await db.executeQuery(
          'INSERT INTO product_units (product_id, unit_id, conversion_to_base, selling_price, is_primary) VALUES ($1, $2, $3, $4, $5)',
          [productId, pu.unit_id, Number(pu.conversion_to_base), Number(pu.selling_price), pu.is_primary ? 1 : 0]
        );
      }
    }

    for (const old of existing.filter(e => !units.some(u => u.unit_id === e.unit_id))) {
      const used = await db.selectOne<{ n: number }>(
        `SELECT (SELECT COUNT(*) FROM purchase_order_items WHERE unit_id = $1)
              + (SELECT COUNT(*) FROM purchase_receipt_items WHERE unit_id = $1) AS n`,
        [old.id]
      );
      if (used && Number(used.n) > 0) {
        throw new Error("A unit you removed is used on a purchase order, so it can't be deleted. Keep the unit and change its price instead.");
      }
      await db.executeQuery('DELETE FROM product_units WHERE id = $1', [old.id]);
    }

    await db.commit();
  } catch (error) {
    try { await db.rollback(); } catch { }
    throw error;
  }
}

export async function updateProductQuantity(id: string, quantity: number, adjustmentType: InventoryAdjustmentType, reason: string) {
  if (!(quantity > 0)) {
    throw new Error("Adjustment quantity must be greater than zero.");
  }
  const db = await initDatabase();
  try {
    await db.beginTransaction();

    // Update product quantity. For a decrease, the WHERE clause also acts as a
    // floor check: it only applies if enough stock is on hand, so we can tell
    // an insufficient-stock decrease apart from a no-op via rowsAffected.
    const isDecrease = adjustmentType !== InventoryAdjustmentType.INCREASE;
    const updateResult = await db.executeQuery(
      `UPDATE products
         SET quantity_on_hand = quantity_on_hand + $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 ${isDecrease ? "AND quantity_on_hand >= $3" : ""}`,
      isDecrease
        ? [-quantity, id, quantity]
        : [quantity, id]
    );

    if (!updateResult.rowsAffected) {
      throw new Error("Cannot decrease stock below zero. Check the current quantity on hand.");
    }

    // Log the quantity adjustment
    await db.executeQuery(
      `INSERT INTO inventory_adjustments (id, product_id, quantity, adjustment_type, reason)
         VALUES (lower(hex(randomblob(16))), $1, $2, $3, $4)`,
      [id, quantity, adjustmentType, reason]
    );

    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  }
}

export async function deleteProduct(id: string) {
  const db = await initDatabase();
  await db.execute('DELETE FROM products WHERE id = $1', [id]);
}

export async function getLowStockProducts() {
  const db = await initDatabase();
  const result = await db.select<TProduct[]>(
    'SELECT * FROM products WHERE quantity_on_hand <= reorder_level ORDER BY quantity_on_hand ASC'
  );
  return result;
}

export async function updateStock(id: string, quantity: number) {
  const db = await initDatabase();
  await db.execute(
    'UPDATE products SET quantity_on_hand = quantity_on_hand + $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
    [quantity, id]
  );
}

export async function getProductsByCategory(category: string) {
  const db = await initDatabase();
  const result = await db.select<TProduct[]>(
    'SELECT * FROM products WHERE category = $1 ORDER BY name ASC',
    [category]
  );
  return result;
}

export async function searchProducts(query: string) {
  const db = await initDatabase();
  const searchTerm = `%${query}%`;
  const result = await db.select<TProduct[]>(
    'SELECT * FROM products WHERE name LIKE $1 OR description LIKE $1 OR category LIKE $1',
    [searchTerm]
  );
  return result;
}

export async function updateProductPrices(id: string, prices: { costPrice?: number; sellingPrice?: number }, reason?: string, changedBy?: string) {
  const db = await initDatabase();
  try {
    await db.beginTransaction();

    // Get current prices
    const currentProduct = await db.selectOne<TProduct>(
      'SELECT cost_price, selling_price FROM products WHERE id = $1',
      [id]
    );

    if (!currentProduct) {
      throw new Error('Product not found');
    }

    // Record price changes in history
    if (changedBy) {
      if (prices.costPrice !== undefined && prices.costPrice !== currentProduct.cost_price) {
        await db.executeQuery(
          `INSERT INTO product_price_history 
           (product_id, old_cost_price, new_cost_price, change_reason, changed_by)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, currentProduct.cost_price, prices.costPrice, reason || 'Cost price update', changedBy]
        );
      }

      if (prices.sellingPrice !== undefined && prices.sellingPrice !== currentProduct.selling_price) {
        await db.executeQuery(
          `INSERT INTO product_price_history 
           (product_id, old_selling_price, new_selling_price, change_reason, changed_by)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, currentProduct.selling_price, prices.sellingPrice, reason || 'Selling price update', changedBy]
        );
      }
    }

    // Build update query dynamically
    const updates = [];
    const values = [];
    let paramIndex = 1;

    if (prices.costPrice !== undefined) {
      updates.push(`cost_price = $${paramIndex}`);
      values.push(prices.costPrice);
      paramIndex++;
    }

    if (prices.sellingPrice !== undefined) {
      updates.push(`selling_price = $${paramIndex}`);
      values.push(prices.sellingPrice);
      paramIndex++;
    }

    if (updates.length > 0) {
      updates.push('updated_at = CURRENT_TIMESTAMP');
      values.push(id);

      await db.executeQuery(
        `UPDATE products SET ${updates.join(', ')} WHERE id = $${paramIndex}`,
        values
      );

      // If selling price was updated, also update the primary unit's price
      if (prices.sellingPrice !== undefined) {
        await db.executeQuery(
          `UPDATE product_units 
             SET selling_price = $1, 
                 updated_at = CURRENT_TIMESTAMP 
             WHERE product_id = $2 AND is_primary = 1`,
          [prices.sellingPrice, id]
        );
      }
    }

    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  }
}

export async function getProductPriceHistory(productId: string): Promise<TProductPriceHistory[]> {
  const db = await initDatabase();
  const history = await db.select<TProductPriceHistory[]>(
    `SELECT pph.*, u.name as changed_by_name
     FROM product_price_history pph
     LEFT JOIN users u ON pph.changed_by = u.id
     WHERE pph.product_id = $1
     ORDER BY pph.created_at DESC`,
    [productId]
  );
  return history;
}

export async function getProductInventoryHistory(productId: string): Promise<TInventoryAdjustment[]> {
  const db = await initDatabase();
  const history = await db.select<TInventoryAdjustment[]>(
    `SELECT i.*, u.name as changed_by_name
     FROM inventory_adjustments i
     LEFT JOIN users u ON i.changed_by = u.id
     WHERE product_id = $1
     ORDER BY created_at DESC`,
    [productId]
  );
  return history;
}

export async function getProductAnalytics(productId: string) {
  const db = await initDatabase();

  // Get product details
  const product = await db.selectOne<TProduct>(
    'SELECT * FROM products WHERE id = $1',
    [productId]
  );

  if (!product) {
    throw new Error('Product not found');
  }

  // Get price history
  const priceHistory = await getProductPriceHistory(productId);

  // Get sales data
  const salesData = await db.selectOne(
    `SELECT 
       COUNT(DISTINCT si.sale_id) as totalTransactions,
       SUM(si.quantity - si.returned_quantity) as totalSales,
       SUM(si.total_price * (si.quantity - si.returned_quantity) / si.quantity) as totalRevenue,
       AVG(si.unit_price) as avgSellingPrice,
       MIN(si.unit_price) as minSellingPrice,
       MAX(si.unit_price) as maxSellingPrice,
       ((SUM(si.profit * (si.quantity - si.returned_quantity) / si.quantity) / SUM(si.total_price * (si.quantity - si.returned_quantity) / si.quantity)) * 100) as profitMargin,
       (SUM(si.profit * (si.quantity - si.returned_quantity) / si.quantity) / SUM(si.quantity - si.returned_quantity)) as avgProfitPerSale,
       SUM(si.profit * (si.quantity - si.returned_quantity) / si.quantity) as totalProfit
     FROM sale_items si
     WHERE si.product_id = $1`,
    [productId]
  );
  // is stockValue not supposed to be product quantity on hand * current selling price?


  // Get monthly sales trend
  const monthlySales = await db.select(
    `SELECT 
       strftime('%Y-%m', s.sale_date) as month,
       SUM(si.quantity - si.returned_quantity) as quantity_sold,
       SUM(si.total_price * (si.quantity - si.returned_quantity) / si.quantity) as revenue,
       SUM(si.profit * (si.quantity - si.returned_quantity) / si.quantity) as profit
     FROM sale_items si
     JOIN sales s ON si.sale_id = s.id
     WHERE si.product_id = $1
     GROUP BY strftime('%Y-%m', s.sale_date)
     ORDER BY month DESC
     LIMIT 12`,
    [productId]
  );

  salesData.stockValue = product.quantity_on_hand * product.selling_price;
  return {
    product,
    priceHistory,
    salesData: salesData,
    monthlySales
  };
}