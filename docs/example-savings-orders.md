# Example High-Savings Orders & Verified Optimization Scenarios

All prices and availability below are from the captured Taco Bell store menu (**Store `042578`**), verified independently against both a manual menu audit and the brute-force oracle in `tools/test-optimization-scenarios.mjs`.

> **Note on duplicate box names:** Store `042578` carries two versions of **Classic Luxe Box™** ($5.00) — one with a Cinnamon Twists / Chips side slot, and a Chips-only variant (Chips and Nacho Cheese Sauce or Chips and Guacamole) — and two versions of **Supreme Luxe Box™** ($7.00): a customizable version (Beef, Chicken, or Black Bean Chalupa Supreme + Cinnamon Twists / Chips) and a fixed Chicken Chalupa Supreme version. Where relevant, the descriptions below specify which variant is used.

---

## 1. High-Savings Real-World Taco Bell Orders

### Quick Comparison

| # | Order Type | Baseline Cost | Optimal Cost | Savings |
|---|---|---:|---:|---:|
| **1** | Solo Iced Coffee Lunch | $14.36 | **$5.00** | **$9.36 (65.2%)** |
| **2** | Solo Chalupa & Freeze Cravings Feast | $18.75 | **$7.80** | **$10.95 (58.4%)** |
| **3** | Crispy Chicken Nugget Fan Feast | $18.95 | **$12.69** | **$6.26 (33.0%)** |
| **4** | Duo Date Night (Beef + Veggie) | $36.40 | **$15.10** | **$21.30 (58.5%)** |
| **5** | Bad Combo Repack: 2 Chicken Chalupas Combo | $18.98 | **$12.39** | **$6.59 (34.7%) + free Twists** |
| **6** | Bad Combo Repack: Chicken Quesadilla Combo | $18.77 | **$12.39** | **$6.38 (34.0%)** |
| **7** | Bad Combo Repack: 3 Crunchy Tacos Combo | $16.87 | **$9.18** | **$7.69 (45.6%)** |
| **8** | 4-Person Game-Day Watch Party | $57.82 | **$24.00** | **$33.82 (58.5%)** |
| **9** | 12-Taco Supreme Variety Party Order | $41.88 | **$33.99** | **$7.89 (18.8%)** |

---

### Detailed Breakdowns

#### 1. Solo Iced Coffee Lunch — **Save $9.36 (65.2%)**
- **Requested items (standalone total: $14.36):**
  - 1× Beefy 5-Layer Burrito ($4.39)
  - 1× Soft Taco ($1.99)
  - 1× Cinnamon Twists ($2.99)
  - 1× Iced Cinnabon Delights® Coffee - Regular ($4.99)
- **Optimal plan ($5.00):**
  - 1× **Classic Luxe Box™** (Cinnamon Twists variant, $5.00) with Soft Taco (+$0.00) and Iced Cinnabon Delights® Coffee - Regular (+$0.00)
- **Bonus items:** None — exact 4-item match (paying $0.01 more than the iced coffee alone covers the entire meal).

#### 2. Solo Chalupa & Freeze Cravings Feast — **Save $10.95 (58.4%)**
- **Requested items (standalone total: $18.75):**
  - 1× Chalupa Supreme ($5.19)
  - 1× Beefy 5-Layer Burrito ($4.39)
  - 1× Crunchy Taco ($1.99)
  - 1× Cinnamon Twists ($2.99)
  - 1× Wild Strawberry Freeze - Regular ($4.19)
- **Optimal plan ($7.80):**
  - 1× **Supreme Luxe Box™** (customizable, $7.00) with Beef Chalupa Supreme (+$0.00) and Wild Strawberry Freeze - Regular (+$0.80)
- **Bonus items:** None — exact 5-item match.

