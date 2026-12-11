export type RoomPhase = 'LOBBY' | 'COUNTDOWN' | 'PLAYING' | 'FINISHING' | 'PODIUM';

export type RoomKind = 'multiplayer' | 'solo';

export type DrawMode = 'random' | 'custom';

export type TimeLimitOption = 180 | 300 | 0;

export type PodiumReason =
  | 'all_finished'
  | 'grace_expired'
  | 'time_limit'
  | 'solo_finished'
  | null;

export interface RoomConfig {
  mode: DrawMode;
  startArticle: string;
  targetArticle: string;
  timeLimitSeconds: TimeLimitOption;
}

export interface PlayerPublic {
  playerId: string;
  nickname: string;
  isHost: boolean;
  connected: boolean;
  currentArticle: string | null;
  clicks: number;
  canGoBack: boolean;
  finished: boolean;
  finishedAt: number | null;
  rank: number | null;
  path: string[];
}

export interface ArticlePayload {
  title: string;
  pageId: number;
  html: string;
  summary: string;
  linkCount: number;
}

export interface RoomSnapshot {
  roomId: string;
  kind: RoomKind;
  phase: RoomPhase;
  config: RoomConfig;
  players: PlayerPublic[];
  startArticle: string | null;
  targetArticle: string | null;
  targetSummary: string | null;
  countdownSeconds: number;
  raceStartedAt: number | null;
  raceEndsAt: number | null;
  finishingEndsAt: number | null;
  serverNow: number;
  winnerPlayerId: string | null;
  podiumReason: PodiumReason;
}

export interface WikiSearchResult {
  title: string;
  description: string;
}

export interface WinnerNotification {
  playerId: string;
  nickname: string;
  rank: number;
  clicks: number;
  finishedAt: number;
  isFirstWinner: boolean;
}
