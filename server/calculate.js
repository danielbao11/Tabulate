// All money is represented in integer USD cents. Applying rates only once per
// receipt avoids differences between a printed total and per-person rounding.
export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const priceLimit = 9_999_999;
const checkLimit = 9_999_999_999;

function record(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new InputError(label + ' must be an object.');
  }
  return value;
}

function integer(value, max, label, min = 0) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new InputError(label + ' must be a whole number from ' + min + ' to ' + max + '.');
  }
  return value;
}

function choice(value, allowed, label) {
  if (!allowed.includes(value)) throw new InputError('Choose a valid ' + label + '.');
  return value;
}

function rate(value, label) {
  if (typeof value !== 'number' || value < 0 || value > 100 ||
      !Number.isFinite(value) || Math.round(value * 100) / 100 !== value) {
    throw new InputError(label + ' must be 0–100%, with at most two decimal places.');
  }
  return value;
}

function label(value, max, field) {
  if (typeof value !== 'string' || value.length > max) {
    throw new InputError(field + ' must be text up to ' + max + ' characters.');
  }
  return value.trim();
}

function id(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(value) ||
      ['__proto__', 'constructor', 'prototype'].includes(value)) {
    throw new InputError('An item or person has an invalid ID.');
  }
  return value;
}

function uniqueList(value, max, field, normalize) {
  if (!Array.isArray(value) || value.length > max) {
    throw new InputError(field + ' must be a list of up to ' + max + '.');
  }
  const seen = new Set();
  return value.map(raw => {
    record(raw, field);
    const key = id(raw.id);
    if (seen.has(key)) throw new InputError(field + ' must have distinct IDs.');
    seen.add(key);
    return normalize(raw, key);
  });
}

export function normalizeBill(input) {
  record(input, 'Bill');
  const people = uniqueList(input.people, 50, 'People', (p, key) => ({
    id: key, name: label(p.name, 80, 'Person name')
  }));
  const peopleIds = new Set(people.map(p => p.id));
  const items = uniqueList(input.items, 200, 'Items', (item, key) => {
    const shares = Object.entries(record(item.shares, 'Item shares')).map(([person, weight]) => {
      if (!peopleIds.has(person)) throw new InputError('An item is assigned to an unknown person.');
      return [person, integer(weight, 999, 'Share weight', 1)];
    });
    const taxable = item.taxable ?? true;
    if (typeof taxable !== 'boolean') throw new InputError('Taxable must be true or false.');
    return {
      id: key,
      name: label(item.name, 80, 'Item name'),
      cents: integer(item.cents, priceLimit, 'Item price in cents'),
      taxable,
      shares: Object.fromEntries(shares)
    };
  });
  const payerId = input.payerId || null;
  if (payerId !== null && !peopleIds.has(payerId)) throw new InputError('Choose a payer on this bill.');
  return {
    title: label(input.title ?? '', 100, 'Bill name'), people, items, payerId,
    taxCents: integer(input.taxCents ?? 0, priceLimit, 'Tax in cents'),
    taxMode: choice(input.taxMode ?? 'fixed', ['fixed','percent'], 'tax mode'),
    taxRate: rate(input.taxRate ?? 0, 'Tax rate'),
    tipCents: integer(input.tipCents ?? 0, priceLimit, 'Tip in cents'),
    tipMode: choice(input.tipMode ?? 'fixed', ['fixed','percent'], 'tip mode'),
    tipRate: rate(input.tipRate ?? 0, 'Tip rate'),
    tipBase: choice(input.tipBase ?? 'subtotal', ['subtotal','afterTax'], 'tip base'),
    receiptCents: input.receiptCents == null ? null : integer(input.receiptCents, checkLimit, 'Printed total in cents')
  };
}

// Largest-remainder apportionment. Fractions stay exact even when a large receipt
// is multiplied by another large amount (for example while distributing tax).
function allocate(cents, weights) {
  const zero = weights.map(() => ({cents: 0, roundedUp: false}));
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum || !cents) return zero;
  const denominator = BigInt(sum);
  const order = weights.map((w, index) => {
    const numerator = BigInt(cents) * BigInt(w);
    zero[index].cents = Number(numerator / denominator);
    return {index, remainder: numerator % denominator};
  });
  const spare = cents - zero.reduce((a, b) => a + b.cents, 0);
  order.sort((a, b) => Number(b.remainder - a.remainder) || a.index - b.index);
  for (const {index} of order.slice(0, spare)) {
    zero[index].cents++;
    zero[index].roundedUp = true;
  }
  return zero;
}

