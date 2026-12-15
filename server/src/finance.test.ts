import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type AppDatabase } from './db/database.js';
import {
  FinanceError,
  IncomeService,
  RefundService,
} from './finance/service.js';

describe('refunds and income drawers', () => {
  let directory: string;
  let database: AppDatabase;
  let userId: string;
  let orderId: string;
  let itemId: string;
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'restaurant-finance-'));
    database = openDatabase({ dataDirectory: directory });
    userId = randomUUID();
    orderId = randomUUID();
    itemId = randomUUID();
    const categoryId = randomUUID(),
      menuId = randomUUID(),
      paymentId = randomUUID(),
      now = Date.now();
    database.sqlite
      .prepare(
        "INSERT INTO users (id,username,display_name,password_hash,role,active,created_at,updated_at) VALUES (?,?,?,?,'admin',1,?,?)",
      )
      .run(userId, 'owner', 'المدير', 'hash', now, now);
    database.sqlite
      .prepare(
        'INSERT INTO menu_categories (id,name,sort_order,is_active,created_at,updated_at) VALUES (?,?,0,1,?,?)',
      )
      .run(categoryId, 'مشروبات', now, now);
    database.sqlite
      .prepare(
        'INSERT INTO menu_items (id,category_id,name,price_minor,is_available,is_archived,sort_order,created_at,updated_at) VALUES (?,?,?,2500,1,0,0,?,?)',
      )
      .run(menuId, categoryId, 'شاي', now, now);
    database.sqlite
      .prepare(
        "INSERT INTO orders (id,order_number,status,created_by_user_id,subtotal_minor,total_minor,version,created_at,updated_at) VALUES (?,?,'PAID',?,5000,5000,2,?,?)",
      )
      .run(orderId, 'ORD-000001', userId, now, now);
    database.sqlite
      .prepare(
        'INSERT INTO order_items (id,order_id,menu_item_id,item_name_snapshot,unit_price_minor,quantity,line_total_minor,created_at,updated_at) VALUES (?,?,?,?,2500,2,5000,?,?)',
      )
      .run(itemId, orderId, menuId, 'شاي', now, now);
    database.sqlite
      .prepare(
        "INSERT INTO payments (id,order_id,method,amount_due_minor,cash_tendered_minor,change_minor,processed_by_user_id,created_at) VALUES (?,?,'CASH',5000,5000,0,?,?)",
      )
      .run(paymentId, orderId, userId, now);
    database.sqlite
      .prepare(
        'INSERT INTO receipts (id,receipt_number,order_id,payment_id,snapshot_json,created_at) VALUES (?,?,?,?,?,?)',
      )
      .run(randomUUID(), 'RCP-000001', orderId, paymentId, '{}', now);
  });
  afterEach(() => {
    database.sqlite.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('creates partial refunds and never permits more than the sold quantity', () => {
    const service = new RefundService(database);
    expect(service.findPaidOrders('ORD-000001')).toEqual([
      expect.objectContaining({ itemNames: 'شاي' }),
    ]);
    const first = service.create(orderId, userId, 'طلب العميل', [
      { orderItemId: itemId, quantity: 1 },
    ]);
    expect(first).toMatchObject({
      refundNumber: 'RET-000001',
      amountMinor: 2500,
    });
    expect(
      (
        service.refundableOrder(orderId).items as Array<{
          refundableQuantity: number;
        }>
      )[0]?.refundableQuantity,
    ).toBe(1);
    expect(() =>
      service.create(orderId, userId, 'مرة أخرى', [
        { orderItemId: itemId, quantity: 2 },
      ]),
    ).toThrowError(FinanceError);
    const second = service.create(orderId, userId, '', [
      { orderItemId: itemId, quantity: 1 },
    ]);
    expect(second.refundNumber).toBe('RET-000002');
    expect(second.reason).toBe('');
    expect(service.list()).toHaveLength(2);
  });

  it('totals active income transactions per drawer and soft deletes them', () => {
    const service = new IncomeService(database);
    const drawer = service.createDrawer(userId, 'إيرادات التوصيل', 'دخل خارجي');
    const transaction = service.createTransaction(drawer.id, userId, {
      title: 'إيراد الثلاثاء',
      amountMinor: 12500,
      transactionDate: '2026-12-15',
    });
    expect(service.listDrawers()).toEqual([
      expect.objectContaining({
        name: 'إيرادات التوصيل',
        totalMinor: 12500,
        transactionCount: 1,
      }),
    ]);
    service.removeTransaction(transaction.id, userId);
    expect(service.listTransactions(drawer.id)).toEqual([]);
    expect(service.listDrawers()).toEqual([
      expect.objectContaining({ totalMinor: 0, transactionCount: 0 }),
    ]);
  });
});
