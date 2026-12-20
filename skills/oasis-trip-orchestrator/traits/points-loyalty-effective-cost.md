# Trait Pack: Points, Loyalty & Effective Cost Physics

**Trait ID:** `points_loyalty`  
**Activate When:** Traveler holds transferable bank points (Chase UR, Amex MR, Bilt, Capital One, Citi, Wells Fargo), airline miles, hotel points/Free Night Awards (Bonvoy, Hyatt, Hilton, IHG), statement credits, or elite status.

## Core Rules
1. **Effective Cost X-Axis Netting:** Compute `effectiveCost = cashOutOfPocket - applicableStatementCredits - quantifiedElitePerksValue` (e.g., complimentary breakfast for 2, waived resort fees on award stays, free checked bags, $100 FHR/Virtuoso property credit), tracking redeemed points separately at transparent cents-per-point (`cpp`) hurdle rates.
2. **Irreversible Transfer Gate (Tier 3 Confirmation):** Never instruct or execute a bank-to-airline/hotel point transfer until live award space is verified at `LOD 3+` (checking for "phantom award availability").
3. **Sweet-Spot & Multi-Night Multipliers:** Automatically check 4th/5th-night-free award rules (Marriott Bonvoy 5th night free, Hilton 5th night free for elites, Citi/IGH 4th night free), expiring Free Night Certificates (and top-off caps), and airline stopover rules before splitting stays.
