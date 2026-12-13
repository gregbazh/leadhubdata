"use client";
import { useEffect, useState } from "react";
type Plan = { qty: number; cents: number };
type Order = Plan & {
  id: string;
  company: string;
  status: string;
  created: number;
  contacts: { email: string; details: string[] }[];
};
type Item = {
  site: string;
  label: string;
  available: number;
  plans: Plan[];
  orders: Order[];
  assigned: {
    id: string;
    partner: string;
    created: number;
    email: string;
    details: string[];
    basis: number;
    outcome?: string;
    amount?: number;
    fee?: number;
  }[];
};
const api = "/api/local-referrals";
const money = (v: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    v / 100,
  );
const names: Record<string, string> = {
  requested: "Business review pending",
  reviewing: "Waiting for customer approval",
  ready: "Ready to purchase",
  checkout: "Payment pending",
  paid: "Paid",
  cancelled: "Closed",
  attention: "Contact support about this order",
};
const button =
  "inline-block rounded-full bg-blue px-5 py-3 text-sm font-bold text-white disabled:opacity-50";
export default function Inventory({ signedIn }: { signedIn: boolean }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const ac = new AbortController();
    const load = async () => {
      try {
        const res = await fetch(api, { signal: ac.signal, cache: "no-store" });
        if (!res.ok) throw Error();
        const data = await res.json();
        setItems(data.items);
      } catch {
        if (!ac.signal.aborted)
          setMessage(
            "Couldn’t refresh availability. Please reload before ordering.",
          );
      }
    };
    void load();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30000);
    return () => {
      ac.abort();
      clearInterval(id);
    };
  }, []);
  async function send(d: object) {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(d),
      });
      const out = await r.json();
      if (!r.ok) {
        setMessage(out.error || "Please refresh and try again.");
        return;
      }
      if (out.url) window.location.assign(out.url);
      else window.location.reload();
    } catch {
      setMessage("Refresh to check your order before retrying.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="my-10">
      <div role="status" className="mb-4 font-semibold">
        {message || (!items ? "Checking availability…" : "")}
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {items?.map((i) => (
          <section
            key={i.site}
            className="rounded-3xl border border-slate-200 p-6 shadow-sm"
          >
            <p className="text-sm font-semibold text-blue">
              {i.label.split(" · ")[1]}
            </p>
            <h2 className="mt-2 text-2xl font-bold">
              {i.label.split(" · ")[0]}
            </h2>
            {i.assigned?.map((l) => (
              <div
                key={l.id}
                className="mt-5 space-y-3 rounded-xl bg-slate-50 p-4 text-sm"
              >
                <b>
                  {l.partner} · Direct referral #{l.id.slice(0, 8)}
                </b>
                <p className="break-all">{l.email}</p>
                <p>{l.details.join(" / ")}</p>
                <p>
                  First paid job · {l.basis / 100}% referral fee. Use this email
                  only to respond to this request.
                </p>
                {l.outcome === "paid" ? (
                  <p>
                    Reported {money(l.amount || 0)} · Fee {money(l.fee || 0)}
                  </p>
                ) : l.outcome === "lost" ? (
                  <p>Closed without a sale</p>
                ) : (
                  <>
                    {l.outcome === "booked" ? (
                      <p>Booked</p>
                    ) : (
                      <button
                        disabled={busy}
                        className={button}
                        onClick={() =>
                          send({
                            action: "outcome",
                            site: i.site,
                            id: l.id,
                            status: "booked",
                          })
                        }
                      >
                        Mark booked
                      </button>
                    )}
                    <button
                      disabled={busy}
                      className="ml-3 underline"
                      onClick={() => {
                        if (confirm("Close this referral without a sale?"))
                          void send({
                            action: "outcome",
                            site: i.site,
                            id: l.id,
                            status: "lost",
                          });
                      }}
                    >
                      No sale
                    </button>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const amount = Math.round(
                          Number(new FormData(e.currentTarget).get("amount")) *
                            100,
                        );
                        if (
                          confirm(
                            "Confirm " +
                              money(amount) +
                              " collected for this request? The estimated fee is " +
                              money(Math.round((amount * l.basis) / 10000)) +
                              ".",
                          )
                        )
                          void send({
                            action: "outcome",
                            site: i.site,
                            id: l.id,
                            status: "paid",
                            amount,
                          });
                      }}
                    >
                      <label>
                        First payment collected (USD)
                        <input
                          className="my-2 w-full rounded-lg border p-2"
                          type="number"
                          min="0.01"
                          max="1000000"
                          required
                          step="0.01"
                          name="amount"
                        />
                      </label>
                      <button className={button} disabled={busy}>
                        Report payment
                      </button>
                    </form>
                  </>
                )}
              </div>
            ))}
            {!i.available ? (
              <p className="mt-6 text-slate-500">
                No introductions available for purchase right now.
              </p>
            ) : (
              <>
                <p className="my-4 font-bold">{i.available} available</p>
                <form
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const [qty, cents] = String(f.get("pack"))
                      .split("-")
                      .map(Number);
                    void send({
                      action: "request",
                      site: i.site,
                      company: f.get("company"),
                      qty,
                      cents,
                      terms: true,
                    });
                  }}
                >
                  {i.plans.map((p) => (
                    <label
                      key={p.qty + "-" + p.cents}
                      className="flex items-center gap-3 rounded-xl bg-blue/5 p-3"
                    >
                      {signedIn && (
                        <input
                          type="radio"
                          name="pack"
                          required
                          value={p.qty + "-" + p.cents}
                        />
                      )}
                      <span>
                        {p.qty} × {money(p.cents)} each
                      </span>
                      <strong className="ml-auto">
                        {money(p.cents * p.qty)}
                      </strong>
                    </label>
                  ))}
                  {signedIn ? (
                    <>
                      <label className="block text-sm font-bold">
                        Business name
                        <input
                          className="mt-2 w-full rounded-xl border p-3"
                          name="company"
                          minLength={2}
                          maxLength={90}
                          required
                        />
                      </label>
                      <label className="flex items-start gap-2 text-sm">
                        <input type="checkbox" required className="mt-1" />I
                        represent this provider and agree to use contacts only
                        for these service requests.
                      </label>
                      <button disabled={busy} className={button}>
                        Request introductions
                      </button>
                    </>
                  ) : (
                    <a href="#signin" className={button}>
                      Sign in to request
                    </a>
                  )}
                </form>
              </>
            )}
            {i.orders.map((o) => (
              <div
                key={o.id}
                className="mt-5 space-y-3 border-t border-slate-200 pt-5"
              >
                <p className="font-bold">
                  {o.company} · {o.qty} for {money(o.cents * o.qty)}
                </p>
                <p>{names[o.status]}</p>
                {["ready", "checkout"].includes(o.status) && (
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() =>
                      send({ site: i.site, id: o.id, action: "pay" })
                    }
                  >
                    Open Stripe checkout
                  </button>
                )}
                {o.contacts.map((c) => (
                  <div
                    key={c.email}
                    className="rounded-xl bg-slate-50 p-3 text-sm"
                  >
                    <strong className="break-all">{c.email}</strong>
                    <p>{c.details.join(" / ")}</p>
                  </div>
                ))}
                {o.status === "paid" && o.contacts.length < o.qty && (
                  <p>
                    Contact access expired or was withdrawn. Contact support for
                    assistance.
                  </p>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
