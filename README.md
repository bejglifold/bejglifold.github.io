# Bejgliföld

Magyar karácsonyi területfoglalós játék.

## Architektúra
GitHub Pages: nyilvános frontend. Cloudflare Workers: Discord OAuth2, HTTP-interakciók, szerveroldali kvíz és tesztcsaták. D1: játékosok, munkamenetek, kérdésbank és eredmények. A tesztmód elkülönül az éles eredményektől; az éles mód még nincs implementálva.

## Biztonság
A DISCORD_BOT_TOKEN és DISCORD_CLIENT_SECRET kizárólag Cloudflare runtime Secret változóként tárolandó. Soha ne kerüljenek a wrangler.toml [vars] szakaszába, frontendbe, GitHubra vagy naplóba. A Discord public key, client ID, szerver- és rangazonosítók, valamint a D1 binding azonosítója nem hitelesítési titkok. Az azonosítók önmagukban nem biztosítanak hozzáférést.

A kérdésbankot és megoldókulcsot közvetlenül D1-be kell importálni. Ne commitolj Excel-, SQL-import-, adatbázis- vagy .env-fájlokat. A .gitignore csak az új, nem követett fájlokat védi; egy korábban commitolt titok esetén azonnal vissza kell vonni és cserélni, majd szükség szerint a Git előzményeket is tisztítani kell.

A frontend munkamenet-azonosítója a böngésző sessionStorage-jában van; a szerver csak annak SHA-256 hashét tárolja. A tokeneket, OAuth kódokat és kérdésmegoldásokat ne naplózd. A teljes biztonsági audit és éles csalásvédelmi teszt még szükséges.

## Telepítés
GitHub Pages: main / root. Cloudflare Worker: npx wrangler deploy a repository gyökérkönyvtárából. A titkos változókat a Cloudflare dashboardon kell beállítani; a nyilvános konfiguráció a Wrangler-fájlokban szerepel.
