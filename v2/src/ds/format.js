// The console serves India only for now; one constant instead of "+91" literals.
export const COUNTRY_CODE = "+91";

// Turns what someone typed in a people/kitchen search into an API filter:
// digits (spaces, dashes and a leading +91/91 ignored) search by phone,
// anything else by name.
export function parseSearch(text) {
  const trimmed = String(text || "").trim();
  const compact = trimmed.replace(/[\s-]/g, "").replace(/^\+?91(?=\d{10}$)/, "");
  if (compact && /^\d+$/.test(compact)) return { phone: compact, q: "" };
  return { phone: "", q: trimmed };
}

export const PLATFORM_ROLES = ["superadmin", "subadmin", "ops_manager", "marketing_manager", "finance", "support_agent", "analyst"];
export const KITCHEN_ROLES = ["kitchen_admin", "kitchen_subadmin"];

const ROLE_LABELS = {
  superadmin: "Super admin",
  subadmin: "Subadmin",
  ops_manager: "Ops manager",
  marketing_manager: "Marketing manager",
  finance: "Finance",
  support_agent: "Support agent",
  analyst: "Analyst",
  kitchen_admin: "Kitchen admin",
  kitchen_subadmin: "Kitchen subadmin",
  user: "Customer",
};

// Custom roles carry their console in the slug prefix: staff_… or kitchen_….
function customRoleName(role) {
  const match = /^(staff|kitchen)_(.+?)(_[0-9a-f]{6})?$/.exec(String(role || ""));
  if (!match) return null;
  const words = match[2].replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function roleLabel(role) {
  return ROLE_LABELS[role] || customRoleName(role) || role || "Unknown";
}

export function isKitchenRole(role) {
  return KITCHEN_ROLES.includes(role) || String(role || "").startsWith("kitchen_");
}

export function isPlatformRole(role) {
  return PLATFORM_ROLES.includes(role) || String(role || "").startsWith("staff_");
}

export function isConsoleRole(role) {
  return isPlatformRole(role) || isKitchenRole(role);
}

export function roleTone(role) {
  if (role === "superadmin") return "brand";
  if (role === "subadmin") return "indigo";
  if (isKitchenRole(role)) return "teal";
  if (role === "customer") return "sky";
  // Other platform staff roles (analyst, finance, support…).
  return role ? "violet" : "neutral";
}

// Suspension is its own flag (an invited account can be suspended too).
export function accountState(person) {
  if (person?.isSuspended) return { key: "suspended", label: "Suspended", tone: "danger" };
  // Closed by the customer: signing in within 30 days restores it; after that it is anonymised.
  if (person?.purgedAt) return { key: "purged", label: "Deleted", tone: "neutral" };
  if (person?.isClosed) return { key: "closed", label: "Closed", tone: "neutral" };
  if (!person?.isNumberVerified) return { key: "invited", label: "Invited", tone: "warning" };
  return { key: "active", label: "Active", tone: "success" };
}

export function formatWhen(value, fallback = "Never") {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function formatDate(value, fallback = "—") {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toLocaleDateString("en-IN", { dateStyle: "medium" });
}

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const steps = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

export function timeAgo(value, fallback = "Never") {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

export function kitchenStatus(status) {
  if (status === "active") return { label: "Active", tone: "success" };
  if (status === "paused") return { label: "Paused", tone: "danger" };
  return { label: "Onboarding", tone: "warning" };
}

export function kitchenAddress(kitchen) {
  return [kitchen?.addressLine, kitchen?.area, kitchen?.city, kitchen?.state, kitchen?.postalCode].filter(Boolean).join(", ");
}

/** “Open 24 hours” or “9:00 AM – 9:00 PM” for a kitchen. */
export function kitchenHoursText(kitchen) {
  if (kitchen?.open24Hours) return "Open 24 hours";
  return `${formatHours(kitchen?.opensAt)} – ${formatHours(kitchen?.closesAt)}`;
}

export function formatHours(time) {
  const match = /^(\d{2}):(\d{2})$/.exec(time || "");
  if (!match) return time || "—";
  const hours = Number(match[1]);
  const suffix = hours >= 12 ? "PM" : "AM";
  const twelve = hours % 12 || 12;
  return `${twelve}:${match[2]} ${suffix}`;
}

export function phoneText(person) {
  if (!person?.phoneNumber) return "";
  const digits = String(person.phoneNumber);
  const pretty = digits.length === 10 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits;
  return `${person.countryCode || COUNTRY_CODE} ${pretty}`.trim();
}

// Money is integer paise everywhere; the console shows rupees.
// ₹648.90 / ₹648 (never ₹648.9): two decimals whenever there are paise.
const rupeeWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0, minimumFractionDigits: 0 });
const rupeeExact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 2 });
export function rupees(paise, fallback = "—") {
  if (paise == null || Number.isNaN(Number(paise))) return fallback;
  const value = Math.round(Number(paise));
  return (value % 100 === 0 ? rupeeWhole : rupeeExact).format(value / 100);
}

/** "249.50" → 24950 paise; returns null for blank and NaN for invalid input. */
export function toPaise(text) {
  if (text === "" || text == null) return null;
  const value = Number(String(text).replace(/[,₹\s]/g, ""));
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : Number.NaN;
}

export function fromPaise(paise) {
  return paise == null ? "" : String(Number(paise) / 100);
}

export function percent(value, digits = 1) {
  if (value == null || Number.isNaN(Number(value))) return "—";
  return `${(Number(value) * 100).toFixed(digits)}%`;
}

export const ORDER_STATUS = {
  payment_pending: { label: "Awaiting payment", tone: "neutral" },
  payment_failed: { label: "Payment failed", tone: "danger" },
  placed: { label: "New", tone: "brand" },
  accepted: { label: "Accepted", tone: "info" },
  preparing: { label: "Preparing", tone: "info" },
  ready: { label: "Ready", tone: "warning" },
  dispatched: { label: "Out for delivery", tone: "warning" },
  delivered: { label: "Delivered", tone: "success" },
  cancelled: { label: "Cancelled", tone: "danger" },
};

export const SUBSCRIPTION_STATUS = {
  pending_payment: { label: "Awaiting payment", tone: "neutral" },
  active: { label: "Active", tone: "success" },
  pause_scheduled: { label: "Pause scheduled", tone: "warning" },
  paused: { label: "Paused", tone: "warning" },
  cancel_scheduled: { label: "Cancelling", tone: "warning" },
  past_due: { label: "Past due", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
};

export function statusOf(map, status) {
  return map[status] || { label: String(status || "—").replace(/_/g, " "), tone: "neutral" };
}

export function titleCase(text) {
  return String(text || "").replace(/_/g, " ").replace(/^\w/, (char) => char.toUpperCase());
}

export function compactNumber(value) {
  if (value == null) return "—";
  return new Intl.NumberFormat("en-IN").format(value);
}
