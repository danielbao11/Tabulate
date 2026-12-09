// The editor keeps text fields editable while emitting a bill expressed in integer cents.
const LIMIT = { people: 50, items: 200, weight: 999, money: 9999999, receipt: 9999999999 };
const cash = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dollars = cents => cash.format(cents / 100);
const formatField = cents => (cents / 100).toFixed(2);
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const uid = () => crypto.randomUUID();
const checked = condition => condition ? " checked" : "";
const selected = condition => condition ? " selected" : "";

function decimalUnits(value, maximum) {
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(amount) && amount <= maximum ? amount : null;
}

function totals(bill) {
  const subtotal = bill.items.reduce((sum, item) => sum + item.cents, 0);
  const taxable = bill.items.reduce((sum, item) => sum + (item.taxable ? item.cents : 0), 0);
  const percent = (amount, rate) => Math.floor((amount * Math.round((rate || 0) * 100) + 5000) / 10000);
  const tax = bill.taxMode === "percent" ? percent(taxable, bill.taxRate) : bill.taxCents;
  const tipBase = subtotal + (bill.tipBase === "afterTax" ? tax : 0);
  const tip = bill.tipMode === "percent" ? percent(tipBase, bill.tipRate) : bill.tipCents;
  return { subtotal, tax, tip, total: subtotal + tax + tip };
}

