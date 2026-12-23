export interface ChallengeQuestion {
  question: string;
  options: string[];
  answer: number;
  explanation?: string;
}

export interface ShuffledChallengeQuestion extends ChallengeQuestion {
  /** Index of this question in the room/challenge's canonical questions array */
  originalIndex: number;
  /** Maps displayed option index -> original option index */
  optionOrder: number[];
}

function hashSeedString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically shuffles both question order AND option order per user
 * using a seed such as `${roomId}:${userId}`.
 * Every player in the same room sees a different sequence and different A/B/C/D
 * ordering while preserving exact answer validation and canonical review mapping.
 */
export function shuffleQuestionsForUser(
  questions: ChallengeQuestion[],
  seedKey: string
): ShuffledChallengeQuestion[] {
  if (!Array.isArray(questions) || questions.length === 0) return [];

  const rng = createSeededRng(hashSeedString(seedKey || 'veno-default-seed'));

  // 1. Shuffle options inside each question first
  const withShuffledOptions: ShuffledChallengeQuestion[] = questions.map((q, originalIndex) => {
    const opts = Array.isArray(q.options) ? q.options : [];
    const optionOrder = opts.map((_, idx) => idx);
    for (let i = optionOrder.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [optionOrder[i], optionOrder[j]] = [optionOrder[j], optionOrder[i]];
    }

    const shuffledOptions = optionOrder.map((origIdx) => opts[origIdx]);
    const remappedAnswer = optionOrder.indexOf(q.answer);

    return {
      ...q,
      options: shuffledOptions,
      answer: remappedAnswer >= 0 ? remappedAnswer : 0,
      originalIndex,
      optionOrder,
    };
  });

  // 2. Shuffle the question order itself (Fisher-Yates)
  const result = [...withShuffledOptions];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

export type PrizeStatus = 'none' | 'pending_deposit' | 'funded' | 'distributed' | 'refunded';
export type PrizeDistributionMode = 'winner_takes_all' | 'top_2' | 'top_3' | 'custom';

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
  // Open House Cash Prize Pool fields
  has_prize_pool?: boolean;
  prize_pool_ngn?: number;
  prize_status?: PrizeStatus;
  prize_distribution_mode?: PrizeDistributionMode;
  prize_splits?: number[];
  prize_min_players?: number;
  prize_payment_ref?: string | null;
  prize_transaction_id?: string | null;
  prize_funded_at?: string | null;
}

export interface RoomParticipant {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  avatar_url?: string | null;
  score: number;
  correct_count: number;
  total_answered: number;
  time_taken_ms: number;
  finished: boolean;
  rank: number | null;
  joined_at: string;
  finished_at: string | null;
}

export interface PrizePayoutAllocation {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  rank: number;
  share_percent: number;
  amount_ngn: number;
  status: 'claimable' | 'withdrawal_requested' | 'paid' | 'cancelled';
  created_at: string;
  room_title?: string;
  room_code?: string;
  room_subject?: string;
}

export interface StudentWallet {
  user_id: string;
  available_balance_ngn: number;
  pending_withdrawal_ngn: number;
  total_deposited_ngn: number;
  total_won_ngn: number;
  total_withdrawn_ngn: number;
  created_at?: string;
  updated_at?: string;
}

export interface WalletTransaction {
  id: string;
  user_id: string;
  tx_type:
    | 'deposit'
    | 'prize_win'
    | 'prize_room_funding'
    | 'prize_room_refund'
    | 'withdrawal_request'
    | 'withdrawal_paid'
    | 'withdrawal_refund';
  amount_ngn: number;
  direction: 'credit' | 'debit';
  status: 'pending' | 'completed' | 'failed';
  reference: string | null;
  description: string;
  created_at: string;
}

export interface PrizeWithdrawalRequest {
  id: string;
  user_id: string;
  user_email: string | null;
  user_name: string | null;
  amount_ngn: number;
  bank_name: string;
  bank_code?: string | null;
  account_number: string;
  account_name: string;
  allocation_ids: string[];
  status: 'pending' | 'processing' | 'paid' | 'rejected';
  payout_reference: string | null;
  flw_transfer_id?: string | null;
  auto_payout_error?: string | null;
  admin_note: string | null;
  processed_by: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface NigerianBankOption {
  code: string;
  name: string;
}

export const FALLBACK_NIGERIAN_BANKS: NigerianBankOption[] = [
  { code: '100004', name: 'Opay' },
  { code: '100033', name: 'PalmPay' },
  { code: '090267', name: 'Kuda Bank' },
  { code: '50515', name: 'Moniepoint MFB' },
  { code: '058', name: 'GTBank (Guaranty Trust Bank)' },
  { code: '044', name: 'Access Bank' },
  { code: '057', name: 'Zenith Bank' },
  { code: '011', name: 'First Bank of Nigeria' },
  { code: '033', name: 'UBA (United Bank for Africa)' },
  { code: '070', name: 'Fidelity Bank' },
  { code: '214', name: 'FCMB (First City Monument Bank)' },
  { code: '035', name: 'Wema Bank / ALAT' },
  { code: '232', name: 'Sterling Bank' },
  { code: '221', name: 'Stanbic IBTC Bank' },
  { code: '032', name: 'Union Bank of Nigeria' },
  { code: '076', name: 'Polaris Bank' },
  { code: '050', name: 'Ecobank Nigeria' },
  { code: '082', name: 'Keystone Bank' },
  { code: '101', name: 'Providus Bank' },
  { code: '215', name: 'Unity Bank' },
  { code: '301', name: 'Jaiz Bank' },
];

export const NIGERIAN_BANKS = [
  'OPay',
  'PalmPay',
  'Kuda Bank',
  'Moniepoint MFB',
  'Access Bank',
  'GTBank (Guaranty Trust Bank)',
  'Zenith Bank',
  'First Bank of Nigeria',
  'UBA (United Bank for Africa)',
  'Fidelity Bank',
  'FCMB',
  'Sterling Bank',
  'Stanbic IBTC Bank',
  'Union Bank',
  'Wema Bank / ALAT',
  'Polaris Bank',
  'Ecobank',
  'Keystone Bank',
  'Providus Bank',
  'Unity Bank',
  'Jaiz Bank',
  'Lotus Bank',
  'Other Nigerian Bank',
];

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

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

export function formatNaira(amount: number): string {
  return `₦${Math.max(0, Math.round(amount || 0)).toLocaleString()}`;
}

export function ordinalRank(rank: number): string {
  if (rank === 1) return '1st';
  if (rank === 2) return '2nd';
  if (rank === 3) return '3rd';
  return `${rank}th`;
}

export function calculatePrizeBreakdown(
  totalNgn: number,
  splits: number[] | undefined
): Array<{ rank: number; percent: number; amountNgn: number }> {
  const validSplits =
    Array.isArray(splits) && splits.length > 0
      ? splits.filter((s) => Number(s) > 0).map((s) => Number(s))
      : [100];
  const sum = validSplits.reduce((acc, s) => acc + s, 0) || 100;
  let distributed = 0;

  return validSplits.map((weight, index) => {
    const isLast = index === validSplits.length - 1;
    const percent = Math.round((weight / sum) * 100);
    const amountNgn = isLast
      ? Math.max(0, totalNgn - distributed)
      : Math.floor((totalNgn * weight) / sum);
    distributed += amountNgn;
    return { rank: index + 1, percent, amountNgn };
  });
}
