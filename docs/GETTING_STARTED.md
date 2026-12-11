# Getting started with PokerIQ

Open the [production workspace](https://pokeriq-jet.vercel.app) and sign in to your provisioned account. Production registration is invite-only. If a recovery email does not arrive, contact the person who provisioned your account.

## Install on iPhone

1. Open PokerIQ in Safari.
2. Tap **Share**. In Safari layouts that hide Share, tap **More**, then **Share**.
3. Tap **Add to Home Screen**. If it is missing, scroll to **Edit Actions** and add it.
4. Enable **Open as Web App** when Safari offers it, tap **Add**, and launch PokerIQ from its home-screen icon. Sign in there before preparing offline logging.

## Record a cash session

Open **Live Poker**, start a cash session with the table size, currency, blinds and initial buy-in, or open an existing session. Log completed hands only in permitted recording contexts. In **Log Hand**, add as much as you remember. Each action goes into a street timeline. Choose **Raise to** for the total street wager and enter an additional amount for calls. You can leave cards, amounts, opponent position and the final result unknown. **Save entire hand** records the hand. **Save hand and start next** records it and opens a fresh form.

Open the hand from the session to edit it or confirm permanent deletion. Record extra buy-ins, cash-out and expenses separately. Changes to a selectively logged hand affect the recorded-hand sample. Session cash accounting comes from the cash movements.

## Log while temporarily disconnected

While signed in and online, open **Offline logging** from an active cash session, prepare the device, and choose a separate offline passphrase. Open **Offline Logger** and unlock it. Save or queue the completed hand and wait for the device confirmation before closing the page. The encrypted queue can hold up to 24 hands on a browser profile. Browser and home-screen app storage may be separate. Prepare on the one you intend to use.

Reconnect, open PokerIQ, and sign in if asked. The logger retries pending entries while it is open. Inspect failed entries and retry, or review a conflict before exporting its draft for manual recovery. A closed or changed session can require manual recovery. Account sign-out locks prepared offline drafts. The passphrase is needed to reopen them. Browser or device storage can be evicted, cleared, or lost. A lost passphrase cannot be recovered. Local drafts do not contribute to reports until the server confirms them.

## Import and review

- **Import Data** accepts plain-text PokerIQ interchange and supported PokerCraft NLHE hand histories under the documented private-use constraints. Use completed histories from your own account and review record-level warnings, duplicates and conflicts in import history. ZIP archives belong in **Settings**, not the hand importer. Read [supported formats](HAND_HISTORY.md) and [platform-use constraints](PLATFORM_COMPLIANCE.md).
- **Statistics** can calculate pending evidence. Compare numerators, opportunities and exclusions before interpreting rates. The same report can show separately qualified samples, currencies or chip units.
- **Overview** and **Reports** display actual session cash results and observed hand results separately. Adjusted all-in evidence describes supported historical scenarios and leaves actual cash totals intact.
- **Hand History**, **Players**, **Advanced Analysis** and **Study Diagnostics** link to supporting hands. Choose **Replay** to review available actions and observed cards, add notes or mark a hand reviewed. Historical decision tools and equity calculations use the evidence or scenario you select.
- **Settings** can prepare a portable ZIP backup. Download it to a secure location. To restore, upload the ZIP, review the validation report, confirm restore and run Statistics again to regenerate derived evidence. Keep the ZIP private. Use CSV for spreadsheets and the portable ZIP for recovery. See [archive recovery](PORTABLE_ARCHIVE.md).
