import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { renderToString } from 'react-dom/server'
import App from './App.jsx'

for (const filename of readdirSync('dist').filter(file => file.endsWith('.html'))) {
  const path = `dist/${filename}`
  const html = readFileSync(path, 'utf8')
  const page = html.match(/<body data-page="([^"]+)">/)?.[1]
  if (!page || !html.includes('<div id="root"></div>')) {
    throw new Error(`Missing storefront mount point in ${filename}`)
  }
  const contents = renderToString(<App page={page} />)
  writeFileSync(path, html.replace('<div id="root"></div>', () => `<div id="root">${contents}</div>`))
}
