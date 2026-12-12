import { useEffect, useMemo, useRef, useState } from "react"
import Hls from "hls.js"
import VolumeSlider from "@/components/VolumeSlider"

const API_URL = "https://de1.api.radio-browser.info/json/stations/bycountry/Azerbaijan"
// const API_URL = "https://de1.api.radio-browser.info/json/stations"
const ONLY_HTTPS = false // yayımdan əvvəl true edin

const isHls = (url) => url.includes(".m3u8")

function PlayIcon({ className = "size-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11-6.86a1 1 0 0 0 0-1.7l-11-6.86A1 1 0 0 0 8 5.14Z" />
    </svg>
  )
}

function PauseIcon({ className = "size-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M7 4.75A1.75 1.75 0 0 1 8.75 3h.5A1.75 1.75 0 0 1 11 4.75v14.5A1.75 1.75 0 0 1 9.25 21h-.5A1.75 1.75 0 0 1 7 19.25V4.75Zm6 0A1.75 1.75 0 0 1 14.75 3h.5A1.75 1.75 0 0 1 17 4.75v14.5A1.75 1.75 0 0 1 15.25 21h-.5A1.75 1.75 0 0 1 13 19.25V4.75Z" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"
      />
    </svg>
  )
}

function Equalizer() {
  return (
    <span className="flex h-4 items-end gap-0.5" aria-hidden="true">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="w-1 animate-pulse rounded-full bg-indigo-600"
          style={{ height: `${60 + delay / 5}%`, animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  )
}

function Logo({ src, name, className }) {
  const [failed, setFailed] = useState(false)

  if (!src || failed) {
    return (
      <span
        className={`flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-100 to-sky-100 font-semibold text-indigo-600 ${className}`}
      >
        {name.charAt(0).toUpperCase()}
      </span>
    )
  }

  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-xl bg-white object-cover ${className}`}
    />
  )
}

export default function Radio() {
  const audioRef = useRef(null)
  const hlsRef = useRef(null)
  const [stations, setStations] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [current, setCurrent] = useState(null)
  const [status, setStatus] = useState("idle") // idle | loading | playing | paused | error
  const [volume, setVolume] = useState(0.8)
  const [query, setQuery] = useState("")

  // Radioları yüklə
  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const res = await fetch(API_URL, { signal: controller.signal })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()

        const list = data
          .filter((s) => s.lastcheckok === 1)
          .filter((s) => !ONLY_HTTPS || s.url_resolved.startsWith("https://"))
          .map((s) => ({
            id: s.stationuuid,
            name: s.name.trim(),
            url: s.url_resolved,
            logo: s.favicon,
          }))

        setStations(list)
      } catch (err) {
        if (err.name !== "AbortError") setLoadError("Radio siyahısını yükləmək olmadı")
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    load()
    return () => controller.abort()
  }, [])

  // Səs səviyyəsi
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume
  }, [volume])

  // Seçilən radionu oxut (adi axın və ya HLS)
  useEffect(() => {
    const audio = audioRef.current
    if (!current || !audio) return

    setStatus("loading")

    hlsRef.current?.destroy()
    hlsRef.current = null

    const play = () =>
      audio.play().catch((err) => {
        if (err.name === "AbortError") return // radio tez dəyişdirilib, xəta deyil
        console.error("Play xətası:", err.name, err.message)
        setStatus("error")
      })

    if (isHls(current.url)) {
      if (Hls.isSupported()) {
        const hls = new Hls()
        hlsRef.current = hls
        hls.loadSource(current.url)
        hls.attachMedia(audio)
        hls.on(Hls.Events.MANIFEST_PARSED, play)
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) setStatus("error")
        })
      } else if (audio.canPlayType("application/vnd.apple.mpegurl")) {
        audio.src = current.url
        play()
      } else {
        setStatus("error")
      }
    } else {
      audio.src = current.url
      play()
    }

    return () => {
      hlsRef.current?.destroy()
      hlsRef.current = null
    }
  }, [current])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return stations.filter((s) => s.name.toLowerCase().includes(q))
  }, [stations, query])

  const togglePlay = () => {
    const audio = audioRef.current
    if (!audio || !current) return
    if (status === "playing" || status === "loading") {
      audio.pause()
    } else {
      audio.play().catch(() => setStatus("error"))
    }
  }

  const statusText = {
    idle: "",
    loading: "Qoşulur...",
    playing: "İndi oxunur",
    paused: "Dayandırılıb",
    error: "Bu radio işləmir, başqasını seçin",
  }[status]

  return (
    <div className="min-h-screen bg-slate-50 pb-32 text-slate-900">
      {/* Başlıq + axtarış */}
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Radio</h1>
            {!loading && !loadError && (
              <p className="text-sm text-slate-500">{stations.length} radio</p>
            )}
          </div>

          <div className="relative w-full sm:max-w-md">
            <SearchIcon />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Radio axtar"
              className="w-full rounded-full border border-slate-200 bg-slate-100 py-2.5 ps-11 pe-4 text-sm outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {loading && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-200/70" />
            ))}
          </div>
        )}

        {loadError && (
          <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{loadError}</p>
        )}

        {!loading && !loadError && (
          <>
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((s) => {
                const active = current?.id === s.id
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => setCurrent(s)}
                      className={`group flex w-full items-center gap-4 rounded-2xl border p-4 text-start transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:outline-none ${
                        active
                          ? "border-indigo-200 bg-indigo-50 shadow-sm"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <Logo src={s.logo} name={s.name} className="size-12 text-lg" />
                      <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
                      {active && status === "playing" ? (
                        <Equalizer />
                      ) : (
                        <PlayIcon className="size-5 text-slate-300 transition group-hover:text-indigo-600" />
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>

            {filtered.length === 0 && (
              <p className="py-16 text-center text-slate-500">Nəticə tapılmadı</p>
            )}
          </>
        )}
      </main>

      {/* Pleyer */}
      {current && (
        <div className="fixed inset-x-0 bottom-0 z-20 p-3 sm:p-4">
          <div className="mx-auto flex max-w-4xl items-center gap-4 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-xl backdrop-blur sm:p-4">
            <Logo src={current.logo} name={current.name} className="size-12 text-lg" />

            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{current.name}</p>
              <p className={`truncate text-sm ${status === "error" ? "text-red-600" : "text-slate-500"}`}>
                {statusText}
              </p>
            </div>

            <VolumeSlider value={volume} onChange={setVolume} />

            <button
              type="button"
              onClick={togglePlay}
              disabled={status === "error"}
              aria-label={status === "playing" || status === "loading" ? "Dayandır" : "Oxut"}
              className="flex size-12 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white transition hover:bg-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 focus-visible:outline-none disabled:bg-slate-300"
            >
              {status === "playing" || status === "loading" ? <PauseIcon /> : <PlayIcon />}
            </button>
          </div>
        </div>
      )}

      {/* Gizli audio elementi */}
      <audio
        ref={audioRef}
        onPlaying={() => setStatus("playing")}
        onPause={() => setStatus((s) => (s === "error" ? s : "paused"))}
        onWaiting={() => setStatus("loading")}
        onError={() => current && !isHls(current.url) && setStatus("error")}
      />
    </div>
  )
}