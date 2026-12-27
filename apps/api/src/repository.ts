import { businessDate, moneyString } from '@fruit/billing';
import { Prisma, type PrismaClient } from './generated/prisma/client.ts';
import type {
  Bill,
  BillQuery,
  BillInput,
  BillSummary,
  BillVersionSummary,
  CarriedUnpaid,
  CustomerBillChain,
  CustomerBillInput,
  CustomerDetail,
  CustomerInput,
  CustomerSnapshot,
  CustomerSummary,
  FruitEditorInput,
  FruitGroupInput,
  FruitInput,
  Payment,
  PaymentInput,
  PaymentMethod,
  PaymentQuery,
  PaymentRecord,
  PaymentStatus,
  Shop,
} from './domain.ts';
import { HttpError } from './validation.ts';

type DbClient = PrismaClient | Prisma.TransactionClient;

type FruitWithVariety = Prisma.FruitGetPayload<{ include: { variety: true } }>;
type LockedFruitRow = {
  id: string;
  name: string;
  variety_name: string;
  variety_aliases: string[];
};
type LockedBillRow = {
  id: string;
  customer_id: string | null;
  base_bill_id: string | null;
  version: number;
  is_latest: boolean;
  total_paise: bigint;
  paid_paise: bigint;
  items_total_paise: bigint;
  previous_balance_paise: bigint;
  archived_at: Date | null;
};

const fruit = (f: FruitWithVariety) => ({
  id: f.id,
  name: f.name,
  unit: f.unit,
  photo: f.photo,
  varietyId: f.varietyId,
  varietyName: f.variety.name,
  varietyAliases: f.variety.aliases,
  varietyCommon: f.variety.isCommon,
});

const shop = (s: { name: string; vendor: string; address: string; phone: string; signature: string }): Shop => ({
  name: s.name,
  vendor: s.vendor,
  address: s.address,
  phone: s.phone,
  signature: s.signature,
});

const isoDate = (value: Date | string): string =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);

const parseDate = (value: string): Date => new Date(value + 'T00:00:00.000Z');

function paymentStatus(totalPaise: bigint, paidPaise: bigint): PaymentStatus {
  if (paidPaise >= totalPaise) return 'paid';
  if (paidPaise > 0n) return 'partial';
  return 'unpaid';
}

const billVersionSummary = (b: {
  id: string;
  baseBillId: string | null;
  version: number;
  isLatest: boolean;
  businessDate: Date;
  createdAt: Date;
  archivedAt: Date | null;
  itemsTotalPaise: bigint;
  previousBalancePaise: bigint;
  totalPaise: bigint;
  paidPaise: bigint;
}): BillVersionSummary => {
  const balance = b.totalPaise - b.paidPaise;
  return {
    id: b.id,
    baseBillId: b.baseBillId,
    version: b.version,
    isLatest: b.isLatest,
    date: isoDate(b.businessDate),
    createdAt: b.createdAt.toISOString(),
    archivedAt: b.archivedAt ? b.archivedAt.toISOString() : null,
    itemsTotal: moneyString(Number(b.itemsTotalPaise)),
    previousBalance: moneyString(Number(b.previousBalancePaise)),
    total: moneyString(Number(b.totalPaise)),
    paid: moneyString(Number(b.paidPaise)),
    balance: moneyString(Number(balance > 0n ? balance : 0n)),
    paymentStatus: paymentStatus(b.totalPaise, b.paidPaise),
  };
};

const summary = (b: {
  id: string;
  customer: string;
  customerId: string | null;
  baseBillId: string | null;
  previousBillId: string | null;
  version: number;
  isLatest: boolean;
  itemsTotalPaise: bigint;
  previousBalancePaise: bigint;
  totalPaise: bigint;
  paidPaise: bigint;
  businessDate: Date;
  createdAt: Date;
  archivedAt: Date | null;
}): BillSummary => ({
  ...billVersionSummary(b),
  customer: b.customer,
  customerId: b.customerId,
  previousBillId: b.previousBillId,
});

const formatPayment = (p: {
  id: string;
  amountPaise: bigint;
  method: string;
  note: string;
  paidAt: Date;
}): Payment => ({
  id: p.id,
  amount: moneyString(Number(p.amountPaise)),
  method: p.method as PaymentMethod,
  note: p.note,
  paidAt: p.paidAt.toISOString(),
});

function formatPaymentsWithRunningTotals(
  payments: { id: string; amountPaise: bigint; method: string; note: string; paidAt: Date }[],
  totalPaise: bigint,
): Payment[] {
  // Input arrives newest-first; walk oldest-first to compute exact running totals.
  const chronological = [...payments].reverse();
  let running = 0n;
  const computed = chronological.map((p, index) => {
    running += p.amountPaise;
    const balance = totalPaise - running;
    return {
      ...formatPayment(p),
      entryNumber: index + 1,
      paidTillDate: moneyString(Number(running)),
      balanceAfter: moneyString(Number(balance > 0n ? balance : 0n)),
    };
  });
  return computed.reverse();
}

const formatCustomerSummary = (
  c: {
    id: string;
    name: string;
    address: string;
    phone: string;
    primaryBillId: string | null;
    active: boolean;
    createdAt: Date;
    updatedAt: Date;
  },
  latestBills: {
    id: string;
    version: number;
    totalPaise: bigint;
    paidPaise: bigint;
  }[],
  versionCount: number,
): CustomerSummary => {
  const primary = latestBills[0] ?? null;
  const totalDue = latestBills.reduce((sum, b) => {
    const rem = b.totalPaise - b.paidPaise;
    return sum + (rem > 0n ? rem : 0n);
  }, 0n);
  const totalLatest = latestBills.reduce((sum, b) => sum + b.totalPaise, 0n);
  const totalLatestPaid = latestBills.reduce((sum, b) => sum + b.paidPaise, 0n);
  return {
    id: c.id,
    name: c.name,
    address: c.address,
    phone: c.phone,
    primaryBillId: c.primaryBillId,
    active: c.active,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    latestBillId: primary?.id ?? null,
    latestVersion: primary?.version ?? 0,
    latestBillTotal: moneyString(Number(totalLatest)),
    latestBillPaid: moneyString(Number(totalLatestPaid)),
    balanceDue: moneyString(Number(totalDue)),
    paymentStatus: latestBills.length ? paymentStatus(totalLatest, totalLatestPaid) : null,
    versionCount,
    chainCount: latestBills.length,
  };
};

function isConflict(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return true;
  }
  if (typeof error === 'object' && error !== null) {
    if ('code' in error && (error.code === '23505' || error.code === 'P2002')) return true;
    if ('meta' in error && typeof error.meta === 'object' && error.meta !== null) {
      const meta = error.meta as { driverAdapterError?: { cause?: { originalCode?: string } } };
      if (meta.driverAdapterError?.cause?.originalCode === '23505') return true;
    }
  }
  return false;
}

