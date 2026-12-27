import { useCallback, useEffect, useRef, useState } from "react"
import {
  Camera,
  CircleStop,
  Crosshair,
  MousePointer2,
  Play,
  RefreshCw,
  Send,
  Type,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { msgInvoker } from "@/utils/invoker"
import { InvokerFunc } from "@/types"
import type {
  BasicOperation,
  OperationBackend,
  OperationTarget,
} from "@/types/operations"

type Point = { x: number; y: number }
type MediaElement = HTMLImageElement | HTMLVideoElement
type MappedPoint = { media: Point; target: Point }
type CaptureRegion = Point & { width: number; height: number }

const fullCaptureRegion: CaptureRegion = {
  x: 0,
  y: 0,
  width: 1,
  height: 1,
}

export default function DevPage() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const mediaFrameRef = useRef<HTMLDivElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const calibrationRef = useRef(0)
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const hoverPointRef = useRef<MappedPoint | undefined>(undefined)
  const wheelTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const wheelRef = useRef({
    deltaX: 0,
    deltaY: 0,
    point: undefined as MappedPoint | undefined,
  })
  const [tabs, setTabs] = useState<chrome.tabs.Tab[]>([])
  const [targetTabId, setTargetTabId] = useState<number>()
  const [backend, setBackend] = useState<OperationBackend>("syn")
  const [screenshot, setScreenshot] = useState("")
  const [streaming, setStreaming] = useState(false)
  const [streamStatus, setStreamStatus] = useState("")
  const [streamError, setStreamError] = useState("")
  const [displaySurface, setDisplaySurface] = useState("")
  const [captureRegion, setCaptureRegion] =
    useState<CaptureRegion>(fullCaptureRegion)
  const [busy, setBusy] = useState("")
  const [text, setText] = useState("Hello from Web MCP")
  const [lastPoint, setLastPoint] = useState<Point>()
  const [lastMediaPoint, setLastMediaPoint] = useState<Point>()
  const [log, setLog] = useState<string[]>([])

  const refreshTabs = useCallback(async () => {
    const current = await chrome.tabs.getCurrent()
    const allTabs = await chrome.tabs.query({})
    const candidates = allTabs.filter(
      (tab) =>
        tab.id !== current?.id &&
        !!tab.id &&
        /^(https?|file):/.test(tab.url || tab.pendingUrl || ""),
    )
    setTabs(candidates)
    setTargetTabId((selected) =>
      candidates.some((tab) => tab.id === selected)
        ? selected
        : candidates.find((tab) => tab.active)?.id || candidates[0]?.id,
    )
  }, [])

  useEffect(() => {
    refreshTabs().catch(reportError)
    const refresh = () => refreshTabs().catch(reportError)
    chrome.tabs.onCreated.addListener(refresh)
    chrome.tabs.onRemoved.addListener(refresh)
    chrome.tabs.onUpdated.addListener(refresh)
    return () => {
      chrome.tabs.onCreated.removeListener(refresh)
      chrome.tabs.onRemoved.removeListener(refresh)
      chrome.tabs.onUpdated.removeListener(refresh)
      stopStream(streamRef)
      clearTimeout(clickTimerRef.current)
      clearTimeout(hoverTimerRef.current)
      clearTimeout(wheelTimerRef.current)
    }
  }, [refreshTabs])

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = streamRef.current
  }, [streaming])

  useEffect(() => {
    const frame = mediaFrameRef.current
    if (!frame) return
    const preventLocalScroll = (event: WheelEvent) => event.preventDefault()
    frame.addEventListener("wheel", preventLocalScroll, { passive: false })
    return () => {
      frame.removeEventListener("wheel", preventLocalScroll)
    }
  }, [streaming, screenshot])

  useEffect(() => {
    if (
      streaming &&
      displaySurface === "window" &&
      videoRef.current?.videoWidth
    ) {
      calibrateWindowCapture(videoRef.current).catch(reportError)
    }
  }, [targetTabId, streaming, displaySurface])

  async function run(operation: BasicOperation, quiet = false) {
    if (!targetTabId) throw new Error("请先选择目标 tab")
    if (!quiet) setBusy(operation.kind)
    try {
      const response = await msgInvoker.invoke({
        tabId: targetTabId,
        func: InvokerFunc.CallTools,
        args: ["operate", { backend, operation }],
        timeout: 5000,
      })
      if (!quiet) {
        const line = extractResult(response)
        setLog((items) => [
          `${new Date().toLocaleTimeString()}  ${line}`,
          ...items,
        ].slice(0, 20))
      }
    } catch (error) {
      reportError(error)
    } finally {
      if (!quiet) setBusy("")
    }
  }

  async function captureScreenshot() {
    if (!targetTabId) return reportError(new Error("请先选择目标 tab"))
    setBusy("screenshot")
    try {
      const dataUrl = await captureTargetTab()
      setScreenshot(dataUrl)
      setLog((items) => [
        `${new Date().toLocaleTimeString()}  screenshot captured`,
        ...items,
      ])
    } catch (error) {
      reportError(error)
    } finally {
      setBusy("")
    }
  }

  async function captureTargetTab() {
    if (!targetTabId) throw new Error("请先选择目标 tab")
    const target = await chrome.tabs.get(targetTabId)
    if (target.windowId == null) throw new Error("目标 tab 没有 window")
    const [previous] = await chrome.tabs.query({
      active: true,
      windowId: target.windowId,
    })
    try {
      await chrome.tabs.update(targetTabId, { active: true })
      await delay(180)
      return await chrome.tabs.captureVisibleTab(target.windowId, {
        format: "jpeg",
        quality: 88,
      })
    } finally {
      if (previous?.id && previous.id !== targetTabId) {
        await chrome.tabs.update(previous.id, { active: true }).catch(() => {})
      }
    }
  }

  async function startStream() {
    setBusy("stream")
    setStreamError("")
    setStreamStatus("Choose a tab in the browser dialog…")
    try {
      stopStream(streamRef)
      const stream = await navigator.mediaDevices.getDisplayMedia({
        audio: false,
        video: {
          displaySurface: "browser",
        },
      })
      const videoTrack = stream.getVideoTracks()[0]
      if (!videoTrack) throw new Error("No video track was selected")
      const surface = videoTrack.getSettings().displaySurface || "unknown"
      setDisplaySurface(surface)
      setCaptureRegion(fullCaptureRegion)
      streamRef.current = stream
      videoTrack.addEventListener("ended", () => {
        streamRef.current = null
        setStreaming(false)
        setStreamStatus("")
        setDisplaySurface("")
        setCaptureRegion(fullCaptureRegion)
      })
      setStreaming(true)
      setStreamStatus("Waiting for first frame…")
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.play().catch((error) => {
            setStreamError(error instanceof Error ? error.message : String(error))
            reportError(error)
          })
        }
      })
    } catch (error) {
      const message = getErrorMessage(error)
      setStreamError(message)
      setStreamStatus("")
      reportError(error)
    } finally {
      setBusy("")
    }
  }

  function endStream() {
    calibrationRef.current++
    stopStream(streamRef)
    if (videoRef.current) videoRef.current.srcObject = null
    setStreaming(false)
    setStreamStatus("")
    setStreamError("")
    setDisplaySurface("")
    setCaptureRegion(fullCaptureRegion)
  }

  async function calibrateWindowCapture(video: HTMLVideoElement) {
    if (!targetTabId || !video.videoWidth || !video.videoHeight) return
    const calibration = ++calibrationRef.current
    setStreamStatus("Calibrating window content area…")
    try {
      const dataUrl = await captureTargetTab()
      const image = await loadImage(dataUrl)
      if (calibration !== calibrationRef.current) return
      const scaledContentHeight =
        image.naturalHeight * (video.videoWidth / image.naturalWidth)
      const height = Math.min(1, scaledContentHeight / video.videoHeight)
      setCaptureRegion({
        x: 0,
        y: Math.max(0, 1 - height),
        width: 1,
        height,
      })
    } finally {
      if (calibration === calibrationRef.current) setStreamStatus("")
    }
  }

  function runAtPoint(
    point: Point,
    action: "click" | "dblclick" | "hover",
    quiet = false,
  ) {
    setLastPoint(point)
    return run({
      kind: "pointer",
      action,
      target: { point: { ...point, normalized: true } },
    }, quiet)
  }

  function handleMediaClick(event: React.MouseEvent<MediaElement>) {
    event.currentTarget.focus()
    const point = mappedPointFromMediaEvent(event, captureRegion)
    if (!point) return
    clearTimeout(clickTimerRef.current)
    clickTimerRef.current = setTimeout(() => {
      setLastMediaPoint(point.media)
      runAtPoint(point.target, "click")
    }, 220)
  }

  function handleMediaDoubleClick(event: React.MouseEvent<MediaElement>) {
    event.preventDefault()
    event.currentTarget.focus()
    clearTimeout(clickTimerRef.current)
    const point = mappedPointFromMediaEvent(event, captureRegion)
    if (point) {
      setLastMediaPoint(point.media)
      runAtPoint(point.target, "dblclick")
    }
  }

  function handleMediaMove(event: React.PointerEvent<MediaElement>) {
    const point = mappedPointFromMediaEvent(event, captureRegion)
    if (!point) return
    hoverPointRef.current = point
    if (hoverTimerRef.current) return
    hoverTimerRef.current = setTimeout(() => {
      hoverTimerRef.current = undefined
      const latest = hoverPointRef.current
      if (latest) {
        setLastMediaPoint(latest.media)
        runAtPoint(latest.target, "hover", true)
      }
    }, 180)
  }

  function handleMediaWheel(event: React.WheelEvent<MediaElement>) {
    event.currentTarget.focus()
    const point = mappedPointFromMediaEvent(event, captureRegion)
    if (!point) return
    wheelRef.current.point = point
    wheelRef.current.deltaX += normalizeWheelDelta(event.deltaX, event.deltaMode)
    wheelRef.current.deltaY += normalizeWheelDelta(event.deltaY, event.deltaMode)
    if (wheelTimerRef.current) return
    wheelTimerRef.current = setTimeout(() => {
      wheelTimerRef.current = undefined
      const pending = wheelRef.current
      wheelRef.current = { deltaX: 0, deltaY: 0, point: undefined }
      if (!pending.point) return
      setLastMediaPoint(pending.point.media)
      setLastPoint(pending.point.target)
      run({
        kind: "wheel",
        deltaX: pending.deltaX,
        deltaY: pending.deltaY,
        target: {
          point: { ...pending.point.target, normalized: true },
        },
      }, true)
    }, 80)
  }

  function handleMediaKeyDown(event: React.KeyboardEvent<MediaElement>) {
    if (event.nativeEvent.isComposing) return
    event.preventDefault()
    if (["Alt", "Control", "Meta", "Shift"].includes(event.key)) return
    run({
      kind: "key",
      key: event.key,
      modifiers: {
        alt: event.altKey,
        ctrl: event.ctrlKey,
        meta: event.metaKey,
        shift: event.shiftKey,
      },
    }, true)
  }

  const target = lastPoint
    ? { point: { ...lastPoint, normalized: true } } satisfies OperationTarget
    : undefined

  return (
    <main className="min-h-screen bg-[#f4f5f7] text-slate-950">
      <header className="flex h-14 items-center justify-between border-b bg-white px-5">
        <div className="flex items-center gap-3">
          <div className="grid size-8 place-items-center rounded-lg bg-slate-950 text-white">
            <Crosshair className="size-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold">Operation Lab</h1>
            <p className="text-[11px] text-slate-500">
              browser interaction compatibility console
            </p>
          </div>
        </div>
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
          content RPC
        </span>
      </header>

      <div className="grid min-h-[calc(100vh-56px)] grid-cols-[300px_1fr]">
        <aside className="border-r bg-white p-4">
          <Section title="Target tab" icon={<Crosshair />}>
            <div className="flex gap-2">
              <select
                className="h-9 min-w-0 flex-1 rounded-md border bg-white px-2 text-xs"
                value={targetTabId || ""}
                onChange={(event) => {
                  setScreenshot("")
                  setLastPoint(undefined)
                  setLastMediaPoint(undefined)
                  setTargetTabId(Number(event.target.value))
                }}
              >
                {!tabs.length && <option value="">No controllable tabs</option>}
                {tabs.map((tab) => (
                  <option key={tab.id} value={tab.id}>
                    {tab.title || tab.url} · {tab.id}
                  </option>
                ))}
              </select>
              <Button
                size="icon"
                variant="outline"
                onClick={() => refreshTabs().catch(reportError)}
                title="Refresh tabs"
              >
                <RefreshCw />
              </Button>
            </div>
          </Section>

          <Section title="Implementation" icon={<MousePointer2 />}>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
              {(["syn", "user-event", "debugger"] as const).map((item) => (
                <button
                  key={item}
                  className={`rounded-md px-2 py-2 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    backend === item
                      ? "bg-white text-slate-950 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                  disabled={item === "debugger"}
                  onClick={() => setBackend(item)}
                >
                  {item}
                  {item === "debugger" && (
                    <span className="ml-1 text-[9px] text-amber-600">
                      no permission
                    </span>
                  )}
                </button>
              ))}
            </div>
          </Section>

          <Section title="Capture" icon={<Camera />}>
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={!targetTabId || !!busy}
                onClick={captureScreenshot}
              >
                <Camera /> Screenshot
              </Button>
              {streaming ? (
                <Button size="sm" variant="destructive" onClick={endStream}>
                  <CircleStop /> Stop
                </Button>
              ) : (
                <Button size="sm" disabled={!!busy} onClick={startStream}>
                  <Play /> Stream
                </Button>
              )}
            </div>
            <p className="mt-2 truncate text-[11px] text-slate-500">
              {tabs.find((tab) => tab.id === targetTabId)?.url ||
                "Select a target tab"}
            </p>
          </Section>

          <Section title="Text" icon={<Type />}>
            <textarea
              className="min-h-20 w-full resize-y rounded-md border p-2 text-xs outline-none focus:ring-2 focus:ring-slate-300"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button
                size="sm"
                disabled={!target || !!busy}
                onClick={() => target && run({ kind: "text", text, target })}
              >
                <Send /> Type
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!target || !!busy}
                onClick={() => target && run({ kind: "clear", target })}
              >
                Clear
              </Button>
            </div>
          </Section>

          <Section title="Recent results">
            <div className="max-h-36 space-y-1 overflow-auto rounded-md bg-slate-950 p-2 font-mono text-[10px] text-slate-300">
              {log.length
                ? log.map((line, index) => <div key={index}>{line}</div>)
                : <div className="text-slate-600">No operations yet</div>}
            </div>
          </Section>
        </aside>

        <section className="min-w-0 p-5">
          <div className="relative grid min-h-[calc(100vh-96px)] place-items-center overflow-auto rounded-xl border bg-white shadow-sm">
            {streaming || screenshot ? (
              <div
                ref={mediaFrameRef}
                className="relative inline-flex max-h-[calc(100vh-150px)] max-w-full overscroll-none overflow-hidden"
              >
                {streaming ? (
                  <video
                    ref={videoRef}
                    className="block max-h-[calc(100vh-150px)] max-w-full cursor-default outline-none focus:ring-2 focus:ring-inset focus:ring-blue-400"
                    autoPlay
                    muted
                    playsInline
                    tabIndex={0}
                    onClick={handleMediaClick}
                    onDoubleClick={handleMediaDoubleClick}
                    onPointerMove={handleMediaMove}
                    onWheel={handleMediaWheel}
                    onKeyDown={handleMediaKeyDown}
                    onLoadedMetadata={(event) => {
                      if (displaySurface === "window") {
                        calibrateWindowCapture(event.currentTarget).catch(
                          reportError,
                        )
                      } else {
                        setStreamStatus("")
                      }
                    }}
                  />
                ) : (
                  <img
                    src={screenshot}
                    className="block max-h-[calc(100vh-150px)] max-w-full cursor-default outline-none focus:ring-2 focus:ring-inset focus:ring-blue-400"
                    tabIndex={0}
                    draggable={false}
                    onClick={handleMediaClick}
                    onDoubleClick={handleMediaDoubleClick}
                    onPointerMove={handleMediaMove}
                    onWheel={handleMediaWheel}
                    onKeyDown={handleMediaKeyDown}
                    alt="Target tab screenshot"
                  />
                )}
                {displaySurface === "window" && (
                  <div
                    className="pointer-events-none absolute border-2 border-blue-400/80 shadow-[inset_0_0_0_1px_rgba(255,255,255,.7)]"
                    style={{
                      left: `${captureRegion.x * 100}%`,
                      top: `${captureRegion.y * 100}%`,
                      width: `${captureRegion.width * 100}%`,
                      height: `${captureRegion.height * 100}%`,
                    }}
                  />
                )}
                {lastMediaPoint && (
                  <div
                    className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-red-500 bg-red-400/30 shadow-[0_0_0_3px_rgba(239,68,68,.18)]"
                    style={{
                      left: `${lastMediaPoint.x * 100}%`,
                      top: `${lastMediaPoint.y * 100}%`,
                    }}
                  />
                )}
              </div>
            ) : (
              <div className="max-w-sm text-center text-slate-500">
                <Camera className="mx-auto mb-4 size-10 stroke-1" />
                <p className="text-sm text-slate-700">No viewport capture</p>
                <p className="mt-1 text-xs leading-5">
                  截图适合单步验证；实时流由浏览器选择 tab。请确保所选画面与左侧目标 tab 一致。
                </p>
              </div>
            )}
            {!!busy && (
              <div className="absolute right-4 top-4 rounded-full bg-white/10 px-3 py-1 text-[11px] text-white backdrop-blur">
                running {busy}…
              </div>
            )}
            {(streamStatus || streamError) && (
              <div
                className={`absolute bottom-4 left-1/2 max-w-xl -translate-x-1/2 rounded-lg border px-4 py-2 text-center text-xs shadow-sm ${
                  streamError
                    ? "border-red-200 bg-red-50 text-red-700"
                    : "border-blue-200 bg-blue-50 text-blue-700"
                }`}
              >
                {streamError || streamStatus}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  )

  function reportError(error: unknown) {
    const message = getErrorMessage(error)
    setLog((items) => [
      `${new Date().toLocaleTimeString()}  ERROR ${message}`,
      ...items,
    ].slice(0, 20))
  }
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function Section({
  title,
  icon,
  children,
}: {
  title: string
  icon?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="mb-5">
      <h2 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 [&_svg]:size-3.5">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  )
}

function mediaPoint(
  clientX: number,
  clientY: number,
  rect: DOMRect,
): Point | null {
  if (!rect.width || !rect.height) return null
  if (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  ) return null
  return {
    x: (clientX - rect.left) / rect.width,
    y: (clientY - rect.top) / rect.height,
  }
}

function pointFromMediaEvent(event: {
  clientX: number
  clientY: number
  currentTarget: MediaElement
}) {
  const media = event.currentTarget
  return mediaPoint(
    event.clientX,
    event.clientY,
    media.getBoundingClientRect(),
  )
}

function mappedPointFromMediaEvent(
  event: {
    clientX: number
    clientY: number
    currentTarget: MediaElement
  },
  region: CaptureRegion,
): MappedPoint | null {
  const media = pointFromMediaEvent(event)
  if (!media) return null
  if (
    media.x < region.x ||
    media.x > region.x + region.width ||
    media.y < region.y ||
    media.y > region.y + region.height
  ) return null
  return {
    media,
    target: {
      x: (media.x - region.x) / region.width,
      y: (media.y - region.y) / region.height,
    },
  }
}

function normalizeWheelDelta(delta: number, mode: number) {
  if (mode === WheelEvent.DOM_DELTA_LINE) return delta * 16
  if (mode === WheelEvent.DOM_DELTA_PAGE) return delta * window.innerHeight
  return delta
}

function stopStream(ref: React.MutableRefObject<MediaStream | null>) {
  ref.current?.getTracks().forEach((track) => track.stop())
  ref.current = null
}

function extractResult(result: unknown) {
  const content = (result as {
    content?: Array<{ type: string; text?: string }>
  })?.content
  return content?.find((item) => item.type === "text")?.text || "done"
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error("Could not read tab screenshot size"))
    image.src = src
  })
}
