const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const money = cents => usd.format(cents / 100);
const escapeText = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

const colors = ["#af482e", "#395b53", "#977c38", "#70576c", "#53748b", "#825d47"];
const colorFor = index => colors[index % colors.length];
const difference = cents => cents === 0 ? "Same share" :
  `${money(Math.abs(cents))} ${cents < 0 ? "less" : "more"}`;

function tipBasis(bill) {
  return bill.tipBase === "afterTax" ? "after tax" : "before tax";
}

function chargeRule(bill, result) {
  const tax = bill.taxMode === "percent" ? `${bill.taxRate}% tax` : `${money(result.taxCents)} in tax`;
  const tip = bill.tipMode === "percent" ? `a ${bill.tipRate}% tip` : `a fixed tip of ${money(result.tipCents)}`;
  return `We split ${tax} by each person’s taxable purchases and ${tip} by their spending ${tipBasis(bill)}.`;
}

function settlementText(bill, result) {
  const names = new Map(bill.people.map(person => [person.id, person.name]));
  const lines = [bill.title || "Untitled bill", "Itemized split", "", `Receipt total: ${money(result.totalCents)}`];
  for (const person of result.people) {
    lines.push(`${person.name}: ${money(person.totalCents)} (items ${money(person.subtotalCents)}, tax ${money(person.taxCents)}, tip ${money(person.tipCents)})`);
  }
  lines.push("", `Paid by ${names.get(bill.payerId) || "—"}`);
  for (const transfer of result.transfers) {
    lines.push(`${names.get(transfer.from)} pays ${names.get(transfer.to)} ${money(transfer.cents)}`);
  }
  if (!result.transfers.length) lines.push("No reimbursements due.");
  lines.push("", chargeRule(bill, result));
  return lines.join("\n");
}

function sharesDescription(item, id) {
  const weights = Object.values(item?.shares || {});
  const weight = item?.shares?.[id];
  if (!weight || !weights.length) return "";
  const all = weights.reduce((sum, part) => sum + part, 0);
  return weight === all ? "Whole item" : `${weight} of ${all} shares`;
}

function chargeLine(label, cents, roundedUp = false) {
  return `<div class="st-charge"><span>${escapeText(label)}${roundedUp ? '<small>Includes 1¢ from rounding</small>' : ""}</span><span>${money(cents)}</span></div>`;
}

function personDetail(person, index, items) {
  const lines = person.items.map(part => {
    const original = items.get(part.id);
    return `<div class="st-item-share"><div>${escapeText(part.name)}
      <small>${escapeText(sharesDescription(original, person.id))}${part.roundedUp ? " · Includes 1¢ from rounding" : ""}</small>
      </div><span>${money(part.cents)}</span></div>`;
  }).join("");
  return `<details class="st-person" data-person="${index}">
    <summary>
      <i class="st-swatch" style="--share-color:${colorFor(index)}" aria-hidden="true"></i>
      <span class="st-person-name">${escapeText(person.name)}</span>
      <span class="st-person-total">${money(person.totalCents)}</span>
      <span class="st-expand" aria-hidden="true"></span>
    </summary>
    <div class="st-lines">
      ${lines || '<p class="st-note">No items assigned.</p>'}
      <div class="st-charges">
        ${chargeLine("Items subtotal", person.subtotalCents)}
        ${chargeLine("Tax", person.taxCents, person.taxRoundedUp)}
        ${chargeLine("Tip", person.tipCents, person.tipRoundedUp)}
        <div class="st-charge st-their-total"><strong>Itemized share</strong><strong>${money(person.totalCents)}</strong></div>
      </div>
    </div>
  </details>`;
}

