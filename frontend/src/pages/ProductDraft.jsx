import DraftPhotos from './DraftPhotos.jsx'
import { useState } from 'react'
import { price } from '../store.jsx'

export default function ProductDraft({ onClose }) {
  const [preview, setPreview] = useState(null)
  const [photos, setPhotos] = useState([])
  const cover = photos.find(photo => photo.cover)

  function showPreview(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    if (fields.mrp && Number(fields.price) > Number(fields.mrp)) {
      const input = event.currentTarget.elements.mrp
      input.setCustomValidity('MRP must be at least the selling price.')
      input.reportValidity()
      input.setCustomValidity('')
      return
    }
    setPreview(fields)
  }

  return <section className="staff-draft">
    <h2>Add product</h2>
    <p>Preview a product here. Closing this form discards the draft.</p>
    <form onSubmit={showPreview} onChange={() => setPreview(null)}>
      <label className="field">Product name<input name="name" required autoFocus /></label>
      <label className="field">SKU<input name="sku" required /></label>
      <label className="field">Category<input name="category" required /></label>
      <label className="field">Pack size<input name="size" placeholder="60 ml" required /></label>
      <label className="field">Selling price (₹)<input name="price" type="number" min="1" step=".01" required /></label>
      <label className="field">MRP (₹, optional)<input name="mrp" type="number" min="1" step=".01" /></label>
      <label className="field">Description<textarea name="description" rows="3" /></label>
      <DraftPhotos photos={photos} onChange={next => { setPhotos(next); setPreview(null) }} />
      {cover && <label className="field">Cover photo description<input name="alt" required /></label>}
      <div className="staff-draft-actions"><button className="btn" type="submit">Preview product</button>
        <button type="button" onClick={onClose}>Close draft</button></div>
    </form>
    {preview && <article className="staff-preview" aria-label="Product preview">
      {photos.map(photo => <img key={photo.original} src={photo.src} alt={photo.cover ? preview.alt : photo.name} />)}
      <div><small>{preview.category} · {preview.sku}</small><h3>{preview.name}</h3>
        <p>{preview.size} · {price(preview.price)} {Number(preview.mrp)>Number(preview.price) && <s>{price(preview.mrp)}</s>}</p>
        <p>{preview.description}</p><p role="status">Preview only · Unpublished</p></div>
    </article>}
  </section>
}
