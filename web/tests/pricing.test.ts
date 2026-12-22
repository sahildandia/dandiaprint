import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePageRange, priceItem, splitAmounts } from "../src/lib/pricing.ts";

const rows = [{ color: "bw" as const, paper_size: "A4", sides: "single" as const, price_per_page_paise: 200, enabled: true }];

test("page ranges", () => {
  assert.deepEqual(parsePageRange("1-3,5", 10), [1, 2, 3, 5]);
  assert.equal(parsePageRange("0-2", 10), null);
  assert.equal(parsePageRange("5-3", 10), null);
  assert.equal(parsePageRange("1-11", 10), null);
  assert.equal(parsePageRange("", 3)!.length, 3);
});

test("pricing", () => {
  const p = priceItem({ totalPages: 10, color: "bw", paperSize: "A4", sides: "single", copies: 2, pageRange: "1-3" }, rows);
  assert.deepEqual(p, { pagesPrinted: 6, pricePerPagePaise: 200, lineTotalPaise: 1200 });
  assert.ok("error" in priceItem({ totalPages: 10, color: "color", paperSize: "A4", sides: "single", copies: 1 }, rows));
  assert.ok("error" in priceItem({ totalPages: 10, color: "bw", paperSize: "A4", sides: "single", copies: 0 }, rows));
});

test("split amounts", () => {
  assert.deepEqual(splitAmounts(1000, 200, 10), { total: 1200, commission: 300, shopEarning: 900 });
});
