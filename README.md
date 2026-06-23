# 📚 Study Sessions

A minimal Chrome extension to save, label, and restore entire browser windows as named study sessions — so you can pick up exactly where you left off, every time.

Built for students who juggle multiple tabs per topic and hate digging through browser history.

---

## ✨ Features

- **Save whole windows** — capture every tab in your current window as a named session in one click
- **Restore instantly** — reopen an entire session in a fresh window with one tap, exactly as you left it
- **Session notes** — jot down where you stopped, which problem you were stuck on, or what to do next
- **Color labels** — tag sessions by subject (6 colors) and filter by them
- **Edit mode** — rename, recolor, rewrite notes, remove tabs, or pull in tabs from your current window without re-saving from scratch
- **Search** — find sessions by name, notes, or tab title
- **Last opened tracking** — sessions sort by most recently touched, so your active topics stay at the top
- **Export / Import** — back up all sessions as a plain `.json` file and restore them anytime
- **Keyboard shortcut** — `Ctrl+Shift+S` / `Cmd+Shift+S` to open the popup instantly
- **Open individual tabs** — expand any session and open a single tab without restoring the whole window

---

## 🔒 Privacy

No data ever leaves your machine.

| Permission | Why it's needed |
|---|---|
| `tabs` | Read open tab URLs and titles when saving a session |
| `storage` | Store your sessions locally on your device |
| `windows` | Open a new browser window when restoring a session |

No `history`, no `cookies`, no `identity`, no network requests to any server. Everything is stored in Chrome's local extension storage (`chrome.storage.local`) and stays there.

> **Note:** Tab favicons are loaded from `https://www.google.com/s2/favicons` for display in the popup. If you'd prefer not to use this, you can remove the favicon `<img>` tags from `popup.js`.

---

## 🚀 Installation

This extension is not on the Chrome Web Store — install it directly in under a minute:

1. Download or clone this repository
2. Open Chrome and go to `chrome://extensions`
3. Toggle **Developer mode** on (top-right corner)
4. Click **Load unpacked**
5. Select the `study-sessions-v2` folder
6. The 📚 icon will appear in your toolbar

---

## 🧑‍💻 Usage

**Saving a session**
1. Open all the tabs you want to save in one window
2. Click the extension icon (or press `Ctrl+Shift+S`)
3. Type a name — e.g. `Organic Chemistry Ch.6`
4. Optionally hit **📝 Add notes** to leave yourself context
5. Pick a color label if you want
6. Hit **Save**

**Restoring a session**
- Click **Open** on any saved session → all its tabs open in a new window

**Editing a session**
- Click ✏ to rename, change color, edit notes, remove tabs, or merge in your current window's tabs

**Backing up**
- Click **Export** in the header → saves a `.json` file with all your sessions
- Click **Import** to restore from a backup (safe to re-import — duplicates are skipped)

---

## 🗂 Project Structure

```
study-sessions-v2/
├── manifest.json   # Extension config, permissions, keyboard shortcut
├── popup.html      # Extension popup markup
├── popup.js        # All logic — save, restore, edit, search, export/import
├── styles.css      # Dark navy + amber theme
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

---

## 🛠 Tech

- Vanilla JS (no frameworks, no dependencies)
- Chrome Extension Manifest V3
- `chrome.storage.local` for persistence
- ~650 lines of JS, ~500 lines of CSS

---

## 📄 License

MIT — do whatever you want with it.
