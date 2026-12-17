# M12.2.1 Overview verification

The screenshots use independently written synthetic imports and disposable accounts.

| State | Screenshot |
| --- | --- |
| Previous Overview with an unrecognized action | [Before](before-unreconciled.png) |
| New Overview with no exact result and a direct import link | [After](after-unreconciled.png) |
| Cash winnings with partial settlement coverage | [1440 × 900](after-1440.png) · [1280 × 800](after-1280.png) · [1920 × 1080](after-1920.png) |
| Independently ordered undated results | [Single verified file](after-undated.png) |
| Pending import calculations | [Pending](pending.png) |
| Large synthetic history | [5,000 varied timestamps](after-5000.png) · [5,000 imported hands](after-import-5000.png) |

The mixed 38-record fixture has 36 saved hands and 34 with known cash or tournament settlement. Its USD view includes 32 observed hands, of which 30 reconcile to −31.40 USD and −104.67 bb/100. The last cash chart point shows the same −31.40 USD after 30 reconciled hands. The BTN row sums to +28.60 USD across 14 settled hands. The tournament view retains its independent −1,200-chip result.

An independent 38-hand undated file shows all 38 results in source order, ending at +121.60 USD and 320.00 bb/100. Adding a second undated file keeps the combined total of +124.80 USD without inventing a shared chronology. When a third, dated file is added, the page distinguishes the plotted +3.20 USD from the reconciled total of +128.00 USD.

The local Chromium benchmark used a production Next.js build and loopback Supabase. The imported 5,000-hand fixture reached a visible line in 1.53–2.03 seconds over four warm runs and ended at −2500.00 CAD. The separately seeded 5,000-hand dated fixture reached a visible line in 0.50–0.56 seconds and ended at +215.44 USD. Both chart endpoints used the same reconciled samples as their summary totals.
