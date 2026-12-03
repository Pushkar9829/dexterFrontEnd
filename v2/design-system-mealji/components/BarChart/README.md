# BarChart

BarChart and BarList draw simple bars without a chart library. Source: `BarChart`, `BarList` in `src/components/kit.jsx`; richer charts in `AnalyticsKit.jsx`.

**BarChart props**: `series` ([{ label, value }]), `height` (140), `format(value)` (tooltip), `tone` (`brand` · `success` · `info` · `warning`). **BarList props**: `items` ([{ label, value, hint }]), `format`.

- BarChart for a value over days; BarList for a breakdown ("Top dishes", "Orders by kitchen").
- Bars are `brand-500`; only the first and last labels show under a BarChart.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
