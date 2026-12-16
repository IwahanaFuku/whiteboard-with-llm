# Local patches to the bundled Excalidraw build

`excalidraw.production.min.js` is the stock Excalidraw UMD build with
the local changes listed here, so a future bundle update can re-apply
them. Excalidraw is MIT-licensed; this note is the record of the
modifications.

## 1. Freedraw trajectory smoothing OFF (2026-12-16, updated evening)

Why: with the stock values, small hand-written characters (dense CJK
strokes) were over-smoothed and collapsed. Excalidraw exposes no
setting for this; the values are literals in the bundle. The value was
first reduced to .1 (2026-12-16 daytime), then set to 0 — smoothing
fully off, the stroke follows the raw pen trajectory — at the owner's
request the same evening.

Two literals — both are the *trajectory* smoothing of the stroke
engine (how strongly the pen path is smoothed while drawing):

| Where | Stock | Patched |
|---|---|---|
| Stroke engine instantiation (`new Io({simplify:0,streamline:…`) — input trajectory smoothing while drawing | `streamline:.4` | `streamline:0` |
| Stroke engine class defaults | `streamline:.45` | `streamline:0` |

## 2. Pen pressure → width OFF (2026-12-16 evening)

Why: the owner asked for a constant-width pen line (no pressure
response). In the freedraw *outline* rendering options
(`thinning:.6, smoothing:.5, streamline:.5` — how the finished
stroke's outline is computed), `thinning` is the pressure-to-width
response. Setting it to 0 makes the width ignore pressure.

| Where | Stock | Patched |
|---|---|---|
| Outline options (`thinning:…,smoothing:.5,streamline:.5`) | `thinning:.6` | `thinning:0` |

The outline's own `smoothing:.5` and `streamline:.5` stay at the
stock values: only the input trajectory smoothing (change 1) and the
pressure response (change 2) are off.

To re-apply after replacing the bundle: search for the stock literals
(each occurs exactly once, except the trajectory `streamline`, whose
two stock forms `.4` / `.45` occur once each) and substitute the
patched values. To revert: restore the stock literals the same way,
or drop in a pristine bundle.
