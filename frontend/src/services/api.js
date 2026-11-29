const configuredApiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')
// Older local setups pointed the browser directly at FastAPI on port 8000.
const isLegacyLocalUrl = /^http:\/\/(localhost|127\.0\.0\.1):8000\/api$/i.test(configuredApiUrl)
const API_BASE_URL = isLegacyLocalUrl ? '/api' : configuredApiUrl || '/api'
const API_UNAVAILABLE = 'Could not reach the Drishya API. Check that the backend is running and try again.'

function getErrorMessage(body, fallback = 'Request failed') {
  const detail = body?.detail

  if (typeof detail === 'string') {
    return detail
  }

  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        const location = item.loc
          ?.filter((part) => part !== 'body')
          .join('.')

        return location
          ? `${location}: ${item.msg}`
          : item.msg
      })
      .join(', ')
  }

  if (typeof body?.message === 'string') {
    return body.message
  }

  return fallback
}

export async function api(path, options = {}) {
  const token = localStorage.getItem('drishya_token')

  const headers = new Headers(options.headers || {})

  headers.set('Accept', 'application/json')

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const isFormData =
    typeof FormData !== 'undefined' &&
    options.body instanceof FormData

  if (options.body !== undefined && !isFormData) {
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json')
    }
  }

  let response, responseText
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers })
    responseText = await response.text()
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new Error(API_UNAVAILABLE, { cause: error })
  }

  let body = null

  if (responseText) {
    try {
      body = JSON.parse(responseText)
    } catch {
      if (response.ok) throw new Error('The Drishya API returned an unexpected response. Check the API URL and try again.')
    }
  }

  if (response.status === 401 && token && (!path.startsWith('/auth/') || path === '/auth/logout')) {
    window.dispatchEvent(new Event('drishya:session-expired'))
  }
  if (!response.ok) {
    throw new Error(
      getErrorMessage(body, response.status >= 500 && !body ? API_UNAVAILABLE : `Request failed (${response.status})`)
    )
  }

  return body
}

export { API_BASE_URL }

