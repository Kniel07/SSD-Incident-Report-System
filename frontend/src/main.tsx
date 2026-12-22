import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/plus-jakarta-sans'
import '@fortawesome/fontawesome-free/css/fontawesome.min.css'
import '@fortawesome/fontawesome-free/css/solid.min.css'
import 'leaflet/dist/leaflet.css'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App'
import { BASE } from './lib/demo'
import { SessionProvider } from './lib/session'
import './map/map.css'
import './styles.css'
import { ToastProvider } from './ui'

createRoot(document.getElementById('root')!).render(
  <BrowserRouter basename={BASE || '/'}>
    <SessionProvider>
      <ToastProvider>
        <App />
      </ToastProvider>
    </SessionProvider>
  </BrowserRouter>,
)