function comparison(result) {
  const span = Math.max(1, ...result.people.map(person => Math.abs(person.deltaCents)));
  return `<table class="st-compare"><caption class="st-visually-hidden">Itemized and equal shares by person, with the difference from equal</caption>
    <thead><tr><th>Person</th><th>Itemized</th><th>Equal</th><th>Difference</th></tr></thead>
    <tbody>${result.people.map(person => `<tr>
      <th scope="row">${escapeText(person.name)}</th>
      <td>${money(person.totalCents)}</td><td>${money(person.equalCents)}</td>
      <td><span>${difference(person.deltaCents)}</span><span class="st-delta-track" aria-hidden="true">
        <i class="${person.deltaCents < 0 ? "st-delta-less" : "st-delta-more"}" style="width:${Math.abs(person.deltaCents) / span * 50}%"></i>
      </span></td>
    </tr>`).join("")}</tbody>
  </table>`;
}

function payments(bill, result) {
  const names = new Map(bill.people.map(person => [person.id, person.name]));
  const payerName = names.get(bill.payerId);
  return `<section class="st-payments" aria-labelledby="st-pay-title">
    <h2 id="st-pay-title">Who pays whom</h2>
    <p>${escapeText(payerName)} covered the bill.</p>
    ${result.transfers.length ? `<ul>${result.transfers.map(transfer =>
      `<li><span>${escapeText(names.get(transfer.from))} <span class="st-pay-verb">pays</span> ${escapeText(names.get(transfer.to))}</span><strong>${money(transfer.cents)}</strong></li>`
    ).join("")}</ul>` : '<p>No reimbursements due.</p>'}
  </section>`;
}

function receipt(bill, result) {
  const items = bill.items.map((item, i) => `<li data-receipt-line="${i}">
    <span class="st-receipt-item">${escapeText(item.name || "Unnamed item")}</span><span>${money(item.cents)}</span>
  </li>`).join("");
  const expected = Number.isInteger(bill.receiptCents);
  return `<aside class="st-receipt" aria-label="Receipt check">
    <div class="st-receipt-head"><span>Receipt check</span><span>USD</span></div>
    <h2>${escapeText(bill.title || "Untitled bill")}</h2>
    <ul class="st-receipt-items">${items}</ul>
    <div class="st-receipt-totals">${chargeLine("Subtotal", result.subtotalCents)}${chargeLine("Tax", result.taxCents)}${chargeLine("Tip", result.tipCents)}</div>
    <div class="st-total"><span>Total</span><strong>${money(result.totalCents)}</strong></div>
    ${expected ? chargeLine("Printed total", bill.receiptCents) : ""}
    <div class="st-receipt-status ${result.balanced ? "st-good" : ""}">
      <strong>${result.balanced ? '<span aria-hidden="true">✓</span> Balanced' : 'Needs review'}</strong>
      <span>${result.balanced ? 'All shares add up to the receipt total.' :
        result.unassignedCents ? `${money(result.unassignedCents)} left to allocate.` : 'See the receipt issues before settling.'}</span>
    </div>
  </aside>`;
}

