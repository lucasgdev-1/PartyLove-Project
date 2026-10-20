import { getGoogleDrivePickerToken } from './api'

declare global {
  interface Window {
    gapi?: any
    google?: any
  }
}

let scriptsReady: Promise<void> | null = null

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)
    if (existing?.dataset.loaded === 'true') return resolve()
    const script = existing ?? document.createElement('script')
    script.src = src
    script.async = true
    script.defer = true
    script.onload = () => { script.dataset.loaded = 'true'; resolve() }
    script.onerror = () => reject(new Error('Não foi possível carregar o seletor seguro do Google Drive.'))
    if (!existing) document.head.appendChild(script)
  })
}

async function ensurePickerScripts(): Promise<void> {
  if (!scriptsReady) {
    scriptsReady = loadScript('https://apis.google.com/js/api.js')
      .then(() => new Promise<void>((resolve) => window.gapi.load('picker', resolve)))
  }
  return scriptsReady
}

export async function openGoogleDrivePicker(options: { multiSelect?: boolean } = {}): Promise<string[]> {
  await ensurePickerScripts()
  const token = await getGoogleDrivePickerToken()
  return new Promise((resolve, reject) => {
    try {
      const view = new window.google.picker.DocsView(window.google.picker.ViewId.DOCS)
        .setMimeTypes('video/mp4,video/webm,video/quicktime,video/x-matroska,video/x-msvideo')
        .setIncludeFolders(false)
      const picker = new window.google.picker.PickerBuilder()
        .addView(view)
        .setOAuthToken(token.access_token)
        .setDeveloperKey(token.api_key)
        .setAppId(token.project_number)
        .setOrigin(window.location.origin)
        .setLocale('pt-BR')
        .setTitle('Escolha um vídeo para a sala')
        .enableFeature(window.google.picker.Feature.SUPPORT_DRIVES)
        .setCallback((data: any) => {
          if (data.action === window.google.picker.Action.PICKED) {
            resolve((data.docs ?? []).map((doc: { id?: string }) => doc.id).filter((id: unknown): id is string => typeof id === 'string'))
          }
          if (data.action === window.google.picker.Action.CANCEL) resolve([])
        })
      if (options.multiSelect) picker.enableFeature(window.google.picker.Feature.MULTISELECT_ENABLED)
      if (window.innerWidth >= 720) {
        picker.setSize(
          Math.min(1051, window.innerWidth - 32),
          Math.min(650, Math.max(350, window.innerHeight - 64)),
        )
      }
      const builtPicker = picker.build()
      builtPicker.setVisible(true)
    } catch {
      reject(new Error('Não foi possível abrir o seletor de vídeos do Google Drive.'))
    }
  })
}
