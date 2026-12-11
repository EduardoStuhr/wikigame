import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import type {
  ArticlePayload,
  RoomConfig,
  RoomKind,
  RoomSnapshot,
  WinnerNotification,
} from '../shared/types';
import { HomeView } from './components/HomeView';
import { LobbyView } from './components/LobbyView';
import { NicknameGate } from './components/NicknameGate';
import { PodiumView } from './components/PodiumView';
import { RaceArenaView } from './components/RaceArenaView';
import {
  extractRoomIdFromPath,
  getOrCreatePlayerId,
  getSavedNickname,
  saveNickname,
  savePlayerId,
} from './lib/session';
import { getSocket } from './lib/socket';
import { soundEngine } from './lib/sound';

export default function App() {
  const [routeRoomId, setRouteRoomId] = useState<string | null>(() =>
    extractRoomIdFromPath(window.location.pathname)
  );
  const [nickname, setNickname] = useState<string>(() => getSavedNickname());
  const [playerId, setPlayerId] = useState<string>(() => getOrCreatePlayerId());
  const [pendingKind, setPendingKind] = useState<RoomKind>('multiplayer');

  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [article, setArticle] = useState<ArticlePayload | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [isConnected, setIsConnected] = useState(true);
  const [isPreparingRace, setIsPreparingRace] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [navigationError, setNavigationError] = useState<string | null>(null);
  const [latestWinner, setLatestWinner] = useState<WinnerNotification | null>(null);
  const [muted, setMuted] = useState(() => soundEngine.isMuted());

  const prevPhaseRef = useRef<RoomSnapshot['phase'] | null>(null);
  const prevCountdownRef = useRef<number>(0);

  const navigatePath = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRouteRoomId(extractRoomIdFromPath(nextPath));
  }, []);

  // Sync with browser back/forward buttons
  useEffect(() => {
    const onPopState = () => {
      const nextRoom = extractRoomIdFromPath(window.location.pathname);
      setRouteRoomId(nextRoom);
      if (!nextRoom) {
        const socket = getSocket();
        socket.emit('sair_sala');
        setRoom(null);
        setArticle(null);
        setLatestWinner(null);
        setRoomError(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Wire Socket.IO real-time listeners once
  useEffect(() => {
    const socket = getSocket();

    const handleConnect = () => {
      setIsConnected(true);
      // Automatic reconnection to room if we're on /sala/:roomId with a saved nickname
      const currentRoomFromUrl = extractRoomIdFromPath(window.location.pathname);
      const savedNick = getSavedNickname();
      if (currentRoomFromUrl && savedNick) {
        socket.emit('entrar_sala', {
          roomId: currentRoomFromUrl,
          nickname: savedNick,
          playerId: getOrCreatePlayerId(),
        });
      }
    };

    const handleDisconnect = () => {
      setIsConnected(false);
    };

    const handleSessionConfirmed = (data: { playerId: string; nickname: string }) => {
      savePlayerId(data.playerId);
      saveNickname(data.nickname);
      setPlayerId(data.playerId);
      setNickname(data.nickname);
      setRoomError(null);
    };

    const handleRoomState = (snapshot: RoomSnapshot) => {
      setServerOffsetMs(snapshot.serverNow - Date.now());
      setRoom(snapshot);
      setRoomError(null);

      // Subtle Web Audio cues on state transitions
      if (snapshot.phase === 'COUNTDOWN' && snapshot.countdownSeconds !== prevCountdownRef.current) {
        if (snapshot.countdownSeconds > 0) {
          soundEngine.playTick();
        }
      }
      if (prevPhaseRef.current === 'COUNTDOWN' && snapshot.phase === 'PLAYING') {
        soundEngine.playGo();
      }
      if (snapshot.phase === 'LOBBY') {
        setArticle(null);
        setLatestWinner(null);
        setNavigationError(null);
        setIsNavigating(false);
      }

      prevPhaseRef.current = snapshot.phase;
      prevCountdownRef.current = snapshot.countdownSeconds;
    };

    const handleCurrentArticle = (payload: ArticlePayload) => {
      setArticle(payload);
      setIsNavigating(false);
      setNavigationError(null);
    };

    const handlePreparing = (data: { loading: boolean }) => {
      setIsPreparingRace(Boolean(data?.loading));
    };

    const handleWinner = (notification: WinnerNotification) => {
      setLatestWinner(notification);
      if (notification.playerId === getOrCreatePlayerId()) {
        soundEngine.playVictory();
      } else if (notification.isFirstWinner) {
        soundEngine.playRivalAlert();
      }
    };

    const handleRoomError = (data: { message?: string }) => {
      setRoomError(data?.message ?? 'Ocorreu um erro na sala.');
      setIsPreparingRace(false);
    };

    const handleNavError = (data: { message?: string }) => {
      setNavigationError(data?.message ?? 'Não foi possível abrir este link.');
      setIsNavigating(false);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('sessao_confirmada', handleSessionConfirmed);
    socket.on('estado_sala', handleRoomState);
    socket.on('artigo_atual', handleCurrentArticle);
    socket.on('preparando_corrida', handlePreparing);
    socket.on('jogador_venceu', handleWinner);
    socket.on('erro_sala', handleRoomError);
    socket.on('erro_navegacao', handleNavError);

    setIsConnected(socket.connected);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('sessao_confirmada', handleSessionConfirmed);
      socket.off('estado_sala', handleRoomState);
      socket.off('artigo_atual', handleCurrentArticle);
      socket.off('preparando_corrida', handlePreparing);
      socket.off('jogador_venceu', handleWinner);
      socket.off('erro_sala', handleRoomError);
      socket.off('erro_navegacao', handleNavError);
    };
  }, []);

  // Automatically emit entrar_sala whenever routeRoomId & nickname are ready
  useEffect(() => {
    if (!routeRoomId || !nickname.trim()) return;
    const socket = getSocket();
    socket.emit('entrar_sala', {
      roomId: routeRoomId,
      nickname: nickname.trim(),
      playerId,
      kind: pendingKind,
    });
  }, [routeRoomId, nickname, playerId, pendingKind]);

  const handleCreateRoom = async (chosenNick: string, kind: RoomKind) => {
    saveNickname(chosenNick);
    setNickname(chosenNick);
    setPendingKind(kind);
    setRoomError(null);

    if (import.meta.env.PROD) {
      navigatePath('/sala/' + crypto.randomUUID().slice(0,8))
      return
    }
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind }),
    });
    if (!res.ok) {
      throw new Error('Falha ao criar sala');
    }
    const data = (await res.json()) as { roomId: string };
    navigatePath(`/sala/${data.roomId}`);
  };

  const handleJoinExistingRoom = (chosenNick: string, roomCode: string) => {
    saveNickname(chosenNick);
    setNickname(chosenNick);
    setPendingKind('multiplayer');
    setRoomError(null);
    navigatePath(`/sala/${roomCode}`);
  };

  const handleConfirmGateNickname = (chosenNick: string) => {
    saveNickname(chosenNick);
    setNickname(chosenNick);
    setRoomError(null);
  };

  const handleLeaveRoom = () => {
    const socket = getSocket();
    socket.emit('sair_sala');
    setRoom(null);
    setArticle(null);
    setLatestWinner(null);
    setRoomError(null);
    setNavigationError(null);
    setPendingKind('multiplayer');
    navigatePath('/');
  };

  const handleUpdateConfig = (partial: Partial<RoomConfig>) => {
    getSocket().emit('atualizar_config', partial);
  };

  const handleStartRace = () => {
    setRoomError(null);
    getSocket().emit('iniciar_corrida');
  };

  const handleNavigateLink = (targetTitle: string) => {
    setIsNavigating(true);
    setNavigationError(null);
    soundEngine.playNavigate();
    getSocket().emit('navegar_artigo', { targetTitle });
  };

  const handleGoBack = () => {
    setIsNavigating(true);
    setNavigationError(null);
    soundEngine.playNavigate();
    getSocket().emit('voltar_artigo');
  };

  const handlePlayAgain = () => {
    getSocket().emit('jogar_novamente');
  };

  const handleToggleMute = () => {
    setMuted(soundEngine.toggleMute());
  };

  // Reconnection banner shown only when live WebSocket connection drops inside a room
  const reconnectBanner = !isConnected && routeRoomId ? (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 bg-[#231D16] border border-[#E59A38]/40 rounded-md px-3.5 py-2 text-xs text-[#F2EFE9] inline-flex items-center gap-2 shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#E59A38]" aria-hidden="true" />
      <span>Reconectando à sala...</span>
    </div>
  ) : null;

  // 1. Home Screen (`/`)
  if (!routeRoomId) {
    return (
      <HomeView
        initialNickname={nickname}
        onCreateRoom={handleCreateRoom}
        onJoinExistingRoom={handleJoinExistingRoom}
        errorMessage={roomError}
      />
    );
  }

  // 2. Direct Invite Link without nickname yet (`/sala/:roomId`)
  if (!nickname.trim()) {
    return (
      <NicknameGate
        roomId={routeRoomId}
        initialNickname=""
        errorMessage={roomError}
        onConfirm={handleConfirmGateNickname}
        onBackHome={handleLeaveRoom}
      />
    );
  }

  // 3. Connecting / Joining Room loading state
  if (!room || room.roomId !== routeRoomId) {
    return (
      <div className="min-h-screen bg-[#0F0F12] text-[#F2EFE9] flex items-center justify-center px-6">
        <div className="text-center space-y-4 max-w-sm">
          {roomError ? (
            <>
              <p className="font-serif text-2xl font-semibold text-[#F2EFE9]">
                Não foi possível entrar
              </p>
              <p className="text-sm text-[#FCA5A5]">{roomError}</p>
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="h-11 px-5 bg-[#E59A38] hover:bg-[#F2B055] text-[#0F0F12] font-semibold text-sm rounded-md transition-colors cursor-pointer"
              >
                Voltar ao início
              </button>
            </>
          ) : (
            <>
              <Loader2 className="w-7 h-7 text-[#E59A38] animate-spin mx-auto" aria-hidden="true" />
              <p className="font-serif text-xl text-[#F2EFE9]">
                Conectando à sala <span className="font-mono text-[#E59A38]">{routeRoomId}</span>
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  // 4. Lobby Phase
  if (room.phase === 'LOBBY') {
    return (
      <>
        <LobbyView
          room={room}
          selfPlayerId={playerId}
          isPreparingRace={isPreparingRace}
          errorMessage={roomError}
          muted={muted}
          onToggleMute={handleToggleMute}
          onUpdateConfig={handleUpdateConfig}
          onStartRace={handleStartRace}
          onLeaveRoom={handleLeaveRoom}
        />
        {reconnectBanner}
      </>
    );
  }

  // 5. Countdown / Active Race / 15s Finishing Phase
  if (room.phase === 'COUNTDOWN' || room.phase === 'PLAYING' || room.phase === 'FINISHING') {
    return (
      <>
        <RaceArenaView
          room={room}
          selfPlayerId={playerId}
          article={article}
          isNavigating={isNavigating}
          serverOffsetMs={serverOffsetMs}
          navigationError={navigationError}
          latestWinner={latestWinner}
          muted={muted}
          onToggleMute={handleToggleMute}
          onNavigateLink={handleNavigateLink}
          onGoBack={handleGoBack}
          onLeaveRoom={handleLeaveRoom}
        />
        {reconnectBanner}
      </>
    );
  }

  // 6. Podium Phase
  return (
    <>
      <PodiumView
        room={room}
        selfPlayerId={playerId}
        onPlayAgain={handlePlayAgain}
        onLeaveRoom={handleLeaveRoom}
      />
      {reconnectBanner}
    </>
  );
}
