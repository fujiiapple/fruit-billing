export const UNITS = ['kg', 'dozen', 'piece', 'box'];

function scaled(value, places, max, label) {
  const raw = String(value ?? '').trim();
  const s = raw.startsWith('.') ? '0' + raw : raw;
  const match = new RegExp('^(\\d+)(?:\\.(\\d{1,' + places + '}))?$').exec(s);
  if (!match) throw new Error(label + ' must be a positive decimal with at most ' + places + ' decimal places.');
  const n = BigInt(match[1]) * (10n ** BigInt(places)) + BigInt((match[2] || '').padEnd(places, '0'));
  if (n <= 0n || n > BigInt(max)) throw new Error(label + ' is out of range.');
  return n;
}

export function calculateLine(quantity, rate) {
  const milli = scaled(quantity, 3, 1000000000, 'Quantity');
  const paise = scaled(rate, 2, 1000000000, 'Rate');
  const amount = (milli * paise + 500n) / 1000n;
  if (amount > 9000000000000n) throw new Error('Line amount is too large.');
  return {
    quantity: (Number(milli) / 1000).toString(),
    rate: moneyString(Number(paise)),
    amount: moneyString(Number(amount)),
    amountPaise: Number(amount)
  };
}

export function moneyString(paise) {
  return Math.floor(paise / 100) + '.' + String(paise % 100).padStart(2, '0');
}

export function formatMoney(value) {
  return '₹' + Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function amountInWords(value) {
  const paise = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(paise) || paise < 0) return '';
  const ones = ['Zero','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  const tens = ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  function words(n) {
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
    for (const [d, name] of [[10000000,'Crore'],[100000,'Lakh'],[1000,'Thousand'],[100,'Hundred']]) {
      if (n >= d) return words(Math.floor(n / d)) + ' ' + name + (n % d ? ' ' + words(n % d) : '');
    }
    return '';
  }
  return 'Rupees ' + words(Math.floor(paise / 100)) + (paise % 100 ? ' and ' + words(paise % 100) + ' Paise' : '') + ' only';
}

export function businessDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = t => parts.find(p => p.type === t).value;
  return get('year') + '-' + get('month') + '-' + get('day');
}

export { invoiceFruitArt, invoiceFruitSvg } from './fruit-art.mjs';
