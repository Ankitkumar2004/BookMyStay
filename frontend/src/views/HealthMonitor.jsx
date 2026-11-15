import { useState, useEffect, useCallback, useRef } from 'react'
import {
  Activity, Database, Server, RefreshCw,
  Clock, Zap,
} from 'lucide-react'
import { fetchHealth, fetchReady } from '../api/client'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatUptime(seconds) {
  if (!seconds && seconds !== 0) return '—'
  const s = Math.floor(seconds)
  const days    = Math.floor(s / 86400)
  const hours   = Math.floor((s % 86400) / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  const secs    = s % 60
  const parts = []
  if (days)    parts.push(`${days}d`)
  if (hours)   parts.push(`${hours}h`)
  if (minutes) parts.push(`${minutes}m`)
  parts.push(`${secs}s`)
  return parts.join(' ')
}

function formatTime(date) {
  return date.toTimeString().slice(0, 8)
}

function statusCodeStyle(code) {
  if (code >= 500) return 'text-red-400'
  if (code === 409) return 'text-amber-400'
  if (code >= 400) return 'text-orange-400'
  if (code === 201) return 'text-emerald-400'
  return 'text-stone-400'
}

// ─── Mock Audit Log ───────────────────────────────────────────────────────────

function generateMockLogs() {
  const now = new Date()
  const entries = [
    { method: 'GET',    path: '/api/rooms/availability', status: 200, latency: 24,   reqId: 'a3f7d912' },
    { method: 'POST',   path: '/api/reservations',       status: 201, latency: 87,   reqId: 'b81c0045' },
    { method: 'GET',    path: '/health',                 status: 200, latency: 3,    reqId: 'c99e2211' },
    { method: 'GET',    path: '/api/reservations/BK-2026-0003', status: 200, latency: 18, reqId: 'd1a30f88' },
    { method: 'POST',   path: '/api/reservations',       status: 409, latency: 12,   reqId: 'e44b77cc' },
    { method: 'DELETE', path: '/api/reservations/BK-2026-0001', status: 200, latency: 54, reqId: 'f009aa31' },
    { method: 'GET',    path: '/ready',                  status: 200, latency: 5,    reqId: '01b2e456' },
    { method: 'GET',    path: '/api/rooms/availability', status: 200, latency: 31,   reqId: '12c3f789' },
  ]
  return entries.map((e, i) => {
    const t = new Date(now - (entries.length - i) * 23000)
    return { ...e, timestamp: formatTime(t) }
  })
}

const MOCK_LOGS = generateMockLogs()

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, sub, isFeatured = false }) {
  return (
    <div className="bg-stone-900 border border-stone-800 rounded-xl p-5 flex flex-col justify-between">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs text-stone-500 font-medium">{label}</span>
        <Icon size={15} className="text-stone-500" />
      </div>
      <div>
        <p className={`font-semibold tabular-nums ${isFeatured ? 'text-3xl text-amber-400' : 'text-2xl text-stone-100'}`}>
          {value}
        </p>
        {sub && <p className="text-xs text-stone-500 mt-1">{sub}</p>}
      </div>
    </div>
  )
}

// ─── Service Status Card ──────────────────────────────────────────────────────

function ServiceCard({ title, icon: Icon, status, children }) {
  const isUp = status === 'up'
  return (
    <div className="bg-stone-900 border border-stone-800 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Icon size={16} className="text-stone-400" />
          <span className="text-sm font-medium text-stone-200">{title}</span>
        </div>
        <div className="flex items-center gap-2">
          {isUp ? (
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
            </span>
          ) : (
            <span className="w-2 h-2 rounded-full bg-red-400" />
          )}
          <span className="text-xs text-stone-400 font-normal">
            {isUp ? 'Operational' : 'Degraded'}
          </span>
        </div>
      </div>
      {children}
    </div>
  )
}

// ─── Main View ────────────────────────────────────────────────────────────────

