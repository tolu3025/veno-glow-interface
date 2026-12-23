import { supabase } from '@/integrations/supabase/client';
import { BillingService } from '@/services/billingService';
import {
  FALLBACK_NIGERIAN_BANKS,
  NigerianBankOption,
  PrizePayoutAllocation,
  PrizeWithdrawalRequest,
  StudentWallet,
  WalletTransaction,
} from '@/types/challengeRoom';

export interface UserPrizeWalletSummary {
  availableBalanceNgn: number;
  claimableNgn: number;
  pendingWithdrawalNgn: number;
  totalDepositedNgn: number;
  paidOutNgn: number;
  totalWonNgn: number;
  allocations: PrizePayoutAllocation[];
  withdrawals: PrizeWithdrawalRequest[];
  transactions: WalletTransaction[];
}

export class PrizeRoomService {
  /**
   * Starts Flutterwave checkout to top up a student's personal Cash Wallet.
   */
  static async initiateWalletDeposit(amountNgn: number): Promise<{ link: string; txRef: string }> {
    const frontendUrl = BillingService.getPaymentFrontendUrl();

    const { data, error } = await supabase.functions.invoke('fund-student-wallet', {
      body: {
        amountNgn: Math.floor(amountNgn),
        frontendUrl,
      },
    });

    if (error) {
      throw new Error(error.message || 'Failed to initiate wallet deposit');
    }

    if (!data?.success || !data?.link) {
      throw new Error(data?.error || 'Could not create Flutterwave deposit link');
    }

    await BillingService.openPaymentCheckout(data.link);
    return { link: data.link, txRef: data.txRef };
  }

  /**
   * Starts Flutterwave checkout to deposit a host's Open House cash prize pool directly into escrow.
   */
  static async initiatePrizeDeposit(roomId: string): Promise<{ link: string; txRef: string }> {
    const frontendUrl = BillingService.getPaymentFrontendUrl();

    const { data, error } = await supabase.functions.invoke('fund-prize-room', {
      body: {
        roomId,
        frontendUrl,
      },
    });

    if (error) {
      throw new Error(error.message || 'Failed to initiate prize deposit');
    }

    if (!data?.success || !data?.link) {
      throw new Error(data?.error || 'Could not create Flutterwave deposit link');
    }

    await BillingService.openPaymentCheckout(data.link);
    return { link: data.link, txRef: data.txRef };
  }

  /**
   * Funds an Open House Prize Room instantly using the host's Student Wallet balance.
   */
  static async fundPrizeRoomFromWallet(
    roomId: string
  ): Promise<{ success: boolean; room_code: string; available_balance_ngn: number }> {
    const { data, error } = await (supabase as any).rpc('fund_prize_room_from_wallet', {
      p_room_id: roomId,
    });

    if (error) {
      throw new Error(error.message || 'Could not fund prize room from wallet');
    }

    return data;
  }

  /**
   * Cancels a host's room and atomically refunds any funded cash prize back into the host's wallet.
   */
  static async cancelRoom(
    roomId: string
  ): Promise<{ success: boolean; room_id: string; refunded_ngn: number }> {
    const { data, error } = await (supabase as any).rpc('cancel_challenge_room', {
      p_room_id: roomId,
    });

    if (error) {
      throw new Error(error.message || 'Could not cancel room');
    }

    return data as { success: boolean; room_id: string; refunded_ngn: number };
  }

  /**
   * Auto-refunds any expired or previously cancelled funded prize rooms owned by the current user.
   */
  static async claimExpiredRefunds(): Promise<{ refunded_count: number; refunded_ngn: number }> {
    const { data, error } = await (supabase as any).rpc('claim_expired_prize_room_refunds');
    if (error || !data) {
      return { refunded_count: 0, refunded_ngn: 0 };
    }
    return data as { refunded_count: number; refunded_ngn: number };
  }

