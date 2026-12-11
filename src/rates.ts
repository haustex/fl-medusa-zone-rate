import type { MedusaContainer } from "@medusajs/framework/types"
import { localize, resolveConfig, type ResolvedConfig } from "./lib/config"
import { getProviderConfig } from "./lib/plugin-options"
import { quote } from "./lib/quote"
import type { Estimate, Locale, ZoneRateConfig } from "./lib/types"

/**
 * Official entry point for code outside this plugin that needs the shipping price of ONE item (product feeds,
 * structured data, a shipping estimate on the product page), without a cart:
 *
 *   import { getItemRates } from "medusa-fulfillment-zone-rate/rates"
 *   const rates = getItemRates(container, { item: { weight: 900, length: 30, width: 20, height: 2 }, country_code: "id", currency_code: "idr" })
 *
 * Every number comes from the same `quote()` checkout calls, with the same config, so a feed can never disagree
 * with the cart: chargeable weight (actual vs volumetric, rounded up to whole kg, minimum_kg), minimum_charge and
 * the fixed exchange rate rounded up. Like checkout, an item without weight or without one of its dimensions has no
 * price: the result is an empty list.
 */

/** Weight and dimensions of the item in the config's units; already merged with the product's when you use that fallback */
export type RateItem = { weight?: number | null; length?: number | null; width?: number | null; height?: number | null }

export type ItemRatesInput = {
  item: RateItem
  /** ISO 3166-1 alpha-2 of the destination ("id", "us"), any case */
  country_code: string
  /** Currency the price is wanted in ("idr", "usd"), any case; another currency than the config's needs an exchange rate */
  currency_code: string
  /** Language of the service and zone names. Default "en". */
  locale?: Locale
}

/** The price of one item in one zone of one service */
export type ItemRate = {
  service_id: string
  service_name: string
  zone_id: string
  zone_name: string
  /** Where this zone delivers: ISO 3166-2 province codes ("ID-JT") of a province service; [] = the whole country */
  provinces: string[]
  /** Upper-case ISO country of the destination */
  country_code: string
  chargeable_kg: number
  amount: number
  /** Upper case */
  currency_code: string
  /** Delivery time once shipped, as configured; null when the service has none */
  estimate: Estimate | null
}

/** The same as getItemRates for a config you hold yourself (tests, scripts) */
export function itemRates(config: ZoneRateConfig | ResolvedConfig, input: ItemRatesInput): ItemRate[] {
  const resolved = config.services instanceof Map ? (config as ResolvedConfig) : resolveConfig(config as ZoneRateConfig)
  const country = input.country_code.trim().toLowerCase()
  const locale = input.locale ?? "en"
  const out: ItemRate[] = []
  for (const service of resolved.services.values()) {
    if (service.destination === "province" && service.country !== country) continue
    for (const zone of service.zones) {
      const destinations = [...service.zoneByDestination.entries()].filter(([, z]) => z.id === zone.id).map(([d]) => d)
      if (!destinations.length) continue
      if (service.destination === "country" && !destinations.includes(country)) continue
      const result = quote(resolved, {
        service_id: service.id,
        currency_code: input.currency_code,
        country_code: country,
        province: service.destination === "province" ? destinations[0] : null,
        items: [{ variant_id: "item", quantity: 1, ...input.item }],
      })
      if (!result.ok) continue
      out.push({
        service_id: service.id,
        service_name: localize(service.name, locale),
        zone_id: zone.id,
        zone_name: localize(zone.name, locale),
        provinces: service.destination === "province" ? destinations : [],
        country_code: country.toUpperCase(),
        chargeable_kg: result.chargeable_kg,
        amount: result.amount,
        currency_code: result.currency_code.toUpperCase(),
        estimate: service.estimate ?? null,
      })
    }
  }
  return out
}

/** Shipping prices of one item to a country, per service and zone, from the rate config of this Medusa application; [] without it */
export function getItemRates(container: MedusaContainer, input: ItemRatesInput): ItemRate[] {
  const raw = getProviderConfig(container)
  return raw ? itemRates(raw, input) : []
}
