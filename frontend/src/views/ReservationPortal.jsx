import { useState, useCallback, useEffect, useRef } from 'react'
import { Search, BedDouble, X, Check, Copy, Loader2, AlertCircle, Clock } from 'lucide-react'
import {
  fetchAvailableRooms,
  createReservation,
  fetchReservation,
  cancelReservation,
} from '../api/client'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function today() {
  return new Date().toISOString().split('T')[0]
}

function addDays(dateStr, n) {
  const d = new Date(dateStr)
  d.setDate(d.getDate() + n)
  return d.toISOString().split('T')[0]
}

function nightsBetween(checkIn, checkOut) {
  const a = new Date(checkIn)
  const b = new Date(checkOut)
  return Math.max(1, Math.round((b - a) / 86400000))
}

function formatCurrency(amount) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
  }).format(amount)
}

// ─── Room Type Badge & Hotel Imagery ──────────────────────────────────────────

const ROOM_IMAGES = {
  Standard: 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80',
  Deluxe:   'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80',
  Suite:    'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=800&q=80',
}

function RoomTypeTag({ type }) {
  return (
    <span className="text-xs px-2 py-0.5 rounded font-normal bg-stone-800 text-stone-300 border border-stone-700/60 backdrop-blur">
      {type}
    </span>
  )
}

// ─── Static Skeleton ──────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <div className="bg-stone-900 border border-stone-800 rounded-xl overflow-hidden flex flex-col">
      <div className="h-44 w-full bg-stone-800/80" />
      <div className="p-5 space-y-3">
        <div className="flex justify-between items-start">
          <div className="h-5 w-20 bg-stone-800 rounded" />
          <div className="h-5 w-16 bg-stone-800 rounded" />
        </div>
        <div className="h-4 w-28 bg-stone-800/80 rounded" />
        <div className="flex gap-2">
          <div className="h-5 w-14 bg-stone-800/60 rounded" />
          <div className="h-5 w-16 bg-stone-800/60 rounded" />
        </div>
        <div className="h-10 w-full bg-stone-800 rounded-lg mt-3" />
      </div>
    </div>
  )
}

// ─── Toast Feedback Notification ──────────────────────────────────────────────

function Toast({ message, onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 2800)
    return () => clearTimeout(timer)
  }, [onClose])

  return (
    <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 bg-stone-900 border border-amber-500/50 rounded-xl shadow-2xl text-stone-100 text-xs font-medium animate-fadeIn backdrop-blur-md">
      <Check size={14} className="text-amber-400" />
      <span>{message}</span>
    </div>
  )
}

// ─── Booking Modal ─────────────────────────────────────────────────────────────

