import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const [region, patch, seedsPath, outputPath, pagesArg = '2', accountsArg = '2', matchesArg = '12', targetArg] = process.argv.slice(2)
const apiKey = process.env.RIOT_API_KEY?.trim()
const cacheOnly = seedsPath === '--cache-only'
const community = cacheOnly || seedsPath === '--community'
if ((!cacheOnly && !apiKey) || (cacheOnly && region !== 'sea') || !['sea', 'asia', 'europe', 'americas'].includes(region) ||
    !/^\d+\.\d+$/.test(patch ?? '') || !seedsPath || !outputPath) {
  throw new Error('Set RIOT_API_KEY. Usage: node scripts/riot-stats.mjs sea <gameVersion major.minor> <puuids.json|--community|--cache-only> <output.json>')
}

const [pages, accountsPerPage, matchesPerAccount] = [pagesArg, accountsArg, matchesArg].map(Number)
if (community && ![[pages, 10], [accountsPerPage, 20], [matchesPerAccount, 100]]
  .every(([value, max]) => Number.isInteger(value) && value >= 1 && value <= max)) {
  throw new Error('Community options: [pages:1-10] [accounts-per-page:1-20] [matches-per-account:1-100]')
}
const target = targetArg === undefined ? null : Number(targetArg)
if (target !== null && (!community || !Number.isSafeInteger(target) || target < 1)) {
  throw new Error('The optional target must be a positive integer in community mode.')
}
const cacheDir = community ? join('.riot-cache.local', 'vn2-' + patch) : null

async function fetchJson(path, host = region + '.api.riotgames.com', prefix = '/lol/match/v5') {
  for (let attempt = 0; attempt < 4; attempt++) {
    let response
    try {
      response = await fetch('https://' + host + prefix + path, {
        headers: { 'X-Riot-Token': apiKey },
        signal: AbortSignal.timeout(20_000),
      })
    } catch (error) {
      if (attempt === 3) throw error
      const seconds = 2 ** (attempt + 1)
      console.warn('Connection to ' + host + ' failed. Retrying in ' + seconds + 's.')
      await delay(seconds * 1000)
      continue
    }
    if (response.status >= 500 && attempt < 3) {
      await delay(2 ** (attempt + 1) * 1000)
      continue
    }
    if (response.ok) return response.json()
    if (response.status === 429 && attempt < 3) {
      await delay((Number(response.headers.get('Retry-After')) || 5) * 1000)
      continue
    }
    throw new Error('Riot API HTTP ' + response.status + ' (' + prefix + ')')
  }
}

async function loadCommunitySeeds() {
  if (region !== 'sea') throw new Error('--community currently samples Vietnam (VN2). Use sea.')
  const ladder = (path) => fetchJson(path, 'vn2.api.riotgames.com', '/lol/league/v4')
  const tiers = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND']
  const divisions = ['I', 'II', 'III', 'IV']
  const queue = 'RANKED_SOLO_5x5'
  const seeds = new Set()
  function sample(entries) {
    const eligible = entries.filter(entry => typeof entry.puuid === 'string' && entry.puuid && !entry.inactive)
    for (let index = 0; index < accountsPerPage && eligible.length; index++) {
      const chosen = Math.floor(Math.random() * eligible.length)
      seeds.add(eligible.splice(chosen, 1)[0].puuid)
    }
  }

  for (const tier of tiers) {
    console.log('Sampling VN2 ladder: ' + tier)
    for (const division of divisions) {
      for (let page = 1; page <= pages; page++) {
        const entries = await ladder('/entries/' + queue + '/' + tier + '/' + division + '?page=' + page)
        if (!entries.length) break
        sample(entries)
      }
    }
  }
  for (const tier of ['master', 'grandmaster', 'challenger']) {
    console.log('Sampling VN2 ladder: ' + tier)
    const result = await ladder('/' + tier + 'leagues/by-queue/' + queue)
    sample(result.entries)
  }
  if (!seeds.size) throw new Error('No PUUIDs found in the VN2 ladder response.')
  return [...seeds]
}

const seeds = cacheOnly ? [] : community
  ? await loadCommunitySeeds()
  : JSON.parse((await readFile(seedsPath, 'utf8')).replace(/^\uFEFF/, ''))
if (!Array.isArray(seeds) || (!cacheOnly && !seeds.length) || seeds.some(seed => typeof seed !== 'string' || !seed.trim())) {
  throw new Error('Seed file must contain a nonempty JSON array of Riot PUUID strings.')
}


