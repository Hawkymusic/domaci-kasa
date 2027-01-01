/* Ikona kategórie podľa názvu. Porovnávajú sa začiatky slov bez diakritiky, česky aj slovensky; vyhráva najdlhšia zhoda. */
'use strict';
const ICON_WORDS = `
🛒 potravin nakup supermarket jidl jedl strav
🥖 pekar peciv chleb chlieb
🥩 mas= maso reznik uzenin
🍎 ovoc zelenin
🧴 droger kosmet kozmet hygien mydl sampon
🧹 uklid uprat cistic domacnost
🧺 pradel pran cistirn cistiar
👕 oblec odev odevy satny saty
👟 obuv boty topank tenisk
🧸 det= deti detsk hrack dite dieta
👶 miminko plen plien kocar kociar batole pridav rodicovs matersk
💊 zdrav lek= leky lekar liek liecb lecb vitamin nemocn
🦷 zub= zubar zuby dental
👓 ocni ocne optik bryl okuliar cock
⛽ benzin nafta paliv tankov phm pohonn
🚗 aut= auto auta autem automobil vozidl
🔧 oprav servis udrzb naradi naradie
🚌 doprav mhd autobus jizden listok hromadn
🚆 vlak zeleznic
🚕 taxi uber bolt
🚲 kolo= kola= cyklo bicyk
🅿️ parkov
🛣️ dalnic dialnic mytn znamk
🎬 kin= kino film volny= volny zabav
📺 televiz netflix streaming hbo predplat
🎵 hudb koncert spotify
🎮 hry= hra= hern herny videoh playstation
📚 knih knizk ucebnic casopis
🍽️ restaur obed obedy vecer veceri
☕ kav= kava kavy kavar
🍺 piv= pivo piva hospod hospud bar= alkohol
🍷 vino= vina=
🚬 cigar tabak kuriv
🍕 pizz rozvoz donask fastfood
🍬 sladk cukrov cukrar zmrzlin
🏠 najem najom hypotek bydlen byvan dum= dom= byt= bytu=
💡 energi elektr proud prud svetl
🔥 plyn topen kuren kotel uhli drevo
🚰 vod= voda vodn vodne stocn
🗑️ odpad smeti vyhoz vyhod zkazen pokazen popelnic
📱 mobil telefon internet
💻 pocitac notebook elektronik software
🛡️ pojist poist
🎒 skol krouzk kruz jesle
🎓 studi kurz vzdel jazyk
🏦 splat uver pujc pozic bank lizing leasing
🚫 pokut penal
🧾 dan= dane danov ucet faktur
🐶 pes= psa= psi= psik pejsk
🐱 kock macka macky macick
🐾 mazlic milacik zvir zvier veterin chovat krmiv
🌱 zahrad kvet rostlin rastlin
🛋️ nabyt zariz zariad
🔨 stavb rekonstr material
🏋️ sport posilov fitnes cvicen trenin
⚽ fotbal futbal
⛷️ lyz= lyze lyzov
🏊 bazen plavan plavec
✈️ dovolen cestov letenk vylet
🏨 hotel ubytov
🎁 dar= dary darek darc darcek
🎂 naroz oslav
🎄 vanoc vianoc
💇 kadern holic vlasy vlas=
💅 manik nehty necht
💆 masaz wellness
💍 svatb svadb sperk
❤️ charit prispev pomoc
💶 vyplat mzda plat= prijem prijmy
🏆 bonus odmen premi
🧓 duchod dochod penzi
🧰 brigad privyd privyr melouch fusk
🏷️ prodej predaj bazar
📈 investic akci= akcie dividend urok
🐷 spor= sporen uspor
🎰 loteri sazk stavk vyhra
🔑 kradez ztrat strat klic kluc
🔁 vratk vracen preplat
🖨️ kancel papir`.trim().split('\n').flatMap(l => {
  const [icon, ...stems] = l.split(' ');
  return stems.map(s => [s.replace('=', ''), icon, s.endsWith('=')]);
});
const ICON_DEFAULT = { vydavok: '🛍️', naklad: '📄', strata: '❗', prijem: '💰' };

function iconFor(name, type) {
  const words = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  let best = null;
  for (const w of words) for (const hit of ICON_WORDS) if ((hit[2] ? w === hit[0] : w.startsWith(hit[0])) && (!best || hit[0].length > best[0].length)) best = hit;
  return best ? best[1] : ICON_DEFAULT[type];
}
