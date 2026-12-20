# Partner Member Overlay: Marriott Vacation Club (Abound by Marriott Vacations)

**Overlay ID:** `partner:mvc_abound`  
**Ecosystem Scope:** Marriott Vacation Club, Sheraton Vacation Club, Westin Vacation Club (Vistana Signature Network), Ritz-Carlton Club access via Abound, Marriott Bonvoy Elite cross-benefits, and Interval International exchanges.  
**Rollout Verification Note:** Marriott Vacation Club expanded Abound from 5 to 7 benefit tiers (`Reserve` and `Pinnacle` added above `Chairman's Club`) with phased benefit rollouts spanning Summer/Fall 2026 through Q1 2027. Always verify the owner's active account benefit effective dates and whether points are developer-qualifying vs. resale-restricted when applying Reserve/Pinnacle or Abound-specific perks.

---

## 1. Abound 7-Tier Benefit & Window Matrix (2026–2027 Reference)

Use the member's linked `benefitLevel` and `useYearEnd` to parameterize booking windows, banking alerts, last-minute discounts, and Marriott Bonvoy Elite perks:

| Benefit Level | Annual Club Points | Linked Marriott Bonvoy Status | 13-Mo MVC / 12-Mo Vistana Window | Banking Deadline (Prior to Use Year End) | Last-Minute Point Discount (30–60 Days Out) | Owner Cash Rental Discount | Bonvoy Trade Cap & Typical Ratio |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Owner** | `< 4,000` | Gold Elite | `5+ nights` (`1+ nt` at 10 mo) | `6 months` (valid 1 yr) | None | ~`25% off` | Up to `50%` (`45:1`) |
| **Select** | `4,000–6,999` | Platinum Elite | `3+ nights` (`1+ nt` at 10 mo) | `6 months` (valid 1 yr) | ~`25% off` (30–60d window*) | ~`25% off` | Up to `50%` (`45:1`) |
| **Executive** | `7,000–9,999` | Platinum Elite | `1+ nights` (13 mo Luxury access) | `4 months` (valid 1 yr) | ~`30% off` (30–60d window*) | ~`30% off` | Up to `65%` (`50:1`) |
| **Presidential** | `10,000–14,999` | Titanium Elite | `1+ nights` | `4 months` (valid 1.5 yrs) | ~`35% off` (within 60d) | ~`35% off` | Up to `65%` (`55:1`) |
| **Chairman's Club** | `15,000–29,999` | Titanium Elite | `1+ nights` + Pref. Waitlist (P3) | `2 months` (valid 2 yrs) | ~`40% off` (within 60d) | ~`35%–40% off` | Up to `75%` (`55:1`) |
| **Reserve** *(2026+)* | `30,000–49,999` (Dev-qualifying) | Titanium Elite | `1+ nights` + Pref. Waitlist (P2) | `1 month` (valid 2 yrs; 75% auto-bank opt-in*) | ~`45% off` (within 60d) | ~`35%–45% off` | Up to `85%` (`65:1`) |
| **Pinnacle** *(2026+)* | `50,000+` (Dev-qualifying) | Titanium Elite | `1+ nights` + Pref. Waitlist (P1) | `14 days` (valid 2 yrs; 100% auto-bank opt-in*) | ~`50% off` (within 60d) | ~`35%–50% off` | Up to `100%` (`75:1`) |

*\*Note: Confirm 30-day vs. 60-day discount window and 2027 late-banking / auto-banking / 120-day Pinnacle Holding Account activation against the member's live Abound dashboard.*

---

## 2. Abound + Bonvoy + Open-Market Spatial Mosaic Rules

When `partner:mvc_abound` is active on an Oasis `TripRoom`, wire the 4D Mosaic as follows:

