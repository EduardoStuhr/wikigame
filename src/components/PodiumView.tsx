import { ArrowRight, Crown, Home, RotateCcw, Trophy } from 'lucide-react';
import type { PodiumReason, RoomSnapshot } from '../../shared/types';
import { formatPreciseTimeMs } from '../lib/session';

interface PodiumViewProps {
  room: RoomSnapshot;
  selfPlayerId: string;
  onPlayAgain: () => void;
  onLeaveRoom: () => void;
}

function getReasonLabel(reason: PodiumReason): string {
  switch (reason) {
    case 'solo_finished':
      return 'Treino concluído com sucesso';
    case 'all_finished':
      return 'Todos os jogadores completaram o percurso';
    case 'grace_expired':
      return 'Tempo extra de 15 segundos encerrado';
    case 'time_limit':
      return 'Tempo limite da rodada atingido';
    default:
      return 'Partida finalizada';
  }
}

export function PodiumView({
  room,
  selfPlayerId,
  onPlayAgain,
  onLeaveRoom,
}: PodiumViewProps) {
  const selfPlayer = room.players.find((p) => p.playerId === selfPlayerId);
  const isHost = Boolean(selfPlayer?.isHost);
  const winner = room.players.find((p) => p.playerId === room.winnerPlayerId) ?? room.players[0];
  const hasWinner = Boolean(winner && winner.finished);

  return (
    <div className="min-h-screen bg-[#0F0F12] text-[#F2EFE9] flex flex-col">
      {/* Header */}
      <header className="w-full border-b border-[#F2EFE9]/10">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <span className="font-serif text-xl font-semibold tracking-tight text-[#F2EFE9] whitespace-nowrap shrink-0">
            WikiRace BR
          </span>
          <span className="text-xs font-mono text-[#9E988E]">
            Sala {room.roomId} · Resultado final
          </span>
          <button
            type="button"
            onClick={onLeaveRoom}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-md border border-[#F2EFE9]/12 text-xs font-medium text-[#9E988E] hover:text-[#F2EFE9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" aria-hidden="true" />
            Início
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-10 space-y-10">
        {/* Winner Editorial Spotlight */}
        <section className="bg-[#17171C] border border-[#F2EFE9]/10 rounded-lg p-7 sm:p-9 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
            <div className="space-y-2">
              <p className="text-xs text-[#9E988E]">{getReasonLabel(room.podiumReason)}</p>
              {hasWinner && winner ? (
                <>
                  <div className="flex items-center gap-2.5">
                    <Trophy className="w-7 h-7 text-[#E59A38] shrink-0" aria-hidden="true" />
                    <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#F2EFE9]">
                      {winner.nickname} venceu a corrida
                    </h1>
                  </div>
                  <p className="text-sm text-[#B5B0A6]">
                    Alcançou <strong className="text-[#E59A38] font-medium">{room.targetArticle}</strong>{' '}
                    em{' '}
                    <span className="font-mono tabular-nums text-[#F2EFE9]">
                      {winner.finishedAt !== null ? formatPreciseTimeMs(winner.finishedAt) : '—'}
                    </span>{' '}
                    com{' '}
                    <span className="font-mono tabular-nums text-[#F2EFE9]">
                      {winner.clicks} {winner.clicks === 1 ? 'clique' : 'cliques'}
                    </span>
                    .
                  </p>
                </>
              ) : (
                <>
                  <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#F2EFE9]">
                    Tempo esgotado sem vencedor
                  </h1>
                  <p className="text-sm text-[#B5B0A6]">
                    Ninguém alcançou <strong className="text-[#E59A38] font-medium">{room.targetArticle}</strong>{' '}
                    antes do fim do cronômetro. Confira abaixo até onde cada jogador chegou.
                  </p>
                </>
              )}
            </div>

            {/* Play Again CTA */}
            <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
              {isHost ? (
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className="h-12 px-6 bg-[#E59A38] hover:bg-[#F2B055] text-[#0F0F12] font-semibold text-sm rounded-md transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  Jogar Novamente
                </button>
              ) : (
                <p className="text-xs text-[#9E988E] py-3">
                  Aguardando o Host iniciar nova rodada no lobby...
                </p>
              )}
            </div>
          </div>

          {/* Match Route Summary */}
          <div className="pt-5 border-t border-[#F2EFE9]/10 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-xs text-[#9E988E]">Rota da rodada:</span>
            <span className="font-serif font-semibold text-[#F2EFE9]">{room.startArticle}</span>
            <ArrowRight className="w-4 h-4 text-[#E59A38]" aria-hidden="true" />
            <span className="font-serif font-semibold text-[#E59A38]">{room.targetArticle}</span>
          </div>
        </section>

        {/* Full Standings + Exact Paths */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-2xl font-semibold text-[#F2EFE9]">
              Classificação e caminhos percorridos
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#9E988E]">
              {room.players.length} {room.players.length === 1 ? 'participante' : 'participantes'}
            </span>
          </div>

          <div className="divide-y divide-[#F2EFE9]/10 border-y border-[#F2EFE9]/10">
            {room.players.map((player, index) => {
              const isMe = player.playerId === selfPlayerId;
              const positionLabel = player.finished && player.rank ? `${player.rank}º` : '—';

              return (
                <div
                  key={player.playerId}
                  className={`py-6 flex flex-col gap-3 ${
                    index === 0 && player.finished ? 'bg-[#17171C]/60 px-5 -mx-5 rounded-md' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-mono text-lg font-semibold tabular-nums w-8 shrink-0 ${
                          player.rank === 1 ? 'text-[#E59A38]' : 'text-[#9E988E]'
                        }`}
                      >
                        {positionLabel}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-semibold text-[#F2EFE9] truncate">
                            {player.nickname}
                          </span>
                          {isMe && <span className="text-xs text-[#9E988E]">(você)</span>}
                          {player.isHost && (
                            <Crown className="w-3.5 h-3.5 text-[#E59A38]" aria-label="Host" />
                          )}
                        </div>
                        <span className="text-xs text-[#9E988E]">
                          {player.finished
                            ? 'Chegou ao artigo alvo'
                            : `Parou em ${player.currentArticle ?? room.startArticle ?? '—'}`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-6 text-right shrink-0">
                      <div>
                        <span className="block text-[11px] text-[#9E988E]">Tempo</span>
                        <span
                          className={`font-mono text-sm font-medium tabular-nums ${
                            player.finished ? 'text-[#6EE7B7]' : 'text-[#9E988E]'
                          }`}
                        >
                          {player.finished && player.finishedAt !== null
                            ? formatPreciseTimeMs(player.finishedAt)
                            : 'Não concluiu'}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[11px] text-[#9E988E]">Cliques</span>
                        <span className="font-mono text-sm font-semibold tabular-nums text-[#F2EFE9]">
                          {player.clicks}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Exact Article Path */}
                  <div className="pl-11">
                    <p className="font-serif text-sm text-[#D9D4CA] leading-relaxed">
                      {player.path.length > 0 ? (
                        player.path.map((step, i) => (
                          <span key={`${player.playerId}-${step}-${i}`}>
                            {i > 0 && <span className="text-[#E59A38] mx-1.5">→</span>}
                            <span
                              className={
                                player.finished && i === player.path.length - 1
                                  ? 'text-[#6EE7B7] font-semibold'
                                  : i === 0
                                    ? 'text-[#F2EFE9]'
                                    : 'text-[#CFCAC0]'
                              }
                            >
                              {step}
                            </span>
                          </span>
                        ))
                      ) : (
                        <span className="text-[#9E988E] italic">Nenhum clique registrado.</span>
                      )}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
