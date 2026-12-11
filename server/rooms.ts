import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import type {
  ArticlePayload,
  PlayerPublic,
  PodiumReason,
  RoomConfig,
  RoomKind,
  RoomPhase,
  RoomSnapshot,
  TimeLimitOption,
  WinnerNotification,
} from '../shared/types.ts';
import {
  fetchSanitizedArticle,
  getRandomPlayableArticlePair,
  normalizeWikiTitle,
  resolveCanonicalArticle,
} from './wikipedia.ts';

const ROOM_CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const ALLOWED_TIME_LIMITS = new Set<number>([180, 300, 0]);
const FINISH_GRACE_MS = 15_000;
const COUNTDOWN_INITIAL = 3;
const HOST_TRANSFER_GRACE_MS = 8_000;
const LOBBY_DISCONNECT_PURGE_MS = 45_000;
const EMPTY_ROOM_TTL_MS = 120_000;

interface PlayerState {
  playerId: string;
  socketId: string | null;
  nickname: string;
  isHost: boolean;
  connected: boolean;
  joinedAt: number;
  currentArticle: string | null;
  currentPageId: number | null;
  clicks: number;
  historyStack: string[];
  path: string[];
  finished: boolean;
  finishedAt: number | null;
  rank: number | null;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
  hostTransferTimer: ReturnType<typeof setTimeout> | null;
  isNavigating: boolean;
}

interface RoomState {
  roomId: string;
  kind: RoomKind;
  phase: RoomPhase;
  config: RoomConfig;
  players: Map<string, PlayerState>;
  startArticle: string | null;
  startPageId: number | null;
  targetArticle: string | null;
  targetPageId: number | null;
  targetSummary: string | null;
  countdownSeconds: number;
  raceStartedAt: number | null;
  raceEndsAt: number | null;
  finishingEndsAt: number | null;
  winnerPlayerId: string | null;
  finishCount: number;
  podiumReason: PodiumReason;
  isStarting: boolean;
  countdownInterval: ReturnType<typeof setInterval> | null;
  raceTimeout: ReturnType<typeof setTimeout> | null;
  finishingTimeout: ReturnType<typeof setTimeout> | null;
  cleanupTimeout: ReturnType<typeof setTimeout> | null;
}

interface SocketBinding {
  roomId: string;
  playerId: string;
}

