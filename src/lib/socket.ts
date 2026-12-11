import { io } from 'socket.io-client'

type Handler = (data: any) => void
type Join = {roomId:string; nickname:string; kind?:string}

class LiveSocket {
  connected = true
  private events = new Map<string, Set<Handler>>()
  private ws?: WebSocket
  private join?: Join
  private retry?: number
  private delay = 600
  private secret = crypto.randomUUID()

  constructor() {
    try {
      const key = 'wikirace_live_secret'
      const saved = sessionStorage.getItem(key)
      if (saved) this.secret = saved as typeof this.secret
      else sessionStorage.setItem(key,this.secret)
    } catch { /* ephemeral session */ }
  }

  on(name:string, handler:Handler) {
    if (!this.events.has(name)) this.events.set(name,new Set())
    this.events.get(name)!.add(handler)
  }
  off(name:string, handler:Handler) { this.events.get(name)?.delete(handler) }
  private notify(name:string,data?:unknown) {
    this.events.get(name)?.forEach(fn=>fn(data))
  }
  private stop() {
    clearTimeout(this.retry)
    const previous = this.ws
    this.ws = undefined
    if(previous?.readyState===WebSocket.OPEN) previous.send(JSON.stringify(['sair_sala']))
    previous?.close()
    this.join = undefined
    this.connected = true
  }
  private open() {
    if(!this.join) return
    const ws = new WebSocket('wss://wikigame-live.eduardostuhrengineer.workers.dev/live/'+encodeURIComponent(this.join.roomId))
    this.ws = ws
    ws.onopen = ()=>{
      if(this.ws!==ws) return
      ws.send(JSON.stringify(['entrar_sala',{...this.join, secret:this.secret}]))
      this.connected = true
      this.delay = 600
      this.notify('connect')
    }
    ws.onmessage = e=>{
      if(this.ws!==ws) return
      const [event,data] = JSON.parse(e.data)
      this.notify(event,data)
    }
    ws.onclose = ()=>{
      if(this.ws!==ws) return
      this.connected = false
      this.notify('disconnect')
      this.retry = window.setTimeout(()=>this.open(),this.delay)
      this.delay = Math.min(this.delay*2,6000)
    }
  }
  emit(name:string,data?:any) {
    if(name==='sair_sala') return this.stop()
    if(name==='entrar_sala') {
      if(this.join?.roomId===data.roomId) return
      this.stop()
      this.join = data
      this.open()
    } else if(this.ws?.readyState===WebSocket.OPEN) {
      this.ws.send(JSON.stringify([name,data??{}]))
    }
  }
}

let socket: LiveSocket | ReturnType<typeof io> | undefined
export function getSocket() {
  return socket ??= import.meta.env.PROD ? new LiveSocket() : io()
}