#### 3. Crispy Chicken Nugget Fan Feast — **Save $6.26 (33.0%)**
- **Requested items (standalone total: $18.95):**
  - 1× 5 Piece Crispy Chicken Nuggets with Hidden Valley® Diablo Ranch Sauce ($4.99)
  - 1× Diablo Ranch Crispy Chicken Crunchwrap Slider ($2.99)
  - 1× Nacho Cheese Doritos® Locos Tacos ($2.99)
  - 1× Nacho Fries with Nacho-Cheese Sauce ($3.49)
  - 1× Strawberry Passionfruit Agua Refresca - Medium ($4.49)
- **Optimal plan ($12.69):**
  - 1× **Crispy Chicken Nuggets Deluxe Combo** ($11.99) with Strawberry Passionfruit Agua Refresca - Medium (+$0.70)
- **Note:** With a Large Fountain Drink ($2.79 standalone) instead of Agua Refresca, the combo is $11.99 vs $17.25 standalone — **saving $5.26 (30.5%)**.
- **Bonus items:** None — exact match.

#### 4. Duo Date Night (Beef + Veggie with Upgraded Drinks) — **Save $21.30 (58.5%)**
- **Requested items (standalone total: $36.40):**
  - 1× Chalupa Supreme ($5.19) + 1× Black Bean Chalupa Supreme ($5.19)
  - 2× Beefy 5-Layer Burrito ($8.78)
  - 1× Crunchy Taco ($1.99) + 1× Soft Taco ($1.99)
  - 2× Cinnamon Twists ($5.98)
  - 1× Strawberry Passionfruit Agua Refresca - Medium ($4.49) + 1× Large Fountain Drink ($2.79)
- **Optimal plan ($15.10):**
  - 1× **Supreme Luxe Box™** (customizable, $7.00) with Black Bean Chalupa Supreme (+$0.00), Soft Taco (+$0.00), and Strawberry Passionfruit Agua Refresca - Medium (+$0.90) = **$7.90**
  - 1× **Supreme Luxe Box™** (customizable, $7.00) with Beef Chalupa Supreme (+$0.00), Crunchy Taco (+$0.00), and Large Fountain Drink (+$0.20) = **$7.20**
- **Bonus items:** None — exact 10-item match.

#### 5. Bad Combo Repack: 2 Chicken Chalupas Supreme Combo — **Save $6.59 (34.7%) + Free Twists**
- **Original cart ($18.98; $19.55 standalone):**
  - 1× 2 Chicken Chalupas Supreme Combo ($14.59) — swapped to 2× Beef Chalupa Supreme, 1× Crunchy Taco, and 1× Large Fountain Drink
  - 1× Beefy 5-Layer Burrito ($4.39)
- **Optimal plan ($12.39):**
  - 1× **Supreme Luxe Box™** (customizable, $7.00) with Beef Chalupa Supreme (+$0.00) and Large Fountain Drink (+$0.20) = **$7.20**
  - 1× **Chalupa Supreme** standalone = **$5.19**
- **Bonus items:** **1× FREE Cinnamon Twists** ($2.99 value) included in the box. *(Even without the burrito in the cart, this repack saves $2.20 vs the $14.59 combo alone while adding a free Beefy 5-Layer Burrito and free Cinnamon Twists.)*

#### 6. Bad Combo Repack: Chicken Quesadilla Combo — **Save $6.38 (34.0%)**
- **Original cart ($18.77; $19.35 standalone):**
  - 1× Chicken Quesadilla Combo ($11.39) — Chicken Quesadilla, Crunchy Taco, and Large Fountain Drink
  - 1× Beefy 5-Layer Burrito ($4.39)
  - 1× Cinnamon Twists ($2.99)
- **Optimal plan ($12.39):**
  - 1× **Chicken Quesadilla** standalone = **$7.19**
  - 1× **Classic Luxe Box™** (Cinnamon Twists variant, $5.00) with Large Fountain Drink (+$0.20) = **$5.20**
- **Bonus items:** None — exact 1-for-1 match. *(The same unbundling pattern reduces Crunchwrap Supreme® Combo + Beefy 5-Layer Burrito + Cinnamon Twists from $18.37 to $12.39 — saving $5.98 / 32.6%.)*