  /**
   * Quick helper to fetch the user's current available Naira balance.
   */
  static async getAvailableWalletBalance(userId: string): Promise<number> {
    const { data, error } = await (supabase as any)
      .from('student_wallets')
      .select('available_balance_ngn')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) return 0;
    return Number(data.available_balance_ngn || 0);
  }

  /**
   * Fetches the student's Cash Wallet balance, transaction ledger, prize winnings, and withdrawal history.
   */
  static async getMyPrizeWallet(userId: string): Promise<UserPrizeWalletSummary> {
    const [walletRes, txRes, allocRes, withdrawRes] = await Promise.all([
      (supabase as any)
        .from('student_wallets')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle(),
      (supabase as any)
        .from('wallet_transactions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(40),
      (supabase as any)
        .from('prize_payout_allocations')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      (supabase as any)
        .from('prize_withdrawal_requests')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
    ]);

    const walletRow = (walletRes.data || null) as StudentWallet | null;
    const transactions = (txRes.data || []) as WalletTransaction[];
    const rawAllocations = (allocRes.data || []) as PrizePayoutAllocation[];
    const withdrawals = (withdrawRes.data || []) as PrizeWithdrawalRequest[];

    // Enrich allocations with room title/code/subject
    let enrichedAllocations = rawAllocations;
    if (rawAllocations.length > 0) {
      const roomIds = Array.from(new Set(rawAllocations.map((a) => a.room_id)));
      const { data: roomRows } = await (supabase as any)
        .from('challenge_rooms')
        .select('id, title, room_code, subject')
        .in('id', roomIds);

      const roomMap = new Map<string, { title: string; room_code: string; subject: string }>();
      (roomRows || []).forEach((r: any) => roomMap.set(r.id, r));

      enrichedAllocations = rawAllocations.map((alloc) => {
        const meta = roomMap.get(alloc.room_id);
        return {
          ...alloc,
          room_title: meta?.title || 'Open House Prize Room',
          room_code: meta?.room_code || '',
          room_subject: meta?.subject || '',
        };
      });
    }

    const legacyClaimableNgn = enrichedAllocations
      .filter((a) => a.status === 'claimable')
      .reduce((sum, a) => sum + Number(a.amount_ngn || 0), 0);

    const pendingWithdrawalNgn = walletRow
      ? Number(walletRow.pending_withdrawal_ngn || 0)
      : withdrawals
          .filter((w) => w.status === 'pending' || w.status === 'processing')
          .reduce((sum, w) => sum + Number(w.amount_ngn || 0), 0);

    const paidOutNgn = walletRow
      ? Number(walletRow.total_withdrawn_ngn || 0)
      : withdrawals
          .filter((w) => w.status === 'paid')
          .reduce((sum, w) => sum + Number(w.amount_ngn || 0), 0);

    const totalWonNgn = walletRow
      ? Number(walletRow.total_won_ngn || 0)
      : enrichedAllocations
          .filter((a) => a.status !== 'cancelled')
          .reduce((sum, a) => sum + Number(a.amount_ngn || 0), 0);

    const availableBalanceNgn = walletRow
      ? Number(walletRow.available_balance_ngn || 0)
      : legacyClaimableNgn;

    const totalDepositedNgn = walletRow ? Number(walletRow.total_deposited_ngn || 0) : 0;

    return {
      availableBalanceNgn,
      claimableNgn: availableBalanceNgn,
      pendingWithdrawalNgn,
      totalDepositedNgn,
      paidOutNgn,
      totalWonNgn,
      allocations: enrichedAllocations,
      withdrawals,
      transactions,
    };
  }

  /**
   * Fetches official Nigerian banks + CBN codes from Flutterwave (with instant fallback list).
   */
  static async getNigerianBanks(): Promise<NigerianBankOption[]> {
    try {
      const { data, error } = await supabase.functions.invoke('resolve-bank-account', {
        body: { action: 'banks' },
      });
      if (!error && data?.success && Array.isArray(data.banks) && data.banks.length > 0) {
        return data.banks as NigerianBankOption[];
      }
    } catch (err) {
      console.warn('Falling back to static Nigerian banks list:', err);
    }
    return FALLBACK_NIGERIAN_BANKS;
  }

  /**
   * Resolves and verifies a Nigerian bank account holder's name automatically via Flutterwave.
   */
  static async resolveBankAccount(
    bankCode: string,
    accountNumber: string
  ): Promise<{ success: boolean; accountName?: string; error?: string }> {
    try {
      const { data, error } = await supabase.functions.invoke('resolve-bank-account', {
        body: { action: 'resolve', bankCode, accountNumber },
      });
      if (error) return { success: false, error: error.message };
      if (data?.success && data?.accountName) {
        return { success: true, accountName: data.accountName };
      }
      return { success: false, error: data?.error || 'Could not verify account name' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Verification unavailable' };
    }
  }

  /**
   * Automatically debits the student's Cash Wallet and dispatches an instant Flutterwave bank transfer.
   */
  static async requestWithdrawal(params: {
    amountNgn: number;
    bankCode?: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
    userEmail?: string | null;
    userName?: string | null;
  }): Promise<{
    request: PrizeWithdrawalRequest;
    autoStatus: 'paid' | 'processing' | 'queued_for_admin' | 'refunded';
    message: string;
  }> {
    const { data, error } = await supabase.functions.invoke('process-wallet-withdrawal', {
      body: {
        mode: 'create',
        amountNgn: Math.floor(params.amountNgn),
        bankCode: params.bankCode || null,
        bankName: params.bankName,
        accountNumber: params.accountNumber,
        accountName: params.accountName,
        userEmail: params.userEmail || null,
        userName: params.userName || null,
      },
    });

    if (error) {
      throw new Error(error.message || 'Could not process automatic withdrawal');
    }

    if (!data?.success) {
      throw new Error(data?.message || data?.error || 'Withdrawal could not be completed');
    }

    return {
      request: data.request as PrizeWithdrawalRequest,
      autoStatus: data.autoStatus || 'processing',
      message:
        data.message ||
        'Withdrawal dispatched automatically! Funds will land between 10 mins and 1 hr.',
    };
  }

  /**
   * Admin: fetches live Flutterwave NGN Available & Ledger payout balances.
   */
  static async getFlutterwaveBalanceForAdmin(): Promise<{
    availableBalance: number;
    ledgerBalance: number;
    currency: string;
  } | null> {
    try {
      const { data, error } = await supabase.functions.invoke('process-wallet-withdrawal', {
        body: { mode: 'balance' },
      });
      if (!error && data?.success) {
        return {
          availableBalance: Number(data.availableBalance || 0),
          ledgerBalance: Number(data.ledgerBalance || 0),
          currency: data.currency || 'NGN',
        };
      }
    } catch (err) {
      console.warn('Could not load Flutterwave NGN balance:', err);
    }
    return null;
  }

  /**
   * Admin: retries automatic Flutterwave bank transfer for a pending request.
   */
  static async adminRetryAutoPayout(requestId: string): Promise<{
    request: PrizeWithdrawalRequest;
    autoStatus: string;
    message: string;
    error?: string;
  }> {
    const { data, error } = await supabase.functions.invoke('process-wallet-withdrawal', {
      body: { mode: 'retry', requestId },
    });

    if (error) {
      throw new Error(error.message || 'Auto-payout retry failed');
    }
    if (!data?.success) {
      throw new Error(data?.error || data?.message || 'Auto-payout retry failed');
    }

    return data;
  }

  /**
   * Syncs live Flutterwave transfer status for a processing withdrawal request.
   */
  static async syncTransferStatus(requestId: string): Promise<{
    request: PrizeWithdrawalRequest;
    autoStatus?: string;
    flwStatus?: string;
  }> {
    const { data, error } = await supabase.functions.invoke('process-wallet-withdrawal', {
      body: { mode: 'sync', requestId },
    });

    if (error) {
      throw new Error(error.message || 'Could not sync transfer status');
    }
    return data;
  }

  /**
   * Admin: fetches all withdrawal requests across the platform.
   */
  static async getAllWithdrawalsForAdmin(): Promise<PrizeWithdrawalRequest[]> {
    const { data, error } = await (supabase as any)
      .from('prize_withdrawal_requests')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message || 'Failed to load withdrawal requests');
    }

    return (data || []) as PrizeWithdrawalRequest[];
  }

  /**
   * Admin: updates withdrawal status (processing, paid, rejected) atomically via RPC.
   */
  static async adminUpdateWithdrawal(params: {
    requestId: string;
    status: 'processing' | 'paid' | 'rejected';
    payoutReference?: string | null;
    adminNote?: string | null;
  }): Promise<PrizeWithdrawalRequest> {
    const { data, error } = await (supabase as any).rpc('admin_update_withdrawal_request', {
      p_request_id: params.requestId,
      p_status: params.status,
      p_payout_reference: params.payoutReference || null,
      p_admin_note: params.adminNote || null,
    });

    if (error) {
      throw new Error(error.message || 'Failed to update withdrawal request');
    }

    return data as PrizeWithdrawalRequest;
  }
}