export function renderSettlement(root, bill, result, { onEdit, onSave, onHome }) {
  const original = new Map(bill.items.map(item => [item.id, item]));
  const count = result.people.length;
  const balanced = result.balanced;
  root.innerHTML = `<article class="st-wrap">
    <button type="button" class="st-back" data-st="home"><span aria-hidden="true">←</span> Overview</button>
    <header class="st-heading">
      <div><div class="st-kicker">Settlement</div><h1>${escapeText(bill.title || "Untitled bill")}</h1></div>
      <div class="st-heading-actions"><button type="button" class="st-secondary" data-st="edit">Edit receipt</button>
        <button type="button" class="st-primary" data-st="save">${balanced ? "Save receipt" : "Save draft"}</button></div>
    </header>
    <div class="st-save-msg st-note" role="status"></div>
    ${balanced ? "" : `<section class="st-issues"><h2>Finish the receipt</h2>
      <ul>${result.issues.map(issue => `<li>${escapeText(issue)}</li>`).join("")}</ul>
      <button type="button" class="st-link" data-st="edit">Return to editor <span aria-hidden="true">→</span></button>
    </section>`}
    <div class="st-layout">
      <div class="st-main">
        <section aria-labelledby="st-shares-title">
          <div class="st-section-head"><h2 id="st-shares-title">${balanced ? "Everyone’s share" : "Estimated shares"}</h2>
            <span class="st-count">${count} ${count === 1 ? "person" : "people"}</span></div>
          ${balanced ? `<div class="st-switch" role="group" aria-label="View shares">
            <button type="button" data-view="items" aria-pressed="true">By person</button>
            <button type="button" data-view="compare" aria-pressed="false">Compare splits</button>
          </div>` : ""}
          <div class="st-list" data-panel="items">${result.people.map((person, i) => personDetail(person, i, original)).join("")}</div>
          ${balanced ? `<div class="st-comparison" data-panel="compare" hidden>${comparison(result)}</div>` : ""}
          <p class="st-rule">${escapeText(chargeRule(bill, result))}</p>
        </section>
        ${balanced ? payments(bill, result) : ""}
        ${balanced ? `<div class="st-tools">
          <button type="button" class="st-secondary" data-st="copy">Copy summary</button>
          <button type="button" class="st-secondary" data-st="print">Print settlement</button>
          <span class="st-copy-msg st-note" role="status"></span>
          <div class="st-fallback" hidden><label>Copy this settlement<textarea rows="8" readonly></textarea></label></div>
        </div>` : ""}
      </div>
      ${receipt(bill, result)}
    </div>
  </article>`;
  const find = selector => root.querySelector(selector);
  const all = selector => [...root.querySelectorAll(selector)];
  find('[data-st="home"]').onclick = () => onHome();
  all('[data-st="edit"]').forEach(button => { button.onclick = () => onEdit(); });
  const save = find('[data-st="save"]');
  save.onclick = async () => {
    const message = find(".st-save-msg");
    const label = save.textContent;
    save.disabled = true;
    save.textContent = "Saving…";
    try {
      await onSave();
      save.textContent = "Saved";
      message.textContent = "Saved to your receipt book.";
    } catch (error) {
      message.textContent = error?.message || "Couldn’t save. Try again.";
      save.textContent = label;
      save.disabled = false;
    }
  };

  const detailNodes = all(".st-person");
  function highlightItems(person) {
    const ids = new Set(person?.items.map(item => item.id));
    all("[data-receipt-line]").forEach((line, i) => {
      line.classList.toggle("st-highlight", ids.has(bill.items[i].id));
    });
  }
  detailNodes.forEach((details, i) => {
    details.addEventListener("toggle", () => {
      if (details.open) {
        detailNodes.forEach(other => { if (other !== details) other.open = false; });
        highlightItems(result.people[i]);
      } else if (!detailNodes.some(other => other.open)) highlightItems(null);
    });
  });
  all("[data-view]").forEach(button => {
    button.onclick = () => {
      const view = button.dataset.view;
      all("[data-view]").forEach(tab => tab.setAttribute("aria-pressed", String(tab === button)));
      all("[data-panel]").forEach(panel => { panel.hidden = panel.dataset.panel !== view; });
      const open = detailNodes.find(details => details.open);
      highlightItems(view === "items" && open ? result.people[Number(open.dataset.person)] : null);
    };
  });
  if (!balanced) return;
  find('[data-st="copy"]').onclick = async () => {
    const text = settlementText(bill, result);
    const message = find(".st-copy-msg");
    const fallback = find(".st-fallback");
    try {
      await navigator.clipboard.writeText(text);
      fallback.hidden = true;
      message.textContent = "Summary copied.";
    } catch {
      fallback.hidden = false;
      const area = fallback.querySelector("textarea");
      area.value = text;
      area.focus();
      area.select();
      message.textContent = "Select and copy the summary below.";
    }
  };
  find('[data-st="print"]').onclick = () => window.print();
}
