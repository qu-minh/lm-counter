import { useEffect, useMemo, useState } from 'react'
import { fallbackPicks, matchupPoints, minimumRoleGames, minimumRoleShare, parseDataset, rankPicks, roles } from './draft'
import type { Dataset, Role } from './draft'
import { loadRoster } from './riotRoster'
import { ChampionPicker } from './ChampionPicker'
import allRolesIcon from './assets/icons_role/All_roles_icon.png'
import topIcon from './assets/icons_role/Top_icon.png'
import jungleIcon from './assets/icons_role/Jungle_icon.png'
import midIcon from './assets/icons_role/Middle_icon.png'
import adcIcon from './assets/icons_role/Bottom_icon.png'
import supportIcon from './assets/icons_role/Support_icon.png'
import './App.css'

const roleIcons: Record<Role, string> = { Top: topIcon, Jungle: jungleIcon, Mid: midIcon, ADC: adcIcon, Support: supportIcon }

type Slot = { side: 'ally' | 'enemy'; position: Role }
const teamNames = { ally: 'Đội bạn', enemy: 'Đối thủ' }
type Team = Partial<Record<Role, string>>
type Roster = Awaited<ReturnType<typeof loadRoster>>
const percentages = new Intl.NumberFormat('vi-VN', {
  style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1,
})
const formatRate = (rate?: number | null) => rate == null ? '—' : percentages.format(rate / 100)
const points = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const formatPoints = (score: number | null) => score === null ? '—' : points.format(score) + '/10'
const normalizeName = (name: string) => name.normalize('NFKC').replace(/[‘’]/g, "'")

