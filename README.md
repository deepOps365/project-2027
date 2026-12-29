# 2027

A calendar you win. Eight things a day. Win the day, win the week, win the month, win the year.

| Level | Win when | Shown as |
|---|---|---|
| **Day** | **5 of 8** daily tasks done | **W** + green tick (a missed day is **L** + red cross) |
| **Week** | **4 of 7** days won | same |
| **Month** | **3 of 4** weeks won | same |
| **Year** | **9 of 12** months won | same |

**Weeks are always 7 days**: days 1–7, 8–14, 15–21, 22–28 are Weeks 1–4. Days 29–31 (when a month has them) form a
short bonus **Week X**: win more than half of its days. It does not count towards the month's "3 of 4".

## The fixed checklist
🌙 Sleep · 💪 Health · 📖 Reading · 🌍 GK / Current affairs · 🚀 Learning · 💼 **Work** · 📵 Screen time · 🛡️ Abstinence.
Nothing to add each day. Each task has its own emoji and colour.
- **Tick** it with the checkbox on the left.
- **Tap the task itself** to open its details: a one or two line description of what counts as done (where details like
  "7.5–8 hours" live), your streak and total days for that task, and a *Mark done* button. **✎ Edit** changes its emoji
  and description at any time, even after the checklist locks.

**Work** has *subtasks*: add that day's work items (or pull them from Google Keep) and once
**3 are done, Work ticks itself**.

## Beta mode (a toggle)
⚙ → **Beta mode** gives you a practice copy of the calendar so you can test or try something new without touching your
real 2027: every day is editable, nothing is ever "lost", and its ticks are stored separately and never count. A **BETA ✕**
pill shows in the corner while it's on; tap it to leave. It's on by default until 1 Jan, and after that it's whatever you
last chose. *Clear beta ticks* in ⚙ empties the practice copy.

From 1 Jan the checklist and rules are **locked** (no daily decisions). Turn Beta mode on any time if you really want to change them.

## Zoom
`−` / `+` (or pinch, trackpad pinch, `-` / `↑` keys) to go day → week → month → year. Tap any cell to zoom into it.
Swipe left/right (or ← →) for the previous/next day, week or month.

## Cloud sync (phone + laptop + Keep)
Everything lives on each device, so by default your phone and laptop are separate. **Cloud sync** joins them using a
**private GitHub repo** that only you can see (no server of ours, nothing third-party). Once on, your ticks, subtasks and checklist merge
between devices, and your Keep tasks reach your phone.

Set up once (about 3 minutes):
1. Create a **private** repo for the data (this project's owner already has one: `deepOps365/project-2027-data`).
2. GitHub → **Settings → Developer settings → Fine-grained tokens → Generate new token**
   (<https://github.com/settings/personal-access-tokens/new>). *Repository access:* **Only select repositories** → the data repo.
   *Permissions:* **Contents → Read and write**. *Expiry:* the longest allowed. Copy the token.
3. In the app: ⚙ → **Cloud sync** → paste the repo name and token → **Connect**. Do the same on every device.

How it behaves: a ☁ button appears in the header (green dot = in sync). It syncs when you open the app, a couple of seconds
after you change something, and every 90 s while it's open. It never overwrites: every tick and subtask has a time, the newer
change wins, deleted subtasks are remembered, and two devices adding the same line collapse into one. If you're offline it
just retries. The app refuses to connect to a **public** repo. Beta mode data is never synced.

The token lives only in that device's browser storage and is only ever sent to `api.github.com`. Because it can touch just that
one repo, the worst case if it leaked is someone editing your habit log.

## Google Keep → Work tasks
Keep has no API for personal/work accounts, so the app can't "log in to Keep" (and you should never hand your Google password to
a tool). Instead:

1. **Automatic (Chrome on your laptop):** install the extension in [`keep-extension/`](keep-extension/README.md). Keep a note in
   Keep titled with today's date (`29 Dec.`) with your numbered tasks. As you type, they appear under **Work**.
   With **Cloud sync** on and the same token given to the extension, they reach **your phone** too, with nothing to copy.
2. **Paste (fallback):** Work → **Paste from Keep**. On Android you can also use **Share → 2027** straight from the Keep app.

Only the numbered list under the date is used. Time-blocks like `10 to 11 - walk` below it are ignored.
Keep decides *what* the tasks are; this app tracks whether they're *done*. Lines you delete in Keep disappear
unless you've already finished them, tasks you typed by hand are never touched, and a line you remove here stays removed.

## On your phone (installable app)
This is a static site, so any HTTPS host works. With GitHub Pages:
1. Open the site on your phone: **https://deepops365.github.io/project-2027/**
2. **iPhone (Safari):** Share → *Add to Home Screen*. **Android (Chrome):** menu → *Install app*.
3. It now opens full-screen and works offline.

Data is stored **per device, in that browser**. Turn on **Cloud sync** (above) to keep your phone and laptop in step, and use
⚙ → *Export backup* as an occasional safety copy.

## Run it locally
```bash
cd ~/project-2027
export PATH=/opt/homebrew/bin:$PATH   # only if `node` isn't found
npm start                              # http://localhost:2027 and a same-Wi-Fi URL for your phone
npm test                               # logic + Keep-parser tests
```
No dependencies, no build step. Plain HTML/CSS/JS. Restart `npm start` after pulling changes.

## Rules worth knowing
- Real year: only **today and yesterday** can be edited. Older days are locked; future days open on the day.
- A level is won the moment it hits its target (no waiting for the period to end), and un-wins if you untick.
  It's **lost** as soon as its target can no longer be reached.
- Streak = consecutive won days. An unfinished today doesn't break it until the day is over.

## Files
`logic.js` all rules + merge logic (pure, tested) · `sync.js` GitHub sync · `keep.js` Keep note parser · `app.js` UI · `style.css` · `index.html` ·
`sw.js` offline cache · `manifest.webmanifest` (install + Android share target) · `serve.js` local server ·
`keep-extension/` Chrome extension · `test/`

## Testing tip
Add `?today=2027-03-10` to the URL to pretend it's another date. It uses a separate scratch save, so your real data
is never touched.
