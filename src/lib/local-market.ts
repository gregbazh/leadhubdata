import services from "./local-services.json";
import { createHash, randomUUID } from "node:crypto";

export type Site = keyof typeof services;
export const sites = Object.keys(services) as Site[];
export type Input = Record<string, unknown>;
type Plan = { qty: number; cents: number };
type Lead = {
  id: string;
  created: number;
  digest: string;
  email: string;
  details: string[];
  source: string;
  page: string;
  consent: boolean;
  state:
    | "private"
    | "review"
    | "listed"
    | "held"
    | "delivered"
    | "closed"
    | "assigned";
  partner?: string;
  recipient?: string;
  basis?: number;
  outcome?: "lost" | "booked" | "paid";
  amount?: number;
  fee?: number;
  reported?: number;
  approved?: number;
  order?: string;
};
type Order = {
  id: string;
  created: number;
  buyer: string;
  company: string;
  qty: number;
  cents: number;
  ids: string[];
  status:
    | "requested"
    | "reviewing"
    | "ready"
    | "checkout"
    | "paid"
    | "cancelled"
    | "attention";
  session?: string;
  url?: string;
  paid?: number;
  time?: number;
};
export type Book = {
  plans: Plan[];
  auto: boolean;
  leads: Lead[];
  orders: Order[];
  route: string;
  connection?: { id: string; email: string; basis: number };
};
export const empty = (): Book => ({
  plans: [],
  auto: false,
  leads: [],
  orders: [],
  route: "",
});
export class Problem extends Error {}
export function need(x: unknown, msg = "Invalid request."): asserts x {
  if (!x) throw new Problem(msg);
}
function clean(x: unknown) {
  need(
    typeof x === "string" &&
      x.trim().length >= 2 &&
      x.length <= 90 &&
      !/[<>\r\n]/.test(x),
    "Enter a business name.",
  );
  return x.trim();
}
const day = 86400000;
function digest(s: unknown) {
  need(typeof s === "string" && /^[a-f0-9]{64}$/.test(s));
  return createHash("sha256").update(s).digest("hex");
}
function release(b: Book, o: Order) {
  for (const l of b.leads.filter((l) => l.order === o.id)) {
    l.state = "review";
    delete l.order;
    delete l.approved;
  }
  o.status = "cancelled";
  delete o.url;
}
export function tidy(b: Book) {
  const t = Date.now();
  for (const o of b.orders) {
    if (
      ["requested", "reviewing", "ready"].includes(o.status) &&
      o.created < t - 2 * day
    )
      release(b, o);
    if (o.status === "checkout" && (o.time || o.created) < t - day)
      o.status = "attention";
  }
  for (const l of b.leads) {
    if (l.created < t - 5 * day && ["listed", "review"].includes(l.state))
      l.state = "closed";
    if (
      l.created < t - 7 * day &&
      ["review", "listed", "private", "assigned"].includes(l.state)
    )
      l.state = "closed";
    if (l.created < t - 30 * day && l.email) {
      l.email = "";
      l.details = [];
      l.digest = "";
      l.state = "closed";
    }
  }
  b.leads = b.leads.filter((l) => l.created > t - 90 * day);
  b.orders = b.orders.filter(
    (o) => o.status !== "cancelled" || o.created > t - 30 * day,
  );
}
function open(b: Book) {
  return b.leads.filter(
    (l) =>
      l.state === "listed" &&
      l.consent &&
      l.email &&
      l.created > Date.now() - 5 * day,
  );
}
export function offer(b: Book) {
  const n = open(b).length;
  return {
    available: b.plans.length ? n : 0,
    plans: b.plans.filter((p) => p.qty <= n),
  };
}
export function mine(b: Book, buyer: string) {
  return b.orders
    .filter((o) => o.buyer === buyer)
    .map((o) => ({
      id: o.id,
      company: o.company,
      created: o.created,
      qty: o.qty,
      cents: o.cents,
      status: o.status,
      contacts:
        o.status === "paid"
          ? b.leads
              .filter(
                (l) =>
                  l.state === "delivered" &&
                  l.order === o.id &&
                  l.email &&
                  l.approved,
              )
              .map((l) => ({ email: l.email, details: l.details }))
          : [],
    }));
}
export function desk(b: Book) {
  return {
    ...b,
    leads: b.leads.map((l) => ({ ...l, digest: undefined })),
    orders: b.orders.map((o) => ({ ...o, url: undefined, session: undefined })),
  };
}
export function intake(b: Book, s: Site, d: Input) {
  const hash = digest(d.receipt);
  const saved = b.leads.find((l) => l.digest === hash);
  if (d.action === "withdraw") {
    if (saved) {
      const o = b.orders.find((o) => o.id === saved.order);
      if (o && ["ready", "reviewing"].includes(o.status)) release(b, o);
      if (o && o.status === "checkout") o.status = "attention";
      b.leads = b.leads.filter((l) => l.id !== saved.id);
    }
    return { ok: true };
  }
  need(d.action === "submit" && d.contact === true && !d.website);
  if (saved) return { ok: true };
  need(
    typeof d.email === "string" &&
      d.email.length <= 200 &&
      /^[^\s@<>,?&]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(d.email),
    "Check your email address.",
  );
  const email = d.email.toLowerCase();
  if (
    b.leads.some(
      (l) =>
        l.email === email &&
        l.created > Date.now() - 7 * day &&
        l.state !== "closed",
    )
  )
    throw new Problem(
      "Please allow a week between active requests. Contact support for changes.",
    );
  need(
    b.leads.filter((l) => l.created > Date.now() - 3600000).length < 120,
    "Please try later.",
  );
  const cfg = services[s],
    q = d.choices,
    n = d.counts,
    c = d.checks;
  need(
    Array.isArray(q) &&
      q.length === cfg.groups.length &&
      Array.isArray(n) &&
      n.length === cfg.items.length &&
      Array.isArray(c) &&
      c.length === cfg.checks.length,
  );
  const details: string[] = [];
  cfg.items.forEach((a, i) => {
    need(Number.isInteger(n[i]) && n[i] >= 0 && n[i] <= 9999);
    details.push(a + " • " + n[i]);
  });
  need(!n.length || n.some((v) => v > 0), "Add at least one chair.");
  cfg.groups.forEach((a, i) => {
    need(Number.isInteger(q[i]) && q[i] >= 0 && q[i] < a.length - 1);
    details.push(a[0] + " • " + a[q[i] + 1]);
  });
  cfg.checks.forEach((a, i) => {
    if (c[i] === true) details.push(a);
  });
  const page =
    typeof d.page === "string" && cfg.pages.includes(d.page) ? d.page : "home";
  const source =
    typeof d.source === "string" &&
    ["Google", "Bing", "Referral", "Direct"].includes(d.source)
      ? d.source
      : "Direct";
  const consent = d.market === true;
  if (d.permission)
    need(
      b.connection && b.connection.id === d.permission,
      "Our partner changed. Refresh to review the new name before sending.",
    );
  const state =
    b.route && (!b.connection || d.permission)
      ? "assigned"
      : !consent
        ? "private"
        : b.auto && b.plans.length
          ? "listed"
          : "review";
  b.leads.unshift({
    id: randomUUID(),
    created: Date.now(),
    digest: hash,
    email,
    details,
    source,
    page,
    consent,
    state,
    partner: state === "assigned" ? b.route : undefined,
  });
  if (d.permission) introduce(b, b.leads[0]);
  return { ok: true };
}
export function namedPartner(b: Book) {
  return b.route && b.connection
    ? { company: b.route, id: b.connection.id }
    : null;
}
export function assignedTo(b: Book, email: string) {
  return b.leads
    .filter(
      (l) =>
        l.state === "delivered" &&
        l.recipient === email &&
        l.approved &&
        l.email &&
        !l.order,
    )
    .map((l) => ({
      id: l.id,
      email: l.email,
      details: l.details,
      partner: l.partner,
      created: l.created,
      basis: l.basis,
      outcome: l.outcome,
      amount: l.amount,
      fee: l.fee,
    }));
}
export function outcome(b: Book, d: Input, email: string) {
  const l = b.leads.find(
    (l) =>
      l.id === d.id &&
      l.state === "delivered" &&
      l.recipient === email &&
      l.approved &&
      l.email &&
      !l.order,
  );
  need(
    l && l.outcome !== "paid" && l.outcome !== "lost" && l.basis !== undefined,
    "This referral is unavailable or closed.",
  );
  need(d.status === "paid" || d.status === "lost" || d.status === "booked");
  if (d.status === "paid") {
    need(
      typeof d.amount === "number" &&
        Number.isSafeInteger(d.amount) &&
        d.amount > 0 &&
        d.amount <= 100000000,
      "Enter the amount received.",
    );
    l.amount = d.amount;
    l.fee = Math.round((d.amount * l.basis) / 10000);
  }
  l.outcome = d.status;
  l.reported = Date.now();
}
function introduce(b: Book, l: Lead) {
  need(
    b.route &&
      b.connection &&
      b.route === l.partner &&
      b.connection.email !== l.email,
  );
  l.recipient = b.connection.email;
  l.approved = Date.now();
  l.basis = b.connection.basis;
  l.state = "delivered";
}
export function manage(b: Book, d: Input) {
  if (d.action === "prices") {
    need(Array.isArray(d.plans) && d.plans.length >= 1 && d.plans.length <= 8);
    const plans: Plan[] = d.plans
      .map((p) => {
        need(
          p &&
            Number.isInteger(p.qty) &&
            p.qty >= 1 &&
            p.qty <= 50 &&
            Number.isInteger(p.cents) &&
            p.cents >= 50 &&
            p.cents <= 1000000,
          "Enter a price from $0.50 to $10,000 per lead and a whole quantity up to 50.",
        );
        return { qty: p.qty, cents: p.cents };
      })
      .sort((a, b) => a.qty - b.qty);
    need(
      plans[0].qty === 1 &&
        plans.every(
          (p, i) =>
            !i ||
            (p.qty > plans[i - 1].qty &&
              p.cents <= plans[i - 1].cents &&
              p.qty * p.cents > plans[i - 1].qty * plans[i - 1].cents),
        ),
      "Start with one lead. Each larger pack must cost more in total and the same or less per lead.",
    );
    const ids = d.ids;
    need(Array.isArray(ids));
    for (const id of ids) {
      const l = b.leads.find((l) => l.id === id);
      need(
        l?.consent && l.state === "review" && l.created > Date.now() - 5 * day,
        "Selection changed. Refresh and try again.",
      );
      l.state = "listed";
    }
    b.plans = plans;
    b.auto = d.auto === true;
    return;
  }
  if (d.action === "pause") {
    b.auto = false;
    b.plans = [];
    for (const l of open(b)) l.state = "review";
    return;
  }
  if (d.action === "partner") {
    b.route = d.company ? clean(d.company) : "";
    delete b.connection;
    if (d.email) {
      need(
        b.route &&
          d.verified === true &&
          typeof d.email === "string" &&
          d.email.length <= 200 &&
          /^[^\s@<>,?&]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(d.email),
        "Confirm the provider, business name and account email.",
      );
      need(
        typeof d.basis === "number" &&
          Number.isInteger(d.basis) &&
          d.basis >= 0 &&
          d.basis <= 10000,
        "Set the agreed first-job rate from 0 to 100%.",
      );
      b.connection = {
        id: randomUUID(),
        email: d.email.trim().toLowerCase(),
        basis: d.basis,
      };
    }
    return;
  }
  if (d.action === "introduce") {
    const l = b.leads.find((l) => l.id === d.id && l.state === "assigned");
    need(
      l &&
        d.permission === true &&
        b.connection &&
        d.connection === b.connection.id,
    );
    introduce(b, l);
    return;
  }
  if (["hold", "assign", "close", "release"].includes(String(d.action))) {
    const l = b.leads.find((l) => l.id === d.id);
    need(l && ["review", "private", "listed", "assigned"].includes(l.state));
    delete l.partner;
    if (d.action === "close") l.state = "closed";
    else if (d.action === "assign") {
      l.partner = clean(d.company);
      l.state = "assigned";
    } else l.state = l.consent ? "review" : "private";
    return;
  }
  const o = b.orders.find((o) => o.id === d.id);
  need(o);
  if (
    d.action === "cancel" &&
    ["requested", "reviewing", "ready"].includes(o.status)
  ) {
    release(b, o);
    return;
  }
  if (d.action === "reserve" && o.status === "requested") {
    need(
      b.plans.some((p) => p.qty === o.qty && p.cents === o.cents),
      "Rate changed. Decline and ask for a new request.",
    );
    const leads = open(b)
      .filter((l) => l.email !== o.buyer && l.created > Date.now() - 5 * day)
      .reverse()
      .slice(0, o.qty);
    need(
      leads.length === o.qty,
      "Insufficient recent leads with two days left for review.",
    );
    for (const l of leads) {
      l.state = "held";
      l.order = o.id;
      o.ids.push(l.id);
    }
    o.status = "reviewing";
    return;
  }
  if (d.action === "approve" && o.status === "reviewing") {
    const l = b.leads.find((l) => l.id === d.lead && l.order === o.id);
    need(l && l.consent && l.state === "held" && d.permission === true);
    l.approved = Date.now();
    if (b.leads.filter((x) => x.order === o.id && x.approved).length === o.qty)
      o.status = "ready";
    return;
  }
  throw new Problem(
    "That action is unavailable. Refresh to check the current state.",
  );
}
export function requestPack(b: Book, d: Input, buyer: string) {
  const plan = offer(b).plans.find(
    (p) => p.qty === d.qty && p.cents === d.cents,
  );
  need(plan && d.terms === true, "Inventory or price changed. Please refresh.");
  need(
    !b.orders.some(
      (o) =>
        o.buyer === buyer &&
        ["requested", "reviewing", "ready", "checkout", "attention"].includes(
          o.status,
        ),
    ),
    "You already have a request in progress.",
  );
  b.orders.unshift({
    ...plan,
    id: randomUUID(),
    buyer,
    company: clean(d.company),
    created: Date.now(),
    ids: [],
    status: "requested",
  });
}
export function begin(b: Book, id: unknown, buyer: string) {
  const o = b.orders.find((o) => o.id === id && o.buyer === buyer);
  need(
    o &&
      ["ready", "checkout"].includes(o.status) &&
      b.leads.filter(
        (l) => l.order === o.id && l.approved && l.email && l.state === "held",
      ).length === o.qty,
    "Approval required.",
  );
  o.status = "checkout";
  o.time ??= Date.now();
  return { ...o };
}
export function settle(
  b: Book,
  id: string,
  session: string,
  status: "paid" | "cancel",
  total: number | null,
  currency: string | null,
) {
  const o = b.orders.find((o) => o.id === id);
  need(o);
  if (o.status === "paid") return;
  if (o.session !== session || o.status !== "checkout") {
    if (status === "paid") o.status = "attention";
    return;
  }
  if (status === "cancel") {
    release(b, o);
    return;
  }
  const group = b.leads.filter(
    (l) => l.order === o.id && l.approved && l.email && l.state === "held",
  );
  if (
    group.length !== o.qty ||
    total !== o.qty * o.cents ||
    currency !== "usd"
  ) {
    o.status = "attention";
    return;
  }
  o.status = "paid";
  o.paid = Date.now();
  delete o.url;
  for (const l of group) l.state = "delivered";
}