// Input bounds keep the basis-point multiplication within exact integer range.
function percentage(base, percent) {
  return Math.floor((base * Math.round(percent * 100) + 5000) / 10000);
}

export function calculate(input) {
  const bill = normalizeBill(input);
  const issues = [];
  if (!bill.title) issues.push('Give this bill a name.');
  if (!bill.people.length) issues.push('Add at least one person.');
  if (!bill.items.length) issues.push('Add a receipt item.');
  if (bill.people.some(p => !p.name)) issues.push('Give each person a name.');
  if (bill.items.some(i => !i.name)) issues.push('Give each item a name.');
  if (!bill.payerId && bill.people.length) issues.push('Choose who paid the bill.');

  const people = bill.people.map(p => ({
    ...p, items: [], subtotalCents: 0, taxableCents: 0
  }));
  let subtotalCents = 0, taxableCents = 0, missingSubtotal = 0, missingTaxable = 0;
  let unassignedItems = 0;
  for (const item of bill.items) {
    subtotalCents += item.cents;
    if (item.taxable) taxableCents += item.cents;
    const weights = people.map(p => Object.hasOwn(item.shares, p.id) ? item.shares[p.id] : 0);
    const totalShares = weights.reduce((a,b) => a + b, 0);
    if (!totalShares) {
      unassignedItems++;
      missingSubtotal += item.cents;
      if (item.taxable) missingTaxable += item.cents;
      continue;
    }
    const portions = allocate(item.cents, weights);
    people.forEach((p, i) => {
      if (!weights[i]) return;
      const portion = portions[i];
      p.items.push({id: item.id, name: item.name, ...portion, shares: weights[i], totalShares});
      p.subtotalCents += portion.cents;
      if (item.taxable) p.taxableCents += portion.cents;
    });
  }
  if (unassignedItems) issues.push('Assign ' + unassignedItems + (unassignedItems === 1 ? ' item' : ' items') + ' to someone.');
  if (bill.items.length && !subtotalCents) issues.push('Enter a positive receipt subtotal.');

  // A final, unassigned bucket retains the share of tax and tip attached to
  // unfinished lines. It is never redistributed onto the people already named.
  const taxCents = bill.taxMode === 'percent' ? percentage(taxableCents, bill.taxRate) : bill.taxCents;
  const tax = allocate(taxCents, [...people.map(p => p.taxableCents), missingTaxable]);
  if (taxCents && !taxableCents) {
    issues.push('Mark an item taxable or set tax to zero.');
    tax.at(-1).cents = taxCents;
  }
  const afterTax = bill.tipBase === 'afterTax';
  const tipCents = bill.tipMode === 'percent'
    ? percentage(subtotalCents + (afterTax ? taxCents : 0), bill.tipRate) : bill.tipCents;
  const tipWeights = [...people.map(p => p.subtotalCents), missingSubtotal]
    .map((v, i) => v + (afterTax ? tax[i].cents : 0));
  const tip = allocate(tipCents, tipWeights);
  if (!tipWeights.some(Boolean)) tip.at(-1).cents = tipCents;
  const totalCents = subtotalCents + taxCents + tipCents;
  const equal = allocate(totalCents, people.map(() => 1));
  people.forEach((p, i) => {
    p.taxCents = tax[i].cents;
    p.taxRoundedUp = tax[i].roundedUp;
    p.tipCents = tip[i].cents;
    p.tipRoundedUp = tip[i].roundedUp;
    p.totalCents = p.subtotalCents + p.taxCents + p.tipCents;
    p.equalCents = equal[i].cents;
    p.deltaCents = p.totalCents - p.equalCents;
  });
  const unassignedCents = missingSubtotal + tax.at(-1).cents + tip.at(-1).cents;
  const receiptDifferenceCents = bill.receiptCents == null ? null : totalCents - bill.receiptCents;
  if (receiptDifferenceCents) {
    issues.push('Calculated total is $' + (Math.abs(receiptDifferenceCents) / 100).toFixed(2)
      + (receiptDifferenceCents > 0 ? ' above' : ' below') + ' the printed receipt.');
  }
  const balanced = issues.length === 0;
  const transfers = balanced ? people.filter(p => p.id !== bill.payerId && p.totalCents > 0)
    .map(p => ({from: p.id, to: bill.payerId, cents: p.totalCents})) : [];
  return {subtotalCents,taxableCents,taxCents,tipCents,totalCents,unassignedCents,
    unassignedSubtotalCents: missingSubtotal,unassignedItems,receiptDifferenceCents,
    balanced,issues,people,transfers};
}
