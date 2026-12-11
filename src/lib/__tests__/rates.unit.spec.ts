import hausKayu from "../../../examples/shipping.config.haus-kayu"
import { resolveConfig } from "../config"
import { quote } from "../quote"
import { itemRates } from "../../rates"
import type { ZoneRateConfig } from "../types"

const raw: ZoneRateConfig = { ...hausKayu, exchange_rates: { usd: { rate: 16500, updated_at: "2026-11-03" } } }
const config = resolveConfig(raw)
const item = { weight: 1050, length: 30, width: 20, height: 2 }

describe("itemRates", () => {
  it("prices one item in every zone of the services that deliver to the country, like checkout", () => {
    const rates = itemRates(raw, { item, country_code: "ID", currency_code: "IDR", locale: "id" })
    const provinceService = [...config.services.values()].find((s) => s.destination === "province")!
    expect(rates.length).toBe(provinceService.zones.length)
    expect(new Set(rates.map((r) => r.service_id))).toEqual(new Set([provinceService.id]))
    for (const r of rates) {
      expect(r.country_code).toBe("ID")
      expect(r.currency_code).toBe("IDR")
      expect(r.chargeable_kg).toBe(2)
      expect(r.provinces.length).toBeGreaterThan(0)
      // the same answer checkout gives for an address in each province of the zone
      for (const province of r.provinces) {
        const q = quote(config, { service_id: r.service_id, currency_code: "idr", country_code: "id", province, items: [{ variant_id: "v", quantity: 1, ...item }] })
        expect(q.ok && q.amount).toBe(r.amount)
        expect(q.ok && q.zone_id).toBe(r.zone_id)
      }
    }
    // every province of the service is in exactly one zone
    const all = rates.flatMap((r) => r.provinces)
    expect(new Set(all).size).toBe(all.length)
    expect(all.length).toBe(provinceService.zoneByDestination.size)
  })

  it("converts at the fixed rate, rounded up, for another currency", () => {
    const rates = itemRates(config, { item, country_code: "us", currency_code: "usd" })
    expect(rates.length).toBeGreaterThan(0)
    for (const r of rates) {
      expect(r).toMatchObject({ country_code: "US", currency_code: "USD", provinces: [], chargeable_kg: 2 })
      const q = quote(config, { service_id: r.service_id, currency_code: "usd", country_code: "us", items: [{ variant_id: "v", quantity: 1, ...item }] })
      expect(q.ok && q.amount).toBe(r.amount)
      expect(Number.isInteger(r.amount)).toBe(true)
    }
  })

  it("has no price for an item without weight or without a dimension, for a country nobody ships to, or without an exchange rate", () => {
    expect(itemRates(config, { item: { weight: 900 }, country_code: "id", currency_code: "idr" })).toEqual([])
    expect(itemRates(config, { item: { ...item, weight: null }, country_code: "id", currency_code: "idr" })).toEqual([])
    expect(itemRates(config, { item, country_code: "de", currency_code: "idr" })).toEqual([])
    expect(itemRates(hausKayu, { item, country_code: "us", currency_code: "eur" })).toEqual([])
  })

  it("names services and zones in the asked language and passes the estimate on", () => {
    const [en] = itemRates(config, { item, country_code: "id", currency_code: "idr" })
    const [id] = itemRates(config, { item, country_code: "id", currency_code: "idr", locale: "id" })
    expect(typeof en.service_name).toBe("string")
    expect(id.zone_id).toBe(en.zone_id)
    expect(en.estimate).toEqual(config.services.get(en.service_id)!.estimate ?? null)
  })
})
