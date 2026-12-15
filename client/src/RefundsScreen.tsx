import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, errorMessage, type Role } from './api';
import { Notice } from './Notice';

type SearchOrder = {
  id: string;
  orderNumber: string;
  receiptNumber: string;
  totalMinor: number;
  refundedMinor: number;
  paidAt: number;
  cashierName: string;
  itemNames: string;
};
type Refundable = {
  id: string;
  orderNumber: string;
  receiptNumber: string;
  items: Array<{
    id: string;
    name: string;
    unitPriceMinor: number;
    quantity: number;
    refundableQuantity: number;
  }>;
};
type Refund = {
  id: string;
  refundNumber: string;
  orderNumber: string;
  amountMinor: number;
  reason: string;
  createdAt: number;
  cashierName: string;
};
const number = new Intl.NumberFormat('ar-EG', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const money = (minor: number) => `${number.format(minor / 100)} ج.م`;
const dateTime = new Intl.DateTimeFormat('ar-EG', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Africa/Cairo',
});

export function RefundsScreen({
  role,
  onSessionExpired,
}: {
  role: Role;
  onSessionExpired: () => void;
}) {
  const [search, setSearch] = useState('');
  const [orders, setOrders] = useState<SearchOrder[]>([]);
  const [selected, setSelected] = useState<Refundable>();
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const fail = useCallback(
    (cause: unknown) => {
      if (cause instanceof ApiError && cause.status === 401) onSessionExpired();
      else setError(errorMessage(cause));
    },
    [onSessionExpired],
  );
  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ search });
      setOrders(
        (await api<{ orders: SearchOrder[] }>(`/api/refund-orders?${q}`))
          .orders,
      );
      if (role === 'admin')
        setRefunds(
          (await api<{ refunds: Refund[] }>(`/api/admin/refunds?${q}`)).refunds,
        );
    } catch (cause) {
      fail(cause);
    }
  }, [search, role, fail]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 180);
    return () => clearTimeout(timer);
  }, [load]);
  const inspect = async (id: string) => {
    try {
      const value = (
        await api<{ order: Refundable }>(`/api/refund-orders/${id}`)
      ).order;
      setSelected(value);
      setQuantities({});
      setReason('');
      setError('');
    } catch (cause) {
      fail(cause);
    }
  };
  const total =
    selected?.items.reduce(
      (sum, item) => sum + (quantities[item.id] || 0) * item.unitPriceMinor,
      0,
    ) ?? 0;
  const submit = async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<{ refund: { refundNumber: string } }>(
        `/api/refunds`,
        {
          method: 'POST',
          body: JSON.stringify({
            orderId: selected.id,
            reason,
            items: Object.entries(quantities)
              .filter(([, q]) => q > 0)
              .map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
          }),
        },
      );
      setNotice(`تم تسجيل المرتجع ${result.refund.refundNumber} بنجاح.`);
      setSelected(undefined);
      await load();
    } catch (cause) {
      fail(cause);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="refunds-screen">
      <div className="title-row">
        <div>
          <p className="eyebrow">الحركة النقدية</p>
          <h1>المرتجعات</h1>
          <p>إرجاع أصناف من فاتورة مدفوعة مع تسجيل الكاشير والسبب.</p>
        </div>
      </div>
      <Notice message={notice} tone="success" onDismiss={() => setNotice('')} />
      <div className="panel finance-search">
        <label>
          بحث برقم الطلب أو الإيصال
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ORD-000001 أو RCP-000001"
          />
        </label>
      </div>
      {error && <p className="form-error">{error}</p>}
      <div className="finance-layout">
        <section className="panel">
          <div className="panel-heading">
            <h2>الفواتير المدفوعة</h2>
            <span>{orders.length} فاتورة</span>
          </div>
          <div className="finance-list">
            {orders.length === 0 ? (
              <div className="empty-state">لا توجد فواتير مطابقة.</div>
            ) : (
              orders.map((order) => (
                <button
                  key={order.id}
                  onClick={() => void inspect(order.id)}
                  className={selected?.id === order.id ? 'selected' : ''}
                >
                  <span>
                    <b dir="ltr">{order.orderNumber}</b>
                    <small>
                      {order.receiptNumber} · {order.cashierName}
                    </small>
                    {order.itemNames && (
                      <small className="refund-card-items">
                        ({order.itemNames})
                      </small>
                    )}
                  </span>
                  <span className="refund-card-amount">
                    <strong className="money-value">
                      {money(order.totalMinor - order.refundedMinor)}
                    </strong>
                    <small>متاح للرد</small>
                  </span>
                </button>
              ))
            )}
          </div>
        </section>
        <aside className="panel refund-editor">
          {!selected ? (
            <div className="empty-state">
              <b>إنشاء مرتجع</b>
              <span>اختر فاتورة مدفوعة من القائمة.</span>
            </div>
          ) : (
            <>
              <div className="panel-heading">
                <div>
                  <small>الفاتورة الأصلية</small>
                  <h2 dir="ltr">{selected.orderNumber}</h2>
                </div>
              </div>
              <div className="refund-lines">
                {selected.items.map((item) => (
                  <label
                    key={item.id}
                    className={item.refundableQuantity === 0 ? 'disabled' : ''}
                  >
                    <span>
                      <b>{item.name}</b>
                      <small>
                        <span className="money-value">
                          {money(item.unitPriceMinor)}
                        </span>{' '}
                        · متاح {item.refundableQuantity}
                      </small>
                    </span>
                    <input
                      aria-label={`كمية مرتجع ${item.name}`}
                      type="number"
                      min="0"
                      max={item.refundableQuantity}
                      disabled={item.refundableQuantity === 0}
                      value={quantities[item.id] || 0}
                      onChange={(e) =>
                        setQuantities({
                          ...quantities,
                          [item.id]: Math.max(
                            0,
                            Math.min(
                              item.refundableQuantity,
                              Number(e.target.value),
                            ),
                          ),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <label>
                سبب المرتجع (اختياري)
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="يمكنك إضافة سبب أو ترك الخانة فارغة"
                />
              </label>
              <div className="finance-total">
                <span>قيمة المرتجع</span>
                <strong className="money-value">{money(total)}</strong>
              </div>
              <button
                disabled={busy || total === 0}
                onClick={() => void submit()}
              >
                {busy ? 'جارٍ التسجيل…' : 'تأكيد وصرف المرتجع'}
              </button>
            </>
          )}
        </aside>
      </div>
      {role === 'admin' && (
        <section className="panel refund-history">
          <div className="panel-heading">
            <h2>سجل المرتجعات</h2>
            <span>{refunds.length} مرتجع</span>
          </div>
          {refunds.length === 0 ? (
            <div className="empty-state">لا توجد مرتجعات مسجلة.</div>
          ) : (
            <div className="responsive-table">
              <table>
                <thead>
                  <tr>
                    <th>المرتجع</th>
                    <th>الطلب</th>
                    <th>الكاشير</th>
                    <th>السبب</th>
                    <th>التاريخ</th>
                    <th>المبلغ</th>
                  </tr>
                </thead>
                <tbody>
                  {refunds.map((r) => (
                    <tr key={r.id}>
                      <td dir="ltr">{r.refundNumber}</td>
                      <td dir="ltr">{r.orderNumber}</td>
                      <td>{r.cashierName}</td>
                      <td>{r.reason || 'بدون سبب'}</td>
                      <td>{dateTime.format(new Date(r.createdAt))}</td>
                      <td>
                        <strong>{money(r.amountMinor)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
