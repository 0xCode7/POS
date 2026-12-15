import { Router, type RequestHandler } from 'express';
import { z, ZodError } from 'zod';
import type { AppDatabase } from '../db/database.js';
import { FinanceError, IncomeService, RefundService } from './service.js';

const uuid = z.uuid();
const refundInput = z.strictObject({
  orderId: uuid,
  reason: z.string().trim().max(500).optional().default(''),
  items: z
    .array(
      z.strictObject({
        orderItemId: uuid,
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .min(1),
});
const drawerInput = z.strictObject({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).nullable().optional(),
});
const transactionInput = z.strictObject({
  title: z.string().trim().min(1).max(160),
  amountMinor: z.number().int().min(1).max(100_000_000),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(500).nullable().optional(),
});

export function createFinanceRouter(
  database: AppDatabase,
  middleware: {
    authenticate: RequestHandler;
    requireAdmin: RequestHandler;
    csrf: RequestHandler;
  },
) {
  const router = Router(),
    refunds = new RefundService(database),
    income = new IncomeService(database);
  router.get('/refund-orders', middleware.authenticate, (req, res) =>
    res.json({
      orders: refunds.findPaidOrders(String(req.query.search ?? '')),
    }),
  );
  router.get('/refund-orders/:id', middleware.authenticate, (req, res) =>
    res.json({ order: refunds.refundableOrder(String(req.params.id)) }),
  );
  router.post(
    '/refunds',
    middleware.csrf,
    middleware.authenticate,
    (req, res) => {
      const input = parse(refundInput, req.body);
      res.status(201).json({
        refund: refunds.create(
          input.orderId,
          res.locals.user.id,
          input.reason,
          input.items,
        ),
      });
    },
  );
  router.get(
    '/admin/refunds',
    middleware.authenticate,
    middleware.requireAdmin,
    (req, res) =>
      res.json({ refunds: refunds.list(String(req.query.search ?? '')) }),
  );
  router.use('/admin/income', middleware.authenticate, middleware.requireAdmin);
  router.get('/admin/income/drawers', (_req, res) =>
    res.json({ drawers: income.listDrawers() }),
  );
  router.post('/admin/income/drawers', middleware.csrf, (req, res) =>
    res.status(201).json({
      drawer: income.createDrawer(
        res.locals.user.id,
        ...drawerValues(parse(drawerInput, req.body)),
      ),
    }),
  );
  router.get('/admin/income/drawers/:id/transactions', (req, res) =>
    res.json({ transactions: income.listTransactions(String(req.params.id)) }),
  );
  router.post(
    '/admin/income/drawers/:id/transactions',
    middleware.csrf,
    (req, res) =>
      res.status(201).json({
        transaction: income.createTransaction(
          String(req.params.id),
          res.locals.user.id,
          parse(transactionInput, req.body),
        ),
      }),
  );
  router.delete(
    '/admin/income/transactions/:id',
    middleware.csrf,
    (req, res) => {
      income.removeTransaction(String(req.params.id), res.locals.user.id);
      res.status(204).end();
    },
  );
  return router;
}
function drawerValues(
  input: z.infer<typeof drawerInput>,
): [string, string | null | undefined] {
  return [input.name, input.description];
}
function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  try {
    return schema.parse(input);
  } catch (error) {
    if (error instanceof ZodError)
      throw new FinanceError(
        400,
        'VALIDATION_ERROR',
        'راجع البيانات المدخلة.',
        error.issues,
      );
    throw error;
  }
}
