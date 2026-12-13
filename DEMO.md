# Demo (3–4 minute)

Povestea: o terapeută lipsește marți. Programul trebuie reparat repede, fără să sunăm toate familiile, iar coordonatoarea hotărăște ce se schimbă.

Pregătire: `npm run build && npm start`, deschideți http://localhost:5173, fereastra pe tot ecranul. Dacă aplicația nu e goală, deschideți **Fișier** (pe telefon) sau zona **Date demonstrative** și alegeți **Demo mic (3 terapeuți, 10 copii)**.

## 1. Absență marți (cca. 1 min)
1. Arătați săptămâna Demo mic. Spuneți: „Aceasta e săptămâna obișnuită a asociației, cu totalurile pe zi și pe săptămână."
2. La **Absență** alegeți terapeutul **L.**, bifați ziua **marți**, apăsați **Marchează absent**. Spuneți: „Absența merge în săptămâna curentă; cea obișnuită rămâne neatinsă." (aplicația trece singură la **Săptămâna curentă**, cu nota de sub file.)
3. Apăsați **Generează**. Spuneți: „Se mută doar ședințele pe care L. le avea marți. Restul rămân exact unde erau." Arătați **păstrată**, **mutată** (cu locul de unde a venit) și, dacă apare, **neacoperită**.
4. Apăsați **Aprobă**. Spuneți: „Familiile sunt sunate doar pentru ședințele mutate."
5. Apăsați **Săptămâna obișnuită**: ședințele lui L. de marți sunt tot acolo. Spuneți: „O absență temporară nu rescrie săptămâna obișnuită."
6. Apăsați **Săptămâna curentă**, apoi **Revino la săptămâna obișnuită**. Spuneți: „Un clic și săptămâna curentă e iar ca cea obișnuită."

## 2. Absențe mari: De ce nu (cca. 1 min)
1. Marcați **L.** absent luni, marți, miercuri și joi, apoi la fel **Ș.** (alegeți terapeutul și ziua, **Marchează absent**, de 8 ori).
2. **Generează**. Spuneți: „Acum nu mai încap toate ședințele, iar aplicația nu ascunde asta."
3. La o ședință **neacoperită** arătați rândul **De ce nu** de sub ea. Citiți un motiv, de exemplu „A.A.: ar lucra 7 h din 6,5 h marți". Spuneți: „Pentru fiecare terapeut compatibil, motivul în cuvinte simple."
4. Apăsați **Plasează oricum** la varianta cea mai apropiată. Spuneți: „Coordonatoarea poate depăși o limită, conștient, doar pentru această ședință."
5. Apăsați **Anulează** din mesajul de jos. Spuneți: „Și se poate da înapoi."
6. Apăsați **Renunță** (sau **Aprobă**, dacă vreți să păstrați).

## 3. Optimizează (cca. 30 s)
Apăsați **Optimizează**. Spuneți: „Asta e separat de reparare: mută o ședință doar ca să scape un copil de o așteptare de peste 30 de minute, cu cel mult o oră și în aceeași jumătate a zilei, fără să-i lungească blocul de terapie." Arătați lista pe copii cu câștigul fiecăruia, debifați un copil și spuneți: „Familia asta nu vrea schimbări." Apăsați **Aprobă**, apoi **Anulează** din bara de sus: „Orice pas se poate da înapoi și refăcut."

## 4. Export (cca. 30 s)
Deschideți **Exportă Excel (săptămâna curentă)** (sub **Fișier** pe ecran îngust). Spuneți: „Același fișier Excel pe care îl folosesc deja, cu orarul nou." Deschideți fișierul descărcat.

## 5. Final
Alegeți **Demo mare (6 terapeuți, 20 copii)** (la **Date demonstrative**) și spuneți într-o frază: „Aceeași poveste merge și pe 6 terapeuți și 20 de copii." (Se poate da înapoi cu **Anulează**.)

## Dacă demo-ul live se strică
- Reîncărcați pagina (datele rămân) sau reîncărcați **Demo mic** din **Date demonstrative**; mesajul cu **Anulează** aduce înapoi datele anterioare.
- Dacă nu pornește serverul: `npm run dev` merge fără server, din localStorage.
- Ultima soluție: importați `docs/Date Demo Hackaton AAT.xlsx` (**Fișier**, import Excel) și repetați pasul 1, sau prezentați pașii cu un export Excel făcut în prealabil.
