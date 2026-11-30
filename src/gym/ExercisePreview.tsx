import { useState } from 'react'

const variants: Record<string, string> = {
  'triceps-dip': 'Biến thể chống tay trên ghế',
  'cable-crossover': 'Biến thể Cable Fly',
}

export default function ExercisePreview({ id, name }: { id: string; name: string }) {
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [failed, setFailed] = useState(false)
  const animated = id !== 'plank'
  const variant = variants[id]
  return <figure className="gym-preview">
    {failed ? <p className="ds-muted">Chưa có minh họa cho {name}.</p> : <>
      <img width="512" height="512" alt={`Minh họa ${name}`}
        src={`${import.meta.env.BASE_URL}gym/${id}.${animated && playing ? 'gif' : 'webp'}`}
        onError={() => setFailed(true)} />
      <figcaption>{name}{variant && ` · ${variant}`}</figcaption>
      {animated && <button type="button" className="ds-quiet" onClick={() => setPlaying(!playing)}>
        {playing ? 'Xem ảnh tĩnh' : 'Phát minh họa'}
      </button>}
    </>}
    <small><a href="https://repdb.co" target="_blank" rel="noreferrer">Exercise data by RepDB (repdb.co)</a></small>
  </figure>
}
