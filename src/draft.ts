export const roles = ['Top', 'Jungle', 'Mid', 'ADC', 'Support'] as const
export type Role = typeof roles[number]
export type Pick = { role: Role; name: string; game?: number; games?: number }
export type Matchup = {
  champion: string
  role: Role
  other: string
  otherRole: Role
  side: 'enemy' | 'ally'
  game: number
  games: number
  lane?: number
  laneGames?: number
  late?: number
  lateGames?: number
}
export type Dataset = { source: string; picks: Pick[]; matchups: Matchup[] }

const examples = [
  ['Garen', 'Darius', 'Fiora', 'Malphite'],
  ['Lee Sin', 'Vi', 'Jarvan IV', 'Amumu'],
  ['Ahri', 'Yasuo', 'Vex', 'Annie'],
  ['Jinx', "Kai’Sa", 'Caitlyn', 'Miss Fortune'],
  ['Nautilus', 'Leona', 'Morgana', 'Lux'],
]

const additionalPicks = [
  ['Ornn', 'Shen', 'Camille', 'Jax', 'Renekton', 'Gwen'],
  ['Nocturne', 'Sejuani', 'Elise', 'Warwick', 'Xin Zhao', 'Viego'],
  ['Orianna', 'Syndra', 'Viktor', 'Akali', 'Lux', 'Zed'],
  ['Ashe', 'Ezreal', 'Sivir', 'Xayah', 'Varus', 'Lucian'],
  ['Thresh', 'Braum', 'Lulu', 'Nami', 'Janna', 'Rakan'],
]

export const fallbackPicks = roles.flatMap((role, index) =>
  [...examples[index], ...additionalPicks[index]].map(name => ({ role, name })),
)

export const demo: Dataset = {
  source: 'Dữ liệu minh họa',
  picks: roles.flatMap((role, index) => examples[index].map(name => ({ role, name }))),
  matchups: [],
}
demo.matchups = demo.picks.flatMap((pick, i) => demo.picks.flatMap((other, j) => {
  if (pick.name === other.name) return []
  const game = 45 + ((i * 7 + j * 3) % 21) / 2
  const games = 80 + ((i * 23 + j * 31) % 440)
  const matchup = { champion: pick.name, role: pick.role, other: other.name, otherRole: other.role, games, game }
  const hasLane = pick.role === other.role && pick.role !== 'Jungle' ||
    (pick.role === 'ADC' || pick.role === 'Support') &&
    (other.role === 'ADC' || other.role === 'Support')
  return [
    { ...matchup, side: 'enemy', lane: hasLane ? 40 + ((i * 9 + j * 5) % 41) / 2 : undefined },
    { ...matchup, side: 'ally', game: 47 + ((i * 3 + j * 7) % 17) / 2 },
  ]
}))

const validRole = (role: unknown): role is Role => roles.some(value => value === role)
const validRate = (rate: unknown): rate is number =>
  typeof rate === 'number' && Number.isFinite(rate) && rate >= 0 && rate <= 100
const key = (role: Role, name: string) => JSON.stringify([role, name])
const pairKey = (row: Matchup) => JSON.stringify([row.role, row.champion, row.side, row.otherRole, row.other])

export function parseDataset(content: string): Dataset {
  const data = JSON.parse(content) as Dataset | null
  if (!data || typeof data.source !== 'string' || !data.source.trim() ||
      !Array.isArray(data.picks) || !data.picks.length || !Array.isArray(data.matchups)) {
    throw new Error('Cần có source, picks và matchups.')
  }

  const picks = new Set<string>()
  for (const pick of data.picks) {
    if (!pick || !validRole(pick.role) || typeof pick.name !== 'string' || !pick.name.trim()) {
      throw new Error('Mỗi tướng cần có name và role hợp lệ.')
    }
    if ((pick.game !== undefined || pick.games !== undefined) &&
        (!validRate(pick.game) || typeof pick.games !== 'number' ||
          !Number.isSafeInteger(pick.games) || pick.games <= 0)) {
      throw new Error('Win Game theo vị trí cần tỷ lệ 0–100 và số trận dương.')
    }
    const id = key(pick.role, pick.name)
    if (picks.has(id)) throw new Error('Danh sách picks có tướng trùng vị trí.')
    picks.add(id)
  }

  const pairs = new Set<string>()
  for (const row of data.matchups) {
    if (!row || !picks.has(key(row.role, row.champion)) || !picks.has(key(row.otherRole, row.other)) ||
        (row.side !== 'enemy' && row.side !== 'ally') || row.champion === row.other ||
        !validRate(row.game) || !Number.isSafeInteger(row.games) || row.games <= 0 ||
        (row.lane !== undefined && (row.side !== 'enemy' || !validRate(row.lane))) ||
        (row.laneGames !== undefined && (row.lane === undefined || !Number.isSafeInteger(row.laneGames) ||
          row.laneGames <= 0 || row.laneGames > row.games)) ||
        ((row.late !== undefined || row.lateGames !== undefined) &&
          (!validRate(row.late) || typeof row.lateGames !== 'number' || !Number.isSafeInteger(row.lateGames) ||
            row.lateGames <= 0 || row.lateGames > row.games))) {
      throw new Error('Kiểm tra tên tướng, vị trí, side, tỷ lệ 0–100 và số trận dương trong matchups.')
    }
    const id = pairKey(row)
    if (pairs.has(id)) throw new Error('Matchups có cặp tướng trùng.')
    pairs.add(id)
  }
  return data
}

