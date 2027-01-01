# Zapnutie spoločnej domácnosti (Firebase, bezplatný plán Spark)

1. Otvorte https://console.firebase.google.com, prihláste sa Google účtom a vytvorte projekt (napr. `domaci-kasa`). Google Analytics netreba.
2. **Authentication → Začať → Sign-in method**: zapnite **Email/Password** a **Google**.
3. **Authentication → Settings → Authorized domains**: pridajte `hawkymusic.github.io`.
4. **Firestore Database → Create database**: región v Európe (napr. `europe-west3`), režim **production**.
5. **Firestore → Rules**: vložte celý obsah súboru `firestore.rules` a dajte **Publish**. Bez toho appka nebude fungovať.
6. **Project settings → Your apps → Web (`</>`)**: zaregistrujte appku (Hosting netreba) a skopírujte objekt `firebaseConfig`.
7. Vložte ho do `firebase-config.js` namiesto `null`. Tieto hodnoty nie sú heslo, prístup strážia pravidlá z bodu 5.
