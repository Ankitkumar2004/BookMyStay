const BASE = '/api'

export async function fetchAvailableRooms({ checkIn, checkOut, roomType }) {
  const params = new URLSearchParams({ check_in: checkIn, check_out: checkOut })
  if (roomType && roomType !== 'All') params.set('room_type', roomType)
  const res = await fetch(`${BASE}/rooms/availability?${params}`)
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function createReservation(data) {
  const res = await fetch(`${BASE}/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw Object.assign(new Error(err.detail || 'Booking failed'), { status: res.status })
  }
  return res.json()
}

export async function fetchReservation(referenceId) {
  const res = await fetch(`${BASE}/reservations/${referenceId}`)
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function cancelReservation(referenceId) {
  const res = await fetch(`${BASE}/reservations/${referenceId}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function fetchHealth() {
  const res = await fetch('/health')
  if (!res.ok) throw new Error('Health check failed')
  return res.json()
}

export async function fetchReady() {
  const res = await fetch('/ready')
  if (!res.ok) return { status: 'error', database: 'unreachable' }
  return res.json()
}
