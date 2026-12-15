import { randomUUID } from 'node:crypto';
import type { AppDatabase } from '../db/database.js';

export class FinanceError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export class RefundService {
  constructor(private database: AppDatabase) {}

  findPaidOrders(search: string) {
    const term = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    return this.database.sqlite
      .prepare(
        `SELECT o.id, o.order_number AS orderNumber, o.total_minor AS totalMinor,
              p.created_at AS paidAt, r.receipt_number AS receiptNumber,
              u.display_name AS cashierName,
              COALESCE((SELECT GROUP_CONCAT(name, '، ') FROM
                (SELECT DISTINCT item_name_snapshot AS name FROM order_items
                  WHERE order_id=o.id ORDER BY created_at)), '') AS itemNames,
              COALESCE((SELECT SUM(amount_minor) FROM refunds WHERE order_id=o.id),0) AS refundedMinor
         FROM orders o JOIN payments p ON p.order_id=o.id
         JOIN receipts r ON r.order_id=o.id JOIN users u ON u.id=p.processed_by_user_id
        WHERE o.status='PAID' AND (o.order_number LIKE ? ESCAPE '\\' OR r.receipt_number LIKE ? ESCAPE '\\')
        ORDER BY p.created_at DESC LIMIT 30`,
      )
      .all(term, term);
  }

  refundableOrder(id: string) {
    const order = this.database.sqlite
      .prepare(
        `SELECT o.id, o.order_number AS orderNumber, o.total_minor AS totalMinor,
              p.id AS paymentId, r.receipt_number AS receiptNumber
         FROM orders o JOIN payments p ON p.order_id=o.id JOIN receipts r ON r.order_id=o.id
        WHERE o.id=? AND o.status='PAID'`,
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!order)
      throw new FinanceError(
        404,
        'PAID_ORDER_NOT_FOUND',
        'الفاتورة المدفوعة غير موجودة.',
      );
    const items = this.database.sqlite
      .prepare(
        `SELECT oi.id, oi.item_name_snapshot AS name, oi.unit_price_minor AS unitPriceMinor,
              oi.quantity, oi.quantity-COALESCE(SUM(ri.quantity),0) AS refundableQuantity
         FROM order_items oi LEFT JOIN refund_items ri ON ri.order_item_id=oi.id
        WHERE oi.order_id=? GROUP BY oi.id ORDER BY oi.created_at`,
      )
      .all(id);
    return { ...order, items };
  }

  create(
    orderId: string,
    actorId: string,
    reason: string,
    requested: Array<{ orderItemId: string; quantity: number }>,
  ) {
    return this.database.sqlite
      .transaction(() => {
        const order = this.refundableOrder(orderId) as {
          paymentId: string;
          orderNumber: string;
          items: Array<{
            id: string;
            name: string;
            unitPriceMinor: number;
            refundableQuantity: number;
          }>;
        };
        const selected = requested.map((input) => {
          const item = order.items.find(
            (value) => value.id === input.orderItemId,
          );
          if (!item || input.quantity > item.refundableQuantity)
            throw new FinanceError(
              409,
              'REFUND_QUANTITY_EXCEEDED',
              'الكمية المرتجعة أكبر من الكمية المتاحة.',
            );
          return {
            ...item,
            quantity: input.quantity,
            lineTotalMinor: item.unitPriceMinor * input.quantity,
          };
        });
        if (!selected.length)
          throw new FinanceError(
            400,
            'EMPTY_REFUND',
            'اختر صنفًا واحدًا على الأقل للمرتجع.',
          );
        const amountMinor = selected.reduce(
          (sum, item) => sum + item.lineTotalMinor,
          0,
        );
        const sequence = this.database.sqlite
          .prepare(
            'SELECT next_value AS value FROM refund_number_sequence WHERE singleton=1',
          )
          .get() as { value: number };
        this.database.sqlite
          .prepare(
            'UPDATE refund_number_sequence SET next_value=next_value+1 WHERE singleton=1',
          )
          .run();
        const id = randomUUID();
        const createdAt = Date.now();
        const refundNumber = `RET-${String(sequence.value).padStart(6, '0')}`;
        this.database.sqlite
          .prepare(
            'INSERT INTO refunds (id,refund_number,order_id,payment_id,amount_minor,reason,processed_by_user_id,created_at) VALUES (?,?,?,?,?,?,?,?)',
          )
          .run(
            id,
            refundNumber,
            orderId,
            order.paymentId,
            amountMinor,
            reason.trim(),
            actorId,
            createdAt,
          );
        const insert = this.database.sqlite.prepare(
          'INSERT INTO refund_items (id,refund_id,order_item_id,item_name_snapshot,unit_price_minor,quantity,line_total_minor) VALUES (?,?,?,?,?,?,?)',
        );
        for (const item of selected)
          insert.run(
            randomUUID(),
            id,
            item.id,
            item.name,
            item.unitPriceMinor,
            item.quantity,
            item.lineTotalMinor,
          );
        return {
          id,
          refundNumber,
          orderId,
          orderNumber: order.orderNumber,
          amountMinor,
          reason: reason.trim(),
          createdAt,
          items: selected,
        };
      })
      .immediate();
  }

