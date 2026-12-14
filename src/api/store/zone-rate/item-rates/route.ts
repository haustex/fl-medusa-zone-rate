import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { Knex } from "@medusajs/framework/mikro-orm/knex"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { resolveConfig } from "../../../../lib/config"
import { getProviderConfig } from "../../../../lib/plugin-options"
import { variantItems } from "../../../../lib/variant-items"
import { itemRates, type ItemRate } from "../../../../rates"
import { requestLocale } from "../../../zone-rate-http"

/** Variants per request */
const MAX_VARIANTS = 100

/**
 * Shipping price of ONE unit of each variant to a country, per service and zone, for a storefront that shows or
 * publishes it outside checkout (structured data, an estimate on the product page):
 *
 *   GET /store/zone-rate/item-rates?variant_id=variant_1,variant_2&country_code=us&currency=usd
 *   → { rates: { variant_1: [{ service_id, service_name, zone_id, zone_name, provinces, country_code,
 *                              chargeable_kg, amount, currency_code, estimate }, …], variant_2: [] } }
 *
 * The numbers are those of `getItemRates` (medusa-fulfillment-zone-rate/rates), so of checkout. A variant checkout
 * would refuse (no weight, a missing dimension), an unknown id or one of an unpublished product has an empty list.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "")
  const raw = req.query.variant_id
  const ids = Array.from(new Set((Array.isArray(raw) ? raw : [raw]).flatMap((v) => text(v).split(",")).map((v) => v.trim()).filter(Boolean)))
  const country = text(req.query.country_code).toLowerCase()
  const invalid = (message: string) => res.status(400).json({ type: "invalid_data", message })
  if (!ids.length) return invalid("variant_id is required (one id, or several separated by commas)")
  if (ids.length > MAX_VARIANTS) return invalid(`at most ${MAX_VARIANTS} variants per request`)
  if (!/^[a-z]{2}$/.test(country)) return invalid("country_code is required (ISO 3166-1 alpha-2, e.g. us)")

  const rates: Record<string, ItemRate[]> = Object.fromEntries(ids.map((id) => [id, []]))
  const config = getProviderConfig(req.scope)
  if (config) {
    const resolved = resolveConfig(config)
    const currency = text(req.query.currency).toLowerCase() || resolved.currency
    const pg: Knex = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
    const items = await variantItems(pg, ids, resolved.product_fallback)
    for (const [id, item] of items) rates[id] = itemRates(resolved, { item, country_code: country, currency_code: currency, locale: requestLocale(req) })
  }
  res.setHeader("Cache-Control", "public, max-age=300")
  res.json({ rates })
}
