import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { SITE_URL } from "@/lib/seo";
import services from "@/lib/local-services.json";
import {
  sites,
  Site,
  Problem,
  need,
  offer,
  desk,
  manage,
  intake,
  mine,
  assignedTo,
  namedPartner,
  outcome,
  requestPack,
  begin,
  Input,
} from "@/lib/local-market";
import { access } from "@/lib/local-books";
import { getStripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
function trusted(req: Request, key: string | undefined) {
  if (!key || key.length < 40) return false;
  const got = Buffer.from(req.headers.get("authorization") || "");
  const expected = Buffer.from("Bearer " + key);
  return got.length === expected.length && timingSafeEqual(got, expected);
}
async function buyer() {
  return verifySessionValue((await cookies()).get(SESSION_COOKIE)?.value);
}
async function catalog(user: string | null) {
  return Promise.all(
    sites.map((site) =>
      access(site, (b) => ({
        site,
        label: services[site].label,
        ...offer(b),
        assigned: user ? assignedTo(b, user) : [],
        orders: user ? mine(b, user) : [],
      })),
    ),
  );
}
export async function GET() {
  try {
    const user = await buyer();
    return reply({ signedIn: !!user, items: await catalog(user) });
  } catch {
    return reply({ error: "Inventory unavailable. Please try again." }, 503);
  }
}
async function checkout(site: Site, id: unknown, email: string) {
  const o = await access(site, (b) => begin(b, id, email));
  if (o.url) return { url: o.url };
  const session = await getStripe().checkout.sessions.create(
    {
      mode: "payment",
      customer_email: email,
      client_reference_id: o.id,
      integration_identifier:
        "local_referrals_" +
        o.id
          .replace(/-/g, "")
          .slice(0, 8)
          .replace(/[0-9]/g, (n) => String.fromCharCode(103 + Number(n))),
      metadata: { localOrder: o.id, localSite: site },
      line_items: [
        {
          quantity: o.qty,
          price_data: {
            currency: "usd",
            unit_amount: o.cents,
            product_data: {
              name: "Approved introduction • " + services[site].label,
            },
          },
        },
      ],
      success_url: SITE_URL + "/local-referrals?payment=returned",
      cancel_url: SITE_URL + "/local-referrals",
      expires_at: Math.floor(o.time! / 1000) + 3600,
    },
    { idempotencyKey: "local-referral-" + o.id },
  );
  need(session.url);
  await access(site, (b) => {
    const locked = b.orders.find((x) => x.id === o.id);
    need(locked && locked.status === "checkout");
    locked.session = session.id;
    locked.url = session.url!;
  });
  return { url: session.url };
}
export async function POST(req: Request) {
  try {
    if (
      !req.headers.get("content-type")?.startsWith("application/json") ||
      Number(req.headers.get("content-length")) > 8192
    )
      return reply({ error: "Bad input" }, 400);
    const raw = await req.text();
    if (raw.length > 8192) return reply({}, 413);
    const d: Input = JSON.parse(raw);
    const site = d.site as Site;
    if (trusted(req, process.env.LA_DESK_KEY)) {
      if (d.action !== "inbox") {
        need(sites.includes(site));
        await access(site, (b) => manage(b, d));
      }
      const books = await Promise.all(
        sites.map((site) =>
          access(site, (b) => ({
            site,
            label: services[site].label,
            ...desk(b),
          })),
        ),
      );
      return reply({ books });
    }
    if (!sites.includes(site)) return reply({}, 400);
    if (
      d.action === "submit" ||
      d.action === "withdraw" ||
      d.action === "provider"
    ) {
      if (!trusted(req, process.env["LA_" + site.toUpperCase() + "_KEY"]))
        return reply({}, 403);
      if (d.action === "provider")
        return reply({ partner: await access(site, namedPartner) });
      return reply(await access(site, (b) => intake(b, site, d)));
    }
    if (req.headers.get("origin") !== SITE_URL) return reply({}, 403);
    const user = await buyer();
    if (!user) return reply({ error: "Sign in first." }, 401);
    if (d.action === "outcome") {
      await access(site, (b) => outcome(b, d, user));
      return reply({ ok: true });
    }
    if (d.action === "request") {
      await access(site, (b) => requestPack(b, d, user));
      return reply({ ok: true });
    }
    if (d.action === "pay") return reply(await checkout(site, d.id, user));
    return reply({}, 403);
  } catch (e) {
    if (e instanceof Problem) return reply({ error: e.message }, 409);
    if (e instanceof SyntaxError) return reply({}, 400);
    return reply(
      { error: "Unable to finish. Please try again or contact support." },
      503,
    );
  }
}
