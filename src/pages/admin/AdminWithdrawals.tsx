import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FaIcon } from '@/components/ui/fa-icon';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { PrizeRoomService } from '@/services/prizeRoomService';
import { PrizeWithdrawalRequest, formatNaira } from '@/types/challengeRoom';
import { toast } from 'sonner';

type StatusFilter = 'all' | PrizeWithdrawalRequest['status'];

const STATUS_BADGE_CLASS: Record<PrizeWithdrawalRequest['status'], string> = {
  pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40',
  processing: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/40',
  paid: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40',
  rejected: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40',
};

const AdminWithdrawals: React.FC = () => {
  const [requests, setRequests] = useState<PrizeWithdrawalRequest[]>([]);
  const [flwBalance, setFlwBalance] = useState<{
    availableBalance: number;
    ledgerBalance: number;
    currency: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [actionRequest, setActionRequest] = useState<PrizeWithdrawalRequest | null>(null);
  const [actionMode, setActionMode] = useState<'paid' | 'rejected' | null>(null);
  const [payoutRef, setPayoutRef] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const [rows, balance] = await Promise.all([
        PrizeRoomService.getAllWithdrawalsForAdmin(),
        PrizeRoomService.getFlutterwaveBalanceForAdmin(),
      ]);
      setRequests(rows);
      setFlwBalance(balance);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load withdrawal requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();

    const channel = supabase
      .channel('admin-prize-withdrawal-requests')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'prize_withdrawal_requests',
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const created = payload.new as Partial<PrizeWithdrawalRequest> | null;
            if (created?.amount_ngn) {
              toast.info(
                `New withdrawal request: ${formatNaira(created.amount_ngn)} → ${created.bank_name || ''} (${created.account_number || ''})`
              );
            }
          }
          void loadRequests();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadRequests]);

  const stats = useMemo(() => {
    const pending = requests.filter((r) => r.status === 'pending' || r.status === 'processing');
    const paid = requests.filter((r) => r.status === 'paid');
    const rejected = requests.filter((r) => r.status === 'rejected');
    return {
      totalCount: requests.length,
      pendingCount: pending.length,
      pendingAmount: pending.reduce((sum, r) => sum + Number(r.amount_ngn || 0), 0),
      paidCount: paid.length,
      paidAmount: paid.reduce((sum, r) => sum + Number(r.amount_ngn || 0), 0),
      rejectedCount: rejected.length,
    };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (r.user_email || '').toLowerCase().includes(q) ||
        (r.user_name || '').toLowerCase().includes(q) ||
        r.bank_name.toLowerCase().includes(q) ||
        r.account_number.toLowerCase().includes(q) ||
        r.account_name.toLowerCase().includes(q) ||
        (r.payout_reference || '').toLowerCase().includes(q)
      );
    });
  }, [requests, statusFilter, searchTerm]);

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Copied ${label}: ${value}`);
    } catch {
      toast.error(`Could not copy ${label}`);
    }
  };

  const handleMarkProcessing = async (req: PrizeWithdrawalRequest) => {
    setSubmittingId(req.id);
    try {
      const updated = await PrizeRoomService.adminUpdateWithdrawal({
        requestId: req.id,
        status: 'processing',
      });
      setRequests((prev) => prev.map((row) => (row.id === req.id ? updated : row)));
      toast.success(`Marked ${formatNaira(req.amount_ngn)} payout as processing`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleRetryAutoPayout = async (req: PrizeWithdrawalRequest) => {
    setSubmittingId(req.id);
    try {
      const res = await PrizeRoomService.adminRetryAutoPayout(req.id);
      if (res.request) {
        setRequests((prev) => prev.map((row) => (row.id === req.id ? res.request : row)));
      }
      if (res.autoStatus === 'paid') {
        toast.success(`Auto-payout paid ${formatNaira(req.amount_ngn)} to ${req.account_name}!`);
      } else if (res.autoStatus === 'processing') {
        toast.success(`Auto-payout dispatched via Flutterwave for ${req.account_name}`);
      } else if (res.autoStatus === 'refunded') {
        toast.error(res.message || 'Transfer rejected by bank — refunded to wallet');
      } else {
        toast.error(res.error || res.message || 'Auto-payout could not complete yet');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Auto-payout failed');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleSyncTransfer = async (req: PrizeWithdrawalRequest) => {
    setSubmittingId(req.id);
    try {
      const res = await PrizeRoomService.syncTransferStatus(req.id);
      if (res.request) {
        setRequests((prev) => prev.map((row) => (row.id === req.id ? res.request : row)));
      }
      if (res.autoStatus === 'paid') {
        toast.success(`Confirmed PAID by Flutterwave (${formatNaira(req.amount_ngn)})`);
      } else if (res.autoStatus === 'refunded') {
        toast.error('Flutterwave reported FAILED — refunded to student wallet');
      } else {
        toast.info(`Flutterwave status: ${res.flwStatus || 'PENDING'}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not sync transfer status');
    } finally {
      setSubmittingId(null);
    }
  };

  const openActionDialog = (req: PrizeWithdrawalRequest, mode: 'paid' | 'rejected') => {
    setActionRequest(req);
    setActionMode(mode);
    setPayoutRef(req.payout_reference || '');
    setAdminNote(req.admin_note || '');
  };

  const handleConfirmDialog = async () => {
    if (!actionRequest || !actionMode) return;
    setSubmittingId(actionRequest.id);
    try {
      const updated = await PrizeRoomService.adminUpdateWithdrawal({
        requestId: actionRequest.id,
        status: actionMode,
        payoutReference: actionMode === 'paid' ? payoutRef : null,
        adminNote: adminNote || null,
      });

      setRequests((prev) => prev.map((row) => (row.id === actionRequest.id ? updated : row)));

      toast.success(
        actionMode === 'paid'
          ? `Marked ${formatNaira(actionRequest.amount_ngn)} payout to ${actionRequest.account_name} as Paid`
          : `Rejected request — ${formatNaira(actionRequest.amount_ngn)} refunded to student's wallet`
      );
      setActionRequest(null);
      setActionMode(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update withdrawal');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <FaIcon icon="fa-wallet" className="text-emerald-500" />
            <span>Prize Withdrawal Requests</span>
          </h1>
          <p className="text-muted-foreground">
            Process student wallet &amp; Open House cash prize withdrawals (10 min – 1 hr target SLA).
          </p>
        </div>
        <Button variant="outline" onClick={() => void loadRequests()} disabled={loading}>
          <FaIcon
            icon="fa-arrows-rotate"
            className={`mr-2 text-xs ${loading ? 'fa-spin' : ''}`}
          />
          Refresh
        </Button>
      </div>

      {/* Live Flutterwave Payout Balance Banner */}
      {flwBalance && (
        <Card
          className={`border-2 ${
            flwBalance.availableBalance < stats.pendingAmount || flwBalance.availableBalance < 500
              ? 'border-amber-500/60 bg-amber-500/10'
              : 'border-emerald-500/40 bg-emerald-500/5'
          }`}
        >
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                <FaIcon
                  icon="fa-building-columns"
                  className={
                    flwBalance.availableBalance < stats.pendingAmount
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                />
                <span>Live Flutterwave NGN Payout Wallet</span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <span>
                  Available for Auto-Payout:{' '}
                  <strong className="text-base text-emerald-600 dark:text-emerald-400">
                    {formatNaira(flwBalance.availableBalance)}
                  </strong>
                </span>
                <span className="text-muted-foreground">
                  Unsettled Collections (Ledger):{' '}
                  <strong className="text-foreground">{formatNaira(flwBalance.ledgerBalance)}</strong>
                </span>
              </div>
              {flwBalance.availableBalance < Math.max(500, stats.pendingAmount) && (
                <p className="text-xs text-amber-800 dark:text-amber-200">
                  Automatic transfers debit your <strong>Flutterwave Available Balance</strong> (not unsettled Collections). Fund your Flutterwave Available Balance in Flutterwave Dashboard → Balances → Top Up to enable instant payouts.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Summary KPI Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending Payouts</CardTitle>
            <FaIcon icon="fa-clock" className="text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.pendingCount}</div>
            <p className="text-xs text-muted-foreground">
              {formatNaira(stats.pendingAmount)} awaiting bank transfer
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Paid Out</CardTitle>
            <FaIcon icon="fa-circle-check" className="text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {formatNaira(stats.paidAmount)}
            </div>
            <p className="text-xs text-muted-foreground">{stats.paidCount} completed transfers</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Rejected / Refunded</CardTitle>
            <FaIcon icon="fa-circle-xmark" className="text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.rejectedCount}</div>
            <p className="text-xs text-muted-foreground">Returned to students&apos; wallets</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">All Requests</CardTitle>
            <FaIcon icon="fa-money-bill-wave" className="text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalCount}</div>
            <p className="text-xs text-muted-foreground">All-time wallet withdrawals</p>
          </CardContent>
        </Card>
      </div>

      {/* Payout Queue Table */}
      <Card>
        <CardHeader>
          <CardTitle>Student Payout Queue</CardTitle>
          <CardDescription>
            Transfer the exact Naira amount to the student&apos;s bank account within 10 mins – 1 hr, then click Mark Paid and save the bank reference.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <FaIcon
                icon="fa-magnifying-glass"
                className="text-xs absolute left-3 top-3.5 text-muted-foreground"
              />
              <Input
                placeholder="Search student, bank, account number, or ref..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {(['all', 'pending', 'processing', 'paid', 'rejected'] as StatusFilter[]).map(
                (status) => (
                  <Button
                    key={status}
                    size="sm"
                    variant={statusFilter === status ? 'default' : 'outline'}
                    onClick={() => setStatusFilter(status)}
                    className="capitalize"
                  >
                    {status}
                  </Button>
                )
              )}
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <FaIcon icon="fa-spinner" className="text-2xl fa-spin text-muted-foreground" />
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No withdrawal requests match your current filter.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Bank &amp; Account</TableHead>
                    <TableHead>Account Name</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Requested</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRequests.map((req) => {
                    const isBusy = submittingId === req.id;
                    return (
                      <TableRow key={req.id}>
                        <TableCell>
                          <div className="font-medium text-sm">
                            {req.user_name || req.user_email || `${req.user_id.slice(0, 8)}...`}
                          </div>
                          {req.user_email && (
                            <div className="text-xs text-muted-foreground">{req.user_email}</div>
                          )}
                          {req.payout_reference && (
                            <div className="text-xs text-emerald-600 dark:text-emerald-400">
                              Ref: {req.payout_reference}
                            </div>
                          )}
                          {req.admin_note && (
                            <div className="text-xs text-muted-foreground">
                              Note: {req.admin_note}
                            </div>
                          )}
                          {req.auto_payout_error && (
                            <div className="text-xs text-amber-600 dark:text-amber-400">
                              Auto-payout notice: {req.auto_payout_error}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-sm">{req.bank_name}</div>
                          <div className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
                            <span>{req.account_number}</span>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={() =>
                                void handleCopyText(req.account_number, 'account number')
                              }
                              title="Copy account number"
                            >
                              <FaIcon icon="fa-copy" className="text-[11px]" />
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm font-medium">{req.account_name}</TableCell>
                        <TableCell className="font-bold text-emerald-600 dark:text-emerald-400">
                          {formatNaira(req.amount_ngn)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={`capitalize ${STATUS_BADGE_CLASS[req.status]}`}
                          >
                            {req.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {new Date(req.created_at).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-2">
                            {req.status === 'pending' && (
                              <Button
                                size="sm"
                                disabled={isBusy}
                                className="bg-veno-primary hover:bg-veno-primary/90 text-white"
                                onClick={() => void handleRetryAutoPayout(req)}
                                title="Send bank transfer automatically via Flutterwave"
                              >
                                <FaIcon icon="fa-bolt" className="mr-1.5 text-xs" />
                                Auto-Pay
                              </Button>
                            )}
                            {req.status === 'processing' && req.flw_transfer_id && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => void handleSyncTransfer(req)}
                              >
                                <FaIcon icon="fa-arrows-rotate" className="mr-1.5 text-xs" />
                                Sync FLW
                              </Button>
                            )}
                            {(req.status === 'pending' || req.status === 'processing') && (
                              <>
                                <Button
                                  size="sm"
                                  disabled={isBusy}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                  onClick={() => openActionDialog(req, 'paid')}
                                >
                                  <FaIcon icon="fa-paper-plane" className="mr-1.5 text-xs" />
                                  Mark Paid
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  disabled={isBusy}
                                  onClick={() => openActionDialog(req, 'rejected')}
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                            {req.status === 'paid' && req.processed_at && (
                              <span className="text-xs text-muted-foreground">
                                Paid {new Date(req.processed_at).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Confirm Paid / Reject Dialog */}
      <Dialog
        open={Boolean(actionRequest && actionMode)}
        onOpenChange={(open) => {
          if (!open) {
            setActionRequest(null);
            setActionMode(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {actionMode === 'paid' ? 'Confirm Bank Payout' : 'Reject Withdrawal Request'}
            </DialogTitle>
            <DialogDescription>
              {actionRequest
                ? `${formatNaira(actionRequest.amount_ngn)} → ${actionRequest.account_name} (${actionRequest.bank_name} • ${actionRequest.account_number})`
                : ''}
            </DialogDescription>
          </DialogHeader>

          {actionMode === 'paid' ? (
            <div className="space-y-3 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="admin-payout-ref">Bank Transfer / NIP Reference (Optional)</Label>
                <Input
                  id="admin-payout-ref"
                  placeholder="e.g., NIP-20261221-88412"
                  value={payoutRef}
                  onChange={(e) => setPayoutRef(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admin-paid-note">Admin Note (Optional)</Label>
                <Input
                  id="admin-paid-note"
                  placeholder="e.g., Sent via OPay Business"
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2 py-2">
              <Label htmlFor="admin-reject-note">Rejection Reason</Label>
              <Input
                id="admin-reject-note"
                placeholder="e.g., Account name mismatch — please re-submit"
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Rejecting automatically returns{' '}
                <strong>{formatNaira(actionRequest?.amount_ngn || 0)}</strong> to the student&apos;s
                available wallet balance so they can submit corrected details.
              </p>
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setActionRequest(null);
                setActionMode(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant={actionMode === 'rejected' ? 'destructive' : 'default'}
              className={actionMode === 'paid' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''}
              onClick={() => void handleConfirmDialog()}
              disabled={Boolean(submittingId)}
            >
              {submittingId ? <FaIcon icon="fa-spinner" className="mr-2 fa-spin text-xs" /> : null}
              {actionMode === 'paid' ? 'Confirm Paid' : 'Reject & Refund Balance'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminWithdrawals;
