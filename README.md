# Bejgliföld

Magyar karácsonyi területfoglalós játék, 2026. december 1–24.

A nyilvános GitHub Pages oldal kizárólag demó: a próbakvíz nem ad éles pontot. A teljes játékhoz külön HTTPS Node.js 22 szerver szükséges tartós SQLite tárhellyel, Discord bottal és OAuth2 belépéssel. A valódi kérdések, válaszok, adatbázis és titkos kulcsok nem kerülhetnek ebbe a nyilvános repositoryba.

## Pages
Settings → Pages → Deploy from a branch → main → /(root) → Save.

## Élesítés
A külön szervercsomag .env fájljában a BASE_URL a backend tényleges HTTPS címe; a Discord Developer Portal OAuth2 Redirects mezőjében pontosan BASE_URL/callback szükséges. A GitHub Pages oldalról a backend címére lehet továbbirányítani a játékosokat. A Discord token, client secret és session secret kizárólag a szerveren tárolandó.
