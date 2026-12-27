'use client';

import { useState } from 'react';
import { write, type CustomerSummary } from './types';

export default function CustomerForm({
  initial,
  onSaved,
  onCancel,
  onBusyChange,
}: {
  initial?: Pick<CustomerSummary, 'id' | 'name' | 'address' | 'phone'>;
  onSaved: (customer: CustomerSummary) => void;
  onCancel: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) {
      setError('Customer name is required.');
      return;
    }
    setBusy(true);
    onBusyChange?.(true);
    setError('');
    try {
      const payload = { name: name.trim(), address: address.trim(), phone: phone.trim() };
      const saved = initial
        ? await write<CustomerSummary>('/customers/' + encodeURIComponent(initial.id), 'PATCH', payload)
        : await write<CustomerSummary>('/customers', 'POST', payload);
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <form className="stack" onSubmit={e => void submit(e)}>
      <label>
        Customer name
        <input
          required
          maxLength={150}
          placeholder="Enter full name"
          value={name}
          onChange={e => setName(e.target.value)}
        />
      </label>
      <label>
        Phone number
        <input
          type="tel"
          maxLength={40}
          placeholder="Optional phone"
          value={phone}
          onChange={e => setPhone(e.target.value)}
        />
      </label>
      <label>
        Address
        <input
          maxLength={500}
          placeholder="Optional address"
          value={address}
          onChange={e => setAddress(e.target.value)}
        />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="primary" aria-busy={busy} disabled={busy}>
        {busy ? 'Saving…' : initial ? 'Save changes' : 'Add customer'}
      </button>
      <button type="button" className="secondary" disabled={busy} onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
