# Trait Pack: Vacation Ownership & Timeshare Physics

**Trait ID:** `vacation_ownership`  
**Activate When:** Traveler owns or is borrowing/renting timeshare points, club points, fractional shares, or deeded weeks (e.g., Marriott Vacation Club / Abound, Vistana, Hilton Grand Vacations, Disney Vacation Club, Wyndham, WorldMark, Holiday Inn Club, RCI, or Interval International).

---

## 1. Economic Model: Sunk Dues vs. Marginal Effective Cost

Standard hotel search breaks for vacation owners because annual maintenance fees are **sunk commitments**, while points carry **expiration cliffs and opportunity value**:

1. **Dual Valuation on the `Effective Cost` X-Axis:**
   - **Marginal Out-of-Pocket Cash (`effectiveCostCash`):** Display actual incremental cash required at booking/check-in (transient occupancy taxes, resort fees if applicable to exchanges/guests, parking, exchange/guest fees, plus cash bridge nights). For direct home/club bookings, marginal room cash is often near `$0`–`$50/nt` in local occupancy tax.
   - **Economic Opportunity Cost (`impliedPointValue`):** Track implied value per point (typically anchored to the owner's annual maintenance-fee-per-point baseline or verified rental market floor) inside `LOD 2` and Advisor/Owner breakdowns so the owner sees whether a redemption is **value-accretive** (e.g., saving `$650/nt` cash for `$240/nt` in maintenance-fee equivalent) or **value-dilutive** (e.g., trading club points into hotel loyalty points or gift cards at steep value loss).
2. **Never Isolate the Villa from the Whole Trip:**
   - Keep commercial flights, rental cars, grocery delivery, excursions, and **cash/hotel bridge nights** on the same 4D Mosaic and Trip Dock so total vacation spend is optimized end-to-end.

---

## 2. FIFO Restricted-Currency Burn Order

Owners frequently hold multiple buckets of points/weeks with different survival rules. Unless the owner overrides, prioritize spending in strict **First-Expiring / Most-Restricted (FIFO)** order:

1. **Holding Account / Restricted Cancellation Points** (typically expire at Use Year end and restricted to 30–120 day short-notice windows; cannot be banked).
2. **Expiring Banked, Transferred, or Extended Points** (already rolled over once; usually forfeited permanently if unused by Use Year end).
3. **Current Use Year Points Past Their Banking Deadline** (use-or-lose within current Use Year; evaluate rental or hotel-point conversion only as a forfeiture-prevention backstop).
4. **Current Use Year Points Eligible for Banking** (preserve if cash rates are unusually cheap).
5. **Owner Discounted Cash Rates vs. Borrowing Next Year's Points** (compare owner cash discount—often 25%–50% off rack—against borrowing from next year's point allocation).

---

## 3. Booking Window & Point-Chart Arbitrage Tactics

1. **Release-Window Scarcity Anchoring:**
   - Peak school-break ski, beach, and holiday villas (2BR/3BR and oceanfront categories) frequently sell out within minutes or hours of the **Home Resort (13–12 month)** or **Club/Network (12–7 month)** release window. Make villa dates the **#1 Scarcity Anchor** before locking non-refundable airfare.
2. **Weekday Points + Weekend Bridge ("Sun–Thu Arbitrage"):**
   - Most vacation club point charts charge significantly higher points for **Friday and Saturday nights** than Sunday–Thursday nights.
   - Automatically model and surface a **Split-Funding or Split-Stay comparison** at `LOD 2–3`:
     - *Option A (Pure Club Points):* All 7 nights on Club Points (zero hotel move, higher point burn).
     - *Option B (Same-Resort Cash Bridge):* Sun–Thu on Club Points + Fri–Sat booked via Owner Cash Rental Discount and linked via resort room-continuity request.
     - *Option C (Two-Neighborhood Split):* 5 nights Sun–Thu at a spacious beach/mountain club villa + 2 weekend nights at a walkable city/boutique hotel on hotel loyalty points or Free Night Awards.
3. **Lock-Off & Exchange Multiplier (Interval International / RCI):**
   - If the owner holds a **Lock-Off Villa** (e.g., 2BR that splits into a full 1BR + a Studio), evaluate locking off and depositing one or both halves into an exchange network (Interval International / RCI) during high Travel Demand Index (TDI) weeks to stretch 1 week of ownership into up to 2 weeks of stays, factoring in exchange fees, upgrade fees, and Guest Certificate fees.
4. **Short-Notice Discount & Waitlist Sniping:**
   - Inside 30–60 days of departure, check tier-eligible **Last-Minute Point Discounts** and active cancellation churn (when other owners cancel before penalty cutoffs at 61/31 days out). Configure Oasis background watchers to alert on newly dropped nights that complete a fragmented stay.

---

## 4. Villa Lifestyle & Group Geometry

- **Kitchen & Laundry Adjustments:** Recognize unit type (`Studio/Guest Room` mini-kitchenette vs. `1BR/2BR/3BR Villa` full kitchen + in-unit washer/dryer). Adjust packing guides (pack ~50% fewer clothes), schedule optional grocery delivery / private chef arrival night, and lower projected daily breakfast/snack dining spend in the budget model.
- **Strict Occupancy & Bedroom Fairness:** Enforce fire-code max occupancy (including infants!) as a Tier 1 binary filter. For multi-couple or multi-generational groups sharing a 2BR/3BR villa, track bedroom equity (Master King vs. Lock-Off Queen/Sofa Sleeper) in the Neutral Group Mediator when splitting shared trip expenses or alternating rooms across stops.
- **Presentation / Sales Tour Guardrail:** Note optional owner-update / concierge preview offers neutrally; never schedule a timeshare presentation onto an itinerary unless the traveler explicitly opts in for the incentive credit.
