# 2027 — Keep sync (Chrome extension)

Type your tasks in Google Keep and they show up in your 2027 calendar under **Work**, as you type.

Google Keep has no API a web app can use, so this extension reads the text Keep has already drawn in the tab you
have open, finds **one note: the one titled with today's (or tomorrow's) date**, and passes its text to your open 2027 tab.

## Install (2 minutes, once)
1. Open `chrome://extensions` in Chrome and turn on **Developer mode** (top right).
2. **Load unpacked** → choose this `keep-extension` folder.
3. Pin it (puzzle icon → pin) if you want the status popup handy.

## Every day
1. In Google Keep, make a note whose **title is the date**: `29 Dec.` (also `Dec 29`, `29th Dec`, `29/12`, `2027-12-29`).
2. Under it write your tasks as a **numbered list**: `1. ...`, `2. ...`. Anything below the list (like `10 to 11 - walk`) is ignored.
3. Keep that Keep tab **and** your 2027 tab open in Chrome. Type in Keep. After you pause for a second or two, the tasks
   appear under Work in 2027 (you'll see a "Synced from Keep" message).

Keep is the source of truth for **what** the tasks are; 2027 tracks whether they're **done**:
- new lines are added; lines you delete in Keep disappear unless you've already finished them;
- tasks you typed into 2027 by hand are never removed;
- tomorrow's note (titled with tomorrow's date) is picked up in advance.

## Send Keep tasks to your phone too (optional)
Click the extension icon. Under **Phone**, enter the same private repo (`deepOps365/project-2027-data`) and fine-grained token you use in the
app (⚙ → Cloud sync; see the main README for how to create it) and press **Connect**. From then on the note is also written to `keep.json` in that
private repo (only the last 3 days, only the dated note), and your phone picks it up when the app syncs. Disconnect any time in the same popup.

## Privacy
- It only runs on `keep.google.com` and on your 2027 app (`localhost:2027` and `deepops365.github.io/project-2027`).
- It looks for the note titled with today's/tomorrow's date. Other notes are not read, stored or sent.
- That one note's text goes to your own 2027 tab through the browser's extension messaging, and the last copy is kept in
  `chrome.storage.local` on this computer.
- The only network call is the optional one above: to `api.github.com`, to **your own private repo**, with your token. No servers of ours, no analytics.

## Hosting 2027 somewhere else?
Add your address to `host_permissions` and the 2nd `matches` entry in `manifest.json`, and to `APP_URLS` in `background.js`.

## If nothing syncs
- The note must be visible on the Keep page (scroll to it or open it) and its **first line must be the date**.
- Check the toolbar popup: it shows when the last note was found and whether a 2027 tab received it.
- Keep changes its page layout from time to time. This matches on the note's *text*, not on Keep's internal class names,
  so it should survive that. If it ever doesn't, **Paste from Keep** in the app does the same job in two taps.
- After editing the extension files, click the reload icon on `chrome://extensions`.

## Phone
Chrome on Android/iOS doesn't run extensions. Use **Paste from Keep** in the app, or on Android **Share → 2027** from Keep.
