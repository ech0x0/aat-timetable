# Orar AAT

Generator automat de orare pentru ședințele de terapie (Asociația Autism Transilvania, Code & Cookies 2026).

Un server Node mic (`server/index.mjs`, fără dependențe) servește aplicația și păstrează orarul comun în SQLite, ca toate browserele să vadă aceeași săptămână. Fiecare browser păstrează și o copie în localStorage. Fără server (`npm run dev` sau găzduire statică simplă), aplicația lucrează doar din localStorage, iar importul și exportul Excel mută în continuare datele de la o persoană la alta.

## Ce face (pentru coordonator)

- **Generează** repară: mută doar ședințele care nu mai încap (de exemplu după o absență) și nu atinge restul săptămânii. Familiile sunt sunate doar pentru schimbări reale, iar copiii rămân la terapeutul lor.
- **Optimizează** scurtează așteptările de peste 30 de minute ale copiilor: mută o ședință cu cel mult o oră, în aceeași jumătate a zilei, fără să lungească blocul de terapie al copilului („Max. bloc”). Propunerea se aprobă pe copii, bifând doar schimbările dorite. Dacă poate scăpa un copil de așteptare mutând puțin și ședința altui copil, o face și îi leagă pe cei doi la aprobare. O așteptare care rămâne apare la **Avertismente** cu cea mai mică schimbare care ar elimina-o și butonul **Mută oricum**. Se alege separat, când doriți.
- **Anulează** și **Refă** din bara de sus (sau Ctrl+Z / Ctrl+Y) dau înapoi și refac ultimii 50 de pași; istoricul se pierde la reîncărcarea paginii.
- **Săptămâna obișnuită** se repetă în fiecare săptămână; **Săptămâna curentă** este cea obișnuită plus absențele și modificările aprobate de săptămâna aceasta. O absență marcată merge mereu în săptămâna curentă și nu rescrie săptămâna obișnuită; **Revino la săptămâna obișnuită** anulează modificările.
- O ședință **neacoperită** arată la **De ce nu**, pentru fiecare terapeut compatibil, de ce nu a încăput, și, dacă există, cea mai apropiată variantă care doar depășește o limită. **Plasează oricum** o pune acolo (se poate anula).
- Nimic nu se schimbă definitiv până la **Aprobă**; **Renunță** aruncă propunerea.

## Versiunea portabilă (orice calculator, fără instalare)

### Construirea arhivelor

```sh
npm install
npm run package
```

Comanda compilează aplicația și face trei arhive în `release/`, fiecare cu Node inclus, deci pe calculatorul țintă nu trebuie instalat nimic:

| Arhivă | Pentru |
|---|---|
| `orar-aat-windows-x64.zip` | Windows 10/11, 64 de biți |
| `orar-aat-linux-x64.tar.gz` | Linux pe PC obișnuit (Intel/AMD) |
| `orar-aat-linux-arm64.tar.gz` | Linux pe ARM (de exemplu Raspberry Pi cu sistem de 64 de biți) |