  list(search = '') {
    const term = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    return this.database.sqlite
      .prepare(
        `SELECT rf.id,rf.refund_number AS refundNumber,o.order_number AS orderNumber,
              rf.amount_minor AS amountMinor,rf.reason,rf.created_at AS createdAt,
              u.display_name AS cashierName
         FROM refunds rf JOIN orders o ON o.id=rf.order_id JOIN users u ON u.id=rf.processed_by_user_id
        WHERE rf.refund_number LIKE ? ESCAPE '\\' OR o.order_number LIKE ? ESCAPE '\\'
        ORDER BY rf.created_at DESC`,
      )
      .all(term, term);
  }
}

export class IncomeService {
  constructor(private database: AppDatabase) {}
  listDrawers() {
    return this.database.sqlite
      .prepare(
        `SELECT d.id,d.name,d.description,d.created_at AS createdAt,
              COALESCE(SUM(CASE WHEN t.deleted_at IS NULL THEN t.amount_minor ELSE 0 END),0) AS totalMinor,
              COUNT(CASE WHEN t.deleted_at IS NULL THEN 1 END) AS transactionCount
         FROM income_drawers d LEFT JOIN income_transactions t ON t.drawer_id=d.id
        WHERE d.archived_at IS NULL GROUP BY d.id ORDER BY d.created_at DESC`,
      )
      .all();
  }
  createDrawer(actorId: string, name: string, description?: string | null) {
    const value = {
      id: randomUUID(),
      name: name.trim(),
      description: description?.trim() || null,
      createdAt: Date.now(),
    };
    try {
      this.database.sqlite
        .prepare(
          'INSERT INTO income_drawers (id,name,description,created_by_user_id,created_at,updated_at) VALUES (?,?,?,?,?,?)',
        )
        .run(
          value.id,
          value.name,
          value.description,
          actorId,
          value.createdAt,
          value.createdAt,
        );
    } catch {
      throw new FinanceError(409, 'DRAWER_NAME_EXISTS', 'يوجد درج بنفس الاسم.');
    }
    return { ...value, totalMinor: 0, transactionCount: 0 };
  }
  listTransactions(drawerId: string) {
    return this.database.sqlite
      .prepare(
        `SELECT t.id,t.title,t.amount_minor AS amountMinor,t.transaction_date AS transactionDate,t.notes,t.created_at AS createdAt,u.display_name AS createdByName
         FROM income_transactions t JOIN users u ON u.id=t.created_by_user_id
        WHERE t.drawer_id=? AND t.deleted_at IS NULL ORDER BY t.transaction_date DESC,t.created_at DESC`,
      )
      .all(drawerId);
  }
  createTransaction(
    drawerId: string,
    actorId: string,
    input: {
      title: string;
      amountMinor: number;
      transactionDate: string;
      notes?: string | null;
    },
  ) {
    const drawer = this.database.sqlite
      .prepare(
        'SELECT id FROM income_drawers WHERE id=? AND archived_at IS NULL',
      )
      .get(drawerId);
    if (!drawer)
      throw new FinanceError(404, 'DRAWER_NOT_FOUND', 'درج الإيراد غير موجود.');
    const value = {
      id: randomUUID(),
      ...input,
      title: input.title.trim(),
      notes: input.notes?.trim() || null,
      createdAt: Date.now(),
    };
    this.database.sqlite
      .prepare(
        'INSERT INTO income_transactions (id,drawer_id,title,amount_minor,transaction_date,notes,created_by_user_id,created_at) VALUES (?,?,?,?,?,?,?,?)',
      )
      .run(
        value.id,
        drawerId,
        value.title,
        value.amountMinor,
        value.transactionDate,
        value.notes,
        actorId,
        value.createdAt,
      );
    return value;
  }
  removeTransaction(id: string, actorId: string) {
    const result = this.database.sqlite
      .prepare(
        'UPDATE income_transactions SET deleted_at=?,deleted_by_user_id=? WHERE id=? AND deleted_at IS NULL',
      )
      .run(Date.now(), actorId, id);
    if (result.changes !== 1)
      throw new FinanceError(
        404,
        'TRANSACTION_NOT_FOUND',
        'المعاملة غير موجودة.',
      );
  }
}