export class BillingRepository {
  prisma: PrismaClient;
  now: () => Date;

  constructor(prisma: PrismaClient, now: () => Date = () => new Date()) {
    this.prisma = prisma;
    this.now = now;
  }

  async listFruits() {
    const rows = await this.prisma.fruit.findMany({
      where: { catalogVisible: true },
      include: { variety: true },
      orderBy: [{ variety: { name: 'asc' } }, { name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(fruit);
  }

  async resolveVariety(tx: Prisma.TransactionClient, name: string): Promise<string> {
    const found = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM fruit_varieties c
      WHERE lower(btrim(c.name)) = lower(btrim(${name}))
        OR EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a)) = lower(btrim(${name})))
      ORDER BY (lower(btrim(c.name)) = lower(btrim(${name}))) DESC
      LIMIT 1
    `;
    if (found.length) return found[0].id;
    const inserted = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO fruit_varieties (name) VALUES (${name})
      ON CONFLICT DO NOTHING
      RETURNING id
    `;
    if (inserted.length) return inserted[0].id;
    const existing = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM fruit_varieties WHERE lower(btrim(name)) = lower(btrim(${name})) LIMIT 1
    `;
    return existing[0].id;
  }

  async inTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
    conflictMessage: string,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(work);
    } catch (e) {
      if (isConflict(e)) throw new HttpError(409, conflictMessage);
      throw e;
    }
  }

  async saveFruit(id: string | null, f: FruitInput) {
    return this.inTransaction(
      tx => this.saveFruitInTransaction(tx, id, f),
      'This fruit already exists in that variety.',
    );
  }

  async saveFruitInTransaction(tx: Prisma.TransactionClient, id: string | null, f: FruitInput) {
    let varietyId = '';
    if (id) {
      const old = await tx.fruit.findFirst({
        where: { id, catalogVisible: true },
        select: { varietyId: true },
      });
      if (!old) throw new HttpError(404, 'Fruit not found.');
      varietyId = old.varietyId;
    }
    if (f.varietyName || !id) {
      varietyId = await this.resolveVariety(tx, f.varietyName || f.name);
    }
    await tx.$queryRaw`SELECT id FROM fruit_varieties WHERE id = ${varietyId}::uuid FOR UPDATE`;

    const base = await tx.$queryRaw<{ id: string; unit: string }[]>`
      SELECT f.id, f.unit
      FROM fruits f
      JOIN fruit_varieties c ON c.id = f.variety_id
      WHERE f.variety_id = ${varietyId}::uuid AND f.catalog_visible
      ORDER BY
        CASE
          WHEN lower(btrim(f.name)) = lower(btrim(c.name)) THEN 0
          WHEN EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a)) = lower(btrim(f.name))) THEN 1
          ELSE 2
        END,
        f.created_at,
        f.id
      LIMIT 1
    `;
    const isBase = Boolean(id && base[0]?.id === id.toLowerCase());
    const unit = base.length && !isBase ? base[0].unit : f.unit;

    const duplicate = await tx.$queryRaw<{ id: string }[]>`
      SELECT f.id
      FROM fruits f
      JOIN fruit_varieties c ON c.id = f.variety_id
      WHERE f.variety_id = ${varietyId}::uuid
        AND f.catalog_visible
        AND (${id}::uuid IS NULL OR f.id <> ${id}::uuid)
        AND (
          lower(btrim(f.name)) = lower(btrim(${f.name}))
          OR (
            (lower(btrim(c.name)) = lower(btrim(${f.name})) OR EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a)) = lower(btrim(${f.name}))))
            AND (lower(btrim(f.name)) = lower(btrim(c.name)) OR EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a)) = lower(btrim(f.name))))
          )
        )
      LIMIT 1
    `;
    if (duplicate.length) throw new HttpError(409, 'This fruit already exists in that variety.');

    const saved = id
      ? await tx.fruit.update({
          where: { id },
          data: {
            name: f.name,
            unit,
            ...(f.photo !== undefined ? { photo: f.photo } : {}),
            varietyId,
          },
          select: { id: true },
        })
      : await tx.fruit.create({
          data: {
            name: f.name,
            unit,
            photo: f.photo || '',
            varietyId,
          },
          select: { id: true },
        });

    if (isBase) {
      await tx.fruit.updateMany({ where: { varietyId }, data: { unit } });
    }
    const result = await tx.fruit.findUniqueOrThrow({
      where: { id: saved.id },
      include: { variety: true },
    });
    return fruit(result);
  }

  async createFruit(f: FruitInput) {
    return this.saveFruit(null, f);
  }

  async updateFruit(id: string, f: FruitInput) {
    return this.saveFruit(id, f);
  }

  async updateFruitGroup(id: string, input: FruitGroupInput) {
    return this.inTransaction(
      tx => this.updateFruitGroupInTransaction(tx, id, input),
      'This fruit already exists.',
    );
  }

  async updateFruitGroupInTransaction(tx: Prisma.TransactionClient, id: string, input: FruitGroupInput) {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM fruit_varieties WHERE id = ${id}::uuid FOR UPDATE
    `;
    if (!locked.length) throw new HttpError(404, 'Fruit not found.');
    const old = await tx.fruitVariety.findUniqueOrThrow({ where: { id } });

    const conflict = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM fruit_varieties c
      WHERE id <> ${id}::uuid
        AND (
          lower(btrim(name)) = lower(btrim(${input.name}))
          OR EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a)) = lower(btrim(${input.name})))
        )
      LIMIT 1
    `;
    if (conflict.length) throw new HttpError(409, 'This fruit already exists.');

    const base = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM fruits f
      WHERE variety_id = ${id}::uuid
        AND catalog_visible
        AND (
          lower(btrim(f.name)) = lower(btrim(${old.name}))
          OR EXISTS (SELECT 1 FROM unnest(${old.aliases}::text[]) a WHERE lower(btrim(a)) = lower(btrim(f.name)))
        )
      ORDER BY (lower(btrim(f.name)) = lower(btrim(${old.name}))) DESC, created_at, id
      LIMIT 1
    `;

    await tx.fruitVariety.update({
      where: { id },
      data: { name: input.name, isCommon: input.isCommon ?? old.isCommon },
    });

    let fruitId: string;
    if (base.length) {
      fruitId = base[0].id;
      await tx.fruit.update({
        where: { id: fruitId },
        data: {
          name: input.name,
          unit: input.unit,
          ...(input.photo !== undefined ? { photo: input.photo } : {}),
        },
      });
    } else {
      const created = await tx.fruit.create({
        data: {
          varietyId: id,
          name: input.name,
          unit: input.unit,
          photo: input.photo || '',
        },
        select: { id: true },
      });
      fruitId = created.id;
    }

    await tx.fruit.updateMany({ where: { varietyId: id }, data: { unit: input.unit } });
    const result = await tx.fruit.findUniqueOrThrow({
      where: { id: fruitId },
      include: { variety: true },
    });
    return fruit(result);
  }

  async saveFruitEditor(input: FruitEditorInput) {
    return this.inTransaction(async tx => {
      const base = input.id
        ? await this.updateFruitGroupInTransaction(tx, input.id, input)
        : await this.saveFruitInTransaction(tx, null, {
            name: input.name,
            unit: input.unit,
            photo: input.photo,
            varietyName: input.name,
          });

      if (!input.id && input.isCommon === false) {
        await tx.fruitVariety.update({
          where: { id: base.varietyId },
          data: { isCommon: false },
        });
      }

      if (input.deletedVarietyIds?.length) {
        if (input.deletedVarietyIds.includes(base.id)) {
          throw new HttpError(400, 'The regular fruit cannot be deleted.');
        }
        const deleted = await tx.fruit.updateMany({
          where: {
            id: { in: input.deletedVarietyIds },
            varietyId: base.varietyId,
            catalogVisible: true,
          },
          data: { catalogVisible: false },
        });
        if (deleted.count !== input.deletedVarietyIds.length) {
          throw new HttpError(400, 'Invalid variety for this fruit.');
        }
      }

      const reserved = [base.varietyName, ...base.varietyAliases].map(n => n.trim().toLowerCase());
      for (const variety of input.varieties) {
        if (reserved.includes(variety.name.toLowerCase())) {
          throw new HttpError(400, 'Regular is already available.');
        }
        if (variety.id) {
          const existing = await tx.fruit.findFirst({
            where: { id: variety.id, varietyId: base.varietyId, catalogVisible: true },
            select: { id: true },
          });
          if (!existing || variety.id === base.id) {
            throw new HttpError(400, 'Invalid variety for this fruit.');
          }
          await this.saveFruitInTransaction(tx, variety.id, { name: variety.name, unit: input.unit });
        } else {
          await this.saveFruitInTransaction(tx, null, {
            name: variety.name,
            unit: input.unit,
            varietyName: base.varietyName,
          });
        }
      }

      const result = await tx.fruit.findUniqueOrThrow({
        where: { id: base.id },
        include: { variety: true },
      });
      return fruit(result);
    }, 'This fruit or variety already exists.');
  }

  async getShop(): Promise<Shop> {
    const s = await this.prisma.shop.findUniqueOrThrow({ where: { id: 1 } });
    return shop(s);
  }

  async updateShop(s: Shop): Promise<Shop> {
    const updated = await this.prisma.shop.update({
      where: { id: 1 },
      data: {
        name: s.name,
        vendor: s.vendor,
        address: s.address,
        phone: s.phone,
        signature: s.signature,
      },
    });
    return shop(updated);
  }

  // --- Customer Master ---

  async listCustomers({ q = '', limit = 50, offset = 0 }: { q?: string; limit?: number; offset?: number }) {
    const where: Prisma.CustomerWhereInput = {
      active: true,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q, mode: 'insensitive' } },
              { address: { contains: q, mode: 'insensitive' } },
              { primaryBillId: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: limit,
        skip: offset,
        include: {
          bills: {
            where: { isLatest: true },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: { id: true, version: true, totalPaise: true, paidPaise: true },
          },
          _count: { select: { bills: true } },
        },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      items: rows.map(c => formatCustomerSummary(c, c.bills, c._count.bills)),
      total,
    };
  }

  async createCustomer(input: CustomerInput): Promise<CustomerSummary> {
    const created = await this.prisma.customer.create({
      data: { name: input.name, address: input.address, phone: input.phone },
    });
    return formatCustomerSummary(created, [], 0);
  }

  async getCustomer(id: string): Promise<CustomerDetail> {
    const c = await this.prisma.customer.findFirst({
      where: { id, active: true },
      include: {
        bills: {
          orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
          select: {
            id: true,
            baseBillId: true,
            version: true,
            isLatest: true,
            businessDate: true,
            createdAt: true,
            archivedAt: true,
            itemsTotalPaise: true,
            previousBalancePaise: true,
            totalPaise: true,
            paidPaise: true,
          },
        },
      },
    });
    if (!c) throw new HttpError(404, 'Customer not found.');

    const latestRows = c.bills.filter(b => b.isLatest);
    const latestRow = latestRows[0] ?? null;
    const latestBill = latestRow ? await this.getBill(latestRow.id) : null;
    const totalBilledPaise = c.bills.reduce((sum, b) => sum + b.itemsTotalPaise, 0n);
    const totalPaidPaise = c.bills.reduce((sum, b) => sum + b.paidPaise, 0n);

    // Group bills by baseBillId so multiple independent bill chains are clearly distinguished.
    const chainMap = new Map<string, typeof c.bills>();
    for (const b of c.bills) {
      const key = b.baseBillId || b.id;
      const list = chainMap.get(key) ?? [];
      list.push(b);
      chainMap.set(key, list);
    }
    const chains: CustomerBillChain[] = [];
    for (const [baseBillId, rows] of chainMap) {
      rows.sort((a, b) => b.version - a.version);
      const latest = rows.find(r => r.isLatest) ?? rows[0];
      const chainRem = latest.totalPaise - latest.paidPaise;
      const chainBilled = rows.reduce((s, r) => s + r.itemsTotalPaise, 0n);
      const chainPaid = rows.reduce((s, r) => s + r.paidPaise, 0n);
      chains.push({
        baseBillId,
        latestBillId: latest.id,
        latestVersion: latest.version,
        latestDate: isoDate(latest.businessDate),
        latestCreatedAt: latest.createdAt.toISOString(),
        latestArchived: Boolean(latest.archivedAt),
        itemsTotal: moneyString(Number(latest.itemsTotalPaise)),
        previousBalance: moneyString(Number(latest.previousBalancePaise)),
        total: moneyString(Number(latest.totalPaise)),
        paid: moneyString(Number(latest.paidPaise)),
        balanceDue: moneyString(Number(chainRem > 0n ? chainRem : 0n)),
        totalBilled: moneyString(Number(chainBilled)),
        totalPaid: moneyString(Number(chainPaid)),
        paymentStatus: paymentStatus(latest.totalPaise, latest.paidPaise),
        versionCount: rows.length,
        versions: rows.map(billVersionSummary),
      });
    }
    chains.sort((a, b) => b.latestCreatedAt.localeCompare(a.latestCreatedAt));

    return {
      ...formatCustomerSummary(c, latestRows, c.bills.length),
      totalBilled: moneyString(Number(totalBilledPaise)),
      totalPaid: moneyString(Number(totalPaidPaise)),
      latestBillArchived: latestRows.some(b => Boolean(b.archivedAt)),
      latestBill,
      chains,
      bills: c.bills.map(billVersionSummary),
    };
  }

  async updateCustomer(id: string, input: CustomerInput): Promise<CustomerSummary> {
    const existing = await this.prisma.customer.findFirst({
      where: { id, active: true },
      select: { id: true },
    });
    if (!existing) throw new HttpError(404, 'Customer not found.');
    const updated = await this.prisma.customer.update({
      where: { id },
      data: { name: input.name, address: input.address, phone: input.phone },
      include: {
        bills: {
          where: { isLatest: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { id: true, version: true, totalPaise: true, paidPaise: true },
        },
        _count: { select: { bills: true } },
      },
    });
    return formatCustomerSummary(updated, updated.bills, updated._count.bills);
  }

  async deleteCustomer(id: string): Promise<{ deleted: true; id: string }> {
    const existing = await this.prisma.customer.findFirst({
      where: { id, active: true },
      select: { id: true },
    });
    if (!existing) throw new HttpError(404, 'Customer not found.');
    await this.prisma.customer.update({
      where: { id },
      data: { active: false },
    });
    return { deleted: true, id };
  }

  // --- Shared bill helpers ---

  private async nextSequenceId(tx: Prisma.TransactionClient, date: string): Promise<string> {
    const year = Number(date.slice(0, 4));
    const counter = await tx.$queryRaw<{ last_number: number }[]>`
      INSERT INTO bill_year_counters (year, last_number)
      VALUES (${year}::integer, 1)
      ON CONFLICT (year) DO UPDATE SET last_number = bill_year_counters.last_number + 1
      WHERE bill_year_counters.last_number < 999999
      RETURNING last_number
    `;
    if (!counter.length) {
      throw new HttpError(409, 'The bill number limit for this year has been reached.');
    }
    return 'RS' + date.slice(2, 4) + String(counter[0].last_number).padStart(6, '0');
  }

  private async lockVisibleFruits(tx: Prisma.TransactionClient, fruitIds: string[]): Promise<Map<string, LockedFruitRow>> {
    const fruits = await tx.$queryRaw<LockedFruitRow[]>`
      SELECT f.id, f.name, c.name AS variety_name, c.aliases AS variety_aliases
      FROM fruits f
      JOIN fruit_varieties c ON c.id = f.variety_id
      WHERE f.id = ANY(${fruitIds}::uuid[]) AND f.catalog_visible
      FOR SHARE OF f
    `;
    const byId = new Map(fruits.map(f => [f.id, f]));
    if (fruitIds.some(id => !byId.has(id.toLowerCase()))) {
      throw new HttpError(400, 'A selected fruit no longer exists.');
    }
    return byId;
  }

  private async insertBillItems(
    tx: Prisma.TransactionClient,
    billId: string,
    items: BillInput['items'],
    byId: Map<string, LockedFruitRow>,
  ) {
    await tx.billItem.createMany({
      data: items.map((i, position) => {
        const selected = byId.get(i.fruitId.toLowerCase())!;
        const regular = [selected.variety_name, ...selected.variety_aliases].some(
          n => n.trim().toLowerCase() === selected.name.trim().toLowerCase(),
        );
        const invoiceName = regular ? selected.variety_name : selected.name;
        return {
          billId,
          position,
          fruitId: i.fruitId,
          fruitName: invoiceName,
          quantity: new Prisma.Decimal(i.quantity),
          unit: i.unit,
          ratePaise: BigInt(Math.round(Number(i.rate) * 100)),
          amountPaise: BigInt(i.amountPaise),
          varietyName: selected.variety_name,
        };
      }),
    });
  }

  async existingBill(
    id: string,
    expected: { customer?: string; customerId?: string | null; items: BillInput['items'] },
    db: DbClient = this.prisma,
  ): Promise<Bill> {
    const bill = await this.getBill(id, db);
    const customerMatches =
      expected.customerId != null
        ? bill.customerId === expected.customerId
        : bill.customerId === null && bill.customer === expected.customer;
    const matches =
      customerMatches &&
      bill.items.length === expected.items.length &&
      bill.items.every((line, n) => {
        const item = expected.items[n];
        return (
          line.fruitId === item.fruitId.toLowerCase() &&
          line.quantity === item.quantity &&
          line.unit === item.unit &&
          line.rate === item.rate
        );
      });
    if (!matches) {
      throw new HttpError(409, 'This submission ID was already used for a different bill.');
    }
    return bill;
  }

  // --- Direct (walk-in) bill creation — supports optional initial payment / mark as paid ---

  async createBill(input: BillInput): Promise<Bill> {
    const outcome = await this.prisma.$transaction(async tx => {
      const old = await tx.bill.findUnique({
        where: { requestId: input.requestId },
        select: { id: true },
      });
      if (old) return { kind: 'existing' as const, id: old.id };

      const byId = await this.lockVisibleFruits(tx, input.items.map(i => i.fruitId));
      const s = await tx.shop.findUniqueOrThrow({ where: { id: 1 } });
      const issuedAt = this.now();
      const date = businessDate(issuedAt);
      const id = await this.nextSequenceId(tx, date);
      const shopSnapshot = JSON.stringify(shop(s));
      const total = BigInt(input.totalPaise);
      const initialPaid = input.markPaid ? input.totalPaise : (input.initialPaymentPaise ?? 0);
      if (initialPaid > input.totalPaise) {
        throw new HttpError(400, 'Initial payment exceeds bill total of ' + moneyString(input.totalPaise) + '.');
      }

      const inserted = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO bills (
          id, customer, total_paise, items_total_paise, previous_balance_paise, paid_paise,
          version, is_latest, shop_snapshot, business_date, request_id, created_at
        )
        VALUES (
          ${id}, ${input.customer}, ${total}, ${total}, 0, ${BigInt(initialPaid)},
          1, true, ${shopSnapshot}::jsonb, ${date}::date, ${input.requestId}::uuid, ${issuedAt.toISOString()}::timestamptz
        )
        ON CONFLICT (request_id) DO NOTHING
        RETURNING id
      `;
      if (!inserted.length) {
        const existing = await tx.bill.findUniqueOrThrow({
          where: { requestId: input.requestId },
          select: { id: true },
        });
        return { kind: 'existing' as const, id: existing.id };
      }

      await this.insertBillItems(tx, id, input.items, byId);
      if (initialPaid > 0) {
        await tx.payment.create({
          data: {
            billId: id,
            amountPaise: BigInt(initialPaid),
            method: input.paymentMethod ?? 'cash',
            note: input.paymentNote || (input.markPaid ? 'Paid at billing' : 'Initial payment'),
            paidAt: issuedAt,
          },
        });
      }
      const bill = await this.getBill(id, tx);
      return { kind: 'created' as const, bill };
    });

    if (outcome.kind === 'existing') {
      return this.existingBill(outcome.id, { customer: input.customer, customerId: null, items: input.items });
    }
    return outcome.bill;
  }

  // --- Customer versioned bills (multiple independent bill chains per customer supported) ---

  async createCustomerBill(customerId: string, input: CustomerBillInput): Promise<Bill> {
    const outcome = await this.prisma.$transaction(async tx => {
      const lockedCustomer = await tx.$queryRaw<
        { id: string; name: string; address: string; phone: string; primary_bill_id: string | null }[]
      >`
        SELECT id, name, address, phone, primary_bill_id
        FROM customers
        WHERE id = ${customerId}::uuid AND active
        FOR UPDATE
      `;
      if (!lockedCustomer.length) throw new HttpError(404, 'Customer not found.');
      const cust = lockedCustomer[0];

      const old = await tx.bill.findUnique({
        where: { requestId: input.requestId },
        select: { id: true },
      });
      if (old) return { kind: 'existing' as const, id: old.id };

      let prev: LockedBillRow | null = null;
      if (input.baseBillId) {
        const rows = await tx.$queryRaw<LockedBillRow[]>`
          SELECT id, customer_id, base_bill_id, version, is_latest, total_paise, paid_paise,
                 items_total_paise, previous_balance_paise, archived_at
          FROM bills
          WHERE customer_id = ${customerId}::uuid AND base_bill_id = ${input.baseBillId} AND is_latest
          LIMIT 1
          FOR UPDATE
        `;
        if (!rows.length) {
          throw new HttpError(404, 'Bill chain ' + input.baseBillId + ' was not found for this customer.');
        }
        prev = rows[0];
      } else if (!input.startNewChain) {
        const latestChains = await tx.$queryRaw<LockedBillRow[]>`
          SELECT id, customer_id, base_bill_id, version, is_latest, total_paise, paid_paise,
                 items_total_paise, previous_balance_paise, archived_at
          FROM bills
          WHERE customer_id = ${customerId}::uuid AND is_latest
          ORDER BY created_at DESC, version DESC
          FOR UPDATE
        `;
        if (latestChains.length === 1) {
          prev = latestChains[0];
        } else if (latestChains.length > 1) {
          throw new HttpError(400, 'This customer has multiple bill IDs. Choose which bill ID to version or start a new separate bill.');
        }
      }

      if (prev?.archived_at) {
        const display = (prev.base_bill_id || prev.id) + ' #' + prev.version;
        throw new HttpError(409, 'Restore bill ' + display + ' before creating a new version.');
      }

      const byId = await this.lockVisibleFruits(tx, input.items.map(i => i.fruitId));
      const s = await tx.shop.findUniqueOrThrow({ where: { id: 1 } });
      const issuedAt = this.now();
      const date = businessDate(issuedAt);

      let id: string;
      let baseBillId: string;
      let previousBillId: string | null = null;
      let version = 1;
      let previousBalancePaise = 0;
      let carriedUnpaid: CarriedUnpaid | null = null;

      if (!prev) {
        baseBillId = await this.nextSequenceId(tx, date);
        id = baseBillId;
        if (!cust.primary_bill_id) {
          await tx.customer.update({
            where: { id: customerId },
            data: { primaryBillId: baseBillId },
          });
        }
      } else {
        baseBillId = prev.base_bill_id || prev.id;
        version = prev.version + 1;
        id = `${baseBillId}-v${version}`;
        previousBillId = prev.id;
        const unpaidPaise = Number(prev.total_paise - prev.paid_paise);
        if (unpaidPaise > 0) {
          previousBalancePaise = unpaidPaise;
          const prevFull = await tx.bill.findUniqueOrThrow({
            where: { id: prev.id },
            include: { items: { orderBy: { position: 'asc' } } },
          });
          const prevDate = isoDate(prevFull.businessDate);
          carriedUnpaid = {
            fromBillId: prevFull.id,
            fromVersion: prevFull.version,
            fromDate: prevDate,
            billTotal: moneyString(Number(prevFull.totalPaise)),
            ...(prevFull.previousBalancePaise > 0n
              ? { previousCarried: moneyString(Number(prevFull.previousBalancePaise)) }
              : {}),
            paid: moneyString(Number(prevFull.paidPaise)),
            unpaid: moneyString(unpaidPaise),
            items: prevFull.items.map(item => ({
              fruitId: item.fruitId,
              name: item.fruitName,
              ...(item.varietyName ? { varietyName: item.varietyName } : {}),
              quantity: String(Number(item.quantity)),
              unit: item.unit,
              rate: moneyString(Number(item.ratePaise)),
              amount: moneyString(Number(item.amountPaise)),
              sourceBillId: prevFull.id,
              sourceVersion: prevFull.version,
              sourceDate: prevDate,
            })),
          };
        }
        await tx.bill.update({
          where: { id: prev.id },
          data: { isLatest: false },
        });
      }

      const totalPaise = input.itemsTotalPaise + previousBalancePaise;
      if (totalPaise > 9000000000000) {
        throw new HttpError(400, 'Combined bill total including unpaid balance is too large.');
      }
      const initialPaid = input.markPaid ? totalPaise : (input.initialPaymentPaise ?? 0);
      if (initialPaid > totalPaise) {
        throw new HttpError(400, 'Initial payment exceeds bill total of ' + moneyString(totalPaise) + '.');
      }

      const customerSnapshot: CustomerSnapshot = {
        name: cust.name,
        address: cust.address,
        phone: cust.phone,
      };
      const shopSnapshotJson = JSON.stringify(shop(s));
      const customerSnapshotJson = JSON.stringify(customerSnapshot);
      const carriedJson = carriedUnpaid ? JSON.stringify(carriedUnpaid) : null;

      const inserted = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO bills (
          id, customer, customer_id, customer_snapshot, base_bill_id, previous_bill_id,
          version, is_latest, items_total_paise, previous_balance_paise, total_paise, paid_paise,
          carried_unpaid, shop_snapshot, business_date, request_id, created_at
        )
        VALUES (
          ${id}, ${cust.name}, ${customerId}::uuid, ${customerSnapshotJson}::jsonb, ${baseBillId}, ${previousBillId},
          ${version}, true, ${BigInt(input.itemsTotalPaise)}, ${BigInt(previousBalancePaise)}, ${BigInt(totalPaise)}, ${BigInt(initialPaid)},
          ${carriedJson}::jsonb, ${shopSnapshotJson}::jsonb, ${date}::date, ${input.requestId}::uuid, ${issuedAt.toISOString()}::timestamptz
        )
        ON CONFLICT (request_id) DO NOTHING
        RETURNING id
      `;
      if (!inserted.length) {
        const existing = await tx.bill.findUniqueOrThrow({
          where: { requestId: input.requestId },
          select: { id: true },
        });
        return { kind: 'existing' as const, id: existing.id };
      }

      await this.insertBillItems(tx, id, input.items, byId);
      if (initialPaid > 0) {
        await tx.payment.create({
          data: {
            billId: id,
            amountPaise: BigInt(initialPaid),
            method: input.paymentMethod ?? 'cash',
            note: input.paymentNote || (input.markPaid ? 'Paid at billing' : 'Initial payment'),
            paidAt: issuedAt,
          },
        });
      }
      const bill = await this.getBill(id, tx);
      return { kind: 'created' as const, bill };
    });

    if (outcome.kind === 'existing') {
      return this.existingBill(outcome.id, { customerId, items: input.items });
    }
    return outcome.bill;
  }

  async associateBillToCustomer(customerId: string, billId: string): Promise<Bill> {
    return this.prisma.$transaction(async tx => {
      const lockedCustomer = await tx.$queryRaw<
        { id: string; name: string; address: string; phone: string; primary_bill_id: string | null }[]
      >`
        SELECT id, name, address, phone, primary_bill_id
        FROM customers
        WHERE id = ${customerId}::uuid AND active
        FOR UPDATE
      `;
      if (!lockedCustomer.length) throw new HttpError(404, 'Customer not found.');
      const cust = lockedCustomer[0];

      const lockedBill = await tx.$queryRaw<LockedBillRow[]>`
        SELECT id, customer_id, base_bill_id, version, is_latest, total_paise, paid_paise,
               items_total_paise, previous_balance_paise, archived_at
        FROM bills
        WHERE id = ${billId}
        FOR UPDATE
      `;
      if (!lockedBill.length) throw new HttpError(404, 'Bill not found.');
      const bill = lockedBill[0];

      if (bill.customer_id === customerId) return this.getBill(billId, tx);
      if (bill.customer_id) {
        throw new HttpError(409, 'This bill is already associated with another customer.');
      }
      if (!bill.is_latest || bill.base_bill_id) {
        throw new HttpError(409, 'Only an unassigned direct bill can be associated.');
      }
      if (bill.archived_at) {
        throw new HttpError(409, 'Restore this bill before associating it to a customer.');
      }

      const customerSnapshot: CustomerSnapshot = {
        name: cust.name,
        address: cust.address,
        phone: cust.phone,
      };
      if (!cust.primary_bill_id) {
        await tx.customer.update({
          where: { id: customerId },
          data: { primaryBillId: bill.id },
        });
      }
      await tx.bill.update({
        where: { id: bill.id },
        data: {
          customerId,
          customerSnapshot,
          baseBillId: bill.id,
          version: 1,
          isLatest: true,
        },
      });
      return this.getBill(bill.id, tx);
    });
  }

  // --- Payments ---

  async recordPayment(billId: string, input: PaymentInput): Promise<Bill> {
    return this.prisma.$transaction(async tx => {
      const lockedBill = await tx.$queryRaw<LockedBillRow[]>`
        SELECT id, customer_id, base_bill_id, version, is_latest, total_paise, paid_paise,
               items_total_paise, previous_balance_paise, archived_at
        FROM bills
        WHERE id = ${billId}
        FOR UPDATE
      `;
      if (!lockedBill.length) throw new HttpError(404, 'Bill not found.');
      const bill = lockedBill[0];

      if (input.requestId) {
        const existingPayment = await tx.payment.findUnique({
          where: { requestId: input.requestId },
        });
        if (existingPayment) {
          if (
            existingPayment.billId !== billId ||
            existingPayment.amountPaise !== BigInt(input.amountPaise)
          ) {
            throw new HttpError(409, 'This payment request ID was already used for a different payment.');
          }
          return this.getBill(billId, tx);
        }
      }

      if (!bill.is_latest) {
        throw new HttpError(409, 'This bill has been superseded. Record payments on the latest version.');
      }
      if (bill.archived_at) {
        throw new HttpError(409, 'Restore this bill before recording a payment.');
      }
      const remaining = bill.total_paise - bill.paid_paise;
      if (remaining <= 0n) {
        throw new HttpError(409, 'This bill is already fully paid.');
      }
      if (BigInt(input.amountPaise) > remaining) {
        throw new HttpError(
          400,
          'Payment exceeds remaining balance of ' + moneyString(Number(remaining)) + '.',
        );
      }

      await tx.payment.create({
        data: {
          billId,
          amountPaise: BigInt(input.amountPaise),
          method: input.method,
          note: input.note,
          paidAt: this.now(),
          ...(input.requestId ? { requestId: input.requestId } : {}),
        },
      });
      await tx.bill.update({
        where: { id: billId },
        data: { paidPaise: bill.paid_paise + BigInt(input.amountPaise) },
      });
      return this.getBill(billId, tx);
    });
  }

  async updatePayment(billId: string, paymentId: string, input: PaymentInput): Promise<Bill> {
    return this.prisma.$transaction(async tx => {
      const lockedBill = await tx.$queryRaw<LockedBillRow[]>`
        SELECT id, customer_id, base_bill_id, version, is_latest, total_paise, paid_paise,
               items_total_paise, previous_balance_paise, archived_at
        FROM bills
        WHERE id = ${billId}
        FOR UPDATE
      `;
      if (!lockedBill.length) throw new HttpError(404, 'Bill not found.');
      const bill = lockedBill[0];
      if (!bill.is_latest) {
        throw new HttpError(409, 'This bill has been superseded. Older version payments cannot be edited.');
      }
      if (bill.archived_at) {
        throw new HttpError(409, 'Restore this bill before editing payments.');
      }
      const existing = await tx.payment.findFirst({
        where: { id: paymentId, billId },
      });
      if (!existing) throw new HttpError(404, 'Payment not found.');

      const nextPaid = bill.paid_paise - existing.amountPaise + BigInt(input.amountPaise);
      if (nextPaid > bill.total_paise) {
        const maxAllowed = bill.total_paise - (bill.paid_paise - existing.amountPaise);
        throw new HttpError(400, 'Payment exceeds remaining balance of ' + moneyString(Number(maxAllowed)) + '.');
      }

      await tx.payment.update({
        where: { id: paymentId },
        data: {
          amountPaise: BigInt(input.amountPaise),
          method: input.method,
          note: input.note,
        },
      });
      await tx.bill.update({
        where: { id: billId },
        data: { paidPaise: nextPaid > 0n ? nextPaid : 0n },
      });
      return this.getBill(billId, tx);
    });
  }

  async deletePayment(billId: string, paymentId: string): Promise<Bill> {
    return this.prisma.$transaction(async tx => {
      const lockedBill = await tx.$queryRaw<LockedBillRow[]>`
        SELECT id, customer_id, base_bill_id, version, is_latest, total_paise, paid_paise,
               items_total_paise, previous_balance_paise, archived_at
        FROM bills
        WHERE id = ${billId}
        FOR UPDATE
      `;
      if (!lockedBill.length) throw new HttpError(404, 'Bill not found.');
      const bill = lockedBill[0];
      if (!bill.is_latest) {
        throw new HttpError(409, 'This bill has been superseded. Older version payments cannot be changed.');
      }
      if (bill.archived_at) {
        throw new HttpError(409, 'Restore this bill before editing payments.');
      }
      const payment = await tx.payment.findFirst({
        where: { id: paymentId, billId },
      });
      if (!payment) throw new HttpError(404, 'Payment not found.');

      await tx.payment.delete({ where: { id: paymentId } });
      const nextPaid = bill.paid_paise - payment.amountPaise;
      await tx.bill.update({
        where: { id: billId },
        data: { paidPaise: nextPaid > 0n ? nextPaid : 0n },
      });
      return this.getBill(billId, tx);
    });
  }

  async listPayments({
    q = '',
    customerId,
    method = 'all',
    from,
    to,
    limit,
    offset,
  }: PaymentQuery): Promise<{ items: PaymentRecord[]; total: number; totalAmount: string }> {
    const where: Prisma.PaymentWhereInput = {
      ...(method !== 'all' ? { method } : {}),
      ...(from || to
        ? {
            paidAt: {
              ...(from ? { gte: new Date(from + 'T00:00:00+05:30') } : {}),
              ...(to ? { lte: new Date(to + 'T23:59:59.999+05:30') } : {}),
            },
          }
        : {}),
      ...(customerId ? { bill: { customerId } } : {}),
      ...(q
        ? {
            OR: [
              { note: { contains: q, mode: 'insensitive' } },
              { billId: { contains: q, mode: 'insensitive' } },
              { bill: { customer: { contains: q, mode: 'insensitive' } } },
              { bill: { baseBillId: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [rows, total, sum] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
        take: limit,
        skip: offset,
        include: {
          bill: {
            select: {
              id: true,
              baseBillId: true,
              version: true,
              isLatest: true,
              customerId: true,
              customer: true,
              totalPaise: true,
              paidPaise: true,
            },
          },
        },
      }),
      this.prisma.payment.count({ where }),
      this.prisma.payment.aggregate({
        where,
        _sum: { amountPaise: true },
      }),
    ]);

    return {
      items: rows.map(p => {
        const balance = p.bill.totalPaise - p.bill.paidPaise;
        return {
          ...formatPayment(p),
          billId: p.bill.id,
          baseBillId: p.bill.baseBillId,
          version: p.bill.version,
          isLatest: p.bill.isLatest,
          customerId: p.bill.customerId,
          customer: p.bill.customer,
          billTotal: moneyString(Number(p.bill.totalPaise)),
          billBalance: moneyString(Number(balance > 0n ? balance : 0n)),
          paymentStatus: paymentStatus(p.bill.totalPaise, p.bill.paidPaise),
        };
      }),
      total,
      totalAmount: moneyString(Number(sum._sum.amountPaise ?? 0n)),
    };
  }

  // --- Bill reading, archiving, listing & sales ---

  async getBill(id: string, db: DbClient = this.prisma): Promise<Bill> {
    const b = await db.bill.findUnique({
      where: { id },
      include: {
        items: { orderBy: { position: 'asc' } },
        payments: { orderBy: [{ paidAt: 'desc' }, { id: 'desc' }] },
      },
    });
    if (!b) throw new HttpError(404, 'Bill not found.');

    const versions = b.baseBillId
      ? await db.bill.findMany({
          where: { baseBillId: b.baseBillId },
          orderBy: { version: 'desc' },
          select: {
            id: true,
            baseBillId: true,
            version: true,
            isLatest: true,
            businessDate: true,
            createdAt: true,
            archivedAt: true,
            itemsTotalPaise: true,
            previousBalancePaise: true,
            totalPaise: true,
            paidPaise: true,
          },
        })
      : [];

    return {
      ...summary(b),
      shop: b.shopSnapshot as Shop,
      customerSnapshot: (b.customerSnapshot as CustomerSnapshot | null) ?? null,
      carriedUnpaid: (b.carriedUnpaid as CarriedUnpaid | null) ?? null,
      items: b.items.map(i => ({
        fruitId: i.fruitId,
        name: i.fruitName,
        ...(i.varietyName ? { varietyName: i.varietyName } : {}),
        quantity: String(Number(i.quantity)),
        unit: i.unit,
        rate: moneyString(Number(i.ratePaise)),
        amount: moneyString(Number(i.amountPaise)),
      })),
      payments: formatPaymentsWithRunningTotals(b.payments, b.totalPaise),
      versions: versions.map(billVersionSummary),
    };
  }

  async deleteBill(id: string): Promise<{ deleted: true; id: string; promotedBillId: string | null; customerId: string | null; baseBillId: string | null }> {
    return this.prisma.$transaction(async tx => {
      const lockedBill = await tx.$queryRaw<{
        id: string;
        customer_id: string | null;
        base_bill_id: string | null;
        previous_bill_id: string | null;
        version: number;
        is_latest: boolean;
      }[]>`
        SELECT id, customer_id, base_bill_id, previous_bill_id, version, is_latest
        FROM bills
        WHERE id = ${id}
        FOR UPDATE
      `;
      if (!lockedBill.length) throw new HttpError(404, 'Bill not found.');
      const bill = lockedBill[0];

      if (!bill.is_latest) {
        throw new HttpError(409, 'Only the latest version of a bill can be deleted. Delete newer versions first.');
      }

      if (bill.customer_id) {
        await tx.$queryRaw`SELECT id FROM customers WHERE id = ${bill.customer_id}::uuid FOR UPDATE`;
      }

      // Delete dependent payments and line items first, then the bill itself.
      await tx.payment.deleteMany({ where: { billId: id } });
      await tx.billItem.deleteMany({ where: { billId: id } });
      await tx.bill.delete({ where: { id } });

      // Promote the previous version back to effective if one exists in this chain.
      let promotedBillId: string | null = null;
      if (bill.previous_bill_id) {
        const promoted = await tx.bill.updateMany({
          where: { id: bill.previous_bill_id },
          data: { isLatest: true },
        });
        if (promoted.count) promotedBillId = bill.previous_bill_id;
      } else if (bill.base_bill_id) {
        const fallback = await tx.bill.findFirst({
          where: { baseBillId: bill.base_bill_id },
          orderBy: { version: 'desc' },
          select: { id: true },
        });
        if (fallback) {
          await tx.bill.update({
            where: { id: fallback.id },
            data: { isLatest: true },
          });
          promotedBillId = fallback.id;
        }
      }

      // Keep customer.primaryBillId pointing to a valid bill chain if the primary chain was completely removed.
      if (bill.customer_id && !promotedBillId) {
        const customer = await tx.customer.findUnique({
          where: { id: bill.customer_id },
          select: { primaryBillId: true },
        });
        if (customer?.primaryBillId === (bill.base_bill_id || bill.id)) {
          const other = await tx.bill.findFirst({
            where: { customerId: bill.customer_id, isLatest: true },
            orderBy: { createdAt: 'desc' },
            select: { id: true, baseBillId: true },
          });
          await tx.customer.update({
            where: { id: bill.customer_id },
            data: { primaryBillId: other ? (other.baseBillId || other.id) : null },
          });
        }
      }

      return {
        deleted: true,
        id,
        promotedBillId,
        customerId: bill.customer_id,
        baseBillId: bill.base_bill_id,
      };
    });
  }

  async setBillArchived(id: string, archived: boolean): Promise<Bill> {
    return this.prisma.$transaction(async tx => {
      const existing = await tx.bill.findUnique({
        where: { id },
        select: { id: true, archivedAt: true, isLatest: true },
      });
      if (!existing) throw new HttpError(404, 'Bill not found.');
      if (!existing.isLatest) {
        throw new HttpError(409, 'Only the latest version of a customer bill can be archived.');
      }
      const nextArchivedAt = archived ? (existing.archivedAt ?? this.now()) : null;
      if (nextArchivedAt?.getTime() !== existing.archivedAt?.getTime()) {
        await tx.bill.update({
          where: { id },
          data: { archivedAt: nextArchivedAt },
        });
      }
      return this.getBill(id, tx);
    });
  }

  async listBills({
    q,
    from,
    to,
    status = 'all',
    minPaise,
    maxPaise,
    sort = 'newest',
    latestOnly = true,
    limit,
    offset,
  }: BillQuery) {
    const where: Prisma.BillWhereInput = {
      ...(latestOnly ? { isLatest: true } : {}),
      ...(q
        ? {
            OR: [
              { id: { contains: q, mode: 'insensitive' } },
              { baseBillId: { contains: q, mode: 'insensitive' } },
              { customer: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(from || to
        ? {
            businessDate: {
              ...(from ? { gte: parseDate(from) } : {}),
              ...(to ? { lte: parseDate(to) } : {}),
            },
          }
        : {}),
      ...(status === 'active' ? { archivedAt: null } : {}),
      ...(status === 'archived' ? { archivedAt: { not: null } } : {}),
      ...(minPaise !== undefined || maxPaise !== undefined
        ? {
            totalPaise: {
              ...(minPaise !== undefined ? { gte: BigInt(minPaise) } : {}),
              ...(maxPaise !== undefined ? { lte: BigInt(maxPaise) } : {}),
            },
          }
        : {}),
    };

    const orderBy: Record<typeof sort, Prisma.BillOrderByWithRelationInput[]> = {
      newest: [{ createdAt: 'desc' }, { id: 'desc' }],
      oldest: [{ createdAt: 'asc' }, { id: 'asc' }],
      highest: [{ totalPaise: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      lowest: [{ totalPaise: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
    };

    const [rows, total] = await Promise.all([
      this.prisma.bill.findMany({
        where,
        orderBy: orderBy[sort],
        take: limit,
        skip: offset,
      }),
      this.prisma.bill.count({ where }),
    ]);
    return { items: rows.map(summary), total };
  }

  async sales(from: string, to: string, includeArchived = false) {
    // Sales always sum items_total_paise so carried-forward unpaid balances are never double-counted.
    return this.prisma.$transaction(
      async tx => {
        const totals = await tx.$queryRaw<{ bills: bigint; total: bigint; customers: bigint }[]>`
          SELECT count(*) AS bills, COALESCE(sum(b.items_total_paise), 0) AS total, count(DISTINCT lower(btrim(b.customer))) AS customers
          FROM bills b
          WHERE b.business_date BETWEEN ${from}::date AND ${to}::date
            AND (${includeArchived}::boolean OR b.archived_at IS NULL)
        `;
        const daily = await tx.$queryRaw<{ date: string; bills: bigint; total: bigint }[]>`
          SELECT to_char(b.business_date, 'YYYY-MM-DD') AS date, count(*) AS bills, sum(b.items_total_paise) AS total
          FROM bills b
          WHERE b.business_date BETWEEN ${from}::date AND ${to}::date
            AND (${includeArchived}::boolean OR b.archived_at IS NULL)
          GROUP BY b.business_date
          ORDER BY b.business_date
        `;
        const fruitRows = await tx.$queryRaw<
          { name: string; variety_name: string | null; unit: string; quantity: string; total: bigint }[]
        >`
          SELECT i.fruit_name AS name, i.variety_name, i.unit, sum(i.quantity) AS quantity, sum(i.amount_paise) AS total
          FROM bill_items i
          JOIN bills b ON b.id = i.bill_id
          WHERE b.business_date BETWEEN ${from}::date AND ${to}::date
            AND (${includeArchived}::boolean OR b.archived_at IS NULL)
          GROUP BY i.fruit_name, i.variety_name, i.unit
          ORDER BY sum(i.amount_paise) DESC
        `;
        const customers = await tx.$queryRaw<{ name: string; total: bigint }[]>`
          SELECT min(btrim(b.customer)) AS name, sum(b.items_total_paise) AS total
          FROM bills b
          WHERE b.business_date BETWEEN ${from}::date AND ${to}::date
            AND (${includeArchived}::boolean OR b.archived_at IS NULL)
          GROUP BY lower(btrim(b.customer))
          ORDER BY sum(b.items_total_paise) DESC, min(btrim(b.customer))
          LIMIT 10
        `;
        const t = totals[0];
        return {
          from,
          to,
          includeArchived,
          total: moneyString(Number(t.total)),
          bills: Number(t.bills),
          customers: Number(t.customers),
          daily: daily.map(r => ({
            date: r.date,
            bills: Number(r.bills),
            total: moneyString(Number(r.total)),
          })),
          fruits: fruitRows.map(r => ({
            name: r.name,
            varietyName: r.variety_name || '',
            unit: r.unit,
            quantity: String(Number(r.quantity)),
            total: moneyString(Number(r.total)),
          })),
          customersList: customers.map(r => ({
            name: r.name,
            total: moneyString(Number(r.total)),
          })),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
