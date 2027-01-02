# CleanPlay vir iPhone

Hierdie proefweergawe werk op iOS 16 of nuwer. Dit gebruik die ingeboude CleanPlay-koppelvlak, Spotify Premium en die Web Playback SDK. Die webweergawe en sy aanmeldadres bly beskikbaar. Die iPhone-app het sy eie aanmelding en sy eie plaaslike Listen Later-lys.

## Die eerste installasie vanaf Windows

1. Installeer [iTunes](https://apps.microsoft.com/detail/9pb2mz1zmb1s) en [AltServer vir Windows](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows) op die rekenaar. Volg die huidige Windows-gids vir die weergawe van iTunes wat by AltServer pas.
2. Koppel die ontsluite iPhone met ’n USB-datakabel. Kies **Trust** op die foon en bevestig dat iTunes die toestel sien. Meld aan en skakel Wi-Fi sync in as jy ook draadloos wil hernu.
3. Maak AltServer oop. Hou **Shift** in en klik op die AltServer-ikoon langs Windows se horlosie. Kies **Sideload .ipa…**, die iPhone en die uitgepakte **CleanPlay.ipa**. Gebruik jou eie Apple-rekening op die rekenaar wanneer AltServer vra. Hou jou wagwoord en bevestigingskode privaat.
4. Volg die iPhone se aanwysings. Gaan na **Settings → General → VPN & Device Management** en vertrou die profiel vir jou eie rekening. Skakel **Settings → Privacy & Security → Developer Mode** aan en herbegin en bevestig dit wanneer die foon vra. As die keuse nog ontbreek, probeer eers om die geïnstalleerde app oop te maak.
5. Met die [direkte AltServer-metode](https://faq.altstore.io/release-notes/altserver#direct-.ipa-sideloading) moet jy die app elke sewe dae weer met dieselfde rekening installeer. Hou die oorspronklike lêer. [AltStore Classic](https://faq.altstore.io/altstore-classic/your-altstore) kan vir gereelde gebruik op die foon geïnstalleer word om hernuwing te vergemaklik. Hou AltServer aan en die toestelle op dieselfde Wi-Fi of met USB gekoppel. [Apple se gratis ontwikkelaarsrekening](https://developer.apple.com/help/account/basics/about-your-developer-account/) laat drie sulke programme per toestel toe.

Moenie jou bestaande CleanPlay-ikoon of die vorige installasie uitvee nie. Uitvee kan plaaslike data verwyder. Gebruik **Saved → Export** om Listen Later te rugsteun en **Import** om dit in die nuwe app te laai.

## Spotify eenmalig opstel

1. Maak jou bestaande app se **Settings** op die [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) oop.
2. Hou die bestaande webadres en voeg dié [mobiele Redirect URI](https://developer.spotify.com/personal/documentation/web-api/concepts/redirect_uri) by. Kies **Add** en dan **Save**.

   `za.co.cleanplay.player.auth://callback`

3. Maak CleanPlay op die iPhone oop. Plak die **Client ID** en tik **Connect to Spotify**. Die Client Secret bly privaat. Voltooi die aanmelding in die stelselvenster.
4. Kies **This device** en tik ’n liedjie. As Spotify nog ’n tik vra, tik **Play**.

## Die toets op jou foon

- Begin met die skerm aan en bevestig dat klank op die iPhone speel. Toets pouse, hervat en volgende.
- Kies ’n album met minstens drie snitte. Sluit die foon, kyk na die titel, kunstenaar en albumkuns, en laat twee liedjies vanself oorgaan. Kontroleer dat die klank aanhou en dat die titel verander.
- Toets die sluitskerm se pouse- en volgende-knoppies en ontsluit die foon. Bevestig dat die app dieselfde liedjie wys.
- WebKit blokkeer prentversoeke binne die speler. Apple se aanmeldvenster en sluitskerm word apart beheer. As ’n omslag verskyn, stop die toets en maak die app toe.
- Vir foutopsporing kan jy **Settings → iPhone playback** en **Settings → Private diagnostics → Copy** gebruik. Noem die iOS-weergawe en by watter stap die probleem begin het. Hou aanmeldkodes en wagwoorde privaat.

## Build and verification

The `ios-sideload` branch packages a snapshot of the player. The native build bundles HTML, JavaScript, the font and styles. Music and Spotify account data are never bundled. Spotify sign-in uses a system authentication session with a dedicated callback, PKCE and a state match. Credentials stay in the browser sign-in sheet. The app’s WebKit storage holds the resulting session.

The main frame loads the bundled HTML with the project’s HTTPS base. Native navigation blocks other top-level documents. The app installs an image-blocking content rule before opening the player and enables Spotify’s Media Session only inside this build. [Spotify’s supported browsers](https://developer.spotify.com/personal/documentation/web-playback-sdk) do not give a WKWebView playback guarantee. This is a personal hardware test. Check [Spotify’s developer policy](https://developer.spotify.com/policy) before any wider use, particularly its artwork and attribution requirements.

Run these commands at the repository root on a Mac with Node, Python 3 and Xcode 26.

```sh
npm test
bash ios/build.sh
bash ios/build.sh --simulator
bash ios/smoke.sh
```

The device output is `dist/CleanPlay.ipa`. AltServer signs it on the user's own computer. Simulator binaries are separate and never included in the iPhone package. GitHub Actions uses a standard macOS runner on the public repository. No signing certificates, developer logins or Spotify secrets belong in this branch.
