export interface ChallengeQuestion {
  question: string;
  options: string[];
  answer: number;
  explanation?: string;
}

export interface ChallengeRoom {
  id: string;
  room_code: string;
  title: string;
  host_id: string;
  host_name: string;
  subject: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'expert' | string;
  duration_seconds: number;
  max_players: number;
  is_public: boolean;
  status: 'waiting' | 'in_progress' | 'completed' | 'cancelled';
  questions: ChallengeQuestion[];
  rewards_processed: boolean;
  winner_id: string | null;
  started_at: string | null;
  completed_at: string | null;
  expires_at: string;
  created_at: string;
}

export interface RoomParticipant {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  score: number;
  correct_count: number;
  total_answered: number;
  time_taken_ms: number;
  finished: boolean;
  rank: number | null;
  joined_at: string;
  finished_at: string | null;
}

export function generateRoomCode(): string {
  // Unambiguous uppercase alphanumeric characters (excludes 0/O, 1/I/L)
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * Normalizes \(...\) and \[...\] LaTeX delimiters to $...$ and $$...$$
 * so remark-math + rehype-katex renders every formula cleanly.
 */
export function formatMathForMarkdown(text: string): string {
  if (!text) return '';
  return text
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, expr) => `$$${expr}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, expr) => `$${expr}$`);
}

export function sortParticipants(participants: RoomParticipant[]): RoomParticipant[] {
  return [...participants].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correct_count !== a.correct_count) return b.correct_count - a.correct_count;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.time_taken_ms !== b.time_taken_ms) return a.time_taken_ms - b.time_taken_ms;
    return new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime();
  });
}

export function formatDurationLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem === 0 ? `${mins} min` : `${mins}m ${rem}s`;
}