#### 7. Bad Combo Repack: 3 Crunchy Tacos Combo — **Save $7.69 (45.6%)**
- **Original cart ($16.87; $16.14 standalone):**
  - 1× 3 Crunchy Tacos Combo ($9.49) — 3× Crunchy Taco and 1× Large Fountain Drink
  - 1× Beefy 5-Layer Burrito ($4.39)
  - 1× Cinnamon Twists ($2.99)
- **Optimal plan ($9.18):**
  - 1× **Classic Luxe Box™** (Cinnamon Twists variant, $5.00) with Large Fountain Drink (+$0.20) = **$5.20**
  - 2× **Crunchy Taco** standalone ($1.99 each) = **$3.98**
- **Bonus items:** None — exact 6-item match, and $0.31 cheaper than the 3 Crunchy Tacos Combo alone.

#### 8. 4-Person Game-Day Watch Party — **Save $33.82 (58.5%)**
- **Requested items (18 items; $57.82 standalone, or $52.29 with a Taco & Burrito Cravings Pack + extras):**
  - 2× Chalupa Supreme ($10.38)
  - 4× Beefy 5-Layer Burrito ($17.56)
  - 4× Crunchy Taco ($7.96)
  - 4× Cinnamon Twists ($11.96)
  - 4× Medium Fountain Drink ($9.96)
- **Optimal plan ($24.00):**
  - 2× **Supreme Luxe Box™** (customizable, $7.00 each) = **$14.00**
  - 2× **Classic Luxe Box™** (Cinnamon Twists variant, $5.00 each) = **$10.00**
- **Bonus items:** None — exact 18-item match, saving **$28.29 (54.1%)** even compared to buying a Taco & Burrito Cravings Pack plus the remaining items.

#### 9. 12-Taco Supreme Variety Party Order — **Save $7.89 (18.8%)**
- **Requested items ($41.88 standalone; $46.96 via four 3-taco Supreme combos):**
  - 6× Crunchy Taco Supreme® ($17.94)
  - 6× Nacho Cheese Doritos® Locos Tacos Supreme® ($23.94)
- **Optimal plan ($33.99):**
  - 1× **Supreme Variety Taco Party Pack** (fixed bundle) = **$33.99**
- **Bonus items:** None — exact 12-taco match.

---

## 2. All 16 Verified Optimization Test Scenarios

These match the automated test suite in `tools/test-optimization-scenarios.mjs` (every scenario is cross-checked against both the manual menu audit and an independent brute-force oracle).

