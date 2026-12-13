import { strict as assert } from "node:assert";
import {
  intake,
  manage,
  desk,
  mine,
  offer,
  empty,
  requestPack,
  begin,
  settle,
  tidy,
} from "../src/lib/local-market";

const b = empty();
const add = (i: number, market = true) =>
  intake(b, "clipday", {
    action: "submit",
    receipt: String(i).padStart(64, "a"),
    email: "customer" + i + "@example.com",
    contact: true,
    market,
    choices: [0, 1, 1, 1, 0, 2],
    counts: [],
    checks: [],
  });
const withdraw = (i: number) =>
  intake(b, "clipday", {
    action: "withdraw",
    receipt: String(i).padStart(64, "a"),
  });
const plans = [
  { qty: 1, cents: 3500 },
  { qty: 2, cents: 2900 },
];
add(1, false);
add(2);
add(3);
add(3);
assert.equal(b.leads.length, 3);
assert.equal(offer(b).available, 0);
assert(!JSON.stringify(desk(b)).includes("digest"));
assert.throws(() =>
  manage(b, { action: "prices", plans, ids: [b.leads[2].id] }),
);
assert.throws(() =>
  manage(b, { action: "prices", plans: [{ qty: 1, cents: 0 }], ids: [] }),
);
manage(b, { action: "prices", plans, ids: [b.leads[0].id] });
assert.equal(offer(b).available, 1);
assert.equal(offer(b).plans.length, 1);
add(4);
assert.equal(offer(b).available, 1);
manage(b, { action: "prices", plans, ids: [b.leads[0].id], auto: true });
add(5);
withdraw(5);
assert.equal(offer(b).available, 2);
assert(!JSON.stringify(offer(b)).includes("customer"));
manage(b, { action: "partner", company: "Test business" });
add(6);
assert.equal(b.leads[0].state, "assigned");
assert.equal(offer(b).available, 2);
const buyer = "buyer@example.com";
const d = { terms: true, company: "Test business", qty: 2, cents: 2900 };
assert.throws(() => requestPack(b, { ...d, cents: 5 }, buyer));
requestPack(b, d, buyer);
const id = b.orders[0].id;
assert.throws(() => begin(b, id, buyer));
manage(b, { action: "reserve", id });
assert.equal(offer(b).available, 0);
for (const lead of b.orders[0].ids)
  manage(b, { action: "approve", permission: true, id, lead });
assert.throws(() => begin(b, id, "wrong@example.com"));
assert.equal(begin(b, id, buyer).qty, 2);
assert.equal(mine(b, buyer)[0].contacts.length, 0);
b.orders[0].session = "cs_test";
const mismatch = structuredClone(b);
settle(mismatch, id, "cs_test", "paid", 123, "usd");
assert.equal(mine(mismatch, buyer)[0].contacts.length, 0);
for (let i = 0; i < 2; i++) settle(b, id, "cs_test", "paid", 5800, "usd");
assert.equal(mine(b, buyer)[0].contacts.length, 2);
assert.equal(mine(b, "other@example.com").length, 0);
withdraw(3);
assert.equal(mine(b, buyer)[0].contacts.length, 1);
manage(b, { action: "pause" });
assert.equal(b.auto, false);
b.leads.forEach((l) => (l.created -= 31 * 86400000));
tidy(b);
assert.equal(mine(b, buyer)[0].contacts.length, 0);
console.log(
  "Passed opt-in, single and pack prices, holds, authorization, settlement, withdrawal and expiry checks.",
);

import { assignedTo, namedPartner, outcome } from "../src/lib/local-market";
const routed = empty();
const partner = "provider@example.com";
const route = {
  action: "partner",
  company: "Test operator",
  email: partner,
  basis: 1250,
  verified: true,
};
manage(routed, route);
const request = {
  action: "submit",
  contact: true,
  receipt: "f".repeat(64),
  choices: [0, 1, 0, 0, 0, 0],
  counts: [],
  checks: [],
  email: "client@example.com",
  market: true,
};
intake(routed, "clipday", request);
assert.equal(routed.leads[0].state, "review");
assert.equal(assignedTo(routed, partner).length, 0);
const permission = namedPartner(routed)?.id;
assert.throws(() =>
  intake(routed, "clipday", {
    ...request,
    email: "consent@example.com",
    receipt: "e".repeat(64),
    permission: "stale",
  }),
);
intake(routed, "clipday", {
  ...request,
  email: "consent@example.com",
  receipt: "e".repeat(64),
  permission,
});
const assigned = assignedTo(routed, partner);
assert.equal(assigned.length, 1);
assert.equal(assignedTo(routed, "different@example.com").length, 0);
assert.equal(offer(routed).available, 0);
manage(routed, { ...route, basis: 2000 });
const report = { status: "paid", amount: 12000, id: assigned[0].id };
assert.throws(() => outcome(routed, report, "different@example.com"));
outcome(routed, report, partner);
assert.equal(assignedTo(routed, partner)[0].fee, 1500);
assert.throws(() => outcome(routed, report, partner));
console.log(
  "Passed named approval, stale routes, partner isolation and fee snapshots.",
);
