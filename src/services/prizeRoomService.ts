import { supabase } from '@/integrations/supabase/client';
import { BillingService } from '@/services/billingService';
import {
  PrizePayoutAllocation,
  PrizeWithdrawalRequest,
} from '@/types/challengeRoom';

export interface UserPrizeWalletSummary {
  claimableNgn: number;
  pendingWithdrawalNgn: number;
  paidOutNgn: number;
  totalWonNgn: number;
  allocations: PrizePayoutAllocation[];
  withdrawals: PrizeWithdrawalRequest[];
}

export class PrizeRoomService {
  /**
   * Starts Flutterwave checkout to deposit a host's Open House cash prize pool into escrow.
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
   * Fetches all prize winnings and withdrawal history for the signed-in user.
   */
  static async getMyPrizeWallet(userId: string): Promise<UserPrizeWalletSummary> {
    const [{ data: allocRows, error: allocErr }, { data: withdrawRows, error: withdrawErr }] =
      await Promise.all([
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

    if (allocErr) throw allocErr;
    if (withdrawErr) throw withdrawErr;

    const rawAllocations = (allocRows || []) as PrizePayoutAllocation[];
    const withdrawals = (withdrawRows || []) as PrizeWithdrawalRequest[];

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

    const claimableNgn = enrichedAllocations
      .filter((a) => a.status === 'claimable')
      .reduce((sum, a) => sum + Number(a.amount_ngn || 0), 0);

    const pendingWithdrawalNgn = withdrawals
      .filter((w) => w.status === 'pending' || w.status === 'processing')
      .reduce((sum, w) => sum + Number(w.amount_ngn || 0), 0);

    const paidOutNgn = withdrawals
      .filter((w) => w.status === 'paid')
      .reduce((sum, w) => sum + Number(w.amount_ngn || 0), 0);

    const totalWonNgn = enrichedAllocations
      .filter((a) => a.status !== 'cancelled')
      .reduce((sum, a) => sum + Number(a.amount_ngn || 0), 0);

    return {
      claimableNgn,
      pendingWithdrawalNgn,
      paidOutNgn,
      totalWonNgn,
      allocations: enrichedAllocations,
      withdrawals,
    };
  }

  /**
   * Atomically locks the winner's claimable prize allocations and creates a bank withdrawal request.
   */
  static async requestWithdrawal(params: {
    bankName: string;
    accountNumber: string;
    accountName: string;
    userEmail?: string | null;
    userName?: string | null;
  }): Promise<PrizeWithdrawalRequest> {
    const { data, error } = await (supabase as any).rpc('request_prize_withdrawal', {
      p_bank_name: params.bankName,
      p_account_number: params.accountNumber,
      p_account_name: params.accountName,
      p_user_email: params.userEmail || null,
      p_user_name: params.userName || null,
    });

    if (error) {
      throw new Error(error.message || 'Could not submit withdrawal request');
    }

    const created = data as PrizeWithdrawalRequest;

    // Non-blocking admin email notification
    supabase.functions
      .invoke('notify-withdrawal-request', {
        body: {
          requestId: created.id,
          amountNgn: created.amount_ngn,
          bankName: created.bank_name,
          accountNumber: created.account_number,
          accountName: created.account_name,
          userEmail: created.user_email,
          userName: created.user_name,
        },
      })
      .catch((err) => console.warn('Admin withdrawal alert email skipped:', err));

    return created;
  }

  /**
   * Admin: fetches all winner withdrawal requests across the platform.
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
