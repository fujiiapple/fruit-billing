'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatBillTime, formatBillTimestamp, formatMoney } from '@fruit/billing';
import { useResource } from '../lib/use-resource';
import { resourceCache } from '../lib/resource-cache';
import { rememberBillList } from '../lib/bill-list-return';
import { displayDate, write, type BillPage, type CustomerDetail, type PaymentPage } from './types';
import Icon from './Icon';
import Modal from './Modal';
import CustomerForm from './CustomerForm';
import LoadingSkeleton from './LoadingSkeleton';

export default function CustomerDetailScreen({ id, isAdmin = false }: { id: string; isAdmin?: boolean }) {
  const router = useRouter();
  const detail = useResource<CustomerDetail>('/customers/' + encodeURIComponent(id));
  const payments = useResource<PaymentPage>('/payments?customerId=' + encodeURIComponent(id) + '&limit=50');
  const recentDirect = useResource<BillPage>('/bills?status=active&limit=30');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [associating, setAssociating] = useState(false);
  const [billIdInput, setBillIdInput] = useState('');
  const [assocBusy, setAssocBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const c = detail.data;
  const unassignedBills = (recentDirect.data?.items || []).filter(b => !b.customerId && !b.baseBillId && !b.archivedAt);

  useEffect(() => {
    if (!c?.latestBill) return;
    const key = '/bills/' + encodeURIComponent(c.latestBill.id);
    if (resourceCache.snapshot(key).data === null) {
      resourceCache.set(key, c.latestBill);
    }
  }, [c?.latestBill]);

  async function removeCustomer() {
    if (deleting) return;
    setDeleting(true);
    setActionError('');
    try {
      await write('/customers/' + encodeURIComponent(id), 'DELETE');
      router.push('/customers');
    } catch (err) {
      setActionError((err as Error).message);
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  async function associate(targetBillId: string) {
    if (assocBusy) return;
    const trimmed = targetBillId.trim();
    if (!trimmed) {
      setActionError('Enter a valid RS bill ID.');
      return;
    }
    setAssocBusy(true);
    setActionError('');
    try {
      await write('/customers/' + encodeURIComponent(id) + '/bills/associate', 'POST', { billId: trimmed });
      setAssociating(false);
      setBillIdInput('');
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setAssocBusy(false);
    }
  }

  return (
    <div className="stack bill-screen-enter">
      <Link href="/customers" className="text-button invoice-back">← Customers</Link>
      {!c ? (
        detail.error ? (
          <div className="card stack">
            <p role="alert" className="error">{detail.error}</p>
            <button className="secondary" onClick={detail.reload}>Try again</button>
          </div>
        ) : (
          <LoadingSkeleton kind="page" />
        )
      ) : (
        <>
          <div className="card stack">
            <div className="between">
              <div className="bill-line-title">
                <span className="avatar">{c.name[0]?.toUpperCase() || 'C'}</span>
                <div className="stack tight">
                  <h1>{c.name}</h1>
                  <small>
                    {c.chainCount} {c.chainCount === 1 ? 'bill ID' : 'bill IDs'} · {c.versionCount} {c.versionCount === 1 ? 'version' : 'versions'}
                  </small>
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Edit customer"
                  onClick={() => { setActionError(''); setEditing(true); }}
                >
                  <Icon name="edit" size={18} />
                </button>
              )}
            </div>
            {c.phone && <span>Phone: <b>{c.phone}</b></span>}
            {c.address && <span className="muted">{c.address}</span>}
            <div className="between">
              <small>Account summary</small>
              {isAdmin && (
                <button
                  type="button"
                  className="text-button variety-delete"
                  onClick={() => { setActionError(''); setConfirmDelete(true); }}
                >
                  Delete customer
                </button>
              )}
            </div>
          </div>

          <div className="hero stack tight">
            <small>Total balance due across {c.chainCount || 0} {c.chainCount === 1 ? 'bill ID' : 'bill IDs'}</small>
            <h1>{formatMoney(c.balanceDue)}</h1>
            <span>
              Total billed {formatMoney(c.totalBilled)} · Total paid {formatMoney(c.totalPaid)}
            </span>
          </div>

          <div className="stack">
            <Link
              href={'/customers/' + c.id + '/bills/new?newChain=1'}
              className="primary link-button"
            >
              <Icon name="plus" size={18} />
              {c.chainCount ? 'Start new separate bill ID' : 'Create first bill'}
            </Link>
            <button
              type="button"
              className="secondary"
              onClick={() => { setActionError(''); setBillIdInput(''); setAssociating(true); }}
            >
              Associate existing bill
            </button>
          </div>

          {actionError && <p role="alert" className="error">{actionError}</p>}

          <h2>Bill IDs &amp; versions</h2>
          {c.chains.length ? (
            <div className="stack">
              {c.chains.map(chain => (
                <div key={chain.baseBillId} className="card stack chain-card">
                  <div className="between">
                    <div className="stack tight">
                      <div className="bill-line-title">
                        <span className="badge">{chain.baseBillId}</span>
                        <span className={'status-pill status-' + chain.paymentStatus}>
                          {chain.paymentStatus === 'paid'
                            ? 'Settled'
                            : chain.paymentStatus === 'partial'
                              ? 'Partial · Due ' + formatMoney(chain.balanceDue)
                              : 'Unpaid · ' + formatMoney(chain.balanceDue)}
                        </span>
                      </div>
                      <small>
                        {chain.versionCount} {chain.versionCount === 1 ? 'version' : 'versions'} · Effective #{chain.latestVersion} · Total {formatMoney(chain.total)}
                      </small>
                    </div>
                  </div>
                  {chain.latestArchived ? (
                    <div className="notice-banner carry-box">
                      <small>Latest version #{chain.latestVersion} is archived. Restore it to create version #{chain.latestVersion + 1}.</small>
                    </div>
                  ) : (
                    <Link
                      href={'/customers/' + c.id + '/bills/new?baseBillId=' + encodeURIComponent(chain.baseBillId)}
                      className="secondary link-button"
                    >
                      <Icon name="plus" size={16} />
                      {Number(chain.balanceDue) > 0
                        ? 'New version #' + (chain.latestVersion + 1) + ' (carry ' + formatMoney(chain.balanceDue) + ')'
                        : 'Create version #' + (chain.latestVersion + 1)}
                    </Link>
                  )}
                  <div className="chain-versions">
                    {chain.versions.map(v => (
                      <Link
                        key={v.id}
                        href={'/bills/' + v.id}
                        className="chain-version-row"
                        onClick={() => rememberBillList('/customers/' + c.id, '/bills/' + v.id)}
                      >
                        <span className="bill-line-number">#{v.version}</span>
                        <span className="grow">
                          <b>{chain.baseBillId} #{v.version}</b>
                          <small>
                            {displayDate(v.date)} · {formatBillTime(v.createdAt)} IST
                            {Number(v.previousBalance) > 0 ? ' · Carried ' + formatMoney(v.previousBalance) : ''}
                          </small>
                          <span className="pill-row">
                            <span className={'status-pill ' + (v.isLatest ? 'status-effective' : 'status-superseded')}>
                              {v.isLatest ? 'Effective' : 'Superseded'}
                            </span>
                            <span className={'status-pill status-' + v.paymentStatus}>
                              {v.paymentStatus === 'paid' ? 'Paid' : v.paymentStatus === 'partial' ? 'Partial · Paid ' + formatMoney(v.paid) : 'Unpaid'}
                            </span>
                          </span>
                        </span>
                        <span className="customer-row-end">
                          <b>{formatMoney(v.total)}</b>
                          {v.archivedAt && <small>Archived</small>}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="card muted">No bills yet for this customer. Create their first bill or link an existing direct bill.</p>
          )}

          <h2>Payments received</h2>
          {payments.data && payments.data.items.length ? (
            <div className="card stack tight">
              <div className="between">
                <small>{payments.data.total} {payments.data.total === 1 ? 'payment' : 'payments'} across all bill IDs</small>
                <b>{formatMoney(payments.data.totalAmount)}</b>
              </div>
              {payments.data.items.map(p => (
                <Link
                  key={p.id}
                  href={'/bills/' + p.billId}
                  className="payment-row"
                  onClick={() => rememberBillList('/customers/' + c.id, '/bills/' + p.billId)}
                >
                  <div className="grow">
                    <div>
                      <span className="method-badge">{p.method}</span>
                      <b>{formatMoney(p.amount)}</b>
                    </div>
                    <small>
                      {(p.baseBillId || p.billId) + ' #' + p.version}
                      {' · '}{formatBillTimestamp(p.paidAt)}
                      {p.note ? ' · ' + p.note : ''}
                    </small>
                  </div>
                  {!p.isLatest && <span className="status-pill status-superseded">Older</span>}
                </Link>
              ))}
            </div>
          ) : (
            <p className="card muted">No payments recorded for this customer yet.</p>
          )}

          {editing && (
            <Modal title="Edit customer" onClose={() => setEditing(false)} canClose={!saving}>
              <CustomerForm
                initial={c}
                onBusyChange={setSaving}
                onCancel={() => setEditing(false)}
                onSaved={() => {
                  setEditing(false);
                }}
              />
            </Modal>
          )}

          {confirmDelete && (
            <Modal title="Delete customer?" onClose={() => setConfirmDelete(false)} canClose={!deleting}>
              <p>
                Remove <b>{c.name}</b> from the customer list? Their past bills and payment records will stay safely preserved.
              </p>
              {Number(c.balanceDue) > 0 && (
                <p className="error">Warning: This customer still has an unpaid balance of {formatMoney(c.balanceDue)}.</p>
              )}
              <button className="primary" aria-busy={deleting} disabled={deleting} onClick={() => void removeCustomer()}>
                {deleting ? 'Deleting…' : 'Delete customer'}
              </button>
              <button className="secondary" disabled={deleting} onClick={() => setConfirmDelete(false)}>Cancel</button>
            </Modal>
          )}

          {associating && (
            <Modal title="Associate existing bill" onClose={() => setAssociating(false)} canClose={!assocBusy}>
              <p className="muted">
                Link any unassigned direct RS bill to {c.name}. It becomes its own separate bill ID (#1) that you can version independently.
              </p>
              <form
                className="stack"
                onSubmit={e => {
                  e.preventDefault();
                  void associate(billIdInput);
                }}
              >
                <label>
                  RS bill ID
                  <input
                    placeholder="e.g. RS26000067"
                    value={billIdInput}
                    onChange={e => setBillIdInput(e.target.value)}
                  />
                </label>
                {actionError && <p role="alert" className="error">{actionError}</p>}
                <button className="primary" aria-busy={assocBusy} disabled={assocBusy}>
                  {assocBusy ? 'Linking…' : 'Associate bill'}
                </button>
              </form>
              {unassignedBills.length > 0 && (
                <div className="stack tight">
                  <small>Recent unassigned bills</small>
                  {unassignedBills.slice(0, 6).map(b => (
                    <button
                      key={b.id}
                      type="button"
                      className="card bill-link"
                      disabled={assocBusy}
                      onClick={() => void associate(b.id)}
                    >
                      <span className="grow">
                        <b>{b.customer}</b>
                        <small>{b.id} · {displayDate(b.date)}</small>
                      </span>
                      <b>{formatMoney(b.total)}</b>
                    </button>
                  ))}
                </div>
              )}
            </Modal>
          )}
        </>
      )}
    </div>
  );
}