export function renderEditor(root, source, { onChange, onDone }) {
  const bill = structuredClone(source);
  bill.taxMode ??= "fixed";
  bill.taxRate ??= 0;
  const host = document.createElement("div");
  host.className = "te";
  root.replaceChildren(host);
  const openPortions = new Set();
  const raw = new Map();
  const errors = new Map();
  let newPerson = "";
  let pendingRemoval = null;
  const peopleById = id => bill.people.find(person => person.id === id);
  const itemsById = id => bill.items.find(item => item.id === id);
  let preview = [];
  let previewMessage = "";
  let timer, request;
  const emit = () => {
    pendingRemoval = null;
    host.querySelector(".te-removal")?.remove();
    onChange(structuredClone(bill));
    schedulePreview();
  };

  function schedulePreview() {
    clearTimeout(timer);
    request?.abort();
    preview = [];
    previewMessage = "";
    const assigned = bill.items.length && bill.items.every(item =>
      bill.people.some(person => item.shares[person.id] > 0));
    if (!assigned || errors.size || !bill.people.length) return;
    previewMessage = "Calculating shares…";
    const controller = new AbortController();
    request = controller;
    timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/calculate", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bill), signal: controller.signal
        });
        if (!response.ok) throw new Error("Preview unavailable");
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (result.unassignedCents) {
          previewMessage = result.issues.join(" ") || "Part of this receipt still needs an assignment.";
        } else {
          preview = result.people;
          previewMessage = "";
        }
      } catch {
        if (controller.signal.aborted) return;
        previewMessage = "Couldn’t load individual shares. Open Review split to retry.";
      }
      if (host.isConnected) redrawTally();
    }, 180);
  }

  function moneyField(key, label, cents, extra = "") {
    const isRate = key === "tipRate" || key === "taxRate";
    const value = raw.get(key) ?? (isRate ? cents : cents == null ? "" : formatField(cents));
    return `<label class="te-label">${label}
      <span class="te-money"><span aria-hidden="true">${isRate ? "%" : "$"}</span>
      <input data-key="${escapeHTML(key)}" data-numeric inputmode="decimal" type="text" autocomplete="off"
        value="${escapeHTML(value)}" placeholder="${isRate ? "0" : "0.00"}" ${extra}
        aria-invalid="${errors.has(key)}" aria-describedby="te-msg-${escapeHTML(key)}"></span>
      <small class="te-error" id="te-msg-${escapeHTML(key)}">${escapeHTML(errors.get(key) || "")}</small></label>`;
  }
  function personField(person, index) {
    const id = escapeHTML(person.id);
    return `<div class="te-person"><input data-key="person-${id}" aria-label="Name of person ${index + 1}"
      maxlength="80" required value="${escapeHTML(person.name)}" placeholder="Person ${index + 1}">
      <button class="te-cross" type="button" data-act="remove-person" data-id="${id}"
        aria-label="Remove ${escapeHTML(person.name) || "person"}">×</button></div>`;
  }
  function removalPrompt() {
    if (!pendingRemoval) return "";
    const person = peopleById(pendingRemoval);
    const id = escapeHTML(person.id);
    const name = escapeHTML(person.name || "this person");
    const remaining = bill.people.filter(other => other.id !== person.id);
    const alone = [];
    const shared = [];
    bill.items.forEach((item, i) => {
      if (!item.shares[person.id]) return;
      const affected = remaining.some(other => item.shares[other.id]) ? shared : alone;
      affected.push(escapeHTML(item.name || `Item ${i + 1}`));
    });
    return `<div class="te-removal" role="group" aria-labelledby="te-remove-title">
      <strong id="te-remove-title">Remove ${name} from this receipt?</strong>
      ${alone.length ? `<p>These items will need a new assignment: ${alone.join(", ")}.</p>` : ""}
      ${shared.length ? `<p>The remaining people will share: ${shared.join(", ")}.</p>` : ""}
      ${bill.payerId === person.id && remaining.length
        ? `<label class="te-label">Who paid instead?<select id="te-next-payer">
            <option value="">Choose a person</option>
            ${remaining.map(other => `<option value="${escapeHTML(other.id)}">${escapeHTML(other.name || "Unnamed")}</option>`).join("")}</select></label>`
        : bill.payerId === person.id ? "<p>The receipt will have no payer until someone is added.</p>" : ""}
      <div><button type="button" class="te-secondary" data-act="keep-person" data-id="${id}">Keep ${name}</button>
      <button type="button" class="te-secondary" data-act="confirm-remove" data-id="${id}">Remove ${name}</button></div>
    </div>`;
  }
  function itemRow(item, index) {
    const id = escapeHTML(item.id);
    const included = bill.people.filter(person => item.shares[person.id] > 0);
    const itemLabel = escapeHTML(item.name || `item ${index+1}`);
    return `<article class="te-item" id="te-row-${id}">
      <div class="te-item-head">
        <label class="te-label te-item-name">Item name
          <input data-key="item-${id}" maxlength="80" required value="${escapeHTML(item.name)}" placeholder="e.g. Shared fries"></label>
        ${moneyField("price-" + item.id, "Line total", item.cents)}
        <button class="te-cross te-item-remove" type="button" data-act="remove-item" data-id="${id}" aria-label="Remove ${itemLabel}">×</button>
      </div>
      <fieldset class="te-assign"><legend>Shared by</legend>
      <div class="te-chips">${bill.people.map(person => {
        const key = escapeHTML(person.id);
        return `<label class="te-chip"><input type="checkbox" data-key="share-${id}-${key}" data-share="${id}" data-person="${key}"
          ${checked(item.shares[person.id] > 0)} aria-label="${escapeHTML(person.name || "Unnamed person")} shares ${itemLabel}">
          <span><i aria-hidden="true">${item.shares[person.id] > 0 ? "✓" : "+"}</i><b data-person-label="${key}">${escapeHTML(person.name || "Unnamed")}</b></span></label>`;
      }).join("") || '<span class="te-note">Add someone above to assign this item.</span>'}
      ${bill.people.length > 1 ? `<button class="te-link" data-act="everyone" data-id="${id}" type="button" title="Assign one equal share to each person">Everyone equally</button>` : ""}
      </div></fieldset>
      <div class="te-item-foot"><label class="te-check"><input type="checkbox" data-key="taxable-${id}" ${checked(item.taxable)}>Taxable</label>
      ${included.length > 1 ? `<button class="te-link" type="button" data-act="portions" data-id="${id}" aria-expanded="${openPortions.has(item.id)}" aria-controls="te-portions-${id}">${openPortions.has(item.id) ? "Hide portions" : "Adjust portions"}</button>` : ""}</div>
      ${included.length > 1 && openPortions.has(item.id) ? `<div class="te-portions" id="te-portions-${id}"><p>Give each person a number of shares. Two shares count twice as much as one.</p>
        <div>${included.map(person => {
          const key = "weight-" + item.id + "-" + person.id;
          return `<label class="te-label"><span data-person-label="${escapeHTML(person.id)}">${escapeHTML(person.name || "Unnamed")}</span>
          <input data-key="${escapeHTML(key)}" data-weight="${id}" data-person="${escapeHTML(person.id)}"
          value="${escapeHTML(raw.get(key) ?? item.shares[person.id])}" type="number" min="1" max="999" step="1" required
          aria-label="Shares for ${escapeHTML(person.name || "Unnamed person")} on ${itemLabel}" aria-invalid="${errors.has(key)}"
          aria-describedby="te-msg-${escapeHTML(key)}">
          <small class="te-error" id="te-msg-${escapeHTML(key)}">${escapeHTML(errors.get(key) || "")}</small></label>`;
        }).join("")}</div></div>` : ""}
    </article>`;
  }
  function modeField(label, prop, value) {
    return `<label class="te-label">${label}<select data-key="${prop}">
      <option value="fixed"${selected(value !== "percent")}>Dollar amount</option>
      <option value="percent"${selected(value === "percent")}>Percentage</option></select></label>`;
  }
  function tally() {
    const { subtotal, tax, tip, total } = totals(bill);
    const missing = bill.items.filter(item => !bill.people.some(person => item.shares[person.id] > 0));
    const mismatch = bill.receiptCents != null ? total - bill.receiptCents : 0;
    const list = [["Items", subtotal], ["Tax", tax], ["Tip", tip]]
      .map(([label, amount]) => `<div><dt>${label}</dt><dd>${dollars(amount)}</dd></div>`).join("");
    return `<h2>Receipt check</h2><dl class="te-tally">${list}<div class="te-total"><dt>Total</dt><dd>${dollars(total)}</dd></div></dl>
      <div class="te-state"><strong>${bill.items.length - missing.length} of ${bill.items.length} items assigned</strong>
      ${missing.length ? `<button class="te-link" type="button" data-act="jump" data-id="${escapeHTML(missing[0].id)}">Assign ${escapeHTML(missing[0].name || "first unassigned item")} →</button>` : ""}
      ${bill.receiptCents == null || errors.size ? "" : `<span class="${mismatch ? "te-warning" : "te-match"}">${mismatch ? `${dollars(Math.abs(mismatch))} ${mismatch > 0 ? "over" : "under"} the printed total` : "✓ Matches the printed total"}</span>`}
      ${errors.size ? '<span class="te-warning">Figures use the last valid entries. Correct the highlighted fields.</span>' : ""}</div>
      ${preview.length || previewMessage ? `<div class="te-live"><h3>Current shares</h3>${preview.length ?
        `<dl>${preview.map(person => `<div><dt>${escapeHTML(person.name || "Unnamed")}</dt><dd>${dollars(person.totalCents)}</dd></div>`).join("")}</dl>` :
        `<small>${escapeHTML(previewMessage)}</small>`}</div>` : ""}`;
  }
  function draw(focusKey) {
    host.innerHTML = `<div class="te-mast"><h1>Edit receipt</h1></div><form class="te-form" novalidate>
      <div class="te-main">
        <section class="te-section"><h2>At the table</h2>
          <label class="te-label">Receipt name<input data-key="title" required maxlength="100" value="${escapeHTML(bill.title)}" placeholder="e.g. Dinner at the counter"></label>
          <span class="te-label te-people-title">People</span><div class="te-people">${bill.people.map(personField).join("")}</div>${removalPrompt()}
          <div class="te-add-person"><label class="te-sr" for="te-person-input">New person's name</label>
          <input id="te-person-input" data-key="newPerson" maxlength="80" placeholder="Add a name" value="${escapeHTML(newPerson)}" autocomplete="off">
          <button class="te-secondary" data-act="add-person" type="button">Add person</button></div>
          ${bill.people.length ? `<label class="te-label te-payer">Who paid?<select data-key="payerId"><option value="" disabled${selected(!bill.payerId)}>Choose a person</option>${bill.people.map(person => `<option value="${escapeHTML(person.id)}" data-person-label="${escapeHTML(person.id)}"${selected(person.id === bill.payerId)}>${escapeHTML(person.name || "Unnamed")}</option>`).join("")}</select></label>` : ""}
        </section>
        <section class="te-section"><div class="te-section-head"><h2>Receipt items</h2><span class="te-count">${bill.items.length} ${bill.items.length === 1 ? "line" : "lines"}</span></div>
        ${bill.items.map(itemRow).join("") || '<p class="te-empty">Add the first line from your receipt.</p>'}
        <button type="button" class="te-secondary te-add-item" data-act="add-item" ${bill.items.length >= LIMIT.items ? "disabled" : ""}>${bill.items.length >= LIMIT.items ? "200-item limit reached" : "+ Add item"}</button></section>
        <section class="te-section"><h2>Tax &amp; tip</h2>
          <div class="te-pair">${modeField("Tax type", "taxMode", bill.taxMode)}${bill.taxMode === "percent" ? moneyField("taxRate", "Tax on taxable items", bill.taxRate) : moneyField("taxCents", "Tax on receipt", bill.taxCents)}</div>
          <div class="te-pair">${modeField("Tip type", "tipMode", bill.tipMode)}${bill.tipMode === "percent" ? moneyField("tipRate", "Tip rate", bill.tipRate) : moneyField("tipCents", "Tip amount", bill.tipCents)}</div>
          <label class="te-label te-payer">Tip base<select data-key="tipBase"><option value="subtotal"${selected(bill.tipBase !== "afterTax")}>Before tax</option><option value="afterTax"${selected(bill.tipBase === "afterTax")}>After tax</option></select></label>
          <div class="te-printed">${moneyField("receiptCents", "Printed total (optional)", bill.receiptCents)}<p>Enter the final amount, including tip, to check it against your entries.</p></div>
        </section>
      </div><aside class="te-aside"><div class="te-sticky"><div class="te-totals">${tally()}</div>
        <button class="te-primary" type="submit">Review split <span aria-hidden="true">→</span></button>
      </div></aside>
      <div class="te-mobile-bar"><span>Total <strong>${dollars(totals(bill).total)}</strong></span>
        <button class="te-primary" type="submit">Review split <span aria-hidden="true">→</span></button></div></form>`;
    if (focusKey) findKey(focusKey)?.focus({ preventScroll: true });
  }
  const findKey = key => host.querySelector(`[data-key="${CSS.escape(key)}"]`);
  const redrawTally = () => {
    host.querySelector(".te-totals").innerHTML = tally();
    host.querySelector(".te-mobile-bar strong").textContent = dollars(totals(bill).total);
  };

  function invalid(input, message) {
    const key = input.dataset.key;
    if (message) errors.set(key, message);
    else errors.delete(key);
    input.setCustomValidity(message);
    input.setAttribute("aria-invalid", String(Boolean(message)));
    const error = host.querySelector("#" + CSS.escape("te-msg-" + key));
    if (error) error.textContent = message;
  }
  function updateNumeric(input) {
    const key = input.dataset.key;
    const isRate = key === "tipRate" || key === "taxRate";
    raw.set(key, input.value);
    if (!input.value.trim() && key === "receiptCents") {
      bill.receiptCents = null;
      invalid(input, "");
      return;
    }
    const maximum = isRate ? 10000 : key === "receiptCents" ? LIMIT.receipt : LIMIT.money;
    const units = decimalUnits(input.value, maximum);
    const message = isRate ? "Enter 0–100 with up to two decimals." : `Enter $0–${dollars(maximum)} with up to two decimals.`;
    invalid(input, units == null ? message : "");
    if (units == null) return;
    if (key.startsWith("price-")) itemsById(key.slice(6)).cents = units;
    else bill[key] = isRate ? units / 100 : units;
  }
  function emitAndDraw(key) { emit(); draw(key); }
  function refreshNames(changedId, isPerson) {
    const selector = isPerson ? `[data-person="${CSS.escape(changedId)}"]` :
      `[data-share="${CSS.escape(changedId)}"], [data-weight="${CSS.escape(changedId)}"]`;
    for (const field of host.querySelectorAll(selector)) {
      const item = itemsById(field.dataset.share || field.dataset.weight);
      const itemName = item.name || `item ${bill.items.indexOf(item) + 1}`;
      const name = peopleById(field.dataset.person).name || "Unnamed person";
      field.setAttribute("aria-label", field.dataset.weight ? `Shares for ${name} on ${itemName}` : `${name} shares ${itemName}`);
    }
    const person = isPerson && peopleById(changedId);
    const noun = isPerson ? "person" : "item";
    const label = isPerson ? person.name || "person" : itemsById(changedId).name || `item ${bill.items.findIndex(i => i.id === changedId) + 1}`;
    host.querySelector(`[data-act="remove-${noun}"][data-id="${CSS.escape(changedId)}"]`).setAttribute("aria-label", "Remove " + label);
  }
  function clearNumeric(key) { raw.delete(key); errors.delete(key); }
  function clearWeights(itemId) {
    for (const key of [...raw.keys()]) if (key.startsWith("weight-" + itemId + "-")) clearNumeric(key);
  }
  function addPerson() {
    const name = newPerson.trim();
    const input = findKey("newPerson");
    if (!name || bill.people.length >= LIMIT.people) {
      input.setCustomValidity(!name ? "Enter a name first." : "A receipt can have up to 50 people.");
      input.reportValidity();
      input.focus();
      return;
    }
    const id = uid();
    bill.people.push({ id, name });
    if (bill.people.length === 1) bill.payerId = id;
    newPerson = "";
    emitAndDraw("newPerson");
  }

  host.addEventListener("input", event => {
    const input = event.target;
    const key = input.dataset.key;
    if (!key || input.matches("select, [type=checkbox]")) return;
    if (key === "newPerson") { newPerson = input.value; input.setCustomValidity(""); return; }
    if (input.hasAttribute("data-numeric")) updateNumeric(input);
    else if (input.dataset.weight) {
      const weight = Number(input.value);
      raw.set(key, input.value);
      const valid = Number.isInteger(weight) && weight > 0 && weight <= LIMIT.weight;
      invalid(input, valid ? "" : "Enter a whole number from 1 to 999.");
      if (valid) itemsById(input.dataset.weight).shares[input.dataset.person] = weight;
    } else if (key === "title") bill.title = input.value;
    else if (key.startsWith("person-")) {
      const id = key.slice(7);
      peopleById(id).name = input.value;
      for (const label of host.querySelectorAll(`[data-person-label="${CSS.escape(id)}"]`)) label.textContent = input.value || "Unnamed";
      refreshNames(id, true);
    } else if (key.startsWith("item-")) {
      const id = key.slice(5);
      itemsById(id).name = input.value;
      refreshNames(id, false);
    }
    emit();
    redrawTally();
  });
  host.addEventListener("change", event => {
    const input = event.target;
    if (input.id === "te-next-payer") { input.setCustomValidity(""); return; }
    const key = input.dataset.key;
    if (!key) return;
    if (input.dataset.share) {
      const item = itemsById(input.dataset.share);
      if (input.checked) item.shares[input.dataset.person] = 1;
      else delete item.shares[input.dataset.person];
      clearNumeric("weight-" + item.id + "-" + input.dataset.person);
      if (Object.keys(item.shares).length < 2) clearWeights(item.id);
    } else if (key.startsWith("taxable-")) itemsById(key.slice(8)).taxable = input.checked;
    else if (input.tagName === "SELECT") {
      bill[key] = input.value;
      if (key === "taxMode") clearNumeric(input.value === "percent" ? "taxCents" : "taxRate");
      if (key === "tipMode") clearNumeric(input.value === "percent" ? "tipCents" : "tipRate");
    } else return;
    emitAndDraw(key);
  });
  host.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing) return;
    if (event.target.dataset.key === "newPerson") { event.preventDefault(); addPerson(); }
    else if (event.target.matches("input:not([type=checkbox])")) event.preventDefault();
  });
  host.addEventListener("click", event => {
    const button = event.target.closest("[data-act]");
    if (!button) return;
    const { act, id } = button.dataset;
    if (act === "add-person") { addPerson(); return; }
    if (act === "jump") {
      const row = host.querySelector("#" + CSS.escape("te-row-" + id));
      row.scrollIntoView({ block: "center" });
      (row.querySelector("[data-share]") || row.querySelector("input")).focus({ preventScroll: true });
      return;
    }
    if (act === "add-item") {
      if (bill.items.length >= LIMIT.items) return;
      const item = { id: uid(), name: "", cents: 0, shares: {}, taxable: true };
      bill.items.push(item);
      emitAndDraw("item-" + item.id);
      findKey("item-" + item.id).scrollIntoView({ block: "nearest" });
      return;
    }
    if (act === "keep-person") {
      pendingRemoval = null;
      draw("person-" + id);
      return;
    }
    if (act === "remove-person" && (id === bill.payerId || bill.items.some(item => item.shares[id]))) {
      pendingRemoval = id;
      draw();
      host.querySelector('[data-act="keep-person"]').focus();
      return;
    }
    if (act === "remove-person" || (act === "confirm-remove" && pendingRemoval === id)) {
      const replacement = host.querySelector("#te-next-payer");
      if (bill.payerId === id && bill.people.length > 1 && !replacement?.value) {
        replacement?.setCustomValidity("Choose the person who paid before removing the current payer.");
        replacement?.reportValidity();
        replacement?.focus();
        return;
      }
      if (bill.payerId === id) bill.payerId = replacement?.value || "";
      bill.people = bill.people.filter(person => person.id !== id);
      for (const item of bill.items) {
        delete item.shares[id];
        clearNumeric("weight-" + item.id + "-" + id);
        if (Object.keys(item.shares).length < 2) clearWeights(item.id);
      }
      emitAndDraw("newPerson");
      return;
    }
    if (act === "remove-item") {
      bill.items = bill.items.filter(item => item.id !== id);
      clearNumeric("price-" + id);
      clearWeights(id);
      emitAndDraw();
      host.querySelector('[data-act="add-item"]').focus({ preventScroll: true });
      return;
    }
    if (act === "everyone") {
      itemsById(id).shares = Object.fromEntries(bill.people.map(person => [person.id, 1]));
      clearWeights(id);
      emitAndDraw();
    } else if (act === "portions") {
      if (openPortions.has(id)) {
        const invalidKey = [...errors.keys()].find(key => key.startsWith("weight-" + id + "-"));
        if (invalidKey) { findKey(invalidKey)?.reportValidity(); return; }
        openPortions.delete(id);
      } else openPortions.add(id);
      draw();
    }
    host.querySelector(`[data-act="${act}"][data-id="${CSS.escape(id || "")}"]`)?.focus({ preventScroll: true });
  });
  host.addEventListener("submit", event => {
    event.preventDefault();
    if (pendingRemoval) { host.querySelector('[data-act="keep-person"]').focus(); return; }
    for (const [key, message] of errors) {
      const input = findKey(key);
      if (input) { input.setCustomValidity(message); input.reportValidity(); input.focus(); return; }
    }
    const form = event.target;
    // Validation from an earlier Add person attempt applies to that action only.
    findKey("newPerson").setCustomValidity("");
    for (const field of form.querySelectorAll("input[required]:not([type=number])")) {
      field.setCustomValidity(field.value.trim() ? "" : "Enter a name before reviewing.");
    }
    if (!form.reportValidity()) return;
    onDone();
  });
  schedulePreview();
  draw();
  return () => { clearTimeout(timer); request?.abort(); };
}
