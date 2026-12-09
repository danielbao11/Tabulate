import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { renderEditor } from "/editor.js";
import { renderSettlement } from "/settlement.js";
import { samples, blankBill, money } from "./receipts.js";
import { Icon } from "./icons.jsx";

const DRAFT = "tabulate.working.v1";
function readDraft() {
  try {
    const entry = JSON.parse(localStorage.getItem(DRAFT));
    if (entry?.bill && Array.isArray(entry.bill.people) && Array.isArray(entry.bill.items)) return entry;
  } catch {}
  return null;
}
async function api(path, method = "GET", data, signal) {
  let res;
  try {
    res = await fetch("/api/" + path, {
      method,
      signal,
      headers: data ? { "Content-Type": "application/json" } : {},
      body: data ? JSON.stringify(data) : undefined,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Could not reach Tabulate. Check your connection and try again.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const error = new Error(
      typeof json?.error === "string"
        ? json.error
        : json?.error?.message || json?.message || "The server could not complete this request.",
    );
    error.status = res.status;
    throw error;
  }
  return json;
}
const path = () =>
  ["book", "saved", "edit", "split"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "book";
function SignInLink() {
  const returnTo = encodeURIComponent(location.pathname + location.search + location.hash);
  return (
    <a className="tb-primary" href={"/signin-with-chatgpt?return_to=" + returnTo} target="_top">
      Sign in with ChatGPT
    </a>
  );
}
function Wordmark() {
  return (
    <span className="tb-brand">
      <img alt="" src="/assets/mark.svg" />
      Tabulate<span className="tb-brand-dot">.</span>
    </span>
  );
}
function Home({ start, openSample, resume, draft }) {
  return (
    <div className="tb-home">
      <section className="tb-hero" aria-labelledby="hero-title">
        <div className="tb-hero-copy">
          <span className="tb-eyebrow">
            <span className="tb-line" />
            Itemized bill splitter
          </span>
          <h1 id="hero-title">
            Split the check.
            <br />
            <em>To the cent.</em>
          </h1>
          <p>
            Give everyone their own tab. Assign each item, divide tax and tip, and see exactly who owes
            what.
          </p>
          <div className="tb-actions">
            <button className="tb-primary" onClick={start}>
              <Icon name="plus" />
              Start a receipt
            </button>
            <button className="tb-link" onClick={draft?.dirty ? resume : () => openSample(0)}>
              {draft?.dirty ? "Resume your draft" : "Try a sample"} <Icon name="arrow" />
            </button>
          </div>
        </div>
        <div className="tb-hero-art">
          <img
            src="/assets/supper.webp"
            alt="A grilled cheese sandwich, a fork and knife, and a diner guest check."
            fetchPriority="high"
          />
        </div>
      </section>
      <section className="tb-samples" aria-labelledby="sample-heading">
        <div className="tb-section-head">
          <h2 id="sample-heading">Sample receipts</h2>
          <span className="tb-section-note">Pick one to try a split</span>
        </div>
        <div className="tb-ticket-grid">
          {samples.map((s, i) => (
            <button className={"tb-ticket tb-" + s.kind} key={s.kind} onClick={() => openSample(i)}>
              <div className="tb-ticket-top">
                <span>
                  <Icon name={s.kind} size={20} />
                  {s.category}
                </span>
                <span className="tb-no">Nº {s.number}</span>
              </div>
              <h3>{s.bill.title}</h3>
              <p>
                {s.bill.people.length} people <span>·</span> {s.bill.items.length} items
              </p>
              <div className="tb-ticket-foot">
                <b>{money(s.total)}</b>
                <span className="tb-round">
                  <Icon name="up" size={17} />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
function Saved({ rows, status, retry, start, open, duplicate, remove }) {
  const [search, setSearch] = useState("");
  const filtered = rows.filter((b) =>
    (b.title || "Untitled receipt").toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <section className="tb-saved">
      <span className="tb-eyebrow">
        <span className="tb-line" />
        Receipt book
      </span>
      <div className="tb-section-head">
        <h1>Saved receipts</h1>
        <button className="tb-primary" onClick={start}>
          <Icon name="plus" />
          New receipt
        </button>
      </div>
      {rows.length > 0 && (
        <label className="tb-search">
          <Icon name="search" />
          <input
            type="search"
            aria-label="Search receipts"
            placeholder="Find a receipt by name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      )}
      {status === "loading" ? (
        <p role="status" className="tb-state">
          Opening your receipt book…
        </p>
      ) : status === "sign-in" ? (
        <div className="tb-empty">
          <Icon name="book" size={40} />
          <h2>Your private receipt book</h2>
          <p>Sign in to save receipts and reopen them on another device.</p>
          <SignInLink />
        </div>
      ) : status ? (
        <div className="tb-state" role="alert">
          <p>{status}</p>
          <button className="tb-secondary" onClick={retry}>
            Try again
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="tb-empty">
          <Icon name={search ? "search" : "book"} size={40} />
          <h2>{search ? "No matching receipts" : "Your receipt book is empty"}</h2>
          <p>
            {search ? "Try another name." : "Save a receipt from the editor to pick it up here later."}
          </p>
          <button className="tb-secondary" onClick={search ? () => setSearch("") : start}>
            {search ? "Clear search" : "Start a receipt"} <Icon name="arrow" />
          </button>
        </div>
      ) : (
        <div className="tb-saved-list">
          {filtered.map((b) => (
            <div className="tb-saved-row" key={b.id}>
              <div className="tb-file-icon">
                <Icon name="receipt" size={26} />
              </div>
              <button className="tb-open-bill" onClick={() => open(b)}>
                <strong>{b.title || "Untitled receipt"}</strong>
                <small>
                  {b.people.length} {b.people.length === 1 ? "person" : "people"} · {b.items.length}{" "}
                  {b.items.length === 1 ? "item" : "items"}
                </small>
              </button>
              <div className="tb-row-actions">
                <button
                  className="tb-icon"
                  title={"Duplicate " + b.title}
                  aria-label={"Duplicate " + b.title}
                  onClick={() => duplicate(b)}
                >
                  <Icon name="copy" />
                </button>
                <button
                  className="tb-icon"
                  title={"Delete " + b.title}
                  aria-label={"Delete " + b.title}
                  onClick={() => remove(b)}
                >
                  <Icon name="trash" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
function Confirm({ choice, close }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog className="tb-dialog" ref={ref} onCancel={close} aria-labelledby="dialog-title">
      <h2 id="dialog-title">{choice.title}</h2>
      <p>{choice.text}</p>
      <div className="tb-actions">
        <button className="tb-secondary" onClick={close} autoFocus>
          Cancel
        </button>
        {choice.signIn ? (
          <SignInLink />
        ) : (
          <button
            className="tb-primary"
            onClick={() => {
              close();
              choice.run();
            }}
          >
            {choice.yes}
          </button>
        )}
      </div>
    </dialog>
  );
}
// Each form owns the DOM inside its ref. React owns its lifecycle, navigation,
// persistent draft and API calls. Typing does not replace a focused input.
function FormView({ mount, version }) {
  const el = useRef(null),
    fn = useRef(mount);
  fn.current = mount;
  useLayoutEffect(() => {
    const cleanup = fn.current(el.current);
    return typeof cleanup === "function" ? cleanup : undefined;
  }, [version]);
  return <div ref={el} />;
}
function App() {
  const [route, setRoute] = useState(path);
  const [entry, setEntry] = useState(readDraft);
  const current = useRef(entry),
    rev = useRef(0),
    saves = useRef(new Map());
  const [version, setVersion] = useState(0),
    [saveState, setSaveState] = useState("");
  const [rows, setRows] = useState([]),
    [loadStatus, setLoadStatus] = useState("loading"),
    [listEpoch, reload] = useState(0);
  const [calc, setCalc] = useState(null),
    [calcError, setCalcError] = useState(""),
    [calcEpoch, recalculate] = useState(0);
  const [choice, setChoice] = useState(null),
    [notice, setNotice] = useState("");
  const persist = useCallback((next) => {
    current.current = next;
    setEntry(next);
    try {
      if (next) localStorage.setItem(DRAFT, JSON.stringify(next));
      else localStorage.removeItem(DRAFT);
    } catch {
      setNotice("Browser draft recovery is unavailable. Save your receipt to keep a copy.");
    }
  }, []);
  function go(next) {
    if (location.hash !== "#" + next) location.hash = next;
    else setRoute(next);
  }
  useEffect(() => {
    const change = () => setRoute(path());
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title =
      "Tabulate · " +
      { book: "Receipt book", edit: "Receipt editor", split: "The split", saved: "Saved receipts" }[
        route
      ];
    if (["split", "edit"].includes(route) && !current.current) go("book");
  }, [route]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4800);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (route !== "saved") return;
    const ac = new AbortController();
    setLoadStatus("loading");
    api("bills", "GET", undefined, ac.signal)
      .then((data) => {
        setRows(data);
        setLoadStatus("");
      })
      .catch((e) => {
        if (ac.signal.aborted) return;
        setRows([]);
        setLoadStatus(e.status === 401 ? "sign-in" : e.message);
      });
    return () => ac.abort();
  }, [route, listEpoch]);
  useEffect(() => {
    if (route !== "split" || !current.current) return;
    const ac = new AbortController();
    setCalc(null);
    setCalcError("");
    api("calculate", "POST", current.current.bill, ac.signal)
      .then(setCalc)
      .catch((e) => {
        if (!ac.signal.aborted) setCalcError(e.message);
      });
    return () => ac.abort();
  }, [route, version, calcEpoch]);
  function replace(bill) {
    const apply = () => {
      rev.current++;
      persist({ key: crypto.randomUUID(), bill: structuredClone(bill), dirty: false });
      setVersion((v) => v + 1);
      setSaveState("");
      setCalc(null);
      go("edit");
      window.scrollTo(0, 0);
    };
    if (current.current?.dirty) {
      setChoice({
        title: "Replace your working draft?",
        text: "This will replace the unsaved changes in your current receipt. Cancel to keep that draft.",
        yes: "Replace draft",
        run: apply,
      });
    } else apply();
  }
  function changeBill(bill) {
    const prior = current.current.bill;
    // Retain the latest server revision if this editor was mounted before saving.
    const nextBill = prior.id
      ? {
          ...bill,
          id: prior.id,
          version: prior.version,
          createdAt: prior.createdAt,
          updatedAt: prior.updatedAt,
        }
      : bill;
    rev.current++;
    persist({ ...current.current, bill: nextBill, dirty: true });
    setSaveState("");
    setCalc(null);
  }
  async function saveBill() {
    const invalid = document.querySelector('.te [aria-invalid="true"]');
    if (invalid) {
      invalid.focus();
      setNotice("Correct the highlighted value before saving.");
      throw new Error("A receipt field is invalid.");
    }
    const ticket = current.current;
    if (!ticket) return;
    const when = rev.current;
    const pending = saves.current.get(ticket.key);
    if (pending) {
      if (pending.revision === when) return pending.promise;
      // A later edit must be sent using the id and version from the first save.
      await pending.promise;
      if (current.current?.key !== ticket.key)
        throw new Error("The working receipt changed before saving.");
      return saveBill();
    }
    setSaveState("saving");
    const p = (async () => {
      try {
        const saved = await api(
          ticket.bill.id ? "bills/" + encodeURIComponent(ticket.bill.id) : "bills",
          ticket.bill.id ? "PUT" : "POST",
          ticket.bill,
        );
        if (current.current?.key === ticket.key) {
          const changed = rev.current !== when;
          persist({
            ...current.current,
            bill: changed
              ? {
                  ...current.current.bill,
                  id: saved.id,
                  version: saved.version,
                  createdAt: saved.createdAt,
                  updatedAt: saved.updatedAt,
                }
              : saved,
            dirty: changed,
          });
          setSaveState(changed ? "" : "saved");
          setNotice(
            changed
              ? "Earlier changes saved. Your latest edits are still a draft."
              : "Receipt saved to your book.",
          );
        }
        reload((v) => v + 1);
        return saved;
      } catch (e) {
        if (current.current?.key === ticket.key) {
          if (e.status === 401) {
            setSaveState("");
            setChoice({
              signIn: true,
              title: "Save to your receipt book",
              text: "Sign in, then select Save again to add this receipt to your private book.",
            });
          } else {
            setSaveState("error");
            setNotice(e.message);
          }
        }
        throw e;
      } finally {
        saves.current.delete(ticket.key);
      }
    })();
    saves.current.set(ticket.key, { revision: when, promise: p });
    return p;
  }
  async function openSaved(b) {
    try {
      replace(await api("bills/" + encodeURIComponent(b.id)));
    } catch (e) {
      setNotice(e.message);
    }
  }
  async function duplicate(b) {
    try {
      const clone = structuredClone(b);
      delete clone.id;
      delete clone.createdAt;
      delete clone.updatedAt;
      clone.title = (b.title || "Untitled receipt").slice(0, 68) + " (copy)";
      await api("bills", "POST", clone);
      reload((v) => v + 1);
      setNotice("Added a copy to your book.");
    } catch (e) {
      setNotice(e.message);
    }
  }
  function remove(b) {
    setChoice({
      title: "Delete this receipt?",
      text: "“" + (b.title || "Untitled receipt") + "” will be removed from your saved receipts.",
      yes: "Delete receipt",
      run: async () => {
        try {
          await api("bills/" + encodeURIComponent(b.id), "DELETE");
          if (current.current?.bill.id === b.id) {
            persist(
              current.current.dirty
                ? { ...current.current, bill: { ...current.current.bill, id: undefined } }
                : null,
            );
          }
          reload((v) => v + 1);
          setNotice("Receipt deleted.");
        } catch (e) {
          setNotice(e.message);
        }
      },
    });
  }
  const start = () => replace(blankBill()),
    openSample = (i) => replace(samples[i].bill);
  return (
    <>
      <a
        className="tb-skip"
        href="#tb-main"
        onClick={(e) => {
          e.preventDefault();
          document.querySelector("main")?.focus();
        }}
      >
        Skip to content
      </a>
      <header className="tb-header">
        <div className="tb-nav-inner">
          <a className="tb-logo-link" href="#book" aria-label="Tabulate home">
            <Wordmark />
          </a>
          <nav aria-label="Main navigation">
            <a href="#book" aria-current={route === "book" ? "page" : undefined}>
              Overview
            </a>
            <a href="#saved" aria-current={route === "saved" ? "page" : undefined}>
              <Icon name="book" size={16} />
              Saved receipts
            </a>
          </nav>
          <button className="tb-header-new" onClick={start}>
            <Icon name="plus" size={16} />
            New receipt
          </button>
        </div>
      </header>
      <main id="tb-main" className={"tb-main tb-page-" + route} tabIndex="-1">
        {route === "book" && (
          <Home start={start} openSample={openSample} resume={() => go("edit")} draft={entry} />
        )}
        {route === "saved" && (
          <Saved
            rows={rows}
            status={loadStatus}
            retry={() => reload((v) => v + 1)}
            start={start}
            open={openSaved}
            duplicate={duplicate}
            remove={remove}
          />
        )}
        {route === "edit" && entry && (
          <>
            <div className="tb-editor-bar">
              <a href="#book">
                <Icon name="back" size={15} /> Overview
              </a>
              <div>
                <span role="status" className="tb-save-state">
                  {saveState === "saving"
                    ? "Saving…"
                    : saveState === "error"
                      ? "Save failed"
                      : entry.dirty
                        ? "Unsaved changes"
                        : entry.bill.id
                          ? "Saved"
                          : "Working draft"}
                </span>
                <button
                  className="tb-small-btn"
                  disabled={saveState === "saving"}
                  onClick={() => saveBill().catch(() => {})}
                >
                  <Icon name="save" size={15} />
                  Save receipt
                </button>
              </div>
            </div>
            <FormView
              version={version}
              mount={(root) =>
                renderEditor(root, current.current.bill, {
                  onChange: changeBill,
                  onDone: () => {
                    setCalc(null);
                    go("split");
                  },
                  onCancel: () => go("book"),
                })
              }
            />
          </>
        )}
        {route === "split" &&
          entry &&
          (calc ? (
            <FormView
              version={version + ":split"}
              mount={(root) =>
                renderSettlement(root, current.current.bill, calc, {
                  onEdit: () => go("edit"),
                  onSave: saveBill,
                  onHome: () => go("book"),
                })
              }
            />
          ) : (
            <div className="tb-state">
              <h2>{calcError ? "Couldn’t calculate this receipt" : "Calculating your split…"}</h2>
              {calcError && (
                <>
                  <p role="alert">{calcError}</p>
                  <div className="tb-actions">
                    <button className="tb-secondary" onClick={() => go("edit")}>
                      Edit receipt
                    </button>
                    <button className="tb-primary" onClick={() => recalculate((v) => v + 1)}>
                      Try again
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
      </main>
      <footer className="tb-footer">
        <span>
          Tabulate <i> / </i> Receipt book
        </span>
        <span>All amounts in USD</span>
      </footer>
      {choice && <Confirm choice={choice} close={() => setChoice(null)} />}
      {notice && (
        <div className="tb-toast" role="status">
          {notice}
          <button aria-label="Dismiss notification" onClick={() => setNotice("")}>
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("app")).render(<App />);
