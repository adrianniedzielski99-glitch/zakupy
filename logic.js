// Czysta logika apki (bez Firebase) — kategorie, rozpoznawanie mowy, rozliczenia.

export const CATS = [
  { id: 'veg',   name: 'Warzywa i owoce' },
  { id: 'bread', name: 'Pieczywo' },
  { id: 'dairy', name: 'Nabiał i jajka' },
  { id: 'meat',  name: 'Mięso, wędliny, ryby' },
  { id: 'dry',   name: 'Spożywcze i przyprawy' },
  { id: 'frozen',name: 'Mrożonki' },
  { id: 'sweet', name: 'Słodycze i przekąski' },
  { id: 'drink', name: 'Napoje' },
  { id: 'chem',  name: 'Chemia i higiena' },
  { id: 'pet',   name: 'Dla zwierząt' },
  { id: 'other', name: 'Inne' },
];
export const catName = id => (CATS.find(c => c.id === id) || CATS[CATS.length - 1]).name;
export const catOrder = id => { const i = CATS.findIndex(c => c.id === id); return i < 0 ? 99 : i; };

// Początki słów (bez polskich znaków), po których zgadujemy kategorię.
const KW = {
  veg: 'pomidor ogor ziemniak marchew cebul czosn papryk salat kapust brokul kalafior cukini baklazan pieczark grzyb szpinak rukol pietruszk koper szczypior seler burak por rzodkiew awokado banan jablk grusz sliwk winogr truskaw malin borowk cytryn limonk pomarancz mandaryn grejpfrut kiwi ananas mango arbuz melon brzoskwin morel natk imbir fasolk owoc warzyw',
  bread: 'chleb bulk bulecz bagiet rogal croissant chalk tortill pieczyw grahamk kajzerk drozdzowk paczk precel lawasz',
  dairy: 'mlek mleczk ser twarog jogurt kefir maslank smietan smietank masl jaj jajk mozzarell parmezan feta serek skyr margaryn',
  meat: 'mies kurczak kurczk piers udk udz schab karkowk wolowin wieprzow indyk mielon szynk kielbas parowk boczek salam kabanos pasztet ryb losos tunczyk dorsz sledz krewetk filet poledwic kaszank kotlet',
  dry: 'makaron spaghetti ryz kasz mak cukier sol pieprz przypraw olej oliw ocet ketchup musztard majonez sos konserw fasol ciecierzyc soczewic platk musli owsian dzem miod nutell kakao herbat kaw drozdz bulion koncentrat passat mlek-kokos orzech migdal ziaren pestk oregano tymianek majeranek cynamon bazylia rozmaryn kmin curry kurkum galk ziele lisc-laurow',
  frozen: 'mrozon lody pizz frytk pierog nuggets',
  sweet: 'czekolad baton cukierk zelk ciastk ciast chips chrupk paluszk krakers wafel wafl popcorn draz',
  drink: 'woda wod sok napoj col pepsi fant sprite piw win wodk whisky lemoniad izoton energetyk tonik',
  chem: 'papier recznik chusteczk mydl szampon odzywk zel pasta szczoteczk dezodorant plyn proszek kapsulk tabletk-do domestos worki worek gabk sciereczk folia foli pieluch podpask tampon wacik patyczk krem balsam maszynk pianka-do nic-dentystyczn serwetk colgate',
  pet: 'karm zwirek kot psa psie piesk dla-kota dla-psa',
};
// Najdłuższe dopasowanie wygrywa (np. „serwetki” to chemia, nie „ser”).
const STEMS = Object.entries(KW).flatMap(([c, s]) => s.split(' ').map(st => [c, st])).sort((a, b) => b[1].length - a[1].length);
export const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').trim();

export function categorize(name) {
  const n = norm(name);
  const words = n.split(/[^a-z0-9]+/).filter(Boolean);
  const joined = words.join('-');
  for (const [c, st] of STEMS) {
    if (st.includes('-')) { if (joined.includes(st)) return c; }
    else if (words.some(w => w.startsWith(st))) return c;
  }
  return 'other';
}

// "mleko (bez laktozy)" -> { name: "Mleko", note: "bez laktozy" }
export function parseEntry(text) {
  let t = String(text || '').trim(), note = '';
  const m = t.match(/^(.*?)\s*\((.*)\)\s*$/);
  if (m) { t = m[1].trim(); note = m[2].trim(); }
  return { name: cap(t), note };
}
export const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

const NUM = { jeden: 1, jedna: 1, jedno: 1, dwa: 2, dwie: 2, trzy: 3, cztery: 4, piec: 5, 'pięć': 5, szesc: 6, 'sześć': 6, siedem: 7, osiem: 8, dziewiec: 9, 'dziewięć': 9, dziesiec: 10, 'dziesięć': 10, pol: 0.5, 'pół': 0.5 };
const UNIT = { kilo: 'kg', kilogram: 'kg', kilogramy: 'kg', kilogramow: 'kg', 'kilogramów': 'kg', kg: 'kg', deko: 'dag', dag: 'dag', gram: 'g', gramy: 'g', gramow: 'g', 'gramów': 'g', g: 'g', litr: 'l', litry: 'l', litrow: 'l', 'litrów': 'l', l: 'l', opakowanie: 'op.', opakowania: 'op.', paczka: 'op.', paczki: 'op.', paczek: 'op.', sztuki: 'szt.', sztuk: 'szt.', sztuka: 'szt.', butelki: 'but.', butelka: 'but.', butelek: 'but.' };

