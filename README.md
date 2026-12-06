# Hush

Two folders:

- `extension/` - the Chrome extension (Manifest V3)
- `website/` - the static website (deploy to Vercel)

## Open in Antigravity
Unzip, then File > Open Folder and choose the `hush-project` folder.

## Try the extension
1. Open `chrome://extensions`
2. Turn on Developer mode
3. Load unpacked > choose the `extension` folder
4. After any code change, click the refresh icon on the Hush card.

## Automated tests
Run unit, ruleset, HTML, and ZIP checks (Node.js 20+ required):

    npm.cmd run test:unit

Run real Chromium extension E2E tests (requires Python + `playwright` + `playwright install chromium`):

    npm.cmd run test:e2e

Run the full test suite:

    npm.cmd test

GitHub Actions (`.github/workflows/ci.yml`) runs both suites automatically on every push and pull request to `main`.

## Update the website download
The site serves `website/downloads/hush-extension.zip`. After changing the extension, rebuild it:

    python scripts/build_zip.py

(Or on Windows PowerShell via `npm.cmd run zip`. The zip contains a folder called `hush`, matching the install steps on the website, and excludes `extension/_metadata/`.)

## Deploy the website
    cd website
    npx vercel --prod

Framework preset: Other. No build command.

## Publishing notes
- Keep the EasyList / EasyPrivacy credit in the footer and `extension/LICENSES.txt`.
- Contact email in `website/privacy.html` and `website/index.html` is set to `islamabad.ha04@atomicmail.io`.

## Where to edit
- `extension/rules/*.json` - generated blocking rules (EasyList-derived)
- `extension/youtube.js`, `extension/spotify.js` - site-specific modules, most likely to need fixes
- `extension/cosmetic.js` - selectors for hiding ad boxes and cookie banners
- `extension/options.js` - settings page
