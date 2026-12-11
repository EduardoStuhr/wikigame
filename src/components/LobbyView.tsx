import { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Loader2,
  LogOut,
  Play,
  Shuffle,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { RoomConfig, RoomSnapshot, TimeLimitOption } from '../../shared/types';
import { WikiAutocompleteInput } from './WikiAutocompleteInput';

interface LobbyViewProps {
  room: RoomSnapshot;
  selfPlayerId: string;
  isPreparingRace: boolean;
  errorMessage: string | null;
  muted: boolean;
  onToggleMute: () => void;
  onUpdateConfig: (partial: Partial<RoomConfig>) => void;
  onStartRace: () => void;
  onLeaveRoom: () => void;
}

const TIME_OPTIONS: Array<{ value: TimeLimitOption; label: string }> = [
  { value: 180, label: '3 minutos' },
  { value: 300, label: '5 minutos' },
  { value: 0, label: 'Sem limite' },
];

export function LobbyView({
  room,
  selfPlayerId,
  isPreparingRace,
  errorMessage,
  muted,
  onToggleMute,
  onUpdateConfig,
  onStartRace,
  onLeaveRoom,
}: LobbyViewProps) {
  const [copied, setCopied] = useState(false);

  const selfPlayer = room.players.find((p) => p.playerId === selfPlayerId);
  const isHost = Boolean(selfPlayer?.isHost);
  const connectedPlayers = room.players.filter((p) => p.connected);
  const minPlayers = room.kind === 'solo' ? 1 : 2;
  const hasEnoughPlayers = connectedPlayers.length >= minPlayers;
  const customIncomplete =
    room.config.mode === 'custom' &&
    (!room.config.startArticle.trim() || !room.config.targetArticle.trim());
  const canStart = isHost && hasEnoughPlayers && !customIncomplete && !isPreparingRace;

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/sala/${room.roomId}`
      : `/sala/${room.roomId}`;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback copy method inside restricted iframes
      const textarea = document.createElement('textarea');
      textarea.value = inviteUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2400);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#0F0F12] text-[#F2EFE9] flex flex-col">
      {/* Top Bar */}
      <header className="w-full border-b border-[#F2EFE9]/10">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <span className="font-serif text-xl font-semibold tracking-tight text-[#F2EFE9] whitespace-nowrap shrink-0">
            WikiRace BR
          </span>

          <div className="hidden sm:flex items-center gap-3 text-sm text-[#9E988E]">
            <span>{room.kind === 'solo' ? 'Modo Treino Solo' : 'Sala Multiplayer'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[#F2EFE9]">/sala/{room.roomId}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Ativar sons' : 'Silenciar sons'}
              title={muted ? 'Ativar sons' : 'Silenciar sons'}
              className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-[#F2EFE9]/12 text-[#9E988E] hover:text-[#F2EFE9] hover:border-[#F2EFE9]/25 transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onLeaveRoom}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-md border border-[#F2EFE9]/12 text-xs font-medium text-[#9E988E] hover:text-[#F2EFE9] hover:border-[#F2EFE9]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sair
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-10">
        {/* Room Title & Invite Strip */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#F2EFE9]/10">
          <div className="space-y-1.5">
            <p className="text-xs text-[#9E988E]">
              {room.kind === 'solo'
                ? 'Treino individual · Escolha suas regras e comece quando quiser'
                : `Lobby da sala · ${connectedPlayers.length} ${connectedPlayers.length === 1 ? 'jogador conectado' : 'jogadores conectados'}`}
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#F2EFE9]">
              Sala <span className="font-mono text-[#E59A38]">{room.roomId}</span>
            </h1>
          </div>

          {room.kind === 'multiplayer' && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="h-11 px-3.5 bg-[#17171C] border border-[#F2EFE9]/10 rounded-md flex items-center text-xs font-mono text-[#B5B0A6] max-w-xs truncate">
                {inviteUrl}
              </div>
              <button
                type="button"
                onClick={() => void handleCopyInvite()}
                className={`h-11 px-4 rounded-md text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  copied
                    ? 'bg-[#2F9E66]/20 text-[#6EE7B7] border border-[#2F9E66]/50'
                    : 'bg-[#1F1F26] hover:bg-[#2A2A34] text-[#F2EFE9] border border-[#F2EFE9]/14'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    Link copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-[#E59A38]" aria-hidden="true" />
                    Copiar Link de Convite
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Error banner */}
        {errorMessage && (
          <div
            role="alert"
            className="mt-6 px-4 py-3 bg-[#361A1C] border border-[#F07167]/35 rounded-md text-sm text-[#FCA5A5]"
          >
            {errorMessage}
          </div>
        )}

        {/* Two-Column Lobby Workspace */}
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Players Roster */}
          <section className="lg:col-span-5 bg-[#17171C] border border-[#F2EFE9]/10 rounded-lg p-6">
            <div className="flex items-baseline justify-between mb-5">
              <h2 className="font-serif text-xl font-semibold text-[#F2EFE9]">
                Jogadores na sala
              </h2>
              <span className="font-mono text-xs tabular-nums text-[#9E988E]">
                {connectedPlayers.length} online
              </span>
            </div>

            <ul className="divide-y divide-[#F2EFE9]/8">
              {room.players.map((player) => {
                const isMe = player.playerId === selfPlayerId;
                return (
                  <li
                    key={player.playerId}
                    className="py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex items-center gap-3">
                      <div className="w-9 h-9 rounded-md bg-[#22222A] border border-[#F2EFE9]/10 flex items-center justify-center font-serif font-semibold text-sm text-[#E59A38] shrink-0">
                        {player.nickname.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[#F2EFE9] truncate">
                            {player.nickname}
                          </span>
                          {isMe && (
                            <span className="text-xs text-[#9E988E] shrink-0">(você)</span>
                          )}
                        </div>
                        <div className="text-xs text-[#9E988E] flex items-center gap-1.5 mt-0.5">
                          {player.isHost && (
                            <>
                              <Crown className="w-3.5 h-3.5 text-[#E59A38]" aria-hidden="true" />
                              <span className="text-[#E59A38] font-medium">Host</span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span>{player.connected ? 'Pronto' : 'Reconectando...'}</span>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {room.kind === 'multiplayer' && connectedPlayers.length < 2 && (
              <p className="mt-5 pt-4 border-t border-[#F2EFE9]/8 text-xs text-[#9E988E] leading-relaxed">
                Envie o link acima para pelo menos mais 1 amigo entrar nesta sala e liberar a largada.
              </p>
            )}
          </section>

          {/* Right: Match Configuration */}
          <section className="lg:col-span-7 bg-[#17171C] border border-[#F2EFE9]/10 rounded-lg p-6 space-y-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif text-xl font-semibold text-[#F2EFE9]">
                Configurações da partida
              </h2>
              <span className="text-xs text-[#9E988E]">
                {isHost ? 'Você pode editar as regras' : 'Somente o Host pode alterar'}
              </span>
            </div>

            {/* Draw Mode Segmented Control */}
            <div className="space-y-2.5">
              <span className="block text-xs font-medium text-[#9E988E]">
                Modo de sorteio dos artigos
              </span>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#101014] border border-[#F2EFE9]/10 rounded-md">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateConfig({ mode: 'random' })}
                  className={`h-10 px-3 rounded text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                    room.config.mode === 'random'
                      ? 'bg-[#25252E] text-[#F2EFE9]'
                      : 'text-[#9E988E] hover:text-[#F2EFE9]'
                  } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <Shuffle className="w-4 h-4 text-[#E59A38]" aria-hidden="true" />
                  Aleatório
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateConfig({ mode: 'custom' })}
                  className={`h-10 px-3 rounded text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                    room.config.mode === 'custom'
                      ? 'bg-[#25252E] text-[#F2EFE9]'
                      : 'text-[#9E988E] hover:text-[#F2EFE9]'
                  } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <SlidersHorizontal className="w-4 h-4 text-[#E59A38]" aria-hidden="true" />
                  Personalizado
                </button>
              </div>
            </div>

            {room.config.mode === 'random' ? (
              <p className="text-sm text-[#B5B0A6] leading-relaxed py-3 border-y border-[#F2EFE9]/8">
                O servidor sorteará automaticamente dois artigos distintos e bem conectados da
                Wikipédia em português assim que a corrida começar.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-y border-[#F2EFE9]/8">
                <WikiAutocompleteInput
                  id="config-start-article"
                  label="Artigo Inicial"
                  placeholder="Ex.: Banana"
                  value={room.config.startArticle}
                  disabled={!isHost}
                  onChange={(val) => onUpdateConfig({ startArticle: val })}
                />
                <WikiAutocompleteInput
                  id="config-target-article"
                  label="Artigo Alvo"
                  placeholder="Ex.: Copa do Mundo FIFA"
                  value={room.config.targetArticle}
                  disabled={!isHost}
                  onChange={(val) => onUpdateConfig({ targetArticle: val })}
                />
              </div>
            )}

            {/* Time Limit Segmented Control */}
            <div className="space-y-2.5">
              <span className="block text-xs font-medium text-[#9E988E]">
                Tempo limite da rodada
              </span>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#101014] border border-[#F2EFE9]/10 rounded-md">
                {TIME_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateConfig({ timeLimitSeconds: opt.value })}
                    className={`h-10 px-3 rounded text-sm font-medium transition-colors whitespace-nowrap ${
                      room.config.timeLimitSeconds === opt.value
                        ? 'bg-[#25252E] text-[#F2EFE9]'
                        : 'text-[#9E988E] hover:text-[#F2EFE9]'
                    } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Start Race Footer */}
            <div className="pt-4 border-t border-[#F2EFE9]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-xs text-[#9E988E]">
                {!isHost ? (
                  'Aguardando o Host iniciar a corrida...'
                ) : !hasEnoughPlayers ? (
                  'Necessário 2 ou mais jogadores conectados para iniciar.'
                ) : customIncomplete ? (
                  'Defina o Artigo Inicial e o Artigo Alvo para iniciar.'
                ) : (
                  'Tudo pronto — a contagem regressiva 3, 2, 1 começará para todos.'
                )}
              </div>

              {isHost && (
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={onStartRace}
                  className="h-12 px-6 bg-[#E59A38] hover:bg-[#F2B055] disabled:bg-[#2B2B33] disabled:text-[#7E7970] text-[#0F0F12] font-semibold text-sm rounded-md transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isPreparingRace ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Preparando artigos...
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" aria-hidden="true" />
                      Iniciar Corrida
                    </>
                  )}
                </button>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
