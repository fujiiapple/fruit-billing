'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatMoney } from '@fruit/billing';
import { useResource } from '../lib/use-resource';
import { type CustomerPage } from './types';
import Icon from './Icon';
import Modal from './Modal';
import CustomerForm from './CustomerForm';
import LoadingSkeleton from './LoadingSkeleton';

export default function CustomersScreen() {
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (query === q) return;
    const timer = window.setTimeout(() => setQ(query.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [query, q]);

  const path = '/customers?limit=100' + (q ? '&q=' + encodeURIComponent(q) : '');
  const customers = useResource<CustomerPage>(path);

  return (
    <div className="stack bill-screen-enter">
      <div className="between">
        <h1>Customers</h1>
        <button className="primary" onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} /> Add
        </button>
      </div>
      <input
        placeholder="Search name, phone, address, or bill ID"
        aria-label="Search customers"
        maxLength={150}
        value={query}
        onChange={e => setQuery(e.target.value)}
      />
      {!customers.data ? (
        customers.error ? (
          <div className="card stack">
            <p role="alert" className="error">{customers.error}</p>
            <button className="secondary" onClick={customers.reload}>Try again</button>
          </div>
        ) : (
          <LoadingSkeleton kind="list" />
        )
      ) : customers.data.items.length ? (
        <div className="stack">
          {customers.data.items.map(c => (
            <Link key={c.id} href={'/customers/' + c.id} className="card bill-link">
              <span className="avatar">{c.name[0]?.toUpperCase() || 'C'}</span>
              <span className="grow">
                <b>{c.name}</b>
                <small>
                  {c.phone || c.address || 'Regular customer'}
                  {c.chainCount > 1
                    ? ' · ' + c.chainCount + ' bill IDs'
                    : c.primaryBillId
                      ? ' · ' + c.primaryBillId + ' #' + c.latestVersion
                      : ' · No bills yet'}
                </small>
              </span>
              <span className="customer-row-end">
                {c.paymentStatus ? (
                  <>
                    <b>{formatMoney(c.balanceDue)}</b>
                    <span className={'status-pill status-' + c.paymentStatus}>
                      {c.paymentStatus === 'paid' ? 'Paid' : c.paymentStatus === 'partial' ? 'Partial' : 'Unpaid'}
                    </span>
                  </>
                ) : (
                  <small>New</small>
                )}
              </span>
            </Link>
          ))}
          <small>{customers.data.total} {customers.data.total === 1 ? 'customer' : 'customers'}</small>
        </div>
      ) : (
        <p className="card muted">{q ? 'No matching customers found.' : 'No customers yet. Add your first regular customer to track versioned bills and unpaid balances.'}</p>
      )}
      {adding && (
        <Modal title="Add customer" onClose={() => setAdding(false)} canClose={!saving}>
          <CustomerForm
            onBusyChange={setSaving}
            onCancel={() => setAdding(false)}
            onSaved={() => {
              setAdding(false);
              customers.reload();
            }}
          />
        </Modal>
      )}
    </div>
  );
}
