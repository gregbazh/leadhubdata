import { getSql } from "./db";
import { type Book, type Site, empty, tidy, Problem } from "./local-market";
let ready: Promise<void> | undefined;
export async function access<T>(site: Site, fn: (b: Book) => T) {
  const sql = getSql();
  ready ??= sql
    .query(
      "CREATE TABLE IF NOT EXISTS local_inquiries_v1 (site text PRIMARY KEY, rev bigint NOT NULL DEFAULT 0, data jsonb NOT NULL)",
    )
    .then(() => {})
    .catch((err) => {
      ready = undefined;
      throw err;
    });
  await ready;
  // One small book per service. Compare-and-swap serializes updates across functions.
  for (let n = 0; n < 8; n++) {
    const [row] = await sql.query(
      "SELECT rev,data FROM local_inquiries_v1 WHERE site=$1",
      [site],
    );
    const b: Book = row?.data || empty();
    const before = JSON.stringify(b);
    tidy(b);
    const result = fn(b);
    const data = JSON.stringify(b);
    if (data === before) return result;
    const updated = row
      ? await sql.query(
          "UPDATE local_inquiries_v1 SET data=$2::jsonb,rev=rev+1 WHERE site=$1 AND rev=$3 RETURNING rev",
          [site, data, row.rev],
        )
      : await sql.query(
          "INSERT INTO local_inquiries_v1(site,data) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING RETURNING rev",
          [site, data],
        );
    if (updated.length) return result;
  }
  throw new Problem(
    "Several people are updating this service. Please try again.",
  );
}