// Mowa zwykle przychodzi bez przecinków: "dwa kilo kurczaka mleko płatki owsiane".
// Nowy produkt zaczyna się od liczby albo od znanego słowa-produktu, chyba że to przymiotnik ("owsiane", "toaletowy").
const ADJ = /(ow[yaei]|owych|owej|owego|sk[iaie]|skie|ck[iaie]|ckie|ian[yae]|ion[yae]|lon[yae]|zon[yae]|ty|ta|te)$/;
const isNum = w => /^\d+([.,]\d+)?$/.test(w) || norm(w) in NUM_N;
const NUM_N = {};
// Po przyimku nazwa trwa dalej: "pierś z kurczaka", "mleko bez laktozy", "sos do spaghetti".
const PREP = new Set(['z', 'ze', 'bez', 'do', 'na', 'w', 'we', 'od', 'dla', 'po', 'o', 'i']);
function splitWords(part) {
  const w = part.split(/\s+/), out = [];
  let cur = [], hasNoun = false;
  for (const word of w) {
    const n = norm(word);
    const num = isNum(word);
    const product = !num && !(n in UNIT_N) && categorize(word) !== 'other' && !ADJ.test(n);
    const afterPrep = cur.length && PREP.has(norm(cur[cur.length - 1]));
    if (cur.length && !afterPrep && ((num && hasNoun) || (product && hasNoun))) { out.push(cur.join(' ')); cur = []; hasNoun = false; }
    cur.push(word);
    if (!num && !(n in UNIT_N)) hasNoun = true;
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
}
const UNIT_N = {};
// "dwa litry mleka, chleb i 10 jajek" -> [{name:'Mleka',qty:'2 l'}, {name:'Chleb'}, {name:'Jajek', qty:'10'}]
export function parseSpeech(text) {
  return String(text || '')
    .replace(/\s+(i|oraz|a także|a takze|plus)\s+/gi, ',')
    .split(/[,;.]+/).map(s => s.trim()).filter(Boolean)
    .flatMap(splitWords)
    .map(part => {
      const w = part.split(/\s+/);
      let qty = '';
      const first = w[0].toLowerCase();
      if (/^\d+([.,]\d+)?$/.test(first) || first in NUM) {
        const n = /^\d/.test(first) ? first.replace('.', ',') : String(NUM[first]).replace('.', ',');
        w.shift();
        const u = w[0] && UNIT[w[0].toLowerCase()];
        if (u) { w.shift(); qty = `${n} ${u}`; } else qty = n;
      }
      const name = w.join(' ').trim();
      return name ? { name: cap(name), qty } : null;
    }).filter(Boolean);
}

// Przepis: każda linia to składnik. "200 g mąki pszennej, przesianej" -> {name:'Mąki pszennej', qty:'200 g', note:'przesianej'}
const RUNIT = 'g|dag|kg|ml|l|łyżk[aiek]*|łyżeczk[aiek]*|łyż\\.?|łyżecz\\.?|szklank[aiek]*|szkl\\.?|szczypt[aye]*|ząb(?:ek|ki|ków)|ząbki|puszk[aiek]*|puszek|opakowani[ae]|op\\.?|garś(?:ć|ci)|plast(?:er|ry|rów)|kostk[aiek]*|kostek|pęcz(?:ek|ki|ków)|sztuk[ai]?|szt\\.?|główk[aiek]*|łodyg[aie]*|gałązk[aiek]*|listk[aiów]*|butelk[aiek]*|słoik[iów]*|kromk[aiek]*|kubek|kubki';
const FR = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3' };
const QRE = new RegExp('^((?:\\d+\\s+\\d/\\d|\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?(?:\\s*[-–]\\s*\\d+(?:[.,]\\d+)?)?)(?:\\s*(?:' + RUNIT + ')(?![a-ząćęłńóśźż]))?)\\s*', 'i');
export function parseRecipe(text) {
  return String(text || '').split(/\r?\n/)
    .map(l => l.replace(/[½¼¾⅓⅔]/g, c => ' ' + FR[c]).replace(/^\s*(?:[-–•*·▪◦]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim())
    .filter(l => l && !/:\s*$/.test(l) && l.length < 120)
    .map(l => {
      let qty = '', rest = l;
      const m = l.match(QRE);
      if (m && m[1]) { qty = m[1].replace(/\s+/g, ' ').trim(); rest = l.slice(m[0].length); }
      rest = rest.replace(/^(?:x|×)\s+/i, '');
      let note = '';
      const p = rest.match(/^(.*?)\s*\((.*?)\)\s*(.*)$/);
      if (p) { rest = (p[1] + ' ' + p[3]).trim(); note = p[2]; }
      const c = rest.indexOf(',');
      if (c > 0) { note = [rest.slice(c + 1).trim(), note].filter(Boolean).join('; '); rest = rest.slice(0, c).trim(); }
      return rest ? { name: cap(rest), qty, note } : null;
    }).filter(Boolean);
}

for (const k of Object.keys(NUM)) NUM_N[norm(k)] = 1;
for (const k of Object.keys(UNIT)) UNIT_N[norm(k)] = 1;
