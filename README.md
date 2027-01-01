# Domácí kasa

Jednoduchá appka na príjmy a výdavky domácnosti (Android, iPhone, Mac). Bez reklám, bez účtu, bez servera s údajmi.

- Údaje sú uložené iba v zariadení. Zálohujte cez **Více → Uložit zálohu**.
- Appka je v češtine, predvolená mena je CZK; mení sa cez **Více → Měna** (sumy sa neprepočítavajú).
- Na inštaláciu do telefónu musí byť tento priečinok na webe s **https** (napr. GitHub Pages, Netlify). Na webe je len prázdna appka, nie vaše záznamy.
- Android: otvoriť adresu v Chrome → ⋮ → Pridať na plochu / Nainštalovať.
- iPhone: otvoriť v Safari → Zdieľať → Pridať na plochu. Zapisovať až v appke z plochy.
- Skúška na počítači: `python3 -m http.server 8123` v tomto priečinku a otvoriť http://localhost:8123

Návod pre používateľa: `navod.html` (v appke **Více → Návod k použití**).

Súbory: `app.js` logika, `style.css` vzhľad, `sw.js` offline režim, `icons/` ikony.