1. **Unified Three-Ring Inventory on One Canvas:**
   - **Ring 1 (Club Villas):** MVC, Sheraton, Westin, and eligible Ritz-Carlton Club villas priced in **Abound Club Points** (and/or Deeded Week occupancy), badged `Abound Villa · [Points] pts` + marginal local tax estimate.
   - **Ring 2 (Marriott Bonvoy Hotel Bridge):** Full-service Marriott Bonvoy properties (St. Regis, Ritz-Carlton, JW Marriott, Autograph, Westin, Marriott) automatically reflecting the owner's **linked Bonvoy Elite tier** (`Gold`, `Platinum`, or `Titanium`—e.g., 4 PM late checkout subject to resort rules, elite welcome breakfast for Platinum+, 5th-Night-Free on Bonvoy point redemptions, plus Owner Cash Rental Discounts at participating Vacation Club properties).
   - **Ring 3 (Open Travel Ecosystem):** Non-Marriott boutique hotels (in destinations without MVC/Bonvoy footprint), commercial flights/charters, rental cars, cruises, restaurants, and local experiences—so the owner plans multi-stop trips (e.g., *5 nights at Marriott's Maui Ocean Club + inter-island flight + 3 nights eco-lodge on Kauai or Big Island*) without leaving Oasis.
2. **Smart Valuation & Bonvoy Conversion Guardrail:**
   - Reference maintenance-fee context (~`$0.8148` per Abound Club Point in 2026 plus annual Club Dues of ~`$230–$295` by tier) when scoring redemption efficiency.
   - **Value Warning:** Converting Club Points to Marriott Bonvoy points (`45:1` to `75:1`) generally yields substantially lower value per dollar of maintenance dues than booking Abound villas or renting points. Surface Bonvoy conversion primarily when salvaging unbankable points approaching Use Year expiration, or when topping off a high-value 5th-Night-Free Bonvoy stay.
3. **Sun–Thu Club Points + Weekend Bridge Modeling:**
   - Automatically compare full-week Club Point stays against **Sun–Thu Abound Villa + Fri/Sat Owner Rental Discount or Bonvoy Points/FNA stay**, displaying point savings and room-move trade-offs clearly inside `LOD 2–3`.
4. **Enrolled Deeded Week Three-Way Arbitrage:**
   - For owners with Enrolled Deeded Weeks, compare prior to the annual election deadline (`Sept 30`, `Oct 31`, or `Nov 30` of the prior year by tier):
     1. *Occupy Home Week* (highest certainty for peak holiday/ski/Hawaii weeks at 13+ months).
     2. *Elect Abound Club Points* (flexibility across 90+ club resorts, variable unit sizes, and shorter stays).
     3. *Lock-Off & Deposit to Interval International* (splitting a 2BR lock-off into a 1BR + Studio to request two separate 7-night exchanges, placing ongoing II searches up to 24 months out).

---

## 3. Proactive Abound Concierge Watchers

Automatically register these background watchers in Oasis when an MVC owner profile is active:
- **Banking Cliff Alerts:** Trigger proactive alerts `30 days` and `7 days` prior to the owner's tier-specific banking deadline (`6 mo`, `4 mo`, `2 mo`, `1 mo`, or `14 days` before Use Year end) with 3 concrete options: *Book a shortlisted trip*, *Bank points*, or *Check enrolled election deadlines*.
- **Holding Account Rescue:** If a late cancellation (`< 60 days` prior to arrival) moves points into a **60-day Holding Account** (`120-day` for Pinnacle), immediately surface a curated mosaic of eligible short-notice getaways and Interval International / Explorer Collection options before Use Year forfeiture.
- **60-Day / 30-Day Re-Pricing Sniping:** For trips booked within the member's Last-Minute Discount window (`25%–50% off`) where non-locked availability still exists, alert the owner to re-price/capture point savings while respecting Holding Account rules!
- **Preferred Waitlist & 61-Day Churn Watcher:** Watch target high-demand resorts right around the **61-day pre-arrival window** (when other owners cancel to avoid Holding Account penalties) and leverage Chairman's Club / Reserve / Pinnacle Preferred Waitlist priority (`Pref. 3 / 2 / 1`).
