// Amounts are whole cents. Participant order also resolves exact ties in rounding.
const base = {
  taxCents: 0,
  taxMode: "fixed",
  taxRate: 0,
  tipCents: 0,
  tipMode: "fixed",
  tipRate: 0,
  tipBase: "subtotal",
  receiptCents: null,
};
const person = (id, name) => ({ id, name });
const line = (id, name, cents, shares, taxable = true) => ({ id, name, cents, shares, taxable });
export const samples = [
  {
    category: "DINER",
    kind: "diner",
    number: "01",
    total: 7800,
    bill: {
      ...base,
      title: "Dinner for two",
      people: [person("alex", "Alex"), person("blair", "Blair")],
      payerId: "blair",
      items: [
        line("sandwich", "Grilled cheese", 1000, { alex: 1 }),
        line("steak", "Steak frites", 4000, { blair: 1 }),
        line("fries", "Fries for the table", 1000, { alex: 1, blair: 1 }),
      ],
      taxMode: "percent",
      taxRate: 10,
      tipMode: "percent",
      tipRate: 20,
      receiptCents: 7800,
    },
  },
  {
    category: "PIZZERIA",
    kind: "pizza",
    number: "02",
    total: 4860,
    bill: {
      ...base,
      title: "Pizza night",
      people: [person("sam", "Sam"), person("jo", "Jo"), person("lee", "Lee")],
      payerId: "sam",
      items: [
        line("pizza", "One large margherita", 3200, { sam: 2, jo: 1, lee: 1 }),
        line("soda", "Two sodas", 400, { jo: 1, lee: 1 }),
      ],
      taxCents: 360,
      tipCents: 900,
      receiptCents: 4860,
    },
  },
  {
    category: "MARKET",
    kind: "market",
    number: "03",
    total: 2667,
    bill: {
      ...base,
      title: "Grocery run",
      people: [person("mira", "Mira"), person("kit", "Kit"), person("cal", "Cal")],
      payerId: "kit",
      items: [
        line("peaches", "Box of peaches", 1000, { mira: 1, kit: 1, cal: 1 }, false),
        line("coffee", "Coffee beans", 1200, { kit: 1, cal: 1 }, false),
        line("soap", "Dish soap", 425, { mira: 1, kit: 1, cal: 1 }),
      ],
      taxCents: 42,
      receiptCents: 2667,
    },
  },
];
export function blankBill() {
  return { ...base, title: "", people: [], items: [], payerId: "" };
}
export const money = (cents) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