export default function HealthMonitor() {
  const [health, setHealth]         = useState(null)
  const [ready, setReady]           = useState(null)
  const [loading, setLoading]       = useState(false)
  const [fetchError, setFetchError] = useState(null)
  const [lastUpdated, setLastUpdated] = useState(null)
  const [elapsed, setElapsed]       = useState(0)
  const [expandedLog, setExpandedLog] = useState(null)
  const intervalRef = useRef(null)
  const elapsedRef  = useRef(null)

  const doFetch = useCallback(async () => {
    setLoading(true)
    setFetchError(null)
    try {
      const [h, r] = await Promise.all([fetchHealth(), fetchReady()])
      setHealth(h)
      setReady(r)
      setLastUpdated(new Date())
      setElapsed(0)
    } catch (err) {
      setFetchError(err.message || 'Failed to fetch service status')
    } finally {
      setLoading(false)
    }
  }, [])

  // Auto-refresh every 10 seconds
  useEffect(() => {
    doFetch()
    intervalRef.current = setInterval(doFetch, 10000)
    return () => clearInterval(intervalRef.current)
  }, [doFetch])

  // Elapsed counter
  useEffect(() => {
    elapsedRef.current = setInterval(() => {
      setElapsed(prev => prev + 1)
    }, 1000)
    return () => clearInterval(elapsedRef.current)
  }, [])

  const apiStatus = health ? (health.status === 'ok' ? 'up' : 'down') : 'unknown'
  const dbStatus  = ready  ? (ready.database === 'ok' ? 'up' : 'down') : 'unknown'
  const allOk     = apiStatus === 'up' && dbStatus === 'up'

  return (
    <div className="max-w-7xl mx-auto px-6 py-10 space-y-10">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-medium text-stone-100 tracking-tight">Service Health</h1>
          <p className="text-stone-400 mt-1">Live status as of last check.</p>
        </div>
        <div className="flex items-center gap-4">
          {lastUpdated && (
            <span className="flex items-center gap-1.5 text-xs text-stone-500 tabular-nums">
              <Clock size={13} />
              Updated {elapsed}s ago
            </span>
          )}
          <button
            onClick={doFetch}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-stone-800 hover:bg-stone-700 active:scale-[0.98] disabled:opacity-50 text-stone-300 rounded-lg text-sm font-medium transition-all focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:ring-offset-2 focus:ring-offset-stone-950"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Overall system status banner */}
      <div className="flex items-center justify-between p-4 rounded-xl border border-stone-800 bg-stone-900">
        <div className="flex items-center gap-3">
          <span className={`w-2.5 h-2.5 rounded-full ${allOk ? 'bg-emerald-400' : 'bg-red-400'}`} />
          <p className="font-medium text-sm text-stone-200">
            {allOk ? 'All systems operational' : 'Degraded — one or more services are unhealthy'}
          </p>
        </div>
        <span className="text-xs text-stone-500 tabular-nums">
          {lastUpdated ? `Checked ${formatTime(lastUpdated)}` : 'Fetching status…'}
        </span>
      </div>

      {fetchError && (
        <div className="p-3 bg-red-950/40 border border-red-800/50 rounded-xl text-sm text-red-300">
          {fetchError}
        </div>
      )}

      {/* Service status cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <ServiceCard title="API Service" icon={Server} status={apiStatus}>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Version</p>
              <p className="text-stone-300 font-mono text-xs">{health?.version ?? '—'}</p>
            </div>
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Uptime</p>
              <p className="text-stone-300 font-mono text-xs tabular-nums">{health?.uptime_seconds != null ? formatUptime(health.uptime_seconds) : '—'}</p>
            </div>
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Status</p>
              <p className="text-stone-300 capitalize text-xs">{health?.status ?? '—'}</p>
            </div>
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Environment</p>
              <p className="text-stone-300 text-xs">Production</p>
            </div>
          </div>
        </ServiceCard>

        <ServiceCard title="Database" icon={Database} status={dbStatus}>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Connection</p>
              <p className={`font-medium text-xs ${dbStatus === 'up' ? 'text-stone-200' : 'text-red-400'}`}>
                {dbStatus === 'up' ? 'Connected' : 'Disconnected'}
              </p>
            </div>
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Engine</p>
              <p className="text-stone-300 text-xs">PostgreSQL 16</p>
            </div>
            <div>
              <p className="text-xs text-stone-500 mb-0.5">DB Status</p>
              <p className="text-stone-300 font-mono text-xs">{ready?.database ?? '—'}</p>
            </div>
            <div>
              <p className="text-xs text-stone-500 mb-0.5">Pool</p>
              <p className="text-stone-300 font-mono text-xs">asyncpg</p>
            </div>
          </div>
        </ServiceCard>
      </div>

      {/* Occupancy stats */}
      <div>
        <h2 className="text-base font-medium text-stone-200 mb-4">Occupancy Overview</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard
            icon={Server}
            label="Total rooms"
            value="12"
            sub="3 floors"
          />
          <StatCard
            icon={Activity}
            label="Active bookings"
            value="7"
            sub="Confirmed"
          />
          <StatCard
            icon={Zap}
            label="Occupancy"
            value="58%"
            sub="7 of 12 rooms"
            isFeatured={true}
          />
          <StatCard
            icon={Clock}
            label="Avg stay"
            value="2.4"
            sub="Per booking"
          />
        </div>
      </div>

      {/* Audit log */}
      <div>
        <h2 className="text-base font-medium text-stone-200 mb-4">Recent Audit Log</h2>
        <div className="bg-stone-900 border border-stone-800 rounded-xl overflow-hidden">
          {/* Table header */}
          <div className="grid grid-cols-[85px_70px_1fr_60px_75px_95px] gap-3 px-4 py-2.5 border-b border-stone-800 text-xs text-stone-500 font-medium">
            <span>Time</span>
            <span>Method</span>
            <span>Path</span>
            <span>Status</span>
            <span>Latency</span>
            <span>Request ID</span>
          </div>

          {/* Rows */}
          {MOCK_LOGS.map((entry, i) => (
            <div key={i} className="border-b border-stone-800/60 last:border-0">
              <div
                onClick={() => setExpandedLog(expandedLog === i ? null : i)}
                className={`grid grid-cols-[85px_70px_1fr_60px_75px_95px] gap-3 px-4 py-3 items-center cursor-pointer transition-colors ${
                  expandedLog === i ? 'bg-stone-800/60' : 'hover:bg-stone-800/30'
                }`}
                title="Click to view full structured log payload"
              >
                <span className="font-mono text-xs text-stone-400 tabular-nums">{entry.timestamp}</span>

                <span>
                  <span className="text-xs px-2 py-0.5 rounded font-mono font-normal bg-stone-800 text-stone-400 border border-stone-700/50">
                    {entry.method}
                  </span>
                </span>

                <span className="font-mono text-xs text-stone-300 truncate" title={entry.path}>
                  {entry.path}
                </span>

                <span className={`font-mono text-xs font-medium tabular-nums ${statusCodeStyle(entry.status)}`}>
                  {entry.status}
                </span>

                <span className="font-mono text-xs text-stone-400 tabular-nums">
                  {entry.latency}ms
                </span>

                <span className="font-mono text-xs text-stone-500 truncate hover:text-amber-400 transition-colors" title={entry.reqId}>
                  {entry.reqId}
                </span>
              </div>

              {expandedLog === i && (
                <div className="px-4 py-3 bg-stone-950/90 border-t border-stone-800/80 text-xs font-mono animate-fadeIn">
                  <div className="flex items-center justify-between text-[11px] text-stone-500 mb-1.5">
                    <span>STRUCTURED AUDIT LOG RECORD (RFC 5424)</span>
                    <span className="text-amber-400 hover:underline cursor-pointer" onClick={() => setExpandedLog(null)}>Collapse</span>
                  </div>
                  <pre className="p-3 bg-stone-900/90 rounded border border-stone-800 text-[11px] text-amber-300/90 overflow-x-auto leading-relaxed">
{JSON.stringify({
  request_id: entry.reqId,
  timestamp: `${new Date().toISOString().split('T')[0]}T${entry.timestamp}Z`,
  http_method: entry.method,
  path: entry.path,
  status_code: entry.status,
  latency_ms: entry.latency,
  client_ip: "127.0.0.1",
  security: {
    tls_version: "TLSv1.3",
    ssl_cipher: "ECDHE-RSA-AES256-GCM-SHA384"
  }
}, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="text-xs text-stone-600 mt-2">Demo data — live entries stream from the structured request log.</p>
      </div>
    </div>
  )
}
