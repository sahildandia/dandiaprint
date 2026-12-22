export type ColorMode = "bw" | "color";
export type Sides = "single" | "double";

/** Parse "1-3,5,8-9" into a sorted unique list of pages; null if invalid. */
export function parsePageRange(range: string | null | undefined, totalPages: number): number[] | null {
  if (!range || !range.trim()) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = new Set<number>();
  for (const part of range.split(",")) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) return null;
    const a = parseInt(m[1], 10);
    const b = m[2] ? parseInt(m[2], 10) : a;
    if (a < 1 || b < a || b > totalPages) return null;
    for (let p = a; p <= b; p++) pages.add(p);
  }
  return [...pages].sort((x, y) => x - y);
}

export interface PriceRow {
  color: ColorMode;
  paper_size: string;
  sides: Sides;
  price_per_page_paise: number;
  enabled: boolean;
}

export interface ItemInput {
  totalPages: number;
  color: ColorMode;
  paperSize: string;
  sides: Sides;
  copies: number;
  pageRange?: string | null;
}

export interface ItemPrice {
  pagesPrinted: number;
  pricePerPagePaise: number;
  lineTotalPaise: number;
}

/** Price is per printed page (a sheet side). Double-sided pricing row is per page too. */
export function priceItem(item: ItemInput, rows: PriceRow[]): ItemPrice | { error: string } {
  const pages = parsePageRange(item.pageRange, item.totalPages);
  if (!pages) return { error: "Invalid page range" };
  if (!Number.isInteger(item.copies) || item.copies < 1 || item.copies > 100) return { error: "Copies must be 1-100" };
  const row = rows.find(
    (r) => r.enabled && r.color === item.color && r.paper_size === item.paperSize && r.sides === item.sides,
  );
  if (!row) return { error: "This combination is not offered by the shop" };
  const pagesPrinted = pages.length * item.copies;
  return {
    pagesPrinted,
    pricePerPagePaise: row.price_per_page_paise,
    lineTotalPaise: pagesPrinted * row.price_per_page_paise,
  };
}

export function splitAmounts(subtotal: number, platformFee: number, commissionPercent: number) {
  const commission = Math.round((subtotal * commissionPercent) / 100);
  return {
    total: subtotal + platformFee,
    commission: commission + platformFee,
    shopEarning: subtotal - commission,
  };
}

export const inr = (paise: number) => `₹${(paise / 100).toFixed(2)}`;
