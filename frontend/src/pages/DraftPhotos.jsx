import { useEffect, useRef, useState } from 'react'

const accepted = ['image/jpeg', 'image/png', 'image/webp']
const initialCrop = { zoom: 1, x: 50, y: 50 }

function CropEditor({ photo, onApply, onCancel }) {
  const canvas = useRef(null)
  const [image, setImage] = useState(null)
  const [failed, setFailed] = useState(false)
  const [crop, setCrop] = useState(photo.crop || initialCrop)

  useEffect(() => {
    const source = new Image()
    source.onload = () => setImage(source)
    source.onerror = () => setFailed(true)
    source.src = photo.original
    return () => { source.onload = source.onerror = null }
  }, [photo.original])

  useEffect(() => {
    if (!image) return
    const side = Math.min(image.naturalWidth, image.naturalHeight) / crop.zoom
    const x = (image.naturalWidth - side) * crop.x / 100
    const y = (image.naturalHeight - side) * crop.y / 100
    const size = Math.max(1, Math.min(1200, Math.round(side)))
    const surface = canvas.current
    surface.width = surface.height = size
    surface.getContext('2d').drawImage(image, x, y, side, side, 0, 0, size, size)
  }, [image, crop])

  return <section className="draft-crop" aria-label="Crop photo">
    <h3>Crop {photo.name}</h3>
    {failed && <p role="alert">This image could not be opened. Choose another file.</p>}
    <canvas ref={canvas} aria-label="Square crop preview" />
    <div>{[['zoom','Zoom',1,4,0.05],['x','Horizontal position',0,100,1],['y','Vertical position',0,100,1]].map(([key,label,min,max,step]) =>
      <label className="field" key={key}>{label}<input type="range" min={min} max={max} step={step} value={crop[key]}
        onChange={event => setCrop({...crop,[key]:Number(event.target.value)})} /></label>)}
      <div className="staff-draft-actions"><button type="button" className="btn" disabled={!image}
        onClick={() => onApply(canvas.current.toDataURL('image/png'),crop)}>Apply crop</button>
        <button type="button" onClick={onCancel}>Cancel crop</button></div>
    </div>
  </section>
}

export default function DraftPhotos({ photos, onChange }) {
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const urls = useRef(new Set())
  useEffect(() => {
    const retained = new Set(photos.map(photo => photo.original))
    for (const url of urls.current) if (!retained.has(url)) {
      URL.revokeObjectURL(url)
      urls.current.delete(url)
    }
  }, [photos])
  useEffect(() => () => { for (const url of urls.current) URL.revokeObjectURL(url) }, [])
  const galleryCount = photos.filter(photo => !photo.cover).length
  function select(event, cover) {
    const files = Array.from(event.target.files)
    event.target.value = ''
    if (!files.length) return
    if (!cover && files.length + galleryCount > 5) return setError('Choose up to five gallery photos in total. Remove a photo to make room.')
    if (files.some(file => !accepted.includes(file.type))) return setError('Choose JPEG, PNG or WebP images.')
    const added = files.map(file => {
      const original = URL.createObjectURL(file)
      urls.current.add(original)
      return {original,src:original,name:file.name,cover}
    })
    setError('')
    onChange(cover ? [...added,...photos.filter(photo => !photo.cover)] : [...photos,...added])
  }
  const active = photos.find(photo => photo.original === editing)
  return <section className="draft-photos" aria-label="Product photos">
    <label className="field">Cover photo<input type="file" accept={accepted.join(',')} onChange={e=>select(e,true)} /></label>
    <label className="field">Gallery photos ({galleryCount}/5)<input type="file" multiple disabled={galleryCount===5} accept={accepted.join(',')} onChange={e=>select(e,false)} /></label>
    {error && <p role="alert">{error}</p>}
    <div className="draft-thumbs">{photos.map((photo,index) => {
      const label = photo.cover ? 'Cover photo' : 'Gallery photo ' + (index + (photos[0]?.cover ? 0 : 1))
      return <figure key={photo.original}><img src={photo.src} alt={label + ' — ' + photo.name} />
        <figcaption>{label}</figcaption><div>
          <button type="button" aria-label={'Crop '+label} onClick={()=>setEditing(photo.original)}>Crop</button>
          <button type="button" aria-label={'Remove '+label} onClick={()=>{setError('');onChange(photos.filter(p=>p!==photo))}}>Remove</button>
        </div></figure>
    })}</div>
    {active && <CropEditor key={active.original} photo={active} onCancel={()=>setEditing(null)} onApply={(src,crop)=>{
      onChange(photos.map(photo=>photo===active ? {...photo,src,crop} : photo))
      setEditing(null)
    }} />}
  </section>
}
