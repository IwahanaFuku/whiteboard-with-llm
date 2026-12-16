# Local patches to the bundled Excalidraw build

`excalidraw.production.min.js` is the stock Excalidraw UMD build with
**one** local change, listed here so a future bundle update can
re-apply it. Excalidraw is MIT-licensed; this note is the record of
the modification.

## Reduced freedraw trajectory smoothing (2026-12-16)

Why: with the stock values, small hand-written characters (dense CJK
strokes) were over-smoothed and collapsed. Excalidraw exposes no
setting for this; the values are literals in the bundle.

Two literals were changed — both are the *trajectory* smoothing of
the stroke engine (how strongly the pen path is smoothed while
drawing):

| Where | Stock | Patched |
|---|---|---|
| Stroke engine instantiation (`new Io({simplify:0,streamline:…`) — input trajectory smoothing while drawing | `streamline:.4` | `streamline:.1` |
| Stroke engine class defaults | `streamline:.45` | `streamline:.1` |

The freedraw *outline* rendering options (`thinning:.6, smoothing:.5,
streamline:.5` — how the finished stroke's outline is smoothed;
`thinning` is the pressure-to-width response) were briefly lowered
and then restored to the stock values on 2026-12-16: the outline
keeps the stock look, only the input trajectory is less smoothed.

To re-apply after replacing the bundle: search for the two stock
literals (each occurs exactly once) and substitute the patched
values. To revert: restore the stock literals the same way, or drop
in a pristine bundle.
