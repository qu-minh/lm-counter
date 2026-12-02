const cdn = 'https://ddragon.leagueoflegends.com'
const compareNames = new Intl.Collator('vi')

async function getJson(path: string, signal: AbortSignal) {
  const response = await fetch(cdn + path, { signal, cache: 'no-cache' })
  if (!response.ok) throw new Error('Data Dragon: ' + response.status)
  return response.json()
}

export async function loadRoster(signal: AbortSignal) {
  const versions: unknown = await getJson('/api/versions.json', signal)
  const patch: unknown = Array.isArray(versions) ? versions[0] : undefined
  if (typeof patch !== 'string' || !/^\d+\.\d+\.\d+$/.test(patch)) {
    throw new Error('Invalid Data Dragon version')
  }
  const path = '/cdn/' + patch
  const { data } = await getJson(path + '/data/vi_VN/champion.json', signal) as {
    data: Record<string, { id: string; name: string; image: { full: string } }>
  }
  const champions = Object.values(data).map(({ id, name, image }) => ({
    name,
    loadingArt: cdn + '/cdn/img/champion/loading/' + encodeURIComponent(id) + '_0.jpg',
    splash: cdn + '/cdn/img/champion/splash/' + encodeURIComponent(id) + '_0.jpg',
    image: cdn + path + '/img/champion/' + encodeURIComponent(image.full),
  })).sort((a, b) => compareNames.compare(a.name, b.name))
  if (!champions.length) throw new Error('Empty champion roster')
  return { patch, champions }
}


