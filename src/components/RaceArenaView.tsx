import DOMPurify from 'dompurify';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flag,
  Loader2,
  MousePointerClick,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ArticlePayload, RoomSnapshot, WinnerNotification } from '../../shared/types';
import { formatDurationMs, formatPreciseTimeMs } from '../lib/session';

interface RaceArenaViewProps {
  room: RoomSnapshot;
  selfPlayerId: string;
  article: ArticlePayload | null;
  isNavigating: boolean;
  serverOffsetMs: number;
  navigationError: string | null;
  latestWinner: WinnerNotification | null;
  muted: boolean;
  onToggleMute: () => void;
  onNavigateLink: (targetTitle: string) => void;
  onGoBack: () => void;
  onLeaveRoom: () => void;
}

const CLIENT_ALLOWED_TAGS = [
  'p',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'sub',
  'sup',
  'blockquote',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'caption',
  'a',
  'span',
  'div',
  'br',
  'hr',
];

const CLIENT_ALLOWED_ATTR = ['href', 'data-wiki-target', 'class', 'colspan', 'rowspan'];

export function RaceArenaView({
  room,
  selfPlayerId,
  article,
  isNavigating,
  serverOffsetMs,
  navigationError,
  latestWinner,
  muted,
  onToggleMute,
  onNavigateLink,
  onGoBack,
  onLeaveRoom,
}: RaceArenaViewProps) {
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [findBlockedNotice, setFindBlockedNotice] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const articleContainerRef = useRef<HTMLDivElement>(null);
  const findToastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selfPlayer = room.players.find((p) => p.playerId === selfPlayerId);
  const isCountdown = room.phase === 'COUNTDOWN';
  const isFinishing = room.phase === 'FINISHING';

  // High-frequency local timer synchronized with server clock offset
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 200);
    return () => clearInterval(id);
  }, []);

  // Scroll back to top smoothly whenever a new article loads
  useEffect(() => {
    if (article?.title) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [article?.title]);

  // Block Ctrl+F / Cmd+F / F3 during active gameplay to enforce fair WikiRace rules
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isFindShortcut =
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') || e.key === 'F3';
      if (isFindShortcut) {
        e.preventDefault();
        e.stopPropagation();
        setFindBlockedNotice(true);
        if (findToastTimeoutRef.current) {
          clearTimeout(findToastTimeoutRef.current);
        }
        findToastTimeoutRef.current = setTimeout(() => {
          setFindBlockedNotice(false);
        }, 3200);
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      if (findToastTimeoutRef.current) clearTimeout(findToastTimeoutRef.current);
    };
  }, []);

  // Defense-in-depth client-side HTML sanitization
  const sanitizedHtml = useMemo(() => {
    if (!article?.html) return '';
    return DOMPurify.sanitize(article.html, {
      ALLOWED_TAGS: CLIENT_ALLOWED_TAGS,
      ALLOWED_ATTR: CLIENT_ALLOWED_ATTR,
      ALLOW_DATA_ATTR: false,
      ADD_ATTR: ['data-wiki-target'],
    });
  }, [article?.html]);

  // Synchronized clock calculations
  const syncedServerNow = nowTick + serverOffsetMs;
  const elapsedMs = room.raceStartedAt ? Math.max(0, syncedServerNow - room.raceStartedAt) : 0;
  const remainingLimitMs =
    room.raceEndsAt !== null ? Math.max(0, room.raceEndsAt - syncedServerNow) : null;
  const finishingRemainingSec =
    room.finishingEndsAt !== null
      ? Math.max(0, Math.ceil((room.finishingEndsAt - syncedServerNow) / 1000))
      : null;

  const displayTimer =
    remainingLimitMs !== null ? formatDurationMs(remainingLimitMs) : formatDurationMs(elapsedMs);
  const timerLabel = remainingLimitMs !== null ? 'Restante' : 'Tempo';

  // Delegated click handler intercepting every internal Wikipedia link
  const handleArticleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    const anchor = targetEl?.closest('a[data-wiki-target]') as HTMLAnchorElement | null;
    if (!anchor) return;

    e.preventDefault();
    e.stopPropagation();

    if (isNavigating || selfPlayer?.finished || isCountdown) return;
    const wikiTarget = anchor.getAttribute('data-wiki-target');
    if (wikiTarget) {
      onNavigateLink(wikiTarget);
    }
  };

  // Server-authoritative 3, 2, 1 Countdown Overlay
  if (isCountdown) {
    return (
      <div className="min-h-screen bg-[#0F0F12] text-[#F2EFE9] flex items-center justify-center px-6">
        <div className="w-full max-w-xl text-center space-y-8">
          <p className="text-xs text-[#9E988E] tracking-wide">
            Prepare-se · A corrida vai começar
          </p>

          <div
            className="font-mono text-7xl sm:text-8xl font-semibold tabular-nums text-[#E59A38] leading-none"
            aria-live="assertive"
          >
            {Math.max(1, room.countdownSeconds)}
          </div>

          <div className="bg-[#17171C] border border-[#F2EFE9]/10 rounded-lg p-6 space-y-4 text-left">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="block text-xs text-[#9E988E] mb-1">Artigo Inicial</span>
                <p className="font-serif text-lg font-semibold text-[#F2EFE9]">
                  {room.startArticle ?? 'Carregando...'}
                </p>
              </div>
              <div>
                <span className="block text-xs text-[#E59A38] mb-1">Artigo Alvo</span>
                <p className="font-serif text-lg font-semibold text-[#E59A38]">
                  {room.targetArticle ?? 'Carregando...'}
                </p>
              </div>
            </div>
            {room.targetSummary && (
              <p className="pt-3 border-t border-[#F2EFE9]/8 text-xs text-[#9E988E] leading-relaxed">
                Sobre o alvo: {room.targetSummary}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0F0F12] text-[#F2EFE9] flex flex-col">
      {/* Compact Sticky Top HUD (Desktop slim header, Mobile strictly <= 15% viewport height) */}
      <header className="sticky top-0 z-30 w-full bg-[#121217]/95 backdrop-blur border-b border-[#F2EFE9]/10">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-6 h-14 flex items-center justify-between gap-3">
          {/* Left: Target Article & Brand */}
          <div className="min-w-0 flex items-center gap-3">
            <span className="hidden lg:inline font-serif text-base font-semibold text-[#F2EFE9] whitespace-nowrap shrink-0">
              WikiRace BR
            </span>
            <span className="hidden lg:inline text-[#F2EFE9]/20" aria-hidden="true">
              /
            </span>
            <div className="min-w-0 flex items-center gap-2">
              <Flag className="w-3.5 h-3.5 text-[#E59A38] shrink-0" aria-hidden="true" />
              <span className="text-xs text-[#9E988E] hidden sm:inline shrink-0">Alvo:</span>
              <span className="font-serif text-sm sm:text-base font-semibold text-[#E59A38] truncate max-w-[155px] sm:max-w-[280px] lg:max-w-[360px]">
                {room.targetArticle}
              </span>
            </div>
          </div>

          {/* Right: Compact Telemetry + Back Button + Mobile Live Feed Trigger */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Timer */}
            <div
              className="flex items-center gap-1.5 text-xs sm:text-sm font-mono tabular-nums text-[#F2EFE9]"
              title={timerLabel}
            >
              <Clock className="w-3.5 h-3.5 text-[#9E988E] hidden sm:inline" aria-hidden="true" />
              <span>{displayTimer}</span>
            </div>

            <span className="text-[#F2EFE9]/18" aria-hidden="true">
              ·
            </span>

            {/* Clicks */}
            <div
              className="flex items-center gap-1 text-xs sm:text-sm font-mono tabular-nums text-[#F2EFE9]"
              title="Cliques realizados"
            >
              <MousePointerClick
                className="w-3.5 h-3.5 text-[#9E988E] hidden sm:inline"
                aria-hidden="true"
              />
              <span>{selfPlayer?.clicks ?? 0}</span>
              <span className="hidden md:inline font-sans text-xs text-[#9E988E]">
                {(selfPlayer?.clicks ?? 0) === 1 ? 'clique' : 'cliques'}
              </span>
            </div>

            {/* Back 1 page button (counts as +1 click) */}
            <button
              type="button"
              disabled={!selfPlayer?.canGoBack || isNavigating || selfPlayer?.finished}
              onClick={onGoBack}
              title="Voltar 1 página (conta como +1 clique)"
              className="h-9 px-2.5 sm:px-3 rounded-md bg-[#1D1D24] hover:bg-[#282832] disabled:opacity-40 border border-[#F2EFE9]/12 text-xs font-medium text-[#F2EFE9] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#E59A38]" aria-hidden="true" />
              <span className="hidden sm:inline">Voltar 1 página</span>
              <span className="font-mono text-[11px] text-[#9E988E]">+1</span>
            </button>

            {/* Mobile Live Feed drawer button */}
            <button
              type="button"
              onClick={() => setMobilePanelOpen(true)}
              aria-label="Abrir placar ao vivo"
              className="lg:hidden h-9 px-2.5 rounded-md bg-[#1D1D24] border border-[#F2EFE9]/12 text-xs font-medium text-[#F2EFE9] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-[#E59A38]" aria-hidden="true" />
              <span className="font-mono tabular-nums">{room.players.length}</span>
            </button>

            {/* Sound Mute Toggle */}
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Ativar sons' : 'Silenciar sons'}
              className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#F2EFE9]/10 text-[#9E988E] hover:text-[#F2EFE9] transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* 15-Second Grace Period Banner (non-sticky so mobile sticky cap stays <= 15%) */}
      {isFinishing && finishingRemainingSec !== null && (
        <div
          role="status"
          className="w-full bg-[#2A1E10] border-b border-[#E59A38]/40 px-4 py-2.5"
        >
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2 text-[#F7D7A8]">
              <Trophy className="w-4 h-4 text-[#E59A38] shrink-0" aria-hidden="true" />
              <span>
                <strong>{latestWinner?.nickname ?? 'Um jogador'}</strong> chegou ao artigo alvo!
                Corra para terminar antes do encerramento.
              </span>
            </div>
            <span className="font-mono text-sm font-semibold tabular-nums text-[#E59A38]">
              Encerrando em {finishingRemainingSec}s
            </span>
          </div>
        </div>
      )}

      {/* Ctrl+F Blocked Toast */}
      {findBlockedNotice && (
        <div
          role="alert"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#1F1C18] border border-[#E59A38]/45 rounded-lg px-4 py-3 shadow-2xl flex items-start gap-3"
        >
          <AlertTriangle className="w-4 h-4 text-[#E59A38] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs text-[#F2EFE9] leading-relaxed">
            <p className="font-semibold text-[#E59A38]">Busca na página desativada</p>
            <p className="text-[#C7C1B6] mt-0.5">
              O atalho Ctrl+F é bloqueado durante o WikiRace BR para manter o desafio justo.
            </p>
          </div>
        </div>
      )}

      {/* Main Asymmetric Workspace: 70% Reading Canvas / 30% Live Telemetry Sidebar */}
      <div className="flex-1 w-full max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12">
        {/* Left/Center: Editorial Reading Canvas */}
        <main className="lg:col-span-8 xl:col-span-9 px-5 sm:px-8 lg:px-12 py-8 lg:py-10">
          {selfPlayer?.finished ? (
            /* Player Already Reached Target while 15s grace period runs */
            <div className="max-w-2xl mx-auto py-12 space-y-6">
              <div className="bg-[#17171C] border border-[#2F9E66]/40 rounded-lg p-7 space-y-5">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-7 h-7 text-[#2F9E66] shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-[#6EE7B7] font-medium">
                      Percurso concluído · {selfPlayer.rank}º lugar
                    </p>
                    <h1 className="font-serif text-3xl font-semibold text-[#F2EFE9]">
                      Você chegou em {room.targetArticle}!
                    </h1>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 py-4 border-y border-[#F2EFE9]/10">
                  <div>
                    <span className="block text-xs text-[#9E988E]">Seu tempo</span>
                    <span className="font-mono text-2xl font-semibold tabular-nums text-[#F2EFE9]">
                      {selfPlayer.finishedAt !== null
                        ? formatPreciseTimeMs(selfPlayer.finishedAt)
                        : displayTimer}
                    </span>
                  </div>
                  <div>
                    <span className="block text-xs text-[#9E988E]">Cliques totais</span>
                    <span className="font-mono text-2xl font-semibold tabular-nums text-[#E59A38]">
                      {selfPlayer.clicks}
                    </span>
                  </div>
                </div>

                <div>
                  <p className="text-xs text-[#9E988E] mb-2">Seu caminho exato</p>
                  <p className="font-serif text-sm text-[#E7E3DA] leading-relaxed">
                    {selfPlayer.path.map((step, i) => (
                      <span key={`${step}-${i}`}>
                        {i > 0 && <span className="text-[#E59A38] mx-1.5">→</span>}
                        <span className={i === selfPlayer.path.length - 1 ? 'text-[#6EE7B7] font-semibold' : ''}>
                          {step}
                        </span>
                      </span>
                    ))}
                  </p>
                </div>

                {finishingRemainingSec !== null && (
                  <p className="text-xs text-[#9E988E]">
                    Aguardando os demais jogadores terminarem — o pódio abre em{' '}
                    <span className="font-mono tabular-nums text-[#E59A38] font-semibold">
                      {finishingRemainingSec}s
                    </span>
                    .
                  </p>
                )}
              </div>
            </div>
          ) : (
            <article className="max-w-[70ch] mx-auto">
              {/* Navigation error notice */}
              {navigationError && (
                <div
                  role="alert"
                  className="mb-6 px-4 py-3 bg-[#361A1C] border border-[#F07167]/35 rounded-md text-sm text-[#FCA5A5]"
                >
                  {navigationError}
                </div>
              )}

              {/* Current Article Header */}
              <div className="pb-5 mb-7 border-b border-[#F2EFE9]/12">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9E988E] mb-2">
                  <span>
                    Artigo atual
                    {article ? ` · ${article.linkCount} links disponíveis` : ''}
                  </span>
                  {isNavigating && (
                    <span className="inline-flex items-center gap-1.5 text-[#E59A38]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      Carregando artigo...
                    </span>
                  )}
                </div>
                <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#F2EFE9] leading-tight">
                  {article?.title ?? selfPlayer?.currentArticle ?? 'Carregando artigo...'}
                </h1>
              </div>

              {/* Article Body */}
              {!article ? (
                <div className="space-y-4 py-4">
                  <div className="h-4 bg-[#1B1B22] rounded w-11/12 animate-pulse" />
                  <div className="h-4 bg-[#1B1B22] rounded w-full animate-pulse" />
                  <div className="h-4 bg-[#1B1B22] rounded w-4/5 animate-pulse" />
                  <div className="h-4 bg-[#1B1B22] rounded w-9/12 animate-pulse mt-6" />
                  <div className="h-4 bg-[#1B1B22] rounded w-full animate-pulse" />
                </div>
              ) : (
                <div
                  ref={articleContainerRef}
                  onClick={handleArticleClick}
                  className={`wiki-article-prose transition-opacity duration-150 ${
                    isNavigating ? 'opacity-50 pointer-events-none' : 'opacity-100'
                  }`}
                  // HTML is double-sanitized: strict server-side cheerio + sanitize-html AND client-side DOMPurify
                  dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
                />
              )}
            </article>
          )}
        </main>

        {/* Right Sticky Telemetry & Live Feed Sidebar (Desktop) */}
        <aside className="hidden lg:flex lg:col-span-4 xl:col-span-3 flex-col border-l border-[#F2EFE9]/10 bg-[#131318] sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto p-6 space-y-6">
          <TelemetryPanelContent
            room={room}
            selfPlayerId={selfPlayerId}
            displayTimer={displayTimer}
            timerLabel={timerLabel}
            finishingRemainingSec={finishingRemainingSec}
            onLeaveRoom={onLeaveRoom}
          />
        </aside>
      </div>

      {/* Mobile Slide-Over Live Feed Drawer */}
      {mobilePanelOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex justify-end bg-black/70">
          <div className="w-full max-w-sm bg-[#131318] border-l border-[#F2EFE9]/12 h-full overflow-y-auto p-5 space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#F2EFE9]/10">
              <h2 className="font-serif text-lg font-semibold text-[#F2EFE9]">
                Placar ao vivo
              </h2>
              <button
                type="button"
                onClick={() => setMobilePanelOpen(false)}
                aria-label="Fechar painel"
                className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-[#F2EFE9]/12 text-[#9E988E] hover:text-[#F2EFE9] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <TelemetryPanelContent
              room={room}
              selfPlayerId={selfPlayerId}
              displayTimer={displayTimer}
              timerLabel={timerLabel}
              finishingRemainingSec={finishingRemainingSec}
              onLeaveRoom={onLeaveRoom}
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface TelemetryPanelContentProps {
  room: RoomSnapshot;
  selfPlayerId: string;
  displayTimer: string;
  timerLabel: string;
  finishingRemainingSec: number | null;
  onLeaveRoom: () => void;
}

function TelemetryPanelContent({
  room,
  selfPlayerId,
  displayTimer,
  timerLabel,
  finishingRemainingSec,
  onLeaveRoom,
}: TelemetryPanelContentProps) {
  const selfPlayer = room.players.find((p) => p.playerId === selfPlayerId);

  return (
    <>
      {/* Target Objective */}
      <section className="space-y-2 pb-5 border-b border-[#F2EFE9]/10">
        <span className="text-xs text-[#9E988E]">Objetivo da corrida</span>
        <h2 className="font-serif text-2xl font-semibold text-[#E59A38] leading-snug">
          {room.targetArticle}
        </h2>
        {room.targetSummary && (
          <p className="text-xs text-[#B5B0A6] leading-relaxed">
            {room.targetSummary}
          </p>
        )}
      </section>

      {/* Race Metrics */}
      <section className="grid grid-cols-2 gap-4 pb-5 border-b border-[#F2EFE9]/10">
        <div>
          <span className="block text-xs text-[#9E988E]">{timerLabel}</span>
          <span className="font-mono text-2xl font-semibold tabular-nums text-[#F2EFE9]">
            {displayTimer}
          </span>
        </div>
        <div>
          <span className="block text-xs text-[#9E988E]">Seus cliques</span>
          <span className="font-mono text-2xl font-semibold tabular-nums text-[#F2EFE9]">
            {selfPlayer?.clicks ?? 0}
          </span>
        </div>
        {finishingRemainingSec !== null && (
          <div className="col-span-2 pt-2 border-t border-[#F2EFE9]/8 flex items-center justify-between">
            <span className="text-xs text-[#E59A38] font-medium">Reta final</span>
            <span className="font-mono text-base font-semibold tabular-nums text-[#E59A38]">
              {finishingRemainingSec}s restantes
            </span>
          </div>
        )}
      </section>

      {/* Live Feed of Opponents */}
      <section className="space-y-3 flex-1">
        <div className="flex items-baseline justify-between">
          <h3 className="font-serif text-base font-semibold text-[#F2EFE9]">
            Placar ao vivo
          </h3>
          <span className="text-xs text-[#9E988E] font-mono tabular-nums">
            {room.players.length} {room.players.length === 1 ? 'jogador' : 'jogadores'}
          </span>
        </div>

        <ul className="divide-y divide-[#F2EFE9]/8">
          {room.players.map((player) => {
            const isMe = player.playerId === selfPlayerId;
            return (
              <li key={player.playerId} className="py-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span
                      className={`text-sm font-medium truncate ${
                        isMe ? 'text-[#E59A38]' : 'text-[#F2EFE9]'
                      }`}
                    >
                      {player.nickname}
                    </span>
                    {isMe && <span className="text-[11px] text-[#9E988E]">(você)</span>}
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[#D2CCC0] shrink-0">
                    {player.clicks} {player.clicks === 1 ? 'clique' : 'cliques'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  {player.finished ? (
                    <span className="text-[#6EE7B7] font-medium truncate">
                      {player.rank}º · Concluiu em{' '}
                      {player.finishedAt !== null ? formatPreciseTimeMs(player.finishedAt) : '—'}
                    </span>
                  ) : !player.connected ? (
                    <span className="text-[#9E988E] italic">Reconectando...</span>
                  ) : (
                    <span className="text-[#9E988E] truncate">
                      Em: <span className="text-[#D2CCC0]">{player.currentArticle ?? '—'}</span>
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Your Recent Trail */}
      {selfPlayer && selfPlayer.path.length > 0 && (
        <section className="pt-4 border-t border-[#F2EFE9]/10 space-y-1.5">
          <span className="block text-xs text-[#9E988E]">Seu trajeto até aqui</span>
          <p className="text-xs text-[#B5B0A6] leading-relaxed">
            {selfPlayer.path.slice(-5).map((step, idx, arr) => (
              <span key={`${step}-${idx}`}>
                {idx > 0 && <span className="text-[#E59A38] mx-1">→</span>}
                <span className={idx === arr.length - 1 ? 'text-[#F2EFE9] font-medium' : ''}>
                  {step}
                </span>
              </span>
            ))}
          </p>
        </section>
      )}

      {/* Subtle Leave Option */}
      <div className="pt-3 border-t border-[#F2EFE9]/8">
        <button
          type="button"
          onClick={onLeaveRoom}
          className="text-xs text-[#9E988E] hover:text-[#F2EFE9] transition-colors cursor-pointer"
        >
          Abandonar sala e voltar ao início
        </button>
      </div>
    </>
  );
}
