import { useEffect, useRef } from "react";
import { Icon, Logo } from "./icons";
import { cx } from "./cx";

const YEAR = new Date().getFullYear();

const highlights = [
  { icon: "atm", title: "Every ATM site in one place", text: "Projects, legal papers, cash and complaints for each site." },
  { icon: "listChecks", title: "Your work, first", text: "Tasks and approvals waiting for you, with time left on each." },
  { icon: "shield", title: "Role-based security", text: "Every action is checked against your role's permissions on the server." },
];

export function AuthLayout({ children }) {
  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-[#7c2d12] p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-black/10 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-white/15 ring-1 ring-white/25 backdrop-blur">
            <Icon name="atm" size={20} strokeWidth={2} />
          </span>
          <span className="text-lg font-semibold tracking-tight">Dexter India</span>
        </div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight">Run every ATM franchise from one console.</h2>
          <ul className="mt-10 space-y-4">
            {highlights.map((item) => (
              <li key={item.title} className="flex gap-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white/10 ring-1 ring-white/20">
                  <Icon name={item.icon} size={18} />
                </span>
                <div>
                  <p className="font-medium">{item.title}</p>
                  <p className="mt-0.5 text-[13px] text-white/75">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-12 text-xs text-white/60">© {YEAR} Dexter India. For authorised staff only.</p>
      </div>
      <div className="flex min-h-screen flex-col px-4 py-10 sm:px-12">
        <div className="flex items-center gap-2.5 lg:hidden">
          <Logo size={32} />
          <span className="text-[13px] font-semibold">Dexter India</span>
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          {children}
        </div>
      </div>
    </div>
  );
}

export function OtpInput({ value, onChange, length = 6, invalid = false, disabled = false, autoFocus = true }) {
  const refs = useRef([]);
  const digits = Array.from({ length }, (_, index) => value[index] || "");

  // When the boxes re-enable after a failed check (value cleared), put the
  // cursor back in the first box so the next code can be typed straight away.
  useEffect(() => {
    if (!disabled && !value) refs.current[0]?.focus();
  }, [disabled, value]);

  function focus(index) {
    refs.current[Math.max(0, Math.min(length - 1, index))]?.focus();
  }

  function setAt(index, digit) {
    const next = digits.slice();
    next[index] = digit;
    onChange(next.join("").slice(0, length));
  }

  function onInput(index, event) {
    const text = event.target.value.replace(/\D/g, "");
    if (!text) return;
    if (text.length > 1) {
      const merged = (value.slice(0, index) + text).slice(0, length);
      onChange(merged);
      focus(merged.length);
      return;
    }
    setAt(index, text);
    focus(index + 1);
  }

  function onKeyDown(index, event) {
    if (event.key === "Backspace") {
      event.preventDefault();
      if (digits[index]) {
        onChange(value.slice(0, index) + value.slice(index + 1));
      } else if (index > 0) {
        onChange(value.slice(0, index - 1) + value.slice(index));
        focus(index - 1);
      }
    } else if (event.key === "ArrowLeft") {
      focus(index - 1);
    } else if (event.key === "ArrowRight") {
      focus(index + 1);
    }
  }

  function onPaste(event) {
    const text = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!text) return;
    event.preventDefault();
    onChange(text);
    focus(text.length);
  }

  return (
    <div className="flex justify-between gap-2" onPaste={onPaste}>
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(node) => {
            refs.current[index] = node;
          }}
          className={cx(
            "h-12 w-full min-w-0 rounded-lg border bg-paper text-center text-lg font-semibold text-ink tabular-nums outline-none transition",
            invalid
              ? "border-danger-600/60 focus:border-danger-600 focus:ring-4 focus:ring-danger-600/10"
              : "border-line hover:border-line-strong focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15",
            digit && !invalid && "border-line-strong",
          )}
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={length}
          value={digit}
          disabled={disabled}
          autoFocus={autoFocus && index === 0}
          aria-label={`Digit ${index + 1} of ${length}`}
          onChange={(event) => onInput(index, event)}
          onKeyDown={(event) => onKeyDown(index, event)}
          onFocus={(event) => event.target.select()}
        />
      ))}
    </div>
  );
}
