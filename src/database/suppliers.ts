import { initDatabase } from ".";

export interface Supplier {
    id: string;
    supplier_name: string;
    contact_person: string;
    email: string;
    phone: string;
    address: string;
    created_at: string;
    updated_at: string;
}

export async function getSuppliers() {
    const db = await initDatabase();
    return await db.select<Supplier[]>(
        'SELECT * FROM suppliers ORDER BY created_at DESC'
    );
}

export async function createSupplier(supplier: Omit<Supplier, 'id' | 'created_at' | 'updated_at'>) {
    const db = await initDatabase();
    try {

        await db.execute(
            `INSERT INTO suppliers (supplier_name, contact_person, email, phone, address) 
             VALUES ($1, $2, $3, $4, $5)`,
            [supplier.supplier_name, supplier.contact_person, supplier.email, supplier.phone, supplier.address]
        );

        return true;
    } catch (error) {
        console.error('Error creating supplier:', error);
        throw error;
    }
}

/** Purchase orders and payments recorded against a supplier. */
export async function getSupplierHistory(supplierId: string) {
    const db = await initDatabase();
    const result = await db.selectOne<{ orders: number; payments: number }>(
        `SELECT
            (SELECT COUNT(*) FROM purchase_orders WHERE supplier_id = $1) as orders,
            (SELECT COUNT(*) FROM supplier_payments WHERE supplier_id = $1) as payments`,
        [supplierId]
    );
    return { orders: Number(result?.orders || 0), payments: Number(result?.payments || 0) };
}

/**
 * Only a supplier with no history can be removed. Their orders, balances and
 * payments are financial records, and the foreign keys would cascade to them.
 * The check is part of the DELETE so nothing can be added in between.
 */
export async function deleteSupplier(id: string) {
    const db = await initDatabase();
    const result = await db.execute(
        `DELETE FROM suppliers WHERE id = $1
           AND NOT EXISTS (SELECT 1 FROM purchase_orders WHERE supplier_id = $1)
           AND NOT EXISTS (SELECT 1 FROM supplier_payments WHERE supplier_id = $1)`,
        [id]
    );
    if (!result.rowsAffected) {
        throw new Error("This supplier has orders or payments and can't be deleted.");
    }
}