type Team = Partial<Record<Role, string>>

export function matchupPoints(rate: number, games: number) {
  return 10 * ((rate * games / 100 + 5) / (games + 10))
}

function scoreSide(details: { side: Matchup['side']; stats?: Matchup }[], side: Matchup['side']) {
  let selected = 0
  let covered = 0
  let favorable = 0
  let games = 0
  let wins = 0
  for (const detail of details) {
    if (detail.side !== side) continue
    selected++
    const stats = detail.stats
    if (!stats) continue
    covered++
    if (stats.game > 50) favorable++
    games += stats.games
    wins += stats.games * stats.game / 100
  }
  // A neutral prior keeps very small samples from dominating the ranking.
  const score = games ? 5 + (matchupPoints(100 * wins / games, games) - 5) * covered / selected : null
  return { selected, covered, favorable, games, score }
}

const matchupIndexes = new WeakMap<Dataset, Map<string, Matchup>>()

function getMatchupIndex(data: Dataset) {
  let index = matchupIndexes.get(data)
  if (!index) {
    index = new Map()
    for (const row of data.matchups) index.set(pairKey(row), row)
    matchupIndexes.set(data, index)
  }
  return index
}

export const minimumRoleGames = 20
export const minimumRoleShare = 0.1

export function rankPicks(data: Dataset | null, role: Role, allies: Team, enemies: Team, only?: string) {
  const taken = new Set([...Object.values(allies), ...Object.values(enemies)])
  const slots = roles.flatMap(otherRole => {
    const slots: { side: Matchup['side']; otherRole: Role; other: string }[] = []
    const enemy = enemies[otherRole]
    const ally = allies[otherRole]
    if (enemy) slots.push({ side: 'enemy', otherRole, other: enemy })
    if (ally && otherRole !== role) slots.push({ side: 'ally', otherRole, other: ally })
    return slots
  })
  const pairs = data && slots.length ? getMatchupIndex(data) : null
  const candidates = new Map<string, Pick>()
  const picks = data?.picks ?? []
  const gamesByChampion = new Map<string, number>()
  for (const pick of picks) {
    gamesByChampion.set(pick.name, (gamesByChampion.get(pick.name) ?? 0) + (pick.games ?? 0))
  }
  for (const pick of picks) {
    const games = pick.games ?? 0
    const totalGames = gamesByChampion.get(pick.name) ?? 0
    if (pick.role === role && !taken.has(pick.name) && pick.game !== undefined &&
        games >= minimumRoleGames && games >= totalGames * minimumRoleShare) {
      candidates.set(pick.name, pick)
    }
  }
  const pool = only ? [candidates.get(only) ?? { role, name: only }] : [...candidates.values()]
  return pool.map(pick => {
    const details = slots.map(slot => ({
      ...slot,
      stats: pairs?.get(pairKey({ ...slot, role, champion: pick.name, game: 0, games: 0 })),
    }))
    const counter = scoreSide(details, 'enemy')
    const synergy = scoreSide(details, 'ally')
    const activeSides = [counter, synergy].filter(side => side.selected)
    const score = activeSides.some(side => side.score !== null)
      ? activeSides.reduce((sum, side) => sum + (side.score ?? 5), 0) / activeSides.length
      : null
    return {
      name: pick.name,
      details,
      counter,
      synergy,
      coverage: counter.covered + synergy.covered,
      score,
      baseline: pick.game,
      baselineGames: pick.games,
    }
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.coverage - a.coverage || (b.baseline ?? -1) - (a.baseline ?? -1) || (b.baselineGames ?? 0) - (a.baselineGames ?? 0) || a.name.localeCompare(b.name))
}






