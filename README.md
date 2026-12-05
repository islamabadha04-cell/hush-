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

## Update the website download
The site serves `website/downloads/hush-extension.zip`. After changing the extension, rebuild it:

On macOS / Linux:

    cd hush-project
    rm -f website/downloads/hush-extension.zip
    cp -r extension /tmp/hush && (cd /tmp && zip -r hush.zip hush) && mv /tmp/hush.zip website/downloads/hush-extension.zip

On Windows (PowerShell):

    Remove-Item website\downloads\hush-extension.zip -ErrorAction SilentlyContinue
    Copy-Item -Recurse extension $env:TEMP\hush -Force
    Remove-Item -Recurse -Force $env:TEMP\hush\_metadata -ErrorAction SilentlyContinue
    Compress-Archive -Path $env:TEMP\hush -DestinationPath website\downloads\hush-extension.zip -Force
    Remove-Item -Recurse -Force $env:TEMP\hush

(The zip contains a folder called `hush`, matching the install steps on the website.)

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
