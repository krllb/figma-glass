# Changelog

## 0.2.3

- Baking the maps computes only the bevel band: a 300→600 × 400 glass animated in width bakes in 22 ms
  instead of 50 at 2x (median, headless Chromium). Small glasses gain little; the maps are the same bit
  for bit.

## 0.2.2

- Two copies of the package on one page (two bundles, two versions) no longer reuse each other's filter
  ids: every copy prefixes its ids with its own random part.
- README: one prop per line in the examples, and what `attach` does to the element: selectors that count
  children see the glass's layers, and an element without children (`img`, `input`) needs a wrapper.

## 0.2.1

- Docs: the examples set `source` and `mode: { webkit: 'mirror', gecko: 'mirror' }`, so they refract in
  Safari and Firefox as copied.

## 0.2.0

- `figma-glass/react`: `<Glass>`, the glass as a React component. Glass props update the glass only when
  they change; `source` takes a ref; React 18 or later.
- The glass puts its layers back when the element's children are rewritten, as React does with a single
  text child.
- Checked in Firefox: `element` and `mirror` within 3–4 levels of Chromium.

## 0.1.0

First release.
