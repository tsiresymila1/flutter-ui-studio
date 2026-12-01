# T042 — Monetization & analytics

**Status:** done
**Priority:** P1

## Scope
- Flow blocks: `analytics` (Firebase Analytics event), `adMob` (MobileAds init + interstitial load/show), `iap` (query product details, store price in a variable).
- Packages `firebase_analytics`, `google_mobile_ads`, `in_app_purchase` added only when used.

## Acceptance criteria
- `monetization.test.ts` verifies generated calls; `scripts/monetization-check.sh` runs real `flutter analyze lib` with no errors from generated code.
- `typecheck`, `lint`, full Vitest suite pass.
