# MAGIZH SHOPPING V6.6 — Premium Organic E-Commerce + Fintech Design System

Generated via UI/UX Pro Max (Zero-Python Node.js BM25 Engine) tailored to the approved Magizh brand identity.

## 1. Visual Direction: Organic Biophilic E-Commerce + Trust-First Fintech
- **Primary Brand Palette (Preserved):**
  - Emerald Trust (`magizh-600..950`: `#16A34A` → `#166534` → `#052E16`)
  - MG Coin Amber/Dark Orange (`mgcoin-500..700`: `#F97316` → `#EA580C` → `#C2410C`)
  - Warm Heritage Canvas (`cream-100..300`: `#FDFBF7`, `#FAF5EE`, `#F3ECE0`)
  - Deep Earth Typography (`darkbrown-700..950`: `#5A2508` → `#38220F`)
- **Anti-Patterns Strictly Avoided:**
  - Zero generic AI purple/pink gradients
  - Zero opaque boxes or borders around the transparent `magizh_logo.png`
  - Zero layout shifts or horizontal overflow across 360/375/390/414/430 px mobile widths
  - Zero changes to business rules, calculations, API endpoints, or database schemas

## 2. Fintech Surface & Elevation Hierarchy
- **Navigation Chrome:** Frosted glass (`fintech-glass` — `rgba(255,255,255,0.88)` + `backdrop-filter: blur(16px)`) with hairline warm borders.
- **3-Card Wallet Dashboard (`Shopping Cash`, `MG Coin`, `Incentive`):**
  - Layered multi-stop radial mesh gradients (`fintech-mesh-emerald`, `fintech-mesh-orange`, `fintech-mesh-obsidian`)
  - Hairline specular inner-top highlight (`shadow-fintech` / `shadow-fintech-orange`)
  - `tabular-nums` currency alignment for rapid scanning
- **Cards & Product Surfaces:** `rounded-2xl` / `rounded-3xl`, subtle elevation (`shadow-soft` → `hover:shadow-card-hover`), clean image framing, tactile add-to-cart/buy-now CTAs.

## 3. Motion Choreography (Framer Motion `LazyMotion` + `domAnimation`)
- Wrap root in `<MotionProvider>` (`reducedMotion="user"`).
- Use GPU-only transforms (`opacity`, `y`, `scale`) with cubic-bezier `[0.22, 1, 0.36, 1]`.
- Micro-interactions: `whileHover={{ y: -3 }}` on desktop cards, `whileTap={{ scale: 0.98 }}` on primary interactive cards & buttons.
