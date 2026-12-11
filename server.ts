import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server as SocketIOServer } from 'socket.io';
import type { RoomKind } from './shared/types.ts';
import { RoomManager, sanitizeRoomId } from './server/rooms.ts';
import { searchWikipediaArticles } from './server/wikipedia.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    pingInterval: 10000,
    pingTimeout: 20000,
  });

  const roomManager = new RoomManager(io);

  // REST API: Create room (multiplayer or solo)
  app.post('/api/rooms', (req, res) => {
    const kind: RoomKind = req.body?.kind === 'solo' ? 'solo' : 'multiplayer';
    const room = roomManager.createRoom(kind);
    res.status(201).json({ roomId: room.roomId, kind: room.kind });
  });

  // REST API: Inspect room metadata for invite links
  app.get('/api/rooms/:roomId', (req, res) => {
    const cleanId = sanitizeRoomId(req.params.roomId);
    if (!cleanId) {
      res.status(400).json({ error: 'Código de sala inválido.' });
      return;
    }
    res.json(roomManager.getRoomSummary(cleanId));
  });

  // REST API: Live autocomplete against Portuguese Wikipedia API
  app.get('/api/wiki/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2) {
      res.json({ results: [] });
      return;
    }
    try {
      const results = await searchWikipediaArticles(q);
      res.json({ results });
    } catch {
      res.status(502).json({ error: 'Erro ao consultar a Wikipédia em português.', results: [] });
    }
  });

  // Socket.IO authoritative real-time events
  io.on('connection', (socket) => {
    socket.on('entrar_sala', (payload) => {
      void roomManager.handleJoinRoom(socket, payload ?? {});
    });

    socket.on('atualizar_config', (payload) => {
      roomManager.handleUpdateConfig(socket, payload ?? {});
    });

    socket.on('iniciar_corrida', () => {
      void roomManager.handleStartRace(socket);
    });

    socket.on('navegar_artigo', (payload) => {
      void roomManager.handleNavigateArticle(socket, payload ?? {});
    });

    socket.on('voltar_artigo', () => {
      void roomManager.handleGoBack(socket);
    });

    socket.on('jogar_novamente', () => {
      roomManager.handlePlayAgain(socket);
    });

    socket.on('sair_sala', () => {
      roomManager.handleLeaveRoom(socket);
    });

    socket.on('disconnect', () => {
      roomManager.handleDisconnect(socket);
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });

    app.use(vite.middlewares);

    // SPA fallback in dev mode so direct links like /sala/a8f2 load cleanly
    app.use(async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/') || req.originalUrl.startsWith('/socket.io')) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.originalUrl.startsWith('/api/') || req.originalUrl.startsWith('/socket.io')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`WikiRace BR rodando em http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Falha ao iniciar servidor WikiRace BR:', err);
  process.exit(1);
});