Prima rulare descarcă Node de pe nodejs.org (apoi îl păstrează în `.cache/node/`) și îi verifică suma SHA-256. Pe calculatorul care construiește trebuie să existe `unzip`, `tar` și `xz`. Pentru macOS nu există arhivă: folosiți [Rulare locală](#rulare-locală).

### Pornirea pe calculatorul care ține orarul

1. Copiați arhiva potrivită pe calculator și dezarhivați-o (pe Linux: `tar -xzf orar-aat-linux-x64.tar.gz`).
2. Dublu clic pe **Pornește Orar AAT.bat** (Windows) sau pe **porneste-orar-aat.sh** (Linux; din terminal: `./porneste-orar-aat.sh`).
3. Se deschide o fereastră, iar browserul arată orarul la http://localhost:5173. Închideți fereastra ca să-l opriți. Dacă orarul rulează deja, a doua pornire doar deschide browserul.

Pe Windows, dacă apare SmartScreen („Windows a protejat PC-ul”), apăsați **Mai multe informații** → **Rulează oricum**. Dacă Windows Firewall întreabă, permiteți accesul în rețelele private ca să-l poată deschide și alte dispozitive; cu **Anulare**, orarul merge doar pe acest calculator.

Datele sunt în `date/orar.db`, lângă lansator. Pentru o copie de siguranță, copiați dosarul `date/` cu orarul oprit. La o versiune nouă, dezarhivați-o și mutați în ea dosarul `date/` din cea veche.

### Deschiderea de pe alte dispozitive (telefon, tabletă, alt calculator)

Cât timp lansatorul rulează, orice dispozitiv din aceeași rețea poate deschide orarul în browser, fără nimic instalat, la `http://<adresa-calculatorului>:5173`. Adresa se află cu `ipconfig` pe Windows (rândul „IPv4 Address”) sau cu `hostname -I` pe Linux, de exemplu `http://192.168.1.20:5173`. Toate dispozitivele văd și modifică același orar.

Fără parolă, se pot conecta doar dispozitivele din rețeaua locală. Pentru o parolă sau alt port, porniți lansatorul dintr-un terminal cu variabilele setate:

```sh
PASSWORD=parola PORT=8080 ./porneste-orar-aat.sh        # Linux
set "PASSWORD=parola" & set "PORT=8080" & "Pornește Orar AAT.bat"   # Windows (cmd)
```

Pentru acces din afara rețelei, citiți întâi [Baza de date comună](#baza-de-date-comună).

## Rulare locală

Necesită Node.js 22.13 sau mai nou.

```sh
npm install
npm run dev        # http://localhost:5173 (doar acest browser, fără server)
npm run build && npm start   # http://localhost:5173 cu baza de date comună în data/orar.db
```

`npm start` citește `PORT` (5173, la fel ca `npm run dev`: rulați câte unul odată sau setați `PORT`), `HOST` (0.0.0.0), `DB` (data/orar.db), `ROOT` (dist), `PASSWORD`, `ALLOWED_HOSTS` și `TRUST_PROXY` (setați-l la 1 doar în spatele unui reverse proxy de pe aceeași mașină).

### Baza de date comună

- **Cu `PASSWORD` setat**, serverul acceptă conexiuni de oriunde și fiecare cerere are nevoie de parolă (browserul o cere o dată; orice nume de utilizator merge). După 10 parole greșite, o adresă este refuzată timp de 15 minute. Pe internet, puneți HTTPS în față (Caddy: `orar.example.ro { reverse_proxy localhost:5173 }`, cu `TRUST_PROXY=1` pentru server), altfel parola circulă necriptată.
- **`TRUST_PROXY=1`** spune că un reverse proxy de pe aceeași mașină (Caddy, nginx, un tunel) setează `X-Forwarded-For`: serverul folosește atunci ultima adresă din el pentru blocare și pentru verificarea rețelei locale. Setați-l doar când un astfel de proxy este singura cale de acces, pentru că un client care ajunge direct la server prin loopback poate scrie singur acest header. Fără el, header-ul este ignorat (blocarea folosește adresa conexiunii), iar fără `PASSWORD` orice cerere care conține `X-Forwarded-For` sau `Forwarded` este refuzată, ca un proxy să nu poată face vizitatorii de pe internet să pară locali.
- **Fără `PASSWORD`**, se pot conecta doar cei din rețeaua locală: cererile de la adrese IP publice sunt refuzate, la fel și numele de Host care nu sunt IP-uri, `localhost`, nume dintr-un singur cuvânt sau `.local`/`.lan`/`.home.arpa` (adăugați un domeniu în `ALLOWED_HOSTS` dacă aveți nevoie de el). Oricine din rețea poate citi și modifica orarul.
- **Două persoane care editează simultan:** fiecare salvare numește versiunea de la care a pornit. Dacă altcineva a salvat primul, serverul o refuză și aplicația cere reîncărcarea paginii; nimic nu este suprascris.
- **Istoric:** ultimele 100 de versiuni salvate sunt păstrate în tabelul `versions`. Pentru a restaura una: `sqlite3 orar.db "select version, saved_at from versions"`, apoi inserați din nou vechiul `state` ca versiune nouă, mai mare.

## Compilare și găzduire

```sh
npm run build      # site static în dist/
```

`dist/` conține fișiere statice simple (circa 1 MB). Servit de `npm start`, folosește baza de date comună. Copiat pe orice alt server web (nginx, Caddy sau `python3 -m http.server -d dist`), funcționează în continuare, fiecare browser păstrându-și propriile date.

## Verificare

```sh
npm run typecheck
npm test
```

## Licență

MIT, vezi [LICENSE](LICENSE).
