/**
 * Smoke: product_count selector (TPIR-24).
 * Run: env -u DATABASE_URL node --experimental-strip-types scripts/smoke-product-count.mjs
 * Or via tsx if available. Uses dynamic import of compiled-free game via next isn't ideal —
 * this script duplicates the clamp/slice checks + hits API if DEV_URL is set.
 */
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const catalog = JSON.parse(
  await readFile(new URL("../src/lib/productos.json", import.meta.url), "utf8"),
);
const CHOICES = [15, 20, 25, 30];
const DEFAULT = 20;

function clampProductCount(count) {
  const catalogSize = catalog.length;
  const fallback = Math.min(DEFAULT, catalogSize);
  if (typeof count === "number" && CHOICES.includes(count)) {
    return Math.min(count, catalogSize);
  }
  return fallback;
}

function shuffleProductIds(count) {
  const ids = catalog.map((p) => p.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
  }
  return ids.slice(0, clampProductCount(count ?? DEFAULT));
}

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    failed++;
  } else {
    console.log("ok:", msg);
  }
}

assert(catalog.length >= 30, `catalog size ${catalog.length} >= 30`);
assert(clampProductCount(undefined) === 20, "default 20");
assert(clampProductCount(15) === 15, "clamp 15");
assert(clampProductCount(30) === 30, "clamp 30");
assert(clampProductCount(99) === 20, "invalid falls back to 20");
assert(shuffleProductIds(15).length === 15, "shuffle slice 15");
assert(shuffleProductIds(25).length === 25, "shuffle slice 25");
assert(
  clampProductCount(30) <= catalog.length,
  "30 clamped to catalog",
);

const base = process.env.DEV_URL?.replace(/\/$/, "");
if (base) {
  const create = await fetch(`${base}/api/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productCount: 15, playMode: "papel" }),
  });
  const created = await create.json();
  assert(create.ok, `create room ${create.status}`);
  const { code, hostToken } = created;

  const viewRes = await fetch(
    `${base}/api/rooms/${code}?hostToken=${hostToken}`,
  );
  const view = await viewRes.json();
  assert(view.selectedProductCount === 15, `selectedProductCount=15 got ${view.selectedProductCount}`);
  assert(view.productCount === 15, `papel lobby productCount tracks deck (${view.productCount})`);

  const cfg = await fetch(`${base}/api/rooms/${code}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      hostToken,
      action: "config",
      productCount: 25,
      playMode: "papel",
    }),
  });
  const configured = await cfg.json();
  assert(cfg.ok, `config ${cfg.status} ${configured.error ?? ""}`);
  assert(
    configured.selectedProductCount === 25,
    `config → 25 got ${configured.selectedProductCount}`,
  );

  const start = await fetch(`${base}/api/rooms/${code}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      hostToken,
      action: "start",
      productCount: 25,
      playMode: "papel",
    }),
  });
  const started = await start.json();
  assert(start.ok, `start papel ${start.status} ${started.error ?? ""}`);
  assert(started.phase === "guessing", `phase guessing got ${started.phase}`);
  assert(
    started.selectedProductCount === 25,
    `started selected 25 got ${started.selectedProductCount}`,
  );
  assert(
    started.productCount === 25,
    `papel productCount 25 got ${started.productCount}`,
  );

  // Digital: create 20, start needs a player
  const dig = await fetch(`${base}/api/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productCount: 20, playMode: "digital" }),
  });
  const digRoom = await dig.json();
  assert(dig.ok, "create digital");
  const join = await fetch(`${base}/api/rooms/${digRoom.code}/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Ana" }),
  });
  assert(join.ok, "join Ana");
  const digStart = await fetch(`${base}/api/rooms/${digRoom.code}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      hostToken: digRoom.hostToken,
      action: "start",
      productCount: 20,
    }),
  });
  const digStarted = await digStart.json();
  assert(digStart.ok, `digital start ${digStarted.error ?? ""}`);
  // Digital reserves last for tiebreaker → main count 19
  assert(
    digStarted.productCount === 19,
    `digital main rounds 19 got ${digStarted.productCount}`,
  );
  assert(
    digStarted.selectedProductCount === 20,
    `digital selected 20 got ${digStarted.selectedProductCount}`,
  );
} else {
  console.log("(skip API — set DEV_URL to hit running server)");
}

if (failed > 0) {
  console.error(`\n${failed} failure(s)`);
  process.exit(1);
}
console.log("\nall smoke checks passed");
