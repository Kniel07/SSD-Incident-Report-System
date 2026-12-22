/** True only in the GitHub Pages build (`vite build --mode demo`), where a simulated server runs in the browser. */
export const DEMO = import.meta.env.MODE === 'demo'
/** Evidence held by the simulated server: attachment id to object URL. */
export const demoFiles = new Map<number, string>()
/** Path of the app on its host without a trailing slash: '' normally, '/Repository-Name' on GitHub Pages. */
export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')
