import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';

interface NicknameGateProps {
  roomId: string;
  initialNickname: string;
  errorMessage: string | null;
  onConfirm: (nickname: string) => void;
  onBackHome: () => void;
}

interface RoomSummaryInfo {
  exists: boolean;
  kind: 'multiplayer' | 'solo';
  phase: string;
  playerCount: number;
}

export function NicknameGate({
  roomId,
  initialNickname,
  errorMessage,
  onConfirm,
  onBackHome,
}: NicknameGateProps) {
  const [nickname, setNickname] = useState(initialNickname);
  const [localError, setLocalError] = useState<string | null>(null);
  const [summary, setSummary] = useState<RoomSummaryInfo | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/rooms/${encodeURIComponent(roomId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setSummary(data as RoomSummaryInfo);
      })
      .catch(() => {
        // Ignore
      });
    return () => {
      active = false;
    };
  }, [roomId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nickname.trim();
    if (!clean) {
      setLocalError('Digite seu nickname para entrar na sala.');
      return;
    }
    setLocalError(null);
    onConfirm(clean);
  };

  return (
    <div className="min-h-screen bg-[#0F0F12] text-[#F2EFE9] flex flex-col">
      <header className="w-full border-b border-[#F2EFE9]/10">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={onBackHome}
            className="font-serif text-xl font-semibold tracking-tight text-[#F2EFE9] whitespace-nowrap shrink-0 cursor-pointer"
          >
            WikiRace BR
          </button>

          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-sm text-[#9E988E] hover:text-[#F2EFE9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Voltar ao início
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md bg-[#17171C] border border-[#F2EFE9]/10 rounded-lg p-7 space-y-6">
          <div className="space-y-2">
            <p className="text-xs text-[#9E988E] font-mono">
              Sala {roomId}
              {summary?.exists ? ` · ${summary.playerCount} ${summary.playerCount === 1 ? 'jogador' : 'jogadores'} agora` : ' · Nova sala'}
            </p>
            <h1 className="font-serif text-3xl font-semibold text-[#F2EFE9]">
              Entrar na corrida
            </h1>
            <p className="text-sm text-[#9E988E] leading-relaxed">
              Escolha como seus amigos verão você no lobby e no placar ao vivo.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="gate-nickname" className="block text-xs font-medium text-[#9E988E] mb-2">
                Seu nickname
              </label>
              <input
                id="gate-nickname"
                type="text"
                autoFocus
                maxLength={24}
                value={nickname}
                onChange={(e) => {
                  setNickname(e.target.value);
                  if (localError) setLocalError(null);
                }}
                placeholder="Digite seu apelido..."
                className="w-full h-12 px-4 bg-[#101014] border border-[#F2EFE9]/14 rounded-md text-base text-[#F2EFE9] placeholder:text-[#9E988E]/55 focus:outline-none focus:border-[#E59A38] transition-colors"
              />
            </div>

            {(localError || errorMessage) && (
              <p role="alert" className="text-sm text-[#F07167]">
                {localError || errorMessage}
              </p>
            )}

            <button
              type="submit"
              className="w-full h-12 px-5 bg-[#E59A38] hover:bg-[#F2B055] text-[#0F0F12] font-semibold text-sm rounded-md transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              Entrar na sala {roomId}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
