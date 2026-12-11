import { useRef, useState } from 'react';
import { ArrowRight, Compass, Loader2, Users } from 'lucide-react';
import type { RoomKind } from '../../shared/types';

interface HomeViewProps {
  initialNickname: string;
  onCreateRoom: (nickname: string, kind: RoomKind) => Promise<void>;
  onJoinExistingRoom: (nickname: string, roomCode: string) => void;
  errorMessage: string | null;
}

const EDITORIAL_ATLAS_IMAGE = '/src/assets/images/wikirace_editorial_atlas_1797010990341.jpg';

export function HomeView({
  initialNickname,
  onCreateRoom,
  onJoinExistingRoom,
  errorMessage,
}: HomeViewProps) {
  const [nickname, setNickname] = useState(initialNickname);
  const [joinCode, setJoinCode] = useState('');
  const [creatingKind, setCreatingKind] = useState<RoomKind | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const nicknameInputRef = useRef<HTMLInputElement>(null);
  const joinInputRef = useRef<HTMLInputElement>(null);

  const validateNick = (): string | null => {
    const clean = nickname.trim();
    if (!clean) {
      setLocalError('Escolha um apelido para entrar na corrida.');
      nicknameInputRef.current?.focus();
      return null;
    }
    setLocalError(null);
    return clean;
  };

  const handleCreate = async (kind: RoomKind) => {
    const clean = validateNick();
    if (!clean || creatingKind) return;
    setCreatingKind(kind);
    try {
      await onCreateRoom(clean, kind);
    } catch {
      setLocalError('Não foi possível criar a sala agora. Tente novamente.');
    } finally {
      setCreatingKind(null);
    }
  };

  const handleJoinCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNick = validateNick();
    if (!cleanNick) return;

    const cleanCode = joinCode.trim().toLowerCase().replace(/^.*\/sala\//, '').replace(/^sala-/, '');
    if (!/^[a-z0-9-]{3,16}$/.test(cleanCode)) {
      setLocalError('Informe um código de sala válido (ex.: a8f2).');
      joinInputRef.current?.focus();
      return;
    }
    setLocalError(null);
    onJoinExistingRoom(cleanNick, cleanCode);
  };

  const activeError = localError || errorMessage;

  return (
    <div className="min-h-screen bg-[#0F0F12] text-[#F2EFE9] flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="w-full border-b border-[#F2EFE9]/10">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            className="font-serif text-xl font-semibold tracking-tight text-[#F2EFE9] whitespace-nowrap shrink-0"
          >
            WikiRace BR
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm text-[#9E988E]">
            <a
              href="#como-funciona"
              className="hover:text-[#F2EFE9] transition-colors whitespace-nowrap shrink-0"
            >
              Como funciona
            </a>
            <a
              href="#regras"
              className="hover:text-[#F2EFE9] transition-colors whitespace-nowrap shrink-0"
            >
              Regras oficiais
            </a>
            <a
              href="#entrar-codigo"
              onClick={() => joinInputRef.current?.focus()}
              className="hover:text-[#F2EFE9] transition-colors whitespace-nowrap shrink-0"
            >
              Entrar por código
            </a>
          </nav>

          <button
            type="button"
            onClick={() => {
              if (nickname.trim()) {
                void handleCreate('multiplayer');
              } else {
                nicknameInputRef.current?.focus();
              }
            }}
            className="px-4 py-2 text-xs font-semibold text-[#0F0F12] bg-[#E59A38] hover:bg-[#F2B055] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Criar Nova Sala
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-12 lg:py-16">
        {/* Asymmetric 2-Column Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          {/* Left Column: Editorial Headline + Direct Room Entry */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-8">
            <div>
              <p className="text-xs text-[#9E988E] tracking-wide mb-4">
                Wikipédia em português · Sem cadastro · Tempo real
              </p>

              <h1 className="font-serif text-4xl sm:text-5xl font-semibold leading-[1.12] tracking-tight text-[#F2EFE9]">
                Da primeira página ao artigo alvo, um link por vez.
              </h1>

              <p className="mt-5 text-base text-[#B5B0A6] leading-relaxed max-w-xl">
                Crie uma sala em segundos, compartilhe o link com amigos e dispute quem cruza a
                Wikipédia mais rápido navegando apenas pelos links internos do texto.
              </p>
            </div>

            {/* Action Surface */}
            <div className="bg-[#17171C] border border-[#F2EFE9]/10 rounded-lg p-6 space-y-5">
              <div>
                <label
                  htmlFor="home-nickname"
                  className="block text-xs font-medium text-[#9E988E] mb-2"
                >
                  Seu nickname na partida
                </label>
                <input
                  ref={nicknameInputRef}
                  id="home-nickname"
                  type="text"
                  maxLength={24}
                  value={nickname}
                  onChange={(e) => {
                    setNickname(e.target.value);
                    if (localError) setLocalError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleCreate('multiplayer');
                    }
                  }}
                  placeholder="Ex.: Mari, João, Explorador..."
                  className="w-full h-12 px-4 bg-[#101014] border border-[#F2EFE9]/14 rounded-md text-base text-[#F2EFE9] placeholder:text-[#9E988E]/55 focus:outline-none focus:border-[#E59A38] transition-colors"
                />
              </div>

              {activeError && (
                <p role="alert" className="text-sm text-[#F07167]">
                  {activeError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={creatingKind !== null}
                  onClick={() => void handleCreate('multiplayer')}
                  className="h-12 px-5 bg-[#E59A38] hover:bg-[#F2B055] disabled:opacity-60 text-[#0F0F12] font-semibold text-sm rounded-md transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  {creatingKind === 'multiplayer' ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Users className="w-4 h-4" aria-hidden="true" />
                  )}
                  Criar Nova Sala
                </button>

                <button
                  type="button"
                  disabled={creatingKind !== null}
                  onClick={() => void handleCreate('solo')}
                  className="h-12 px-5 bg-[#1F1F26] hover:bg-[#282831] border border-[#F2EFE9]/14 disabled:opacity-60 text-[#F2EFE9] font-medium text-sm rounded-md transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  {creatingKind === 'solo' ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Compass className="w-4 h-4 text-[#E59A38]" aria-hidden="true" />
                  )}
                  Modo Treino Solo
                </button>
              </div>

              <div id="entrar-codigo" className="pt-4 border-t border-[#F2EFE9]/8">
                <form onSubmit={handleJoinCode} className="flex flex-col sm:flex-row gap-2.5">
                  <label htmlFor="join-room-code" className="sr-only">
                    Código ou link da sala
                  </label>
                  <input
                    ref={joinInputRef}
                    id="join-room-code"
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    placeholder="Já tem um código? Ex.: a8f2"
                    className="flex-1 h-11 px-3.5 bg-[#101014] border border-[#F2EFE9]/12 rounded-md text-sm font-mono text-[#F2EFE9] placeholder:font-sans placeholder:text-[#9E988E]/55 focus:outline-none focus:border-[#E59A38] transition-colors"
                  />
                  <button
                    type="submit"
                    className="h-11 px-4 bg-transparent hover:bg-[#F2EFE9]/6 border border-[#F2EFE9]/14 text-sm font-medium text-[#F2EFE9] rounded-md transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Entrar na sala
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* Right Column: Editorial Visual Showcase */}
          <div className="lg:col-span-6 flex flex-col">
            <div className="relative flex-1 min-h-[300px] lg:min-h-[460px] rounded-lg overflow-hidden border border-[#F2EFE9]/10 bg-[#141418]">
              {!imgFailed ? (
                <img
                  src={EDITORIAL_ATLAS_IMAGE}
                  alt="Ilustração editorial de páginas enciclopédicas conectadas por rotas douradas"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#1A1815] via-[#121216] to-[#0F0F12] flex items-center justify-center p-10">
                  <div className="text-center space-y-2">
                    <p className="font-serif text-3xl text-[#E59A38]">Atlas da Wikipédia</p>
                    <p className="text-sm text-[#9E988E]">Rotas em tempo real entre artigos</p>
                  </div>
                </div>
              )}

              {/* Measured bottom gradient scrim for legible caption */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0F0F12] via-[#0F0F12]/80 to-transparent p-6 pt-16">
                <p className="text-xs text-[#9E988E] mb-1.5">Exemplo de percurso vencedor · 3 cliques</p>
                <p className="font-serif text-base sm:text-lg text-[#F2EFE9] leading-snug">
                  Banana <span className="text-[#E59A38] mx-1">→</span> Brasil{' '}
                  <span className="text-[#E59A38] mx-1">→</span> Futebol{' '}
                  <span className="text-[#E59A38] mx-1">→</span>{' '}
                  <span className="text-[#E59A38] font-semibold">Copa do Mundo FIFA</span>
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Editorial 3-Step Rules Strip */}
        <section
          id="como-funciona"
          className="mt-16 pt-12 border-t border-[#F2EFE9]/10 grid grid-cols-1 md:grid-cols-3 gap-10"
        >
          <div className="space-y-2.5">
            <h2 className="font-serif text-lg font-semibold text-[#F2EFE9]">
              01. Convide por link direto
            </h2>
            <p className="text-sm text-[#9E988E] leading-relaxed">
              Cada sala recebe um endereço exclusivo como <span className="font-mono text-[#D2CCC0]">/sala/a8f2</span>.
              Basta copiar o convite e enviar no grupo — sem login e com reconexão automática se a página recarregar.
            </p>
          </div>

          <div id="regras" className="space-y-2.5">
            <h2 className="font-serif text-lg font-semibold text-[#F2EFE9]">
              02. Apenas links do artigo
            </h2>
            <p className="text-sm text-[#9E988E] leading-relaxed">
              Todos largam no mesmo verbete em leitura limpa. Busca interna (<span className="font-mono text-[#D2CCC0]">Ctrl+F</span>) é bloqueada,
              links externos são removidos e voltar 1 página conta como +1 clique.
            </p>
          </div>

          <div className="space-y-2.5">
            <h2 className="font-serif text-lg font-semibold text-[#F2EFE9]">
              03. Reta final de 15 segundos
            </h2>
            <p className="text-sm text-[#9E988E] leading-relaxed">
              Quando o primeiro jogador atinge o artigo alvo, os demais têm 15 segundos para concluir o trajeto.
              No pódio, todos conferem o caminho exato percorrido por cada rival.
            </p>
          </div>
        </section>
      </main>

      <footer className="w-full border-t border-[#F2EFE9]/8 py-5 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#9E988E]">
          <span>WikiRace BR — Conteúdo enciclopédico servido via Wikipédia em português (CC BY-SA).</span>
          <span>Partidas sincronizadas em tempo real.</span>
        </div>
      </footer>
    </div>
  );
}
