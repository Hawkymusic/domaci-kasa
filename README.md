# Domácí kasa

Jednoduchá appka na príjmy a výdavky domácnosti (Android, iPhone, Mac). Bez reklám. Účet je voliteľný: bez neho sú údaje iba v zariadení, s ním v spoločnej domácnosti (Firebase).

- Spoločná domácnosť sa zapína podľa `NASTAVENIE-FIREBASE.md`.
- Zálohujte cez **Více → Uložit zálohu**.
- Appka je v češtine, predvolená mena je CZK; zapisovať sa dá aj v EUR, kurz (24,5) sa mení cez **Více → Měna a kurz**.
- Na inštaláciu do telefónu musí byť tento priečinok na webe s **https** (napr. GitHub Pages, Netlify). Na webe je len prázdna appka, nie vaše záznamy.
- Android: otvoriť adresu v Chrome → ⋮ → Pridať na plochu / Nainštalovať.
- iPhone: otvoriť v Safari → Zdieľať → Pridať na plochu. Zapisovať až v appke z plochy.
- Skúška na počítači: `python3 -m http.server 8123` v tomto priečinku a otvoriť http://localhost:8123

Návod pre používateľa: `navod.html` (v appke **Více → Návod k použití**).

Súbory: `app.js` logika, `ikony.js` ikony kategórií podľa názvu, `style.css` vzhľad, `cloud.js` účty a domácnosť, `firestore.rules` práva prístupu, `sw.js` offline režim, `icons/` ikony.
