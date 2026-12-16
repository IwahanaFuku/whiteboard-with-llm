# Local patches to the bundled Excalidraw build

`excalidraw.production.min.js` is the stock Excalidraw UMD build with
**one** local change, listed here so a future bundle update can
re-apply it. Excalidraw is MIT-licensed; this note is the record of
the modification.

## Reduced freedraw smoothing (2026-12-16)

Why: with the stock values, small hand-written characters (dense CJK
strokes) were over-smoothed and collapsed. Excalidraw exposes no
setting for this; the values are literals in the bundle.

Three literals were changed:

| Where | Stock | Patched |
|---|---|---|
| Stroke engine instantiation (`new Io({simplify:0,streamline:…`) — input trajectory smoothing while drawing | `streamline:.4` | `streamline:.2` |
| Stroke engine class defaults | `streamline:.45` | `streamline:.2` |
| Freedraw outline rendering options (`thinning:.6,smoothing:…,streamline:…`) | `smoothing:.5, streamline:.5` | `smoothing:.25, streamline:.25` |

To re-apply after replacing the bundle: search for the three stock
literals (each occurs exactly once) and substitute the patched
values. To revert: restore the stock literals the same way, or drop
in a pristine bundle.