| # | Requested Order | Standalone / Cart | Optimal Plan | Optimal Cost | What It Verifies |
|---|---|---:|---|---:|---|
| **1** | Chalupa Supreme + Beefy 5-Layer Burrito + Crunchy Taco | $11.57 | 1× Supreme Luxe Box™ (customizable) | **$7.00** | Chooses customizable box over fixed Chicken Chalupa box; includes free Medium Fountain Drink & Cinnamon Twists |
| **2** | Beefy 5-Layer Burrito + Crunchy Taco *(only 2 items)* | $6.38 | 1× Classic Luxe Box™ | **$5.00** | Combo beats 2 standalone items; includes free Medium Fountain Drink & side |
| **3** | Beefy 5-Layer Burrito + Soft Taco + Cinnamon Twists + Medium Fountain Drink | $11.86 | 1× Classic Luxe Box™ (Cinnamon Twists variant) | **$5.00** | Picks the box variant that includes Cinnamon Twists over the Chips-only variant |
| **4** | 3× Crunchy Taco + Medium Fountain Drink | $8.46 | 3× Crunchy Taco + 1× Medium Fountain Drink *(all standalone)* | **$8.46** | Avoids value-trap combos (Classic Luxe + 2 tacos is $8.98; 3 Crunchy Tacos Combo is $9.49) |
| **5** | 3× Crunchy Taco + Medium Fountain Drink + Cinnamon Twists | $11.45 | 1× Classic Luxe Box™ (Cinnamon Twists variant) + 2× Crunchy Taco | **$8.98** | Adding Cinnamon Twists flips the winner from standalone to box + 2 tacos (bonus Beefy 5-Layer Burrito) |
| **6** | Chalupa Supreme + 2× Beefy 5-Layer Burrito + 2× Crunchy Taco | $17.95 | 1× Supreme Luxe Box™ (customizable) + 1× Classic Luxe Box™ | **$12.00** | Pairs two different boxes instead of box + standalone items |
| **7** | Beefy 5-Layer Burrito + Nacho Cheese Doritos® Locos Tacos + Chips and Guacamole + Strawberry Passionfruit Agua Refresca - Medium | N/A *(Chips & Guac is combo-only here)* | 1× Classic Luxe Box™ with Agua Refresca (+$0.90), Doritos® Locos Tacos (+$0.90), and Chips and Guacamole (+$0.80) | **$7.60** | Stacks all swap surcharges accurately across food, side, and drink slots |
| **8** | Beefy 5-Layer Burrito + Crunchy Taco + Large Fountain Drink | $9.17 | 1× Classic Luxe Box™ with Large Fountain Drink (+$0.20) | **$5.20** | Uses +$0.20 drink upgrade instead of buying a separate Large drink |
| **9a** | 4× Crunchy Taco + 4× Beefy 5-Layer Burrito | $25.52 | 1× Taco & Burrito Cravings Pack | **$19.99** | Exact 1¢ win over 4× Classic Luxe Box ($20.00) |
| **9b** | 4× Nacho Cheese Doritos® Locos Tacos + 4× Beefy 5-Layer Burrito | $29.52 | 1× Taco & Burrito Cravings Pack (4× +$0.90 taco swap = +$3.60) | **$23.59** | Multi-quantity slot surcharge scaling; exact 1¢ win over 4× upgraded Classic Luxe Box ($23.60) |
| **10** | 4× Crunchy Taco + 4× Beefy 5-Layer Burrito + Medium Fountain Drink | $28.01 | 4× Classic Luxe Box™ | **$20.00** | Adding one drink flips the winner away from Taco & Burrito Cravings Pack + drink ($22.48) |
| **11** | 3× Crunchy Taco + 3× Crunchy Taco *(two separate cart lines)* + 6× Soft Taco | $23.88 | 1× Taco Party Pack | **$20.99** | Merges split cart lines across two 6-taco slots without combinatorial blow-up |
| **12** | 1× Mexican Pizza | $7.29 | 1× Mexican Pizza *(standalone)* | **$7.29** | Never over-bundles into Mexican Pizza Combo ($14.29) |
| **13** | 3 Crunchy Tacos Combo ($9.49) + Beefy 5-Layer Burrito + Cinnamon Twists | $16.87 | 1× Classic Luxe Box™ (Large Fountain Drink, +$0.20) + 2× Crunchy Taco | **$9.18** | Repacks a bad combo in the cart while keeping every item, including the Large drink |
| **14** | 2× Chalupa Supreme + 4× Beefy 5-Layer Burrito + 4× Crunchy Taco + 4× Cinnamon Twists + 4× Medium Fountain Drink | $57.82 | 2× Supreme Luxe Box™ (customizable) + 2× Classic Luxe Box™ (Cinnamon Twists variant) | **$24.00** | Solves an 18-item group order cleanly |
| **15** | 6× Crunchy Taco Supreme® + 6× Nacho Cheese Doritos® Locos Tacos Supreme® | $41.88 | 1× Supreme Variety Taco Party Pack | **$33.99** | Fixed bundles are priced accurately as live catalog offers |
| **16** | Beefy 5-Layer Burrito + Crunchy Taco (add Black Beans, +$0.50) + Medium Fountain Drink *(with both Classic Luxe Box™ variants unavailable)* | $9.37 | 1× Supreme Luxe Box™ (customizable, $7.00) + Black Beans modifier (+$0.50) | **$7.50** | Handles unavailable combos, tracks paid modifier cost separately, and carries the modifier into the combo slot when applying to cart |
