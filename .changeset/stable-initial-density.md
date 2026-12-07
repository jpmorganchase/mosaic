---
'@jpmorganchase/mosaic-components': patch
---

Wait for Salt's viewport breakpoints before updating theme density during hydration.
This avoids briefly applying touch density to desktop pages while preserving the
server-rendered markup and responsive density changes.
