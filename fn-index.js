// Wysyła powiadomienie do drugiej osoby, gdy ktoś doda produkty do listy.
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
initializeApp();

exports.powiadom = onDocumentCreated({ document: 'lists/{listId}/events/{eventId}', region: 'europe-west1' }, async (event) => {
  const ev = event.data && event.data.data();
  if (!ev) return;
  const db = getFirestore();
  const listId = event.params.listId;
  try {
    const snap = await db.collection('lists').doc(listId).collection('tokens').get();
    const targets = snap.docs.filter(d => d.id !== ev.dev && d.get('token'));
    if (!targets.length) return;
    const names = (ev.names || []).slice(0, 4).join(', ').toLowerCase();
    const more = (ev.count || 0) > 4 ? ` i ${ev.count - 4} więcej` : '';
    const shop = ev.type === 'shop';
    const res = await getMessaging().sendEachForMulticast({
      tokens: targets.map(d => d.get('token')),
      data: shop
        ? { title: `${ev.by || 'Ktoś'} jest w sklepie`, body: 'Dopisz na listę, czego brakuje' }
        : { title: `${ev.by || 'Ktoś'} dodał(a) do listy${ev.ln && ev.ln !== 'Zakupy' ? ' ' + ev.ln : ''}`, body: names + more },
      webpush: { headers: { Urgency: 'high', TTL: '86400' } },
    });
    // Usuń tokeny, które już nie działają (np. apka odinstalowana).
    await Promise.all(res.responses.map((r, i) => {
      const code = r.error && r.error.code;
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') return targets[i].ref.delete();
      return null;
    }));
  } finally {
    await event.data.ref.delete(); // zdarzenie było tylko sygnałem
  }
});