export function sanitizeRoomId(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/^sala-/, '');
  if (!/^[a-z0-9-]{3,16}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function sanitizeNickname(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return cleaned;
}

export class RoomManager {
  private readonly io: Server;
  private readonly rooms = new Map<string, RoomState>();
  private readonly socketBindings = new Map<string, SocketBinding>();

  constructor(io: Server) {
    this.io = io;
  }

  private generateUniqueRoomId(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      const bytes = crypto.randomBytes(4);
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    return crypto.randomBytes(3).toString('hex');
  }

  public createRoom(kind: RoomKind = 'multiplayer', preferredRoomId?: string): RoomState {
    const roomId = preferredRoomId ?? this.generateUniqueRoomId();
    const existing = this.rooms.get(roomId);
    if (existing) return existing;

    const room: RoomState = {
      roomId,
      kind,
      phase: 'LOBBY',
      config: {
        mode: 'random',
        startArticle: '',
        targetArticle: '',
        timeLimitSeconds: 300,
      },
      players: new Map(),
      startArticle: null,
      startPageId: null,
      targetArticle: null,
      targetPageId: null,
      targetSummary: null,
      countdownSeconds: 0,
      raceStartedAt: null,
      raceEndsAt: null,
      finishingEndsAt: null,
      winnerPlayerId: null,
      finishCount: 0,
      podiumReason: null,
      isStarting: false,
      countdownInterval: null,
      raceTimeout: null,
      finishingTimeout: null,
      cleanupTimeout: null,
    };

    this.rooms.set(roomId, room);
    this.scheduleRoomCleanupIfEmpty(room);
    return room;
  }

  public getRoomSummary(roomId: string): {
    exists: boolean;
    roomId: string;
    kind: RoomKind;
    phase: RoomPhase;
    playerCount: number;
  } {
    const room = this.rooms.get(roomId);
    if (!room) {
      return {
        exists: false,
        roomId,
        kind: 'multiplayer',
        phase: 'LOBBY',
        playerCount: 0,
      };
    }
    const connectedCount = Array.from(room.players.values()).filter((p) => p.connected).length;
    return {
      exists: true,
      roomId: room.roomId,
      kind: room.kind,
      phase: room.phase,
      playerCount: connectedCount,
    };
  }

  private clearRaceTimers(room: RoomState): void {
    if (room.countdownInterval) {
      clearInterval(room.countdownInterval);
      room.countdownInterval = null;
    }
    if (room.raceTimeout) {
      clearTimeout(room.raceTimeout);
      room.raceTimeout = null;
    }
    if (room.finishingTimeout) {
      clearTimeout(room.finishingTimeout);
      room.finishingTimeout = null;
    }
  }

  private scheduleRoomCleanupIfEmpty(room: RoomState): void {
    if (room.cleanupTimeout) {
      clearTimeout(room.cleanupTimeout);
      room.cleanupTimeout = null;
    }
    const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
    if (!anyConnected) {
      room.cleanupTimeout = setTimeout(() => {
        const stillEmpty = Array.from(room.players.values()).every((p) => !p.connected);
        if (stillEmpty) {
          this.clearRaceTimers(room);
          for (const p of room.players.values()) {
            if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
            if (p.hostTransferTimer) clearTimeout(p.hostTransferTimer);
          }
          this.rooms.delete(room.roomId);
        }
      }, EMPTY_ROOM_TTL_MS);
    }
  }

  private ensureHostAssigned(room: RoomState): void {
    const players = Array.from(room.players.values());
    const connectedPlayers = players.filter((p) => p.connected);
    const activeHost = connectedPlayers.find((p) => p.isHost);
    if (activeHost) return;

    // If an existing host is disconnected within grace window, don't force immediately unless called after grace
    const anyHost = players.find((p) => p.isHost);
    if (anyHost && anyHost.hostTransferTimer) return;

    for (const p of players) p.isHost = false;
    const candidate = connectedPlayers.sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (candidate) {
      candidate.isHost = true;
    }
  }

  private buildSnapshot(room: RoomState, viewerPlayerId?: string): RoomSnapshot {
    const isPodium = room.phase === 'PODIUM';
    const players: PlayerPublic[] = Array.from(room.players.values())
      .sort((a, b) => {
        if (isPodium) {
          if (a.finished && !b.finished) return -1;
          if (!a.finished && b.finished) return 1;
          if (a.finished && b.finished) {
            return (a.rank ?? 999) - (b.rank ?? 999);
          }
          return a.clicks - b.clicks;
        }
        if (a.finished && !b.finished) return -1;
        if (!a.finished && b.finished) return 1;
        if (a.finished && b.finished) return (a.rank ?? 999) - (b.rank ?? 999);
        if (a.isHost && !b.isHost) return -1;
        if (!a.isHost && b.isHost) return 1;
        return a.joinedAt - b.joinedAt;
      })
      .map((p) => ({
        playerId: p.playerId,
        nickname: p.nickname,
        isHost: p.isHost,
        connected: p.connected,
        currentArticle: p.currentArticle,
        clicks: p.clicks,
        canGoBack: p.historyStack.length > 1 && !p.finished,
        finished: p.finished,
        finishedAt: p.finishedAt,
        rank: p.rank,
        path: isPodium || p.playerId === viewerPlayerId ? [...p.path] : [],
      }));

    return {
      roomId: room.roomId,
      kind: room.kind,
      phase: room.phase,
      config: { ...room.config },
      players,
      startArticle: room.startArticle,
      targetArticle: room.targetArticle,
      targetSummary: room.targetSummary,
      countdownSeconds: room.countdownSeconds,
      raceStartedAt: room.raceStartedAt,
      raceEndsAt: room.raceEndsAt,
      finishingEndsAt: room.finishingEndsAt,
      serverNow: Date.now(),
      winnerPlayerId: room.winnerPlayerId,
      podiumReason: room.podiumReason,
    };
  }

  private broadcastRoom(room: RoomState): void {
    for (const player of room.players.values()) {
      if (player.connected && player.socketId) {
        const snapshot = this.buildSnapshot(room, player.playerId);
        this.io.to(player.socketId).emit('estado_sala', snapshot);
      }
    }
  }

  private toArticlePayload(article: {
    title: string;
    pageId: number;
    html: string;
    summary: string;
    linkCount: number;
  }): ArticlePayload {
    return {
      title: article.title,
      pageId: article.pageId,
      html: article.html,
      summary: article.summary,
      linkCount: article.linkCount,
    };
  }

  public async handleJoinRoom(
    socket: Socket,
    payload: { roomId?: string; nickname?: string; playerId?: string; kind?: RoomKind }
  ): Promise<void> {
    const cleanRoomId = sanitizeRoomId(payload.roomId ?? '');
    if (!cleanRoomId) {
      socket.emit('erro_sala', { message: 'Código de sala inválido.' });
      return;
    }

    const cleanNick = sanitizeNickname(payload.nickname ?? '');
    if (!cleanNick) {
      socket.emit('erro_sala', { message: 'Digite um nickname válido para entrar.' });
      return;
    }

    const cleanPlayerId =
      typeof payload.playerId === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(payload.playerId)
        ? payload.playerId
        : crypto.randomUUID();

    // Detach previous binding if socket switches rooms
    this.detachSocketFromCurrentRoom(socket, true);

    const requestedKind: RoomKind = payload.kind === 'solo' ? 'solo' : 'multiplayer';
    let room = this.rooms.get(cleanRoomId);
    if (!room) {
      room = this.createRoom(requestedKind, cleanRoomId);
    }

    // Prevent second player from joining a solo room
    if (room.kind === 'solo' && room.players.size > 0 && !room.players.has(cleanPlayerId)) {
      socket.emit('erro_sala', {
        message: 'Esta sala está em Modo Treino Solo. Crie uma sala multiplayer para jogar com amigos.',
      });
      return;
    }

    if (room.cleanupTimeout) {
      clearTimeout(room.cleanupTimeout);
      room.cleanupTimeout = null;
    }

    let player = room.players.get(cleanPlayerId);
    if (player) {
      // Reconnecting existing player (e.g. F5 refresh or brief disconnect)
      if (player.disconnectTimer) {
        clearTimeout(player.disconnectTimer);
        player.disconnectTimer = null;
      }
      if (player.hostTransferTimer) {
        clearTimeout(player.hostTransferTimer);
        player.hostTransferTimer = null;
      }
      if (player.socketId && player.socketId !== socket.id) {
        this.socketBindings.delete(player.socketId);
      }
      player.socketId = socket.id;
      player.connected = true;
      player.nickname = cleanNick;
    } else {
      const isFirstPlayer = room.players.size === 0;
      player = {
        playerId: cleanPlayerId,
        socketId: socket.id,
        nickname: cleanNick,
        isHost: isFirstPlayer,
        connected: true,
        joinedAt: Date.now(),
        currentArticle: null,
        currentPageId: null,
        clicks: 0,
        historyStack: [],
        path: [],
        finished: false,
        finishedAt: null,
        rank: null,
        disconnectTimer: null,
        hostTransferTimer: null,
        isNavigating: false,
      };

      // If joining mid-race in multiplayer, spawn player at the starting article so they can still participate!
      if ((room.phase === 'PLAYING' || room.phase === 'FINISHING') && room.startArticle && room.startPageId) {
        player.currentArticle = room.startArticle;
        player.currentPageId = room.startPageId;
        player.historyStack = [room.startArticle];
        player.path = [room.startArticle];
      }

      room.players.set(cleanPlayerId, player);
    }

    this.ensureHostAssigned(room);
    this.socketBindings.set(socket.id, { roomId: room.roomId, playerId: cleanPlayerId });
    await socket.join(room.roomId);

    socket.emit('sessao_confirmada', {
      roomId: room.roomId,
      playerId: cleanPlayerId,
      nickname: player.nickname,
    });

    this.broadcastRoom(room);

    // If the game is active and player has a current article, immediately deliver the sanitized article
    if ((room.phase === 'PLAYING' || room.phase === 'FINISHING') && player.currentArticle) {
      try {
        const article = await fetchSanitizedArticle(player.currentArticle);
        socket.emit('artigo_atual', this.toArticlePayload(article));
      } catch (err) {
        socket.emit('erro_sala', {
          message: err instanceof Error ? err.message : 'Falha ao carregar o artigo atual.',
        });
      }
    }
  }

  public handleUpdateConfig(
    socket: Socket,
    payload: Partial<RoomConfig>
  ): void {
    const binding = this.socketBindings.get(socket.id);
    if (!binding) return;

    const room = this.rooms.get(binding.roomId);
    if (!room || room.phase !== 'LOBBY') return;

    const player = room.players.get(binding.playerId);
    if (!player || !player.isHost) {
      socket.emit('erro_sala', { message: 'Apenas o Host pode alterar as configurações da sala.' });
      return;
    }

    if (payload.mode === 'random' || payload.mode === 'custom') {
      room.config.mode = payload.mode;
    }
    if (typeof payload.startArticle === 'string') {
      room.config.startArticle = payload.startArticle.trim().slice(0, 160);
    }
    if (typeof payload.targetArticle === 'string') {
      room.config.targetArticle = payload.targetArticle.trim().slice(0, 160);
    }
    if (
      typeof payload.timeLimitSeconds === 'number' &&
      ALLOWED_TIME_LIMITS.has(payload.timeLimitSeconds)
    ) {
      room.config.timeLimitSeconds = payload.timeLimitSeconds as TimeLimitOption;
    }

    this.broadcastRoom(room);
  }

  public async handleStartRace(socket: Socket): Promise<void> {
    const binding = this.socketBindings.get(socket.id);
    if (!binding) return;

    const room = this.rooms.get(binding.roomId);
    if (!room || room.phase !== 'LOBBY' || room.isStarting) return;

    const player = room.players.get(binding.playerId);
    if (!player || !player.isHost) {
      socket.emit('erro_sala', { message: 'Apenas o Host pode iniciar a corrida.' });
      return;
    }

    const connectedPlayers = Array.from(room.players.values()).filter((p) => p.connected);
    const minPlayers = room.kind === 'solo' ? 1 : 2;
    if (connectedPlayers.length < minPlayers) {
      socket.emit('erro_sala', {
        message: 'Aguarde pelo menos 2 jogadores conectados para iniciar a corrida.',
      });
      return;
    }

    room.isStarting = true;
    this.io.to(room.roomId).emit('preparando_corrida', { loading: true });

    try {
      let startTitle = '';
      let startPageId = 0;
      let targetTitle = '';
      let targetPageId = 0;
      let targetSummary = '';

      if (room.config.mode === 'custom') {
        if (!room.config.startArticle.trim() || !room.config.targetArticle.trim()) {
          throw new Error('Preencha o Artigo Inicial e o Artigo Alvo no modo personalizado.');
        }
        const [resolvedStart, resolvedTarget] = await Promise.all([
          resolveCanonicalArticle(room.config.startArticle),
          resolveCanonicalArticle(room.config.targetArticle),
        ]);
        if (!resolvedStart) {
          throw new Error(`Artigo inicial "${room.config.startArticle}" não encontrado na Wikipédia PT.`);
        }
        if (!resolvedTarget) {
          throw new Error(`Artigo alvo "${room.config.targetArticle}" não encontrado na Wikipédia PT.`);
        }
        if (
          resolvedStart.pageId === resolvedTarget.pageId ||
          normalizeWikiTitle(resolvedStart.title) === normalizeWikiTitle(resolvedTarget.title)
        ) {
          throw new Error('O Artigo Inicial e o Artigo Alvo não podem ser o mesmo artigo.');
        }

        startTitle = resolvedStart.title;
        startPageId = resolvedStart.pageId;
        targetTitle = resolvedTarget.title;
        targetPageId = resolvedTarget.pageId;
        targetSummary = resolvedTarget.summary;
      } else {
        const pair = await getRandomPlayableArticlePair();
        startTitle = pair.start.title;
        startPageId = pair.start.pageId;
        targetTitle = pair.target.title;
        targetPageId = pair.target.pageId;
        targetSummary = pair.target.summary;
      }

      // Pre-fetch and cache the starting article BEFORE starting the 3-2-1 countdown
      const startArticleData = await fetchSanitizedArticle(startTitle);
      startTitle = startArticleData.title;
      startPageId = startArticleData.pageId;

      if (startArticleData.linkCount === 0) {
        throw new Error(`O artigo "${startTitle}" não possui links internos jogáveis. Escolha outro.`);
      }

      // Reset all connected players for the new race (remove stale disconnected players from lobby)
      for (const [pid, p] of room.players.entries()) {
        if (!p.connected) {
          if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
          if (p.hostTransferTimer) clearTimeout(p.hostTransferTimer);
          room.players.delete(pid);
          continue;
        }
        p.currentArticle = startTitle;
        p.currentPageId = startPageId;
        p.clicks = 0;
        p.historyStack = [startTitle];
        p.path = [startTitle];
        p.finished = false;
        p.finishedAt = null;
        p.rank = null;
        p.isNavigating = false;
      }

      this.clearRaceTimers(room);
      room.startArticle = startTitle;
      room.startPageId = startPageId;
      room.targetArticle = targetTitle;
      room.targetPageId = targetPageId;
      room.targetSummary = targetSummary;
      room.winnerPlayerId = null;
      room.finishCount = 0;
      room.podiumReason = null;
      room.raceStartedAt = null;
      room.raceEndsAt = null;
      room.finishingEndsAt = null;
      room.phase = 'COUNTDOWN';
      room.countdownSeconds = COUNTDOWN_INITIAL;
      room.isStarting = false;

      this.io.to(room.roomId).emit('preparando_corrida', { loading: false });
      this.broadcastRoom(room);

      room.countdownInterval = setInterval(() => {
        if (!this.rooms.has(room.roomId) || room.phase !== 'COUNTDOWN') {
          this.clearRaceTimers(room);
          return;
        }

        room.countdownSeconds -= 1;
        if (room.countdownSeconds > 0) {
          this.broadcastRoom(room);
          return;
        }

        if (room.countdownInterval) {
          clearInterval(room.countdownInterval);
          room.countdownInterval = null;
        }

        // Transition authoritatively to PLAYING
        room.phase = 'PLAYING';
        room.raceStartedAt = Date.now();
        if (room.config.timeLimitSeconds > 0) {
          room.raceEndsAt = room.raceStartedAt + room.config.timeLimitSeconds * 1000;
          room.raceTimeout = setTimeout(() => {
            this.transitionToPodium(room, 'time_limit');
          }, room.config.timeLimitSeconds * 1000);
        }

        this.broadcastRoom(room);
        this.io.to(room.roomId).emit('artigo_atual', this.toArticlePayload(startArticleData));
      }, 1000);
    } catch (err) {
      room.isStarting = false;
      this.io.to(room.roomId).emit('preparando_corrida', { loading: false });
      socket.emit('erro_sala', {
        message: err instanceof Error ? err.message : 'Não foi possível iniciar a corrida.',
      });
    }
  }

  public async handleNavigateArticle(
    socket: Socket,
    payload: { targetTitle?: string }
  ): Promise<void> {
    const binding = this.socketBindings.get(socket.id);
    if (!binding) return;

    const room = this.rooms.get(binding.roomId);
    if (!room || (room.phase !== 'PLAYING' && room.phase !== 'FINISHING')) return;

    const player = room.players.get(binding.playerId);
    if (!player || player.finished || !player.currentArticle || player.isNavigating) return;

    const requestedTitle = typeof payload.targetTitle === 'string' ? payload.targetTitle.trim() : '';
    if (!requestedTitle || requestedTitle.length > 220) return;

    player.isNavigating = true;

    try {
      // Server-authoritative anti-cheat: verify the clicked link exists in the player's current article
      const currentCached = await fetchSanitizedArticle(player.currentArticle);
      const normalizedTarget = normalizeWikiTitle(requestedTitle);

      if (!currentCached.validLinks.has(normalizedTarget)) {
        socket.emit('erro_navegacao', {
          message: 'Link inválido para o artigo atual.',
        });
        return;
      }

      const nextArticle = await fetchSanitizedArticle(requestedTitle);

      // Re-check phase in case match ended while fetching
      if (room.phase !== 'PLAYING' && room.phase !== 'FINISHING') return;

      player.currentArticle = nextArticle.title;
      player.currentPageId = nextArticle.pageId;
      player.clicks += 1;
      player.historyStack.push(nextArticle.title);
      player.path.push(nextArticle.title);

      // Check victory (handling Wikipedia redirects via canonical pageId & normalized canonical title)
      const reachedTarget =
        (room.targetPageId !== null && nextArticle.pageId === room.targetPageId) ||
        (room.targetArticle !== null &&
          normalizeWikiTitle(nextArticle.title) === normalizeWikiTitle(room.targetArticle));

      if (reachedTarget) {
        this.handlePlayerVictory(room, player);
      } else {
        socket.emit('artigo_atual', this.toArticlePayload(nextArticle));
        this.broadcastRoom(room);
      }
    } catch (err) {
      socket.emit('erro_navegacao', {
        message: err instanceof Error ? err.message : 'Não foi possível abrir este artigo.',
      });
    } finally {
      player.isNavigating = false;
    }
  }

  public async handleGoBack(socket: Socket): Promise<void> {
    const binding = this.socketBindings.get(socket.id);
    if (!binding) return;

    const room = this.rooms.get(binding.roomId);
    if (!room || (room.phase !== 'PLAYING' && room.phase !== 'FINISHING')) return;

    const player = room.players.get(binding.playerId);
    if (!player || player.finished || player.isNavigating) return;
    if (player.historyStack.length <= 1) return;

    player.isNavigating = true;
    try {
      // Pop current page and move back to previous page; counts as +1 click per official WikiRace rules
      player.historyStack.pop();
      const previousTitle = player.historyStack[player.historyStack.length - 1];
      const prevArticle = await fetchSanitizedArticle(previousTitle);

      if (room.phase !== 'PLAYING' && room.phase !== 'FINISHING') return;

      player.currentArticle = prevArticle.title;
      player.currentPageId = prevArticle.pageId;
      player.clicks += 1;
      player.path.push(prevArticle.title);

      socket.emit('artigo_atual', this.toArticlePayload(prevArticle));
      this.broadcastRoom(room);
    } catch {
      socket.emit('erro_navegacao', { message: 'Não foi possível voltar para o artigo anterior.' });
    } finally {
      player.isNavigating = false;
    }
  }

  private handlePlayerVictory(room: RoomState, player: PlayerState): void {
    const now = Date.now();
    const elapsedMs = room.raceStartedAt ? Math.max(0, now - room.raceStartedAt) : 0;

    room.finishCount += 1;
    player.finished = true;
    player.finishedAt = elapsedMs;
    player.rank = room.finishCount;

    const isFirstWinner = room.winnerPlayerId === null;
    if (isFirstWinner) {
      room.winnerPlayerId = player.playerId;
    }

    const notification: WinnerNotification = {
      playerId: player.playerId,
      nickname: player.nickname,
      rank: player.rank,
      clicks: player.clicks,
      finishedAt: elapsedMs,
      isFirstWinner,
    };
    this.io.to(room.roomId).emit('jogador_venceu', notification);

    if (room.kind === 'solo') {
      this.transitionToPodium(room, 'solo_finished');
      return;
    }

    // Check if all connected players have finished
    const connectedPlayers = Array.from(room.players.values()).filter((p) => p.connected);
    const allFinished = connectedPlayers.every((p) => p.finished);
    if (allFinished) {
      this.transitionToPodium(room, 'all_finished');
      return;
    }

    // First winner triggers the 15-second grace countdown for remaining competitors
    if (room.phase === 'PLAYING') {
      room.phase = 'FINISHING';
      room.finishingEndsAt = now + FINISH_GRACE_MS;

      // Cancel main race timeout if it expires after the 15s grace deadline
      if (room.raceTimeout && (!room.raceEndsAt || room.raceEndsAt > room.finishingEndsAt)) {
        clearTimeout(room.raceTimeout);
        room.raceTimeout = null;
      }

      room.finishingTimeout = setTimeout(() => {
        this.transitionToPodium(room, 'grace_expired');
      }, FINISH_GRACE_MS);
    }

    this.broadcastRoom(room);
  }

  private transitionToPodium(room: RoomState, reason: PodiumReason): void {
    if (room.phase === 'PODIUM' || room.phase === 'LOBBY') return;
    this.clearRaceTimers(room);
    room.phase = 'PODIUM';
    room.podiumReason = reason;
    room.finishingEndsAt = null;
    this.broadcastRoom(room);
  }

  public handlePlayAgain(socket: Socket): void {
    const binding = this.socketBindings.get(socket.id);
    if (!binding) return;

    const room = this.rooms.get(binding.roomId);
    if (!room || room.phase !== 'PODIUM') return;

    const player = room.players.get(binding.playerId);
    if (!player || !player.isHost) {
      socket.emit('erro_sala', { message: 'Apenas o Host pode retornar a sala ao lobby.' });
      return;
    }

    this.clearRaceTimers(room);
    room.phase = 'LOBBY';
    room.startArticle = null;
    room.startPageId = null;
    room.targetArticle = null;
    room.targetPageId = null;
    room.targetSummary = null;
    room.countdownSeconds = 0;
    room.raceStartedAt = null;
    room.raceEndsAt = null;
    room.finishingEndsAt = null;
    room.winnerPlayerId = null;
    room.finishCount = 0;
    room.podiumReason = null;

    for (const [pid, p] of room.players.entries()) {
      if (!p.connected) {
        if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
        if (p.hostTransferTimer) clearTimeout(p.hostTransferTimer);
        room.players.delete(pid);
        continue;
      }
      p.currentArticle = null;
      p.currentPageId = null;
      p.clicks = 0;
      p.historyStack = [];
      p.path = [];
      p.finished = false;
      p.finishedAt = null;
      p.rank = null;
      p.isNavigating = false;
    }

    this.ensureHostAssigned(room);
    this.broadcastRoom(room);
  }

  public handleLeaveRoom(socket: Socket): void {
    this.detachSocketFromCurrentRoom(socket, true);
  }

  public handleDisconnect(socket: Socket): void {
    this.detachSocketFromCurrentRoom(socket, false);
  }

  private detachSocketFromCurrentRoom(socket: Socket, immediateLeave: boolean): void {
    const binding = this.socketBindings.get(socket.id);
    if (!binding) return;

    this.socketBindings.delete(socket.id);
    const room = this.rooms.get(binding.roomId);
    if (!room) return;

    const player = room.players.get(binding.playerId);
    if (!player || player.socketId !== socket.id) return;

    socket.leave(room.roomId);
    player.connected = false;
    player.socketId = null;

    if (immediateLeave) {
      if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
      if (player.hostTransferTimer) clearTimeout(player.hostTransferTimer);

      if (room.phase === 'LOBBY') {
        room.players.delete(player.playerId);
      }
      if (player.isHost) {
        player.isHost = false;
        this.ensureHostAssigned(room);
      }
      this.checkRaceCompletionAfterDisconnect(room);
      this.broadcastRoom(room);
      this.scheduleRoomCleanupIfEmpty(room);
      return;
    }

    // Unexpected disconnect (e.g. F5 refresh or brief network drop)
    if (player.isHost) {
      player.hostTransferTimer = setTimeout(() => {
        player.hostTransferTimer = null;
        if (!player.connected) {
          player.isHost = false;
          this.ensureHostAssigned(room);
          this.broadcastRoom(room);
        }
      }, HOST_TRANSFER_GRACE_MS);
    }

    if (room.phase === 'LOBBY') {
      player.disconnectTimer = setTimeout(() => {
        player.disconnectTimer = null;
        if (!player.connected && room.phase === 'LOBBY') {
          room.players.delete(player.playerId);
          this.ensureHostAssigned(room);
          this.broadcastRoom(room);
          this.scheduleRoomCleanupIfEmpty(room);
        }
      }, LOBBY_DISCONNECT_PURGE_MS);
    }

    this.checkRaceCompletionAfterDisconnect(room);
    this.broadcastRoom(room);
    this.scheduleRoomCleanupIfEmpty(room);
  }

  private checkRaceCompletionAfterDisconnect(room: RoomState): void {
    if (room.phase !== 'FINISHING') return;
    const connected = Array.from(room.players.values()).filter((p) => p.connected);
    if (connected.length > 0 && connected.every((p) => p.finished)) {
      this.transitionToPodium(room, 'all_finished');
    }
  }
}
