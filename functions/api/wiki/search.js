export async function onRequestGet({ request }) {
  const url = new URL('https://wikigame-live.eduardostuhrengineer.workers.dev/api/wiki/search')
  url.searchParams.set('q', (new URL(request.url).searchParams.get('q') || '').slice(0,100))
  return fetch(url)
}
