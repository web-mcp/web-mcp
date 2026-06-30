interface Element {
  __a11y?: {
    id: string
    inaccessible: boolean
    subtreeInaccessible: boolean
    role: string
    name: string
    disabled: boolean
  }
}

declare module "syn" {
  const click: (el: Element) => void
  const dblclick: (el: Element) => void
  const type: (el: Element, text: string) => void
  const key: (el: Element, key: string) => void
}

declare interface Window {
  syn?: {
    config?: Record<string, number | boolean | string>
  }
  webMcp?: {
    fetch?: typeof fetch
  }
}

interface FetchEvent extends Event {
  clientId: string
  preloadResponse: Promise<Response>
  replacesClientId: string
  resultingClientId: string
  request: Request
  respondWith: (response: Response | Promise<Response>) => void
  waitUntil: (promise: Promise<any>) => void
}
