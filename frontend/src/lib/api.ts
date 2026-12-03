export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'

export function prewarm(): void {
  fetch(`${API_BASE}/health`).catch(() => {})
}
