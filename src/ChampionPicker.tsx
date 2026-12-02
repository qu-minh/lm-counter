import { useEffect, useRef, useState } from 'react'

export type ChampionOption = { name: string; label: string; image?: string }

const searchable = (value: string) =>
  value.toLowerCase().normalize('NFD').replace(/\p{M}|[^\p{L}\p{N}]/gu, '').replace(/đ/g, 'd')

export function ChampionPicker({ title, options, current, onPick, onClose }: {
  title: string
  options: ChampionOption[]
  current: string
  onPick: (name: string) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const matching = options.filter(option => searchable(option.label).includes(searchable(query)))

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  return <dialog ref={dialog} className="champion-picker" aria-labelledby="picker-title"
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="picker-content">
      <div className="panel-heading">
        <h2 id="picker-title">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Đóng">×</button>
      </div>
      <form className="picker-search" onSubmit={event => {
        event.preventDefault()
        if (query.trim() && matching.length === 1) onPick(matching[0].name)
      }}>
        <input autoFocus type="search" aria-label="Tìm theo tên tướng"
          placeholder="Tìm theo tên tướng…" value={query} onChange={event => setQuery(event.target.value)} />
        {current && <button type="button" onClick={() => onPick('')}>Bỏ chọn</button>}
      </form>
      {matching.length ? <div className="picker-grid">{matching.map(option =>
        <button type="button" key={option.name} aria-pressed={option.name === current} onClick={() => onPick(option.name)}>
          {option.image ? <img src={option.image} alt="" loading="lazy" width={40} height={40} />
            : <span aria-hidden="true">{option.label[0]}</span>}
          {option.label}
        </button>)}</div> : <p role="status">Không tìm thấy tướng phù hợp.</p>}
    </div>
  </dialog>
}
