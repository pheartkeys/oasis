# Oasis Partner Member Overlay Specification

**Purpose:** Defines how enterprise hospitality brands, vacation ownership clubs, airlines, financial card ecosystems, or corporate travel programs plug a **Member Overlay Cartridge** into Oasis while keeping Oasis an open, multi-vertical public platform.

---

## 1. Non-Silo Principle ("Enrich, Don't Wall Off")

A Partner Overlay **adds** member intelligence onto Oasis's open 4D Spatial Mosaic rather than hiding the rest of the travel world:
- Member resorts/flights/rates receive verified **Member Inventory Badges**, accurate **Point / Benefit Math**, and a configurable **Tier 2 Priority Boost** when they genuinely save money or unlock elite perks.
- Open-market flights, independent boutique stays, local restaurants, cruises, and experiences remain discoverable on the exact same canvas so members can plan their *complete* door-to-door trip in one place.
- Users can toggle the HUD scope pill at any time between **`All Open Market + Member Perks`** (default) and **`Member Portfolio Only`** (focused club/catalog exploration).

---

## 2. Required Partner Cartridge Contract

Every file in `partners/<brand-slug>.md` defines six structured integration hooks:

1. **Identity & Tier Schema:** Member tier levels, linked loyalty status mappings, Use Year / anniversary dates, and point/certificate bucket types (`current`, `banked`, `borrowed`, `holding`, `certificates`).
2. **Booking Windows & Eligibility Rules:** Exact advance-booking horizons (e.g., 13-mo, 12-mo, 10-mo, 60-day discount windows), minimum-night requirements by tier, and resale vs. direct restrictions where applicable.
3. **Effective Cost & Point Valuation Formula:** How member currencies convert into marginal out-of-pocket cash (`effectiveCost`) and opportunity-cost baselines on the X-axis, including warning thresholds for low-value conversions.
4. **Proactive Watcher Triggers:** Brand-specific calendar cliffs (banking deadlines, week-election deadlines, certificate expirations, 61-day cancellation churn windows) monitored by Oasis's background daemons.
5. **Hybrid Bridging Patterns:** How partner inventory combines cleanly with sister-brand loyalty programs (e.g., Vacation Club Points + Hotel Loyalty Points + Owner Cash Discounts) and commercial transport.
6. **UI & Attribution Tokens:** Brand-accurate `LOD 1–3` badge labels and `"Why this tile is big"` explainability templates, plus optional co-branded Frontstage theme accents when launched from a partner portal.
