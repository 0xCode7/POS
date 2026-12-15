import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, errorMessage } from './api';
import { Notice } from './Notice';
type Drawer = {
  id: string;
  name: string;
  description: string | null;
  totalMinor: number;
  transactionCount: number;
};
type Transaction = {
  id: string;
  title: string;
  amountMinor: number;
  transactionDate: string;
  notes: string | null;
  createdByName: string;
};
const number = new Intl.NumberFormat('ar-EG', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const money = (minor: number) => `${number.format(minor / 100)} ج.م`;
const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export function IncomeScreen({
  onSessionExpired,
}: {
  onSessionExpired: () => void;
}) {
  const [drawers, setDrawers] = useState<Drawer[]>([]),
    [selected, setSelected] = useState<Drawer>(),
    [transactions, setTransactions] = useState<Transaction[]>([]);
  const [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [drawerName, setDrawerName] = useState(''),
    [drawerDescription, setDrawerDescription] = useState('');
  const [title, setTitle] = useState(''),
    [amount, setAmount] = useState(''),
    [date, setDate] = useState(today()),
    [notes, setNotes] = useState('');
  const fail = useCallback(
    (cause: unknown) => {
      if (cause instanceof ApiError && cause.status === 401) onSessionExpired();
      else setError(errorMessage(cause));
    },
    [onSessionExpired],
  );
  const selectedId = selected?.id;
  const load = useCallback(async () => {
    try {
      const values = (
        await api<{ drawers: Drawer[] }>('/api/admin/income/drawers')
      ).drawers;
      setDrawers(values);
      if (selectedId) setSelected(values.find((v) => v.id === selectedId));
    } catch (cause) {
      fail(cause);
    }
  }, [fail, selectedId]);
  useEffect(() => {
    // Fetching persisted drawer state is the external synchronization here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  const open = async (drawer: Drawer) => {
    setSelected(drawer);
    try {
      setTransactions(
        (
          await api<{ transactions: Transaction[] }>(
            `/api/admin/income/drawers/${drawer.id}/transactions`,
          )
        ).transactions,
      );
    } catch (cause) {
      fail(cause);
    }
  };
  const createDrawer = async () => {
    try {
      const value = (
        await api<{ drawer: Drawer }>('/api/admin/income/drawers', {
          method: 'POST',
          body: JSON.stringify({
            name: drawerName,
            description: drawerDescription || null,
          }),
        })
      ).drawer;
      setDrawerName('');
      setDrawerDescription('');
      setNotice('تم إنشاء درج الإيراد.');
      await load();
      await open(value);
    } catch (cause) {
      fail(cause);
    }
  };
  const add = async () => {
    if (!selected) return;
    try {
      await api(`/api/admin/income/drawers/${selected.id}/transactions`, {
        method: 'POST',
        body: JSON.stringify({
          title,
          amountMinor: Math.round(Number(amount) * 100),
          transactionDate: date,
          notes: notes || null,
        }),
      });
      setTitle('');
      setAmount('');
      setNotes('');
      setNotice('تمت إضافة معاملة الإيراد.');
      await load();
      await open(selected);
    } catch (cause) {
      fail(cause);
    }
  };
  const remove = async (id: string) => {
    try {
      await api(`/api/admin/income/transactions/${id}`, { method: 'DELETE' });
      setNotice('تم حذف المعاملة من الإجماليات.');
      await load();
      if (selected) await open(selected);
    } catch (cause) {
      fail(cause);
    }
  };
  return (
    <section className="income-screen">
      <div className="title-row">
        <div>
          <p className="eyebrow">الإدارة المالية</p>
          <h1>أدراج الإيرادات</h1>
          <p>قسّم الإيرادات الإضافية إلى أدراج وسجّل معاملات كل درج.</p>
        </div>
      </div>
      <Notice message={notice} tone="success" onDismiss={() => setNotice('')} />
      {error && <p className="form-error">{error}</p>}
      <div className="finance-layout">
        <section className="panel">
          <div className="panel-heading">
            <h2>الأدراج</h2>
            <span>{drawers.length} درج</span>
          </div>
          <div className="drawer-create">
            <input
              aria-label="اسم الدرج"
              value={drawerName}
              onChange={(e) => setDrawerName(e.target.value)}
              placeholder="مثال: إيرادات التوصيل"
            />
            <input
              aria-label="وصف الدرج"
              value={drawerDescription}
              onChange={(e) => setDrawerDescription(e.target.value)}
              placeholder="وصف اختياري"
            />
            <button
              disabled={!drawerName.trim()}
              onClick={() => void createDrawer()}
            >
              + إنشاء درج
            </button>
          </div>
          <div className="finance-list">
            {drawers.map((drawer) => (
              <button
                key={drawer.id}
                className={selected?.id === drawer.id ? 'selected' : ''}
                onClick={() => void open(drawer)}
              >
                <span>
                  <b>{drawer.name}</b>
                  <small>
                    {drawer.description || `${drawer.transactionCount} معاملة`}
                  </small>
                </span>
                <strong className="money-value">
                  {money(drawer.totalMinor)}
                </strong>
              </button>
            ))}
          </div>
        </section>
        <aside className="panel">
          {!selected ? (
            <div className="empty-state">
              <b>معاملات الدرج</b>
              <span>أنشئ أو اختر درجًا لعرض معاملاته.</span>
            </div>
          ) : (
            <>
              <div className="panel-heading">
                <div>
                  <small>الدرج الحالي</small>
                  <h2>{selected.name}</h2>
                </div>
                <strong className="money-value">
                  {money(selected.totalMinor)}
                </strong>
              </div>
              <div className="transaction-form">
                <label>
                  بيان الإيراد
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="إيراد اليوم"
                  />
                </label>
                <div>
                  <label>
                    المبلغ (ج.م)
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </label>
                  <label>
                    التاريخ
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </label>
                </div>
                <label>
                  ملاحظات
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </label>
                <button
                  disabled={!title.trim() || Number(amount) <= 0}
                  onClick={() => void add()}
                >
                  إضافة المعاملة
                </button>
              </div>
              <div className="transaction-list">
                {transactions.length === 0 ? (
                  <div className="empty-state">
                    لا توجد معاملات في هذا الدرج.
                  </div>
                ) : (
                  transactions.map((t) => (
                    <article key={t.id}>
                      <span>
                        <b>{t.title}</b>
                        <small>
                          {t.transactionDate} · أضافها {t.createdByName}
                        </small>
                        {t.notes && <small>{t.notes}</small>}
                      </span>
                      <span>
                        <strong className="money-value">
                          {money(t.amountMinor)}
                        </strong>
                        <button
                          className="text-danger"
                          onClick={() => void remove(t.id)}
                        >
                          حذف
                        </button>
                      </span>
                    </article>
                  ))
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
