import type { Knex } from "@medusajs/framework/mikro-orm/knex"
import type { RateItem } from "../rates"

const FIELDS = ["weight", "length", "width", "height"] as const

/**
 * Weight and dimensions of published variants as checkout reads them: the variant's own value, else (with
 * `productFallback`) the product's; 0 counts as empty. Unknown ids and variants of unpublished products are left out.
 */
export async function variantItems(pg: Knex, variantIds: string[], productFallback: boolean): Promise<Map<string, RateItem>> {
  const ids = Array.from(new Set(variantIds.filter(Boolean)))
  if (!ids.length) return new Map()
  const value = (f: (typeof FIELDS)[number]) => (productFallback ? `coalesce(nullif(v.${f}, 0), nullif(p.${f}, 0))` : `nullif(v.${f}, 0)`)
  const rows = (await pg("product_variant as v")
    .join("product as p", "p.id", "v.product_id")
    .whereIn("v.id", ids)
    .whereNull("v.deleted_at")
    .whereNull("p.deleted_at")
    .where("p.status", "published")
    .select("v.id", ...FIELDS.map((f) => pg.raw(`${value(f)} as ${f}`)))) as ({ id: string } & Record<(typeof FIELDS)[number], number | string | null>)[]
  return new Map(rows.map((r) => [r.id, Object.fromEntries(FIELDS.map((f) => [f, r[f] === null ? null : Number(r[f])])) as RateItem]))
}
