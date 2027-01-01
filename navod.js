// Adresa sa doplní sama, keď je appka zverejnená na https.
if (location.protocol === 'https:') document.querySelector('#url').textContent = new URL('./', location.href).href;
