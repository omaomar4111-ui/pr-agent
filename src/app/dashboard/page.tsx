'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChatLinkCard } from '@/components/ChatLinkCard';
import { RetryIcon, SearchIcon } from '@/components/icons';
import { Page } from '@/components/Page';
import { toast } from '@/components/ui/Toast';

interface Order {
  id: string;
  customer: string;
  phone: string;
  channel: string;
  items: string;
  total: number;
  status: string;
  paymentMethod: string;
  date: string;
}

interface InstaPayTx {
  id: string;
  customer: string;
  amount: number;
  refNumber: string;
  senderPhone: string;
  orderId: string;
  time: string;
  confidence: number;
}

interface DashboardData {
  success?: boolean;
  recentOrders?: Order[];
  pendingInstaPay: InstaPayTx[];
  stats: {
    todayRevenue?: number;
    totalOrders?: number;
    pendingOrders: number;
    instapayPending: number;
    aiHandledRate?: number;
  };
  slug?: string | null;
  channels?: { name: string; active: boolean }[];
}

const STATUS: Record<string, string> = {
  new: 'جديد',
  pending_payment: 'مستني الدفع',
  verified: 'اتأكد',
  dispatched: 'اتشحن',
  delivered: 'اتسلّم',
  cancelled: 'اتلغى',
};
const FILTERS = ['all', 'new', 'pending_payment', 'verified', 'dispatched'];

export default function MerchantDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [failed, setFailed] = useState(false);
  const load = useCallback(
    () =>
      fetch('/api/dashboard')
        .then((res) => res.json())
        .then((json) => {
          if (!json?.success) throw new Error('load_failed');
          setData(json);
          setFailed(false);
        })
        .catch(() => setFailed(true))
        .finally(() => setIsLoading(false)),
    []
  );

  useEffect(() => { void load(); }, [load]);

  const handleApprovePayment = async (txId: string, orderId: string) => {
    setApprovingId(txId);
    try {
      const res = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ txId, orderId, action: 'approve' })
      });

      if (!res.ok) {
        toast('error', 'معرفناش نعتمد التحويل، جرب تاني');
        return;
      }

      toast('success', 'الطلب اتأكد');
      if (data) {
        setData({
          ...data,
          pendingInstaPay: data.pendingInstaPay.filter((tx: InstaPayTx) => tx.id !== txId),
          stats: {
            ...data.stats,
            instapayPending: Math.max(0, data.stats.instapayPending - 1),
            pendingOrders: Math.max(0, data.stats.pendingOrders - 1)
          }
        });
      }
    } catch {
      toast('error', 'معرفناش نعتمد التحويل، جرب تاني');
    } finally {
      setApprovingId(null);
    }
  };

  const filteredOrders = data?.recentOrders?.filter((order: Order) => {
    const matchesTab = activeTab === 'all' || order.status === activeTab;
    const matchesSearch = 
      order.customer.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.phone.includes(searchQuery);
    return matchesTab && matchesSearch;
  });

  const refresh = (
    <button onClick={() => { setIsLoading(true); void load(); }} disabled={isLoading} className="btn btn-plain">
      <RetryIcon size={18} /> {isLoading ? 'بنحمّل...' : 'تحديث'}
    </button>
  );

  return (
    <Page title="الرئيسية" actions={refresh}>
      {failed && <p role="alert" className="note-error">مقدرناش نحمّل بيانات المحل، راجع النت ودوس تحديث.</p>}

      <ChatLinkCard slug={data?.slug} />

      {data && (
        <>
          <dl className="sheet grid grid-cols-3 divide-x divide-line">
            {([
              ['مبيعات النهارده', data.stats?.todayRevenue ?? 0, 'جنيه'],
              ['كل الطلبات', data.stats?.totalOrders ?? 0, ''],
              ['مستني الدفع', data.stats?.pendingOrders ?? 0, ''],
            ] as const).map(([label, value, unit]) => (
              <div key={label} className="flex flex-col-reverse justify-end px-3 py-4 md:px-6">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="text-2xl font-bold md:text-3xl">
                  {value.toLocaleString('en-US')} {unit && <span className="text-sm font-normal text-muted">{unit}</span>}
                </dd>
              </div>
            ))}
          </dl>

          {data.pendingInstaPay?.length > 0 && (
            <section>
              <h2 className="text-2xl">تحويلات إنستاباي مستنياك</h2>
              <p className="mb-3 text-muted">راجع التحويل في حسابك الأول، وبعدين أكّد الطلب.</p>
              <ul className="divide-y divide-carbon border-y-4 border-carbon bg-carbon-soft">
                {data.pendingInstaPay.map((tx) => (
                  <li key={tx.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="font-bold">{tx.customer || 'عميل من غير اسم'}، {tx.amount.toLocaleString('en-US')} جنيه</p>
                      <p className="text-sm text-muted">{[tx.refNumber, tx.time].filter(Boolean).join(' / ')}</p>
                    </div>
                    <button onClick={() => handleApprovePayment(tx.id, tx.orderId)} disabled={approvingId === tx.id} className="btn btn-pen">
                      {approvingId === tx.id ? 'بنأكد...' : 'التحويل وصل، أكّد الطلب'}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h2 className="mb-3 text-2xl">آخر الطلبات</h2>
            {!data.recentOrders?.length ? (
              <p className="sheet p-5 text-muted">لسه مفيش طلبات متسجلة. أسئلة العملاء وطلباتهم هتلاقيها في صفحة المحادثات.</p>
            ) : (
              <div className="sheet">
                <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center md:justify-between">
                  <div className="flex flex-wrap gap-1" role="group" aria-label="حالة الطلب">
                    {FILTERS.map((id) => (
                      <button
                        key={id}
                        onClick={() => setActiveTab(id)}
                        aria-pressed={activeTab === id}
                        className={`min-h-11 rounded-md px-3 text-[0.9375rem] font-semibold ${activeTab === id ? 'bg-pen-soft text-pen' : 'text-muted hover:text-ink'}`}
                      >
                        {id === 'all' ? 'الكل' : STATUS[id]}
                      </button>
                    ))}
                  </div>
                  <label className="relative md:w-64">
                    <SearchIcon size={18} className="absolute right-3 top-3.5 text-muted" />
                    <input
                      type="search"
                      placeholder="اسم العميل أو رقمه"
                      aria-label="دوّر في الطلبات"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="field !pr-10"
                    />
                  </label>
                </div>
                {filteredOrders?.length === 0 && <p className="p-5 text-muted">مفيش طلبات بالبحث ده.</p>}
                <ul className="divide-y divide-line">
                  {filteredOrders?.map((order) => (
                    <li key={order.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
                      <div className="min-w-0">
                        <p className="font-bold">
                          {order.customer || 'عميل من غير اسم'} <bdi dir="ltr" className="ms-2 text-sm font-normal text-muted">{order.phone}</bdi>
                        </p>
                        <p className="text-[0.9375rem]">{order.items}</p>
                        <p className="text-sm text-muted">{order.date}</p>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className={`rounded-sm px-2 py-0.5 text-sm font-semibold ${order.status === 'pending_payment' || order.status === 'new' ? 'bg-carbon' : order.status === 'cancelled' ? 'bg-stamp-soft text-stamp' : 'bg-pen-soft text-pen'}`}>
                          {STATUS[order.status] ?? order.status}
                        </span>
                        <span className="font-bold">{order.total.toLocaleString('en-US')} جنيه</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </>
      )}
    </Page>
  );
}
