let database

function openArchive() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('Local recording storage is unavailable.'))
        return
      }
      const request = indexedDB.open('drishya-nova-live', 1)
      request.onupgradeneeded = () => {
        const db = request.result
        const clips = db.createObjectStore('clips', { keyPath: ['account', 'id'] })
        clips.createIndex('viewer', 'account')
        clips.createIndex('interview', ['account', 'interviewId'])
        const chunks = db.createObjectStore('chunks', { keyPath: ['account', 'id', 'index'] })
        chunks.createIndex('clip', ['account', 'id'])
        db.createObjectStore('speech', { keyPath: ['account', 'interviewId', 'questionId'] }).createIndex('viewer', 'account')
      }
      request.onerror = () => reject(request.error)
      request.onsuccess = () => resolve(request.result)
    }).catch((error) => {
      database = null
      throw error
    })
  }
  return database
}

async function transaction(stores, mode, operation) {
  const db = await openArchive()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode)
    const request = operation(tx)
    tx.oncomplete = () => resolve(request?.result)
    tx.onabort = () => reject(tx.error || new Error('Local recording storage was interrupted.'))
  })
}

export function updateClip(clip, value) {
  return transaction(value ? ['clips', 'chunks'] : ['clips'], 'readwrite', (tx) => {
    if (value) tx.objectStore('chunks').put(value)
    tx.objectStore('clips').put(clip)
  })
}

export function listClips(account, interviewId) {
  return transaction('clips', 'readonly', (tx) => interviewId
    ? tx.objectStore('clips').index('interview').getAll([account, interviewId])
    : tx.objectStore('clips').index('viewer').getAll(account))
}

export async function loadClip(clip) {
  const chunks = await transaction('chunks', 'readonly', (tx) =>
    tx.objectStore('chunks').index('clip').getAll([clip.account, clip.id]))
  return new Blob(chunks.map(({ data }) => data), { type: clip.mime })
}

export function deleteClip(clip) {
  return transaction(['clips', 'chunks'], 'readwrite', (tx) => {
    tx.objectStore('clips').delete([clip.account, clip.id])
    const matches = tx.objectStore('chunks').index('clip').openKeyCursor(IDBKeyRange.only([clip.account, clip.id]))
    matches.onsuccess = () => {
      const entry = matches.result
      if (!entry) return
      tx.objectStore('chunks').delete(entry.primaryKey)
      entry.continue()
    }
  })
}

export function saveSpeechMetric(metric) {
  return transaction('speech', 'readwrite', (tx) => tx.objectStore('speech').put(metric))
}

export function listSpeechMetrics(account) {
  return transaction('speech', 'readonly', (tx) => tx.objectStore('speech').index('viewer').getAll(account))
}

export function recordFilename(clip) {
  const type = clip.mime.split(';')[0]
  const extension = type.endsWith('/mp4') ? (clip.mode === 'voice' ? '.m4a' : '.mp4')
    : type.endsWith('/ogg') ? '.ogg' : '.webm'
  return (clip.title.replace(/[<>:"/\\|?*]/g, '_') || 'Nova Live interview') + extension
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