function App() {
  const [data, setData] = useState<Dataset | null>(null)
  const [roster, setRoster] = useState<Roster | null>(null)
  const [rosterError, setRosterError] = useState(false)
  const [rosterRequest, setRosterRequest] = useState(0)
  const [role, setRole] = useState<Role | null>(null)
  const [pendingRole, setPendingRole] = useState<Role | null>(null)
  const hasRole = role !== null
  const [allies, setAllies] = useState<Team>({})
  const [enemies, setEnemies] = useState<Team>({})
  const [statsLoading, setStatsLoading] = useState(true)
  const [error, setError] = useState('')
  const [showResults, setShowResults] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const [picker, setPicker] = useState<Slot | null>(null)

  useEffect(() => {
    if (!pendingRole) return
    const timer = window.setTimeout(() => {
      setRole(pendingRole)
      setPendingRole(null)
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280)
    return () => window.clearTimeout(timer)
  }, [pendingRole])

  useEffect(() => {
    if (hasRole) document.getElementById('draft-title')?.focus()
  }, [hasRole])

  const selected = new Set([...Object.values(allies), ...Object.values(enemies)].filter(Boolean))

  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      controller.abort()
      setRosterError(true)
    }, 12_000)
    loadRoster(controller.signal).then(setRoster).catch(() => {
      if (!controller.signal.aborted) setRosterError(true)
    }).finally(() => window.clearTimeout(timeout))
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [rosterRequest])

  const championMap = useMemo(() => new Map(
    roster?.champions.map(champion => [normalizeName(champion.name), champion]),
  ), [roster])
  useEffect(() => {
    const configuredUrl = import.meta.env.VITE_STATS_URL
    const url = configuredUrl || import.meta.env.BASE_URL + 'riot-stats.json'
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      controller.abort()
      setError('Tải thống kê quá thời gian. Hãy tải lại trang.')
      setStatsLoading(false)
    }, 15000)
    fetch(url, { signal: controller.signal, cache: 'no-cache' }).then(response => {
      if (!configuredUrl && (response.status === 404 ||
          response.headers.get('content-type')?.includes('text/html'))) return null
      if (!response.ok) throw new Error(String(response.status))
      return response.text()
    }).then(content => {
      if (content === null || controller.signal.aborted) return
      const stats = parseDataset(content)
      setData(current => current ?? stats)
    }).catch(() => {
      if (!controller.signal.aborted) setError('Không tải được thống kê đã cấu hình.')
    }).finally(() => {
      window.clearTimeout(timeout)
      if (!controller.signal.aborted) setStatsLoading(false)
    })
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [])

  const results = useMemo(() => role && showResults ? rankPicks(data, role, allies, enemies) : [],
    [showResults, data, role, allies, enemies])

  function portrait(name: string) {
    const image = championMap.get(normalizeName(name))?.image
    return image ? <img className="portrait" src={image} alt="" loading="lazy" decoding="async" width={26} height={26} /> : null
  }

  const pickerTeam = picker?.side === 'ally' ? allies : enemies
  const pickerCurrent = picker ? pickerTeam[picker.position] ?? '' : ''
  const pickerOptions = picker ? [...new Set([
    ...championMap.keys(),
    ...(roster ? [] : fallbackPicks.map(pick => pick.name)),
    ...(data?.picks.map(pick => pick.name) ?? []),
    ...(pickerCurrent ? [pickerCurrent] : []),
  ])].filter(name => !selected.has(name) || name === pickerCurrent)
    .map(name => ({ name, label: championMap.get(name)?.name ?? name, image: championMap.get(name)?.image }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi')) : []

  function renderFitSummary(result: ReturnType<typeof rankPicks>[number]) {
    if (!result.details.length) return null
    return <span className="fit-summary">
      {([
        ['Đối đầu', 'đối thủ', result.counter],
        ['Ăn ý', 'đồng đội', result.synergy],
      ] as const).map(([label, group, side]) => (
        <span key={label} className="fit-stat">
          <span>{label} <b>{formatPoints(side.score)}</b></span>
          {side.score !== null && <meter min={0} max={10} low={5} high={5} optimum={10}
            value={side.score} aria-label={label + ' trên 10'} />}
          <small>{side.selected === 0 ? 'Chưa chọn ' + group
            : side.covered + '/' + side.selected + ' ' + group + ' có dữ liệu'}</small>
          {side.games > 0 && <small>{side.games.toLocaleString('vi-VN')} lượt ghi nhận{side.games < 10 && ' · Ít mẫu'}</small>}
        </span>
      ))}
    </span>
  }

  function renderMatchups(result: ReturnType<typeof rankPicks>[number]) {
    return (['enemy', 'ally'] as const).map(side => {
      const rows = result.details.filter(detail => detail.side === side)
      if (!rows.length) return null
      const title = side === 'enemy' ? 'Đối đầu' : 'Ăn ý với đồng đội'
      const points = side === 'enemy' ? result.counter : result.synergy
      return <section key={side} className={'matchup-group ' + side}>
        <h3>{title} <b>{formatPoints(points.score)}</b></h3>
        <div className="table-scroll" tabIndex={0} role="region" aria-label={title + ' của ' + result.name}>
          <table>
            <thead><tr>
              <th scope="col">Tướng</th><th scope="col">Điểm /10</th>
              <th scope="col">Tỷ lệ thắng</th>
              <th scope="col">Số trận</th>
            </tr></thead>
            <tbody>{rows.map(({ otherRole, other, stats }) => (
              <tr key={otherRole}>
                <th scope="row">{portrait(other)} {other} <small>{otherRole}</small></th>
                <td>{stats ? <div className="pair-meter">
                  <strong>{formatPoints(matchupPoints(stats.game, stats.games))}</strong>
                  <meter min={0} max={10} low={5} high={5} optimum={10}
                    value={matchupPoints(stats.game, stats.games)} aria-label={'Điểm với ' + other + ' trên 10'} />
                </div> : '—'}</td>
                <td>{formatRate(stats?.game)}</td>


                <td>{stats?.games.toLocaleString('vi-VN') ?? '—'}
                  {stats && stats.games < 10 && <small className="small-sample">Ít mẫu</small>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>
    })
  }

  return (
    <main>
      <header className="masthead">
        <strong className="brand"><span className="brand-mark"><img src={allRolesIcon} alt="" width={22} height={22} /></span><span>Liên Minh <b>Counter</b></span></strong>
        <span className="data-source">{roster
          ? 'Data Dragon ' + roster.patch + ' · ' + roster.champions.length + ' tướng'
          : rosterError ? 'Không tải được Data Dragon' : 'Đang tải danh sách tướng…'}</span>
      </header>
      {!role ? (
        <section className="role-screen" data-leaving={Boolean(pendingRole)} aria-labelledby="role-title">
          <div className="role-orbit" aria-hidden="true" />
          <h1 id="role-title">Chọn đường của bạn</h1>
          <p>Chọn một vị trí để bắt đầu xếp đội hình.</p>
          <div className="role-launch-options">
            {roles.map(position => (
              <button key={position} type="button" disabled={Boolean(pendingRole)}
                data-selected={pendingRole === position} onClick={() => setPendingRole(position)}>
                <img className="role-mark" src={roleIcons[position]} alt="" width={32} height={32} />
                {position}
              </button>
            ))}
          </div>
        </section>
      ) : <div className="draft-screen">
      <section className="intro draft-intro">
        <span className="draft-current-role"><img src={roleIcons[role]} alt="" width={24} height={24} />{role}</span>
        <h1 id="draft-title" tabIndex={-1}>Chọn tướng<br className="hero-break" /> <em>theo đội hình</em></h1>
        <p>Chọn vị trí của bạn, thêm các tướng đã biết rồi xem gợi ý.</p>
        {rosterError && <button onClick={() => {
          setRosterError(false)
          setRosterRequest(current => current + 1)
        }}>Tải lại danh sách tướng</button>}
      </section>
      <div className="workspace">
      <section className="draft" aria-label="Thiết lập đội hình">
        <div className="panel-heading">
          <h2>Đội hình</h2>
          <button className="reset" type="button" disabled={!selected.size} onClick={() => { setAllies({}); setEnemies({}); setShowAll(false); setShowResults(true) }}>Xóa đội hình</button>
        </div>
        <fieldset className="draft-toolbar">
          <legend>Vị trí của bạn</legend>
          <div className="role-options">
            {roles.map(position => (
              <label key={position}>
                <input type="radio" name="draft-role" value={position} checked={role === position} onChange={() => {
                  setRole(position)

                  setShowAll(false)
                  setShowResults(true)
                  setAllies(current => ({ ...current, [position]: '' }))
                }} />
                <span><img src={roleIcons[position]} alt="" width={22} height={22} />{position}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="teams">
          {(['ally', 'enemy'] as const).map(side => {
            const isAlly = side === 'ally'
            const team = isAlly ? allies : enemies

            const title = isAlly ? 'Đội bạn' : 'Đối thủ'
            return <section className={side} key={side}>
              <h2>{title}</h2>
              {roles.map((position, index) => {
                const reserved = isAlly && position === role
                const current = team[position] ?? ''
                const champion = championMap.get(normalizeName(current))
                return <div className="rank-slot" key={position} data-picked={Boolean(current)}>
                  <button className="rank-pick" type="button" disabled={reserved || !role}
                    aria-label={title + ' · ' + position + ' · ' + (current || 'Chọn tướng')}
                    onClick={() => setPicker({ side, position })}>
                    {champion && <span className="rank-art" aria-hidden="true" key={champion.loadingArt}>

                      <img className="rank-splash-full" src={champion.loadingArt} alt=""
                        onError={({ currentTarget }) => {
                          if (currentTarget.src !== champion.splash) currentTarget.src = champion.splash
                          else currentTarget.parentElement?.setAttribute('hidden', '')
                        }} />
                    </span>}
                    {!champion && <span className="rank-portrait" aria-hidden="true">{portrait(current) ?? (reserved ? '◆' : current ? current[0] : '+')}</span>}
                    <span className="draft-slot-code" aria-hidden="true">{isAlly ? 'B' : 'R'}{index + 1}</span>
                    <span className="rank-pick-label"><small>{position}</small>
                      <strong>{reserved ? 'Vị trí của bạn' : current || 'Chọn tướng'}</strong>
                    </span>
                  </button>

                </div>
              })}
            </section>
          })}
        </div>
        <div className="draft-actions">
          <button className="suggest" type="button" aria-controls="recommendations" disabled={!role} onClick={() => {
            setShowResults(true)
            if (window.matchMedia('(max-width: 1100px)').matches) {
              document.getElementById('recommendations')?.focus()
            }
          }}>Gợi ý tướng <span aria-hidden="true">→</span></button>
          <small>Có thể bỏ trống các vị trí chưa biết.</small>
        </div>
      </section>
      <section className="results" id="recommendations" tabIndex={-1} aria-labelledby="results-title">
        <div className="panel-heading">
          <h2 id="results-title">{role ? `Gợi ý ${role}` : 'Gợi ý tướng'}</h2>
          {results.length > 0 && <span className="result-count">{results.length} tướng</span>}
        </div>

        {statsLoading && <p role="status">Đang tải thống kê trận…</p>}
        {error && <p role="alert">{error}</p>}
        {data && <p className="active-dataset">
          <span>Đang dùng</span> {data.source.split(' · Win Lane:')[0]}
        </p>}
        <div className="result-status" aria-live="polite">
          {!role ? <p>Chọn đường của bạn để xem tướng gợi ý.</p>
            : !showResults ? <p>Bấm <strong>Gợi ý tướng</strong> để xem kết quả cho đội hình vừa cập nhật.</p>
            : !results.length ? <p>Chưa có tướng đủ dữ liệu ở vị trí này.</p>
              : !selected.size ? <p>Xếp theo tỷ lệ thắng ở {role}. Thêm tướng đối thủ để xem kèo đối đầu.</p>
                : results.some(result => result.score !== null) ? <p>So sánh điểm Đối đầu và Ăn ý. Mở từng tướng để xem tỷ lệ thắng và số trận của từng cặp.</p>
                  : <p>Chưa có số liệu cho đội hình này. Dưới đây là gợi ý theo vị trí.</p>}
        </div>
        {role && data && <p className="role-sample-note">Tối thiểu {minimumRoleGames} trận ở {role} và {minimumRoleShare * 100}% số trận của tướng trong bộ dữ liệu.</p>}
        {(showAll ? results : results.slice(0, 5)).map((result, index) => (
          <details key={role + ':' + result.name} className="recommendation" style={{ animationDelay: Math.min(index, 4) * 45 + 'ms' }}>
            <summary className="fit-header">
              <span className="champion">
                <span className="champion-avatar">{portrait(result.name) ?? <span aria-hidden="true">{result.name.charAt(0)}</span>}</span>
                <strong>{result.name}</strong>
              </span>
              <span className="score">{result.score !== null
                ? <><small>Điểm tổng</small><b>{formatPoints(result.score)}</b></>
                : result.baseline !== undefined
                  ? <><small>Thắng ở {role} · {result.baselineGames?.toLocaleString('vi-VN')} trận</small><b>{formatRate(result.baseline)}</b></>
                  : 'Gợi ý theo vị trí'}</span>
              {renderFitSummary(result)}
            </summary>
            {result.baselineGames !== undefined && <p className="empty-details">Thắng chung ở {role}: {formatRate(result.baseline)} qua {result.baselineGames.toLocaleString('vi-VN')} trận.</p>}
            {result.score !== null && <p className="empty-details">
              5/10 là mốc trung tính. Điểm có ít mẫu hoặc thiếu dữ liệu cho một số cặp được kéo về mốc này. Khi chọn cả hai đội,
              Đối đầu và Ăn ý có trọng số ngang nhau. Bên thiếu dữ liệu dùng mốc 5/10 khi tính tổng.
            </p>}
            {result.details.length ? renderMatchups(result)
              : <p className="empty-details">Chọn tướng trong đội hình để xem từng kèo.</p>}
          </details>
        ))}
        {results.length > 5 && <button className="more" type="button" onClick={() => setShowAll(current => !current)}>
          {showAll ? 'Thu gọn' : 'Xem thêm ' + (results.length - 5) + ' tướng'}
        </button>}
      </section>
      </div>
      {picker && <ChampionPicker title={teamNames[picker.side] + ' · ' + picker.position}
        options={pickerOptions} current={pickerCurrent} onClose={() => setPicker(null)} onPick={name => {
          const setTeam = picker.side === 'ally' ? setAllies : setEnemies
          setTeam(current => ({ ...current, [picker.position]: name }))

          setShowAll(false)
          setShowResults(false)
          setPicker(null)
        }} />}

      </div>}
    </main>
  )
}

export default App

