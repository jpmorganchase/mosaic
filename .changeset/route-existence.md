---
'@jpmorganchase/mosaic-site-middleware': minor
'@jpmorganchase/mosaic-cli': minor
---

Add `hasMosaicRoute` at the lightweight `mosaic-site-middleware/routes` entry to check snapshot and active content inventories without reading or compiling page content. Preserve snapshot generation validation and report missing/invalid inventories separately from missing pages. Serve fresh scoped route metadata in active mode, independently of SEO sitemap exclusions.
