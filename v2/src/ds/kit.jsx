import { useId, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { uploadFile } from "./uploadShim";
import { cx } from "./cx";
import { fromPaise, rupees, statusOf, toPaise } from "./format";
import { Icon } from "./icons";
import { Badge, Button, CRISP_CARD, Input, Spinner } from "./ui";

/* Shared pieces for the Phase 1–5 screens. Pages import from here and ui.jsx. */

// Colours for menu group icons. They only tell groups apart, so they skip the status colours.
const GROUP_TILES = ["bg-violet-500", "bg-brand-500", "bg-cyan-600", "bg-teal-500", "bg-indigo-500", "bg-pink-500", "bg-sky-500"];

/**
 * Grouped side menu used beside a detail panel (Settings, kitchen reports). Each group heading is
 * bold with a coloured icon; its items sit indented beneath a guide line, the current one in orange.
 * `groups`: [{ title, icon?, tile?, items: [{ key, label, hint? }] }].
 */
export function GroupedMenu({ groups, current, onSelect, label, className = "" }) {
  return (
    <nav aria-label={label} className={cx("scrollbar-thin rounded-lg border border-line bg-paper p-2 shadow-card lg:max-h-full lg:self-start lg:overflow-y-auto", className)}>
      {groups.map((group, index) => (
        <div key={group.title} className="border-t border-line pt-2 pb-1 first:border-t-0 first:pt-0">
          <p className="flex items-center gap-2 px-2 py-1.5 text-[13px] font-semibold text-ink">
            <span className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-md text-white shadow-sm", group.tile || GROUP_TILES[index % GROUP_TILES.length])}>
              <Icon name={group.icon || "layers"} size={13} />
            </span>
            {group.title}
          </p>
          <ul className="mb-1 ml-[19px] space-y-0.5 border-l border-line pl-2">
            {group.items.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => onSelect(item.key)}
                  aria-current={item.key === current ? "page" : undefined}
                  className={cx(
                    "relative w-full rounded-md px-2.5 py-1.5 text-left text-[13px] transition",
                    item.key === current
                      ? "bg-brand-50 font-medium text-brand-700 before:absolute before:top-1.5 before:bottom-1.5 before:-left-[9px] before:w-0.5 before:rounded-full before:bg-brand-500"
                      : "text-muted hover:bg-sunken hover:text-ink",
                  )}
                >
                  {item.label}
                  {item.hint ? <span className="block text-[11px] font-normal text-subtle">{item.hint}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/**
 * 18.12.2026 crisp section menu (settings pages): one coloured icon per section, the current one tinted with an inset bar.
 * items: [{ key, label, icon, tone, count? }]. count > 0 shows an amber number, count === 0 a green tick, undefined nothing.
 */
export function SectionMenu({ items, current, onSelect, label, title = "Sections", countHint }) {
  return (
    <nav aria-label={label} className={cx("scrollbar-thin self-start border bg-paper p-2.5 lg:max-h-full lg:overflow-y-auto", CRISP_CARD)}>
      <p className="px-2.5 pt-1 pb-2 text-[11px] font-bold tracking-wider text-muted uppercase">{title}</p>
      <ul className="space-y-0.5">
        {items.map((x) => {
          const on = x.key === current;
          return (
            <li key={x.key}>
              <button
                type="button"
                onClick={() => onSelect(x.key)}
                aria-current={on ? "page" : undefined}
                style={{ "--c": x.tone }}
                className={cx(
                  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition",
                  on ? "bg-[color-mix(in_srgb,var(--c)_12%,white)] font-semibold text-[color-mix(in_srgb,var(--c)_80%,black)] shadow-[inset_3px_0_0_var(--c)]" : "text-ink-soft hover:bg-sunken hover:text-ink",
                )}
              >
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[color-mix(in_srgb,var(--c)_15%,white)] text-[var(--c)]">
                  <Icon name={x.icon} size={13} />
                </span>
                <span className="min-w-0 flex-1">{x.label}</span>
                {x.count > 0 ? (
                  <span title={countHint ? countHint(x.count) : undefined} className="rounded-full bg-warning-50 px-1.5 text-[11px] font-bold text-warning-700 tabular-nums">{x.count}</span>
                ) : x.count === 0 ? (
                  <span title="All final" className="text-success-700"><Icon name="check" size={13} /></span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Page body with a side menu that stays put and a detail column that scrolls (on large screens).
 * Put it inside a page root marked `data-fill` with "flex min-h-0 flex-1 flex-col".
 */
export function MenuDetailLayout({ menu, children, detailRef }) {
  return (
    <div className="grid gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[240px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      {menu}
      <div ref={detailRef} className="scrollbar-thin flex min-w-0 flex-col gap-6 lg:min-h-0 lg:overflow-y-auto lg:pr-1">{children}</div>
    </div>
  );
}

/**
 * Underlined tabs. Pass `param` to keep the active tab in the URL (?tab=…).
 * `inline` renders a compact segmented control that sits in a PageHeader's actions.
 */
// 18.12.2026: `chips` = the grey chip bar the tables use for their views (white selected chip, counts in grey).
export function Tabs({ tabs, value, onChange, param, inline = false, chips = false, className = "" }) {
  const [params, setParams] = useSearchParams();
  const current = param ? params.get(param) || tabs[0]?.value : value;
  const select = (next) => {
    if (param) {
      const copy = new URLSearchParams(params);
      if (next === tabs[0]?.value) copy.delete(param);
      else copy.set(param, next);
      setParams(copy, { replace: true });
    }
    onChange?.(next);
  };
  if (chips) {
    return (
      <div role="tablist" className={cx("mb-3 inline-flex max-w-full shrink-0 gap-0.5 self-start overflow-x-auto no-hscrollbar rounded-[10px] border border-line bg-[#e6ebf2] p-[3px] text-[13px] font-semibold", className)}>
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={current === tab.value}
            onClick={() => select(tab.value)}
            className={cx(
              "flex shrink-0 items-center gap-1.5 rounded-[7px] px-3 py-1.5 whitespace-nowrap transition",
              current === tab.value ? "bg-paper text-brand-700 shadow-[0_1px_3px_rgb(15_23_42/0.18)]" : "text-ink-soft hover:text-ink",
            )}
          >
            {tab.icon ? <Icon name={tab.icon} size={14} /> : null}
            {tab.label}
            {tab.count != null ? <span className="tabular-nums opacity-70">{tab.count}</span> : null}
          </button>
        ))}
      </div>
    );
  }
  if (inline) {
    return (
      <div role="tablist" className={cx("flex max-w-full shrink-0 items-center gap-0.5 overflow-x-auto rounded-md bg-sunken p-0.5", className)}>
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={current === tab.value}
            onClick={() => select(tab.value)}
            className={cx(
              "flex h-8 shrink-0 items-center gap-1.5 rounded px-3 text-[14px] font-medium whitespace-nowrap transition 2xl:text-[15px]",
              current === tab.value ? "bg-paper text-brand-700 shadow-sm ring-1 ring-brand-100" : "text-muted hover:text-ink",
            )}
          >
            {tab.icon ? <Icon name={tab.icon} size={14} /> : null}
            {tab.label}
            {tab.count != null ? <span className="rounded-full bg-sunken px-1.5 text-[11px] tabular-nums text-muted">{tab.count}</span> : null}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div role="tablist" className={cx("mb-3 flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-line)]", className)}>
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={current === tab.value}
          onClick={() => select(tab.value)}
          className={cx(
            "flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-[14px] font-medium whitespace-nowrap transition 2xl:px-4 2xl:text-[15px]" /* UAT 05.12.2026 (web §7): larger, easier-to-read tabs */,
            current === tab.value ? "border-brand-600 text-brand-700" : "border-transparent text-muted hover:text-ink",
          )}
        >
          {tab.icon ? <Icon name={tab.icon} size={14} /> : null}
          {tab.label}
          {tab.count != null ? <span className="rounded-full bg-sunken px-1.5 text-[11px] tabular-nums text-muted">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Rupee input that reads and writes paise. */
export function MoneyInput({ value, onChange, invalid, id, placeholder = "0", disabled, className = "" }) {
  const [text, setText] = useState(fromPaise(value));
  const [last, setLast] = useState(value);
  if (value !== last) {
    setLast(value);
    if (toPaise(text) !== value) setText(fromPaise(value));
  }
  return (
    <div className={cx("relative", className)}>
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-[13px] text-muted">₹</span>
      <Input
        id={id}
        inputMode="decimal"
        className="pl-6 tabular-nums"
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        invalid={invalid}
        onChange={(event) => {
          const next = event.target.value.replace(/[^\d.]/g, "");
          setText(next);
          const paise = toPaise(next);
          onChange(Number.isNaN(paise) ? null : paise);
        }}
      />
    </div>
  );
}

export function Money({ paise, className = "" }) {
  return <span className={cx("tabular-nums", className)}>{rupees(paise)}</span>;
}

export function StatusBadge({ map, status, dot = true }) {
  const state = statusOf(map, status);
  return <Badge tone={state.tone} dot={dot}>{state.label}</Badge>;
}

/** Simple vertical bar chart (no chart library). series: [{ label, value }]. */
export function BarChart({ series, height = 140, format = (value) => value, tone = "brand", className = "" }) {
  const max = Math.max(1, ...series.map((item) => item.value || 0));
  const fill = { brand: "bg-brand-500", success: "bg-success-600", info: "bg-info-600", warning: "bg-warning-600" }[tone] || "bg-brand-500";
  return (
    <div className={cx("w-full", className)}>
      <div className="flex items-end gap-[3px]" style={{ height }}>
        {series.map((item) => (
          <div key={item.label} className="group relative flex h-full flex-1 items-end" title={`${item.label}: ${format(item.value || 0)}`}>
            <div className={cx("w-full rounded-t-sm transition group-hover:opacity-80", fill)} style={{ height: `${Math.max(item.value ? 2 : 0, ((item.value || 0) / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      {series.length ? (
        <div className="mt-1 flex justify-between text-[10px] text-subtle tabular-nums">
          <span>{series[0].label}</span>
          <span>{series[series.length - 1].label}</span>
        </div>
      ) : null}
    </div>
  );
}

/** Horizontal bars for breakdowns. items: [{ label, value, hint? }]. */
export function BarList({ items, format = (value) => value, className = "" }) {
  const max = Math.max(1, ...items.map((item) => item.value || 0));
  return (
    <ul className={cx("space-y-2", className)}>
      {items.map((item) => (
        <li key={item.label}>
          <div className="mb-0.5 flex justify-between gap-3 text-[12px]">
            <span className="min-w-0 truncate text-ink-soft">{item.label}</span>
            <span className="shrink-0 text-ink tabular-nums">{format(item.value || 0)}{item.hint ? <span className="ml-1 text-muted">{item.hint}</span> : null}</span>
          </div>
          <div className="h-1.5 rounded-full bg-sunken">
            <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${((item.value || 0) / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Image picker that uploads through the API and returns the file URL. */
export function ImageUpload({ value, onChange, purpose = "dish", label = "Upload image", className = "" }) {
  const id = useId();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function pick(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      onChange(await uploadFile(file, purpose));
    } catch (err) {
      setError(err.message || "Upload failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={cx("flex items-center gap-3", className)}>
      <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-sunken">
        {busy ? <Spinner /> : value ? <img src={value} alt="" className="h-full w-full object-cover" /> : <Icon name="image" size={20} className="text-subtle" />}
      </div>
      <div className="space-y-1">
        <input ref={input} id={id} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={pick} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon="image" disabled={busy} onClick={() => input.current?.click()}>{value ? "Replace" : label}</Button>
          {value ? <Button size="sm" variant="ghost" onClick={() => onChange(null)}>Remove</Button> : null}
        </div>
        {error ? <p className="text-xs text-danger-700">{error}</p> : <p className="text-xs text-muted">JPG, PNG or WebP, up to 5 MB.</p>}
      </div>
    </div>
  );
}

/** Comma-separated tags / short texts edited as one input. */
export function ListInput({ value = [], onChange, placeholder = "Comma separated", id }) {
  const [text, setText] = useState((value || []).join(", "));
  return (
    <Input
      id={id}
      value={text}
      placeholder={placeholder}
      onChange={(event) => {
        setText(event.target.value);
        onChange(event.target.value.split(",").map((item) => item.trim()).filter(Boolean));
      }}
    />
  );
}

/** A small key-value grid for detail pages. */
export function Stat({ label, value, hint, className = "" }) {
  return (
    <div className={cx("rounded-lg border border-line bg-paper px-3 py-2.5", className)}>
      <p className="text-[11px] font-medium tracking-wide text-muted uppercase">{label}</p>
      <p className="mt-0.5 text-lg leading-6 font-semibold text-ink tabular-nums">{value}</p>
      {hint ? <p className="text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

/** Date range inputs bound to ?from=&to= in the URL. */
export function DateRange({ className = "" }) {
  const [params, setParams] = useSearchParams();
  const update = (key, value) => {
    const copy = new URLSearchParams(params);
    if (value) copy.set(key, value);
    else copy.delete(key);
    copy.delete("page");
    setParams(copy, { replace: true });
  };
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  return (
    <div className={cx("flex flex-wrap items-center gap-1.5", className)}>
      <Input type="date" className="w-32!" value={from} max={to || undefined} onChange={(event) => update("from", event.target.value)} aria-label="From date" />
      <span className="text-muted">–</span>
      <Input type="date" className="w-32!" value={to} min={from || undefined} onChange={(event) => update("to", event.target.value)} aria-label="To date" />
    </div>
  );
}

/** Pretty JSON for advanced fields (rules, raw payloads). */
export function JsonBlock({ value, className = "" }) {
  return <pre className={cx("max-h-80 overflow-auto rounded-md border border-line bg-sunken p-3 font-mono text-[11px] leading-5 text-ink-soft", className)}>{JSON.stringify(value, null, 2)}</pre>;
}
