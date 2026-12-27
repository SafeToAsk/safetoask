# SafeToAsk

**AI safety for kids.** A browser extension that warns kids before they share personal details with AI chats, and nudges them to learn instead of copying homework.

**Website and downloads:** https://safetoask.github.io/safetoask/

## What it does

- **Privacy check.** Before a message is sent, it looks for names, ages, birthdays, schools, home addresses, ZIP codes, phone numbers, emails, passwords, and card or ID numbers. Kids can remove the details in one click, edit the message, or send anyway.
- **Homework help, not homework done.** Requests like "write my essay" or "just give me the answers" get a nudge to ask for hints and explanations instead.
- **Parent controls.** A parent PIN, a timer (1 hour, 2 hours, until midnight, or until turned off), warn or block mode, a learning-only mode, and a 7-day summary with every detail masked.
- **Never hidden.** A "Privacy check on" badge shows whenever the guard is active.

Works on ChatGPT, Gemini, Google AI Mode, Meta AI, Copilot and Claude, in Chrome, Edge, Brave, Opera and Firefox.

## Privacy

Every check runs inside the browser. There is no account, no server, no analytics and no remote code. Full messages are never stored. Read the [privacy policy](https://safetoask.github.io/safetoask/privacy.html).

## Install

Store listings are coming. Until then:

**Chrome, Edge, Brave, Opera**
1. Download [safetoask-chromium.zip](docs/downloads/safetoask-chromium.zip) and unzip it.
2. Open the browser's extensions page (`chrome://extensions`, `edge://extensions`, `brave://extensions` or `opera://extensions`) and turn on Developer mode.
3. Click **Load unpacked** and choose the unzipped folder.
4. Open SafeToAsk from the toolbar, create a parent PIN and click **Turn on**.

**Firefox 142 or later**
1. Download [safetoask-firefox.zip](docs/downloads/safetoask-firefox.zip).
2. Go to `about:debugging#/runtime/this-firefox` and click **Load Temporary Add-on…**, then choose the zip.
3. Firefox removes add-ons loaded this way when it restarts. A permanent version is coming through Firefox Add-ons.

## Limits

- Detection looks for common patterns, so it can miss details written in unusual ways. It's a safety net and a conversation starter, not a guarantee.
- A child with access to the browser's extensions page can remove it. Pair it with a supervised Chrome profile (Google Family Link) or a school-managed Chromebook.
- Computers and Chromebooks only. Phones and Safari aren't supported yet.

## Build from source

```
python3 build.py
```

This creates the Chromium and Firefox packages in `dist/` and refreshes the website downloads in `docs/downloads/`.

| Folder | What's in it |
| --- | --- |
| `extension/` | The extension source |
| `docs/` | The website, served by GitHub Pages |
| `build.py` | Builds the browser packages |

## Questions and feedback

Open an [issue](https://github.com/SafeToAsk/safetoask/issues).

SafeToAsk is an independent project. It is not affiliated with OpenAI, Google, Meta, Microsoft or Anthropic.
