'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { billDisplayId, formatBillTimestamp, formatMoney, PAYMENT_METHODS } from '@fruit/billing';
import { useResource } from '../lib/use-resource';
import { type PaymentPage } from './types';
import LoadingSkeleton from './LoadingSkeleton';

export default function PaymentsScreen() {
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [method, setMethod] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (query === q) return;
    const timer = window.setTimeout(() => {
      setQ(query.trim());
      setOffset(0);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, q]);

  const invalidRange = Boolean(from && to && from > to);
  const params = new URLSearchParams({ limit: '30', offset: String(offset), method });
  if (q) params.set('q', q);
  if (from && !invalidRange) params.set('from', from);
  if (to && !invalidRange) params.set('to', to);
  const path = invalidRange ? null : '/payments?' + params.toString();
  const payments = useResource<PaymentPage>(path);

  const data = payments.data;

  return (
    <div className="stack bill-screen-enter">
      <h1>Payments received</h1>
      <div className="hero stack tight">
        <small>Total collected{method !== 'all' ? ' · ' + method.toUpperCase() : ''}</small>
        <h1>{data ? formatMoney(data.totalAmount) : '—'}</h1>
        <span>{data ? data.total + (data.total === 1 ? ' payment logged' : ' payments logged') : 'Loading…'}</span>
      </div>
      <input
        placeholder="Search customer, bill ID, or note"
        aria-label="Search payments"
        maxLength={150}
        value={query}
        onChange={e => setQuery(e.target.value)}
      />
      <div className="segments">
        {['all', ...PAYMENT_METHODS].map(m => (
          <button
            key={m}
            type="button"
            className={method === m ? 'selected' : ''}
            aria-pressed={method === m}
            onClick={() => { setMethod(m); setOffset(0); }}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="field-grid">
        <label>
          From
          <input type="date" value={from} onChange={e => { setFrom(e.target.value); setOffset(0); }} />
        </label>
        <label>
          To
          <input type="date" value={to} onChange={e => { setTo(e.target.value); setOffset(0); }} />
        </label>
      </div>
      {(from || to || method !== 'all' || query) && (
        <button
          type="button"
          className="filter-reset"
          onClick={() => { setQuery(''); setQ(''); setMethod('all'); setFrom(''); setTo(''); setOffset(0); }}
        >
          Reset filters
        </button>
      )}
      {invalidRange ? (
        <p className="card muted" role="status">Choose a valid date range.</p>
      ) : !data ? (
        payments.error ? (
          <div className="card stack">
            <p role="alert" className="error">{payments.error}</p>
            <button className="secondary" onClick={payments.reload}>Try again</button>
          </div>
        ) : (
          <LoadingSkeleton kind="list" />
        )
      ) : data.items.length ? (
        <>
          <div className="stack">
            {data.items.map(p => (
              <Link key={p.id} href={'/bills/' + p.billId} className="card bill-link">
                <span className="avatar">{p.customer[0]?.toUpperCase() || 'P'}</span>
                <span className="grow">
                  <b>{p.customer}</b>
                  <small>
                    {billDisplayId({ id: p.billId, baseBillId: p.baseBillId, customerId: p.customerId, version: p.version })}
                    {' · '}{formatBillTimestamp(p.paidAt)}
                  </small>
                  <span className="pill-row">
                    <span className="method-badge">{p.method}</span>
                    {!p.isLatest && <span className="status-pill status-superseded">Older version</span>}
                    {p.note && <small>{p.note}</small>}
                  </span>
                </span>
                <span className="customer-row-end">
                  <b>{formatMoney(p.amount)}</b>
                  <small>Due {formatMoney(p.billBalance)}</small>
                </span>
              </Link>
            ))}
          </div>
          <div className="between">
            <button className="secondary" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 30))}>Previous</button>
            <small>{data.total} {data.total === 1 ? 'payment' : 'payments'}</small>
            <button className="secondary" disabled={offset + 30 >= data.total} onClick={() => setOffset(offset + 30)}>Next</button>
          </div>
        </>
      ) : (
        <p className="card muted">No payment records found.</p>
      )}
    </div>
  );
}