function BookingModal({ room, checkIn, checkOut, onClose, onSuccess, showToast }) {
  const [guestName, setGuestName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [booked, setBooked] = useState(null)
  const [copied, setCopied] = useState(false)

  const nights = nightsBetween(checkIn, checkOut)
  const total = nights * room.nightly_rate

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const result = await createReservation({
        room_id: room.id,
        guest_name: guestName.trim(),
        guest_email: guestEmail.trim(),
        check_in: checkIn,
        check_out: checkOut,
      })
      setBooked(result)
      if (onSuccess) onSuccess(result)
      if (showToast) showToast(`Reservation ${result.reference_id} confirmed`)
    } catch (err) {
      if (err.status === 409) {
        setError('This room was just booked by another guest. Please select another.')
      } else {
        setError(err.message || 'Booking failed. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }, [guestName, guestEmail, room, checkIn, checkOut, onSuccess, showToast])

  const handleCopy = useCallback(() => {
    if (!booked?.reference_id) return
    navigator.clipboard.writeText(booked.reference_id).then(() => {
      setCopied(true)
      if (showToast) showToast('Booking reference copied to clipboard')
      setTimeout(() => setCopied(false), 2000)
    })
  }, [booked, showToast])

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-stone-900 border border-stone-700 rounded-2xl w-full max-w-md shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-stone-800">
          <div className="flex items-center gap-2.5">
            <BedDouble size={16} className="text-amber-500" />
            <span className="font-medium text-stone-100 text-base">
              {booked ? 'Reservation confirmed' : `Room ${room.room_number}`}
            </span>
          </div>
          <button
            onClick={onClose}
            className="text-stone-400 hover:text-stone-200 transition-colors"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {booked ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 p-4 bg-stone-800/60 border border-stone-700/60 rounded-xl">
                <div className="w-8 h-8 rounded-full bg-emerald-950 border border-emerald-800/60 flex items-center justify-center shrink-0 mt-0.5">
                  <Check size={16} className="text-emerald-400" />
                </div>
                <div>
                  <p className="text-sm font-medium text-stone-200">Reservation confirmed</p>
                  <p className="text-xs text-stone-400 mt-0.5">A confirmation has been sent to {booked.guest_email}</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs text-stone-500 font-medium">Reference</p>
                <div className="flex items-center gap-3 p-3 bg-stone-800/70 border border-stone-700/60 rounded-xl">
                  <span className="font-mono text-base font-medium text-amber-400 flex-1">
                    {booked.reference_id}
                  </span>
                  <button
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-700/80 hover:bg-stone-700 active:scale-[0.98] rounded-lg text-xs text-stone-200 transition-all"
                  >
                    {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 bg-stone-800/40 rounded-lg border border-stone-800/80">
                  <p className="text-stone-500 text-xs mb-1">Guest</p>
                  <p className="text-stone-200 font-medium">{booked.guest_name}</p>
                </div>
                <div className="p-3 bg-stone-800/40 rounded-lg border border-stone-800/80">
                  <p className="text-stone-500 text-xs mb-1">Room</p>
                  <p className="text-stone-200 font-medium">{booked.room_number || room.room_number}</p>
                </div>
                <div className="p-3 bg-stone-800/40 rounded-lg border border-stone-800/80">
                  <p className="text-stone-500 text-xs mb-1">Check-in</p>
                  <p className="text-stone-200 font-medium">{booked.check_in}</p>
                </div>
                <div className="p-3 bg-stone-800/40 rounded-lg border border-stone-800/80">
                  <p className="text-stone-500 text-xs mb-1">Check-out</p>
                  <p className="text-stone-200 font-medium">{booked.check_out}</p>
                </div>
                <div className="p-3 bg-stone-800/40 rounded-lg border border-stone-800/80 col-span-2">
                  <p className="text-stone-500 text-xs mb-1">Total charged</p>
                  <p className="text-amber-400 font-semibold text-lg tabular-nums">{formatCurrency(booked.total_price)}</p>
                </div>
              </div>

              <button
                onClick={onClose}
                className="w-full py-2.5 bg-stone-800 hover:bg-stone-700 active:scale-[0.98] text-stone-200 rounded-lg text-sm font-medium transition-all"
              >
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Room summary */}
              <div className="p-4 bg-stone-800/50 rounded-xl space-y-2 border border-stone-800">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-stone-200 font-medium">Room {room.room_number}</span>
                    <RoomTypeTag type={room.room_type} />
                  </div>
                  <span className="text-amber-400 font-semibold tabular-nums">{formatCurrency(room.nightly_rate)}/night</span>
                </div>
                <div className="flex items-center gap-3 text-xs text-stone-400">
                  <span>Floor {room.floor}</span>
                  <span>·</span>
                  <span>Sleeps {room.capacity}</span>
                </div>
              </div>

              {/* Price calculation */}
              <div className="p-3 bg-stone-800/30 rounded-lg text-sm space-y-1.5 border border-stone-800/80">
                <div className="flex justify-between text-stone-400">
                  <span>{formatCurrency(room.nightly_rate)} × {nights} night{nights !== 1 ? 's' : ''}</span>
                  <span className="tabular-nums">{formatCurrency(total)}</span>
                </div>
                <div className="flex justify-between font-medium text-stone-100 pt-1.5 border-t border-stone-800">
                  <span>Total</span>
                  <span className="text-amber-400 font-semibold tabular-nums">{formatCurrency(total)}</span>
                </div>
              </div>

              {/* Guest fields */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-stone-400 mb-1.5 font-medium">Guest name</label>
                  <input
                    type="text"
                    required
                    value={guestName}
                    onChange={e => setGuestName(e.target.value)}
                    placeholder="Full name"
                    className="w-full bg-stone-800 border border-stone-700 rounded-lg px-3 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:ring-offset-2 focus:ring-offset-stone-900 focus:border-amber-500/60 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-400 mb-1.5 font-medium">Guest email</label>
                  <input
                    type="email"
                    required
                    value={guestEmail}
                    onChange={e => setGuestEmail(e.target.value)}
                    placeholder="email@example.com"
                    className="w-full bg-stone-800 border border-stone-700 rounded-lg px-3 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:ring-offset-2 focus:ring-offset-stone-900 focus:border-amber-500/60 transition-all"
                  />
                </div>
              </div>

              {/* Error */}
              {error && (
                <div className="flex items-start gap-2.5 p-3 bg-red-950/40 border border-red-800/50 rounded-lg text-sm text-red-300">
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed text-stone-950 font-semibold rounded-lg text-sm transition-all flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Confirming…</span>
                  </>
                ) : (
                  `Confirm Booking — ${formatCurrency(total)}`
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Room Card ────────────────────────────────────────────────────────────────

function RoomCard({ room, onBook, index = 0 }) {
  const [coords, setCoords] = useState({ x: 0, y: 0 })
  const [isHovered, setIsHovered] = useState(false)
  const cardRef = useRef(null)

  let amenities = []
  if (typeof room.amenities === 'string') {
    try { amenities = JSON.parse(room.amenities) } catch { amenities = [] }
  } else if (Array.isArray(room.amenities)) {
    amenities = room.amenities
  }

  const handleMouseMove = (e) => {
    if (!cardRef.current) return
    const rect = cardRef.current.getBoundingClientRect()
    setCoords({ x: e.clientX - rect.left, y: e.clientY - rect.top })
  }

  const roomImage = ROOM_IMAGES[room.room_type] || ROOM_IMAGES.Standard

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{ animationDelay: `${index * 30}ms` }}
      className="group relative bg-stone-900 border border-stone-800 rounded-xl overflow-hidden flex flex-col border-l-2 border-l-transparent hover:border-l-amber-500 transition-colors duration-150 animate-fadeIn"
    >
      {/* Subtle cursor spotlight effect */}
      {isHovered && (
        <div
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-300"
          style={{
            background: `radial-gradient(350px circle at ${coords.x}px ${coords.y}px, rgba(245, 158, 11, 0.07), transparent 70%)`,
          }}
        />
      )}
      {/* Hotel room photo with subtle gradient & badge */}
      <div className="relative h-44 w-full overflow-hidden bg-stone-950">
        <img
          src={roomImage}
          alt={`Room ${room.room_number} - ${room.room_type}`}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-900 via-transparent to-transparent opacity-90" />
        <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between">
          <RoomTypeTag type={room.room_type} />
          <span className="text-xs text-stone-300 bg-stone-950/80 px-2 py-0.5 rounded backdrop-blur border border-stone-800">
            Floor {room.floor}
          </span>
        </div>
      </div>

      <div className="p-5 flex-1 flex flex-col gap-4">
        <div className="flex items-start justify-between">
          <div>
            <span className="text-stone-100 font-medium text-lg">Room {room.room_number}</span>
            <p className="text-xs text-stone-400 mt-0.5">Sleeps up to {room.capacity} guests</p>
          </div>
          <div className="text-right">
            <span className="text-amber-400 font-semibold text-xl tabular-nums">{formatCurrency(room.nightly_rate)}</span>
            <p className="text-xs text-stone-500 mt-0.5">per night</p>
          </div>
        </div>

        {amenities.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {amenities.map((a) => (
              <span
                key={a}
                className="text-xs px-2 py-0.5 bg-stone-800/70 text-stone-400 rounded border border-stone-700/40"
              >
                {a}
              </span>
            ))}
          </div>
        )}

        <button
          onClick={() => onBook(room)}
          className="mt-auto w-full py-2.5 bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-stone-950 font-semibold rounded-lg text-sm transition-all"
        >
          Book Now
        </button>
      </div>
    </div>
  )
}

// ─── Reservation Lookup ───────────────────────────────────────────────────────

function ReservationLookup({ showToast }) {
  const [refId, setRefId] = useState('')
  const [reservation, setReservation] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState(null)

  const handleLookup = useCallback(async (e) => {
    e.preventDefault()
    if (!refId.trim()) return
    setLoading(true)
    setError(null)
    setReservation(null)
    try {
      const data = await fetchReservation(refId.trim().toUpperCase())
      setReservation(data)
      if (showToast) showToast(`Found reservation ${data.reference_id}`)
    } catch {
      setError('No reservation found with that reference ID')
    } finally {
      setLoading(false)
    }
  }, [refId, showToast])

  const handleCancel = useCallback(async () => {
    if (!reservation) return
    if (!window.confirm(`Cancel reservation ${reservation.reference_id}? This cannot be undone.`)) return
    setCancelling(true)
    setCancelError(null)
    try {
      await cancelReservation(reservation.reference_id)
      setReservation({ ...reservation, status: 'cancelled' })
      if (showToast) showToast(`Reservation ${reservation.reference_id} cancelled`)
    } catch (err) {
      setCancelError(err.message || 'Cancellation failed')
    } finally {
      setCancelling(false)
    }
  }, [reservation, showToast])

  return (
    <section className="mt-16">
      <div className="mb-6">
        <h2 className="text-xl font-medium text-stone-100">Find a reservation</h2>
        <p className="text-sm text-stone-400 mt-1">Enter your reference ID</p>
      </div>

      <form onSubmit={handleLookup} className="flex gap-3 max-w-lg">
        <input
          type="text"
          value={refId}
          onChange={e => setRefId(e.target.value)}
          placeholder="BK-2026-0001"
          className="flex-1 bg-stone-900 border border-stone-700 rounded-lg px-4 py-2.5 text-sm text-stone-100 placeholder-stone-500 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:ring-offset-2 focus:ring-offset-stone-950 focus:border-amber-500/60 transition-all"
        />
        <button
          type="submit"
          disabled={loading || !refId.trim()}
          className="flex items-center gap-2 px-5 py-2.5 bg-stone-800 hover:bg-stone-700 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-stone-200 rounded-lg text-sm font-medium transition-all"
        >
          {loading ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
          Lookup
        </button>
      </form>

      {error && (
        <div className="mt-4 flex items-center gap-2.5 p-3 bg-red-950/40 border border-red-800/50 rounded-lg text-sm text-red-300 max-w-lg">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {reservation && (
        <div className="mt-6 max-w-lg bg-stone-900 border border-stone-800 border-l-2 border-l-amber-500 rounded-xl p-5 space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between">
            <span className="font-mono text-amber-400 font-medium text-base">{reservation.reference_id}</span>
            <span className={reservation.status === 'confirmed' ? 'text-xs text-stone-400' : 'text-xs text-stone-500 line-through'}>
              {reservation.status}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Guest</p>
              <p className="text-stone-200">{reservation.guest_name}</p>
            </div>
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Email</p>
              <p className="text-stone-200 truncate">{reservation.guest_email}</p>
            </div>
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Check-in</p>
              <p className="text-stone-200 font-mono text-xs">{reservation.check_in}</p>
            </div>
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Check-out</p>
              <p className="text-stone-200 font-mono text-xs">{reservation.check_out}</p>
            </div>
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Room</p>
              <p className="text-stone-200">{reservation.room_number || `#${reservation.room_id}`}</p>
            </div>
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Total</p>
              <p className="text-amber-400 font-semibold tabular-nums">{formatCurrency(reservation.total_price)}</p>
            </div>
          </div>

          {cancelError && (
            <div className="flex items-center gap-2 p-2.5 bg-red-950/40 border border-red-800/50 rounded-lg text-xs text-red-300">
              <AlertCircle size={13} className="shrink-0" />
              <span>{cancelError}</span>
            </div>
          )}

          {reservation.status === 'confirmed' && (
            <button
              onClick={handleCancel}
              disabled={cancelling}
              className="flex items-center gap-2 px-4 py-2 bg-stone-800 hover:bg-stone-700 active:scale-[0.98] border border-stone-700/60 disabled:opacity-50 text-stone-300 hover:text-red-300 rounded-lg text-sm transition-all"
            >
              {cancelling ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />}
              Cancel reservation
            </button>
          )}
        </div>
      )}
    </section>
  )
}

// ─── Main View ─────────────────────────────────────────────────────────────────

export default function ReservationPortal() {
  const [checkIn, setCheckIn] = useState(today())
  const [checkOut, setCheckOut] = useState(addDays(today(), 2))
  const [roomType, setRoomType] = useState('All')
  const [rooms, setRooms] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [searched, setSearched] = useState(false)
  const [selectedRoom, setSelectedRoom] = useState(null)
  const [toastMessage, setToastMessage] = useState(null)

  const handleCheckInChange = useCallback((val) => {
    setCheckIn(val)
    if (val >= checkOut) setCheckOut(addDays(val, 1))
  }, [checkOut])

  const handleSearch = useCallback(async (e) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setSearched(true)
    try {
      const data = await fetchAvailableRooms({ checkIn, checkOut, roomType })
      setRooms(data)
    } catch (err) {
      setError(err.message || 'Failed to fetch available rooms')
      setRooms([])
    } finally {
      setLoading(false)
    }
  }, [checkIn, checkOut, roomType])

  const handleBookingSuccess = useCallback(() => {
    fetchAvailableRooms({ checkIn, checkOut, roomType }).then(setRooms).catch(() => {})
  }, [checkIn, checkOut, roomType])

  const filteredRooms = roomType === 'All' 
    ? rooms 
    : rooms.filter(r => r.room_type === roomType)

  return (
    <div className="max-w-7xl mx-auto px-6 py-10">
      {/* Architectural Hero Banner */}
      <div className="relative rounded-2xl overflow-hidden mb-8 border border-stone-800/80 bg-stone-900 shadow-2xl">
        <div className="absolute inset-0 z-0">
          <img
            src="https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1600&q=80"
            alt="BookMyStay Architecture at Dusk"
            className="w-full h-full object-cover object-center opacity-30"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-stone-950 via-stone-950/85 to-stone-950/40" />
          <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-transparent to-transparent" />
        </div>

        <div className="relative z-10 p-8 sm:p-10 max-w-2xl">
          <span className="inline-flex items-center gap-2 text-xs text-amber-400 font-medium tracking-wide mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            Boutique Hospitality & Direct Booking
          </span>
          <h1 className="text-3xl sm:text-4xl font-medium text-stone-100 tracking-tight leading-tight">
            Composed Stays in the City Center
          </h1>
          <p className="text-stone-300 text-sm sm:text-base mt-2.5 leading-relaxed">
            Direct reservations with guaranteed availability, zero double-booking concurrency, and quiet hospitality.
          </p>
        </div>
      </div>

      {/* Search bar */}
      <form
        onSubmit={handleSearch}
        className="bg-stone-900 border border-stone-800 rounded-2xl p-5 flex flex-wrap gap-4 items-end shadow-lg"
      >
        {/* Check-in */}
        <div className="flex flex-col gap-1.5 flex-1 min-w-[150px]">
          <label className="text-xs text-stone-400 font-medium">Check-in</label>
          <input
            type="date"
            value={checkIn}
            min={today()}
            onChange={e => handleCheckInChange(e.target.value)}
            required
            className="bg-stone-800 border border-stone-700 rounded-lg px-3 py-2.5 text-sm text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:ring-offset-2 focus:ring-offset-stone-900 focus:border-amber-500/60 transition-all"
          />
        </div>

        {/* Check-out */}
        <div className="flex flex-col gap-1.5 flex-1 min-w-[150px]">
          <label className="text-xs text-stone-400 font-medium">Check-out</label>
          <input
            type="date"
            value={checkOut}
            min={addDays(checkIn, 1)}
            onChange={e => setCheckOut(e.target.value)}
            required
            className="bg-stone-800 border border-stone-700 rounded-lg px-3 py-2.5 text-sm text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:ring-offset-2 focus:ring-offset-stone-900 focus:border-amber-500/60 transition-all"
          />
        </div>

        {/* Room type */}
        <div className="flex flex-col gap-1.5 flex-1 min-w-[140px]">
          <label className="text-xs text-stone-400 font-medium">Room type</label>
          <select
            value={roomType}
            onChange={e => setRoomType(e.target.value)}
            className="bg-stone-800 border border-stone-700 rounded-lg px-3 py-2.5 text-sm text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:ring-offset-2 focus:ring-offset-stone-900 focus:border-amber-500/60 transition-all"
          >
            <option value="All">All rooms</option>
            <option value="Standard">Standard</option>
            <option value="Deluxe">Deluxe</option>
            <option value="Suite">Suite</option>
          </select>
        </div>

        {/* Live calculated stay duration pill */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-2 bg-stone-800/80 border border-stone-700/60 rounded-lg text-xs text-stone-300 self-end h-[42px]">
          <Clock size={13} className="text-amber-400" />
          <span className="font-medium text-amber-300">{nightsBetween(checkIn, checkOut)} night{nightsBetween(checkIn, checkOut) !== 1 ? 's' : ''}</span>
          <span className="text-stone-500">·</span>
          <span className="text-stone-400">{checkIn.slice(5)} to {checkOut.slice(5)}</span>
        </div>

        {/* Search button */}
        <button
          type="submit"
          disabled={loading}
          className="flex items-center gap-2 px-6 py-2.5 bg-amber-500 hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed text-stone-950 font-semibold rounded-lg text-sm transition-all"
        >
          {loading ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
          Search
        </button>
      </form>

      {/* Category Quick-Filter Tabs */}
      <div className="flex items-center gap-2 mt-8 mb-4 overflow-x-auto pb-1">
        {['All', 'Standard', 'Deluxe', 'Suite'].map((cat) => {
          const isActive = roomType === cat
          const count = cat === 'All' 
            ? rooms.length 
            : rooms.filter(r => r.room_type === cat).length
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setRoomType(cat)}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                isActive
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40 shadow-sm'
                  : 'bg-stone-900 text-stone-400 border border-stone-800 hover:text-stone-200 hover:bg-stone-800/60'
              }`}
            >
              <span>{cat === 'All' ? 'All Rooms' : cat}</span>
              {rooms.length > 0 && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded tabular-nums ${
                  isActive ? 'bg-amber-500/20 text-amber-200' : 'bg-stone-800 text-stone-500'
                }`}>
                  {count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Results */}
      <div className="mt-4">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : error ? (
          <div className="flex items-center gap-3 p-4 bg-red-950/40 border border-red-800/50 rounded-xl text-red-300">
            <AlertCircle size={18} className="shrink-0" />
            <div>
              <p className="font-medium text-sm">Error loading rooms</p>
              <p className="text-xs mt-0.5 text-red-400">{error}</p>
            </div>
          </div>
        ) : searched && filteredRooms.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center animate-fadeIn">
            <BedDouble size={24} className="text-stone-700 mb-3" />
            <p className="text-stone-300 font-medium text-sm">No {roomType !== 'All' ? roomType : ''} rooms available for selected dates</p>
            <p className="text-stone-500 text-xs mt-1">Try different dates or select another category</p>
          </div>
        ) : filteredRooms.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredRooms.map((room, i) => (
              <RoomCard key={room.id} room={room} onBook={setSelectedRoom} index={i} />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center animate-fadeIn">
            <Search size={24} className="text-stone-700 mb-3" />
            <p className="text-stone-400 text-sm">Select dates above to see open rooms</p>
          </div>
        )}
      </div>

      {/* Reservation lookup */}
      <ReservationLookup showToast={setToastMessage} />

      {/* Booking modal */}
      {selectedRoom && (
        <BookingModal
          room={selectedRoom}
          checkIn={checkIn}
          checkOut={checkOut}
          onClose={() => setSelectedRoom(null)}
          onSuccess={handleBookingSuccess}
          showToast={setToastMessage}
        />
      )}

      {/* Toast feedback */}
      {toastMessage && (
        <Toast message={toastMessage} onClose={() => setToastMessage(null)} />
      )}
    </div>
  )
}
