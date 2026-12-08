// Fortivo Run · "ponte" per l'accesso con Google: inoltra /__/auth/* e /__/firebase/* a Firebase.
// Serve perché l'accesso funzioni anche nell'app installata su iPhone (stesso dominio del sito).
export async function onRequest({ request }) {
  const u = new URL(request.url);
  const target = 'https://fortivo-run.firebaseapp.com' + u.pathname + u.search;
  const init = { method: request.method, headers: request.headers, redirect: 'manual' };
  if (!['GET', 'HEAD'].includes(request.method)) init.body = request.body;
  const r = await fetch(target, init);
  return new Response(r.body, r);
}