async function dataDragon(path) {
  const response = await fetch('https://ddragon.leagueoflegends.com' + path, {
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) throw new Error('Data Dragon HTTP ' + response.status)
  return response.json()
}

const versions = cacheOnly ? [] : await dataDragon('/api/versions.json')
const version = versions.find(value => value.startsWith(patch + '.'))
if (!cacheOnly && !version) throw new Error('No Data Dragon catalog for patch ' + patch)
const { data: catalog } = cacheOnly ? { data: {} } : await dataDragon('/cdn/' + version + '/data/vi_VN/champion.json')
const names = new Map(Object.values(catalog).map(champion => [
  Number(champion.key), champion.name.replace(/[‘’]/g, "'"),
]))
const positions = new Map([
  ['TOP', 'Top'], ['JUNGLE', 'Jungle'], ['MIDDLE', 'Mid'], ['BOTTOM', 'ADC'], ['UTILITY', 'Support'],
])
console.log('Loading match IDs from ' + new Set(seeds).size + ' accounts...')
const ids = new Set()
for (const seed of new Set(seeds)) {
  const matches = await fetchJson('/matches/by-puuid/' + encodeURIComponent(seed) + '/ids?queue=420&start=0&count=' + (community ? matchesPerAccount : 100))
  for (const id of matches) {
    if (!community || /^VN2_\d+$/.test(id)) ids.add(id)
  }
}

async function collectMatch(id) {
  const path = '/matches/' + encodeURIComponent(id)
  const { info } = await fetchJson(path)
  if (info.queueId !== 420 || info.gameVersion.split('.').slice(0, 2).join('.') !== patch ||
      info.gameDuration < 900 || info.participants.some(player => player.gameEndedInEarlySurrender)) return null

  const players = info.participants.map(player => ({
    name: names.get(player.championId),
    role: positions.get(player.teamPosition),
    teamId: player.teamId,
    win: player.win,
  }))
  const teams = new Set(players.map(player => player.teamId))
  if (players.length !== 10 || teams.size !== 2 || players.some(player => !player.name) ||
      [...teams].some(team => new Set(players.filter(player => player.teamId === team && player.role).map(player => player.role)).size !== 5)) return null

  const timeline = await fetchJson(path + '/timeline')
  const frame = timeline.info.frames.find(({ timestamp }) => timestamp >= 900_000 && timestamp < 910_000)
  return {
    late: info.gameDuration >= 1800,
    players: players.map((player, index) => ({
      ...player,
      gold: frame?.participantFrames[String(info.participants[index].participantId)]?.totalGold,
    })),
  }
}

const cachedIds = new Set()
if (cacheDir) {
  await mkdir(cacheDir, { recursive: true })
  for (const file of await readdir(cacheDir)) {
    if (/^VN2_\d+\.json$/.test(file)) cachedIds.add(file.slice(0, -5))
  }
  console.log('Cached match IDs for patch ' + patch + ': ' + cachedIds.size)
}

const allIds = new Set([...cachedIds, ...ids])
const picks = new Map()
const pairs = new Map()
let included = 0
let checked = 0
let downloaded = 0
for (const id of allIds) {
  if (target !== null && included >= target && !cachedIds.has(id)) break
  checked++
  if (checked === 1 || checked % 20 === 0) console.log('Checking match ' + checked + '/' + allIds.size + ' · Valid: ' + included + (target === null ? '' : '/' + target))
  const cacheFile = cacheDir ? join(cacheDir, id + '.json') : null
  let match
  if (cacheFile && cachedIds.has(id)) {
    match = JSON.parse(await readFile(cacheFile, 'utf8'))
  } else {
    match = await collectMatch(id)
    if (cacheFile) {
      const temp = cacheFile + '.' + randomUUID() + '.tmp'
      await writeFile(temp, JSON.stringify(match))
      await rename(temp, cacheFile)
      downloaded++
    }
  }
  if (!match) continue
  const { players, late } = match
  included++

  for (const player of players) {
    const pickId = JSON.stringify([player.role, player.name])
    const pick = picks.get(pickId) ?? { role: player.role, name: player.name, wins: 0, games: 0 }
    pick.wins += Number(player.win)
    pick.games++
    picks.set(pickId, pick)
    for (const other of players) {
      if (player.name === other.name) continue
      const ally = player.teamId === other.teamId
      const side = ally ? 'ally' : 'enemy'
      const id = JSON.stringify([player.role, player.name, side, other.role, other.name])
      const row = pairs.get(id) ?? {
        champion: player.name, role: player.role, other: other.name, otherRole: other.role, side,
        wins: 0, games: 0, laneWins: 0, laneGames: 0, lateWins: 0, lateGames: 0,
      }
      row.games++
      row.wins += Number(player.win)
      if (late) {
        row.lateGames++
        row.lateWins += Number(player.win)
      }
      const playerGold = player.gold
      const otherGold = other.gold
      if (!ally && player.role === other.role && player.role !== 'Jungle' &&
          Number.isFinite(playerGold) && Number.isFinite(otherGold)) {
        row.laneGames++
        row.laneWins += Number(playerGold > otherGold)
      }
      pairs.set(id, row)
    }
  }
}

if (!included) throw new Error('No eligible Ranked Solo/Duo matches for patch ' + patch)
const date = new Date().toISOString().slice(0, 10)
const dataset = {
  source: 'Riot Match-V5 · Ranked Solo/Duo · ' + (community ? 'Mẫu cộng đồng VN2' : 'Mẫu từ tài khoản chỉ định · ' + region.toUpperCase()) + ' · Patch ' + patch +
    ' · ' + (community && !cacheOnly ? seeds.length + ' tài khoản lấy mẫu lần này · ' : '') + included + ' trận · ' + date + ' UTC · Win Lane: dẫn vàng phút 15',
  picks: [...picks.values()].map(({ wins, ...pick }) => ({ ...pick, game: 100 * wins / pick.games })),
  matchups: [...pairs.values()].map(({ wins, laneWins, laneGames, lateWins, lateGames, ...row }) => ({
    ...row,
    game: 100 * wins / row.games,
    ...(lateGames ? { late: 100 * lateWins / lateGames, lateGames } : {}),
    ...(laneGames ? { lane: 100 * laneWins / laneGames, laneGames } : {}),
  })),
}
const outputTemp = outputPath + '.' + randomUUID() + '.tmp'
await writeFile(outputTemp, JSON.stringify(dataset) + '\n')
await rename(outputTemp, outputPath)
if (community) console.log('New match IDs checked this run: ' + downloaded)
console.log('Wrote ' + included + ' ranked matches to ' + outputPath)
if (target !== null && included < target) {
  console.log('Target ' + target + ' not reached. Rerun to sample more accounts and reuse the cache.')
}







