import { RoomManager } from './server/rooms.ts'
import { searchWikipediaArticles } from './server/wikipedia.ts'

const actions = new Map(Object.entries({
  entrar_sala:'handleJoinRoom', atualizar_config:'handleUpdateConfig',
  iniciar_corrida:'handleStartRace', navegar_artigo:'handleNavigateArticle',
  voltar_artigo:'handleGoBack', jogar_novamente:'handlePlayAgain'
}))

export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    if (url.pathname === '/api/wiki/search') {
      const q = (url.searchParams.get('q') || '').trim().slice(0,100)
      try { return Response.json({results:q.length < 2 ? [] : await searchWikipediaArticles(q)}) }
      catch { return Response.json({results:[]},{status:502}) }
    }
    const match = /^\/live\/([a-z0-9-]{3,16})$/.exec(url.pathname)
    if (!match || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Not found',{status:404})
    if (req.headers.get('Origin') !== 'https://wikigame-8ey.pages.dev') return new Response('Forbidden',{status:403})
    return env.ROOMS.get(env.ROOMS.idFromName(match[1])).fetch(req)
  }
}

export class RaceRoom {
  peers = new Map()
  manager = new RoomManager({to:dest=>({emit:(event,data)=>{
    for (const peer of this.peers.values()) {
      if (peer.id===dest || peer.room===dest) peer.emit(event,data)
    }
  }})})

  async fetch(req) {
    const roomId = new URL(req.url).pathname.split('/').pop()
    if (this.peers.size>=40) return new Response('Full',{status:429})
    const [client, ws] = Object.values(new WebSocketPair())
    ws.accept()
    const id = crypto.randomUUID()
    const peer = {
      id, room:null,
      join:room=>{peer.room=room},
      leave:()=>{peer.room=null},
      emit:(event,data)=>{if(ws.readyState===1) ws.send(JSON.stringify([event,data]))}
    }
    this.peers.set(id,peer)
    const cleanup=()=>{
      if(this.peers.delete(id)) this.manager.handleDisconnect(peer)
    }
    ws.addEventListener('close',cleanup)
    ws.addEventListener('error',cleanup)
    let busy=false, last=0, count=0
    ws.addEventListener('message',async ({data})=>{
      if(typeof data!=='string'||data.length>4096) return ws.close(1008,'invalid')
      if(Date.now()-last>1000){last=Date.now();count=0}
      if(++count>40) return ws.close(1008,'rate')
      try {
        const [event,arg={}] = JSON.parse(data)
        if(event==='sair_sala'){
          this.manager.handleLeaveRoom(peer)
          ws.close(1000,'left')
          return
        }
        if(!actions.has(event)||!arg||typeof arg!=='object'||busy) return
        if(event==='entrar_sala'){
          if(peer.room||typeof arg.secret!=='string'||arg.secret.length<32||typeof arg.nickname!=='string') return
          busy=true
          const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(roomId+':'+arg.secret))
          arg.playerId=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
          arg.roomId=roomId
          if(!this.peers.has(id)) return
        } else if(!peer.room) return
        if(event==='navegar_artigo'||event==='voltar_artigo') busy=true
        await this.manager[actions.get(event)](peer,arg)
      } catch {
        peer.emit('erro_sala',{message:'Erro ao processar a ação.'})
      } finally {busy=false}
    })
    return new Response(null,{status:101,webSocket:client})
  }
}
