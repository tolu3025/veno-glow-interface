import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import {
  Wifi,
  RefreshCw,
  Search,
  Copy,
  CheckCircle2,
  Clock,
  XCircle,
  Loader2,
  Send,
} from 'lucide-react';
import {
  AdminNetworkDataClaim,
  NetworkDataClaim,
  OfflineStudyRewardService,
} from '@/services/offlineStudyRewardService';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

type StatusFilter = 'all' | NetworkDataClaim['status'];

const STATUS_BADGE_CLASS: Record<NetworkDataClaim['status'], string> = {
  pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40',
  processing: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/40',
  fulfilled: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40',
  failed: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40',
};

const AdminDataRequests = () => {
  const [claims, setClaims] = useState<AdminNetworkDataClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [actionClaim, setActionClaim] = useState<AdminNetworkDataClaim | null>(null);
  const [actionMode, setActionMode] = useState<'fulfill' | 'fail' | null>(null);
  const [providerRef, setProviderRef] = useState('');
  const [failureReason, setFailureReason] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const loadClaims = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await OfflineStudyRewardService.getAllDataClaimsForAdmin();
      setClaims(rows);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load data requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClaims();

    // Subscribe to realtime inserts/updates on network_data_claims so admin sees new requests live
    const channel = supabase
      .channel('admin-network-data-claims')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'network_data_claims',
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newClaim = payload.new as Partial<NetworkDataClaim> | null;
            if (newClaim?.data_mb && newClaim?.network_provider) {
              toast.info(
                `New data request: ${newClaim.data_mb} MB (${newClaim.network_provider}) → ${newClaim.phone_number || ''}`
              );
            }
          }
          void loadClaims();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadClaims]);

  const stats = useMemo(() => {
    const pending = claims.filter((c) => c.status === 'pending' || c.status === 'processing');
    const fulfilled = claims.filter((c) => c.status === 'fulfilled');
    const failed = claims.filter((c) => c.status === 'failed');
    return {
      totalCount: claims.length,
      pendingCount: pending.length,
      pendingMb: pending.reduce((sum, c) => sum + c.data_mb, 0),
      fulfilledCount: fulfilled.length,
      fulfilledMb: fulfilled.reduce((sum, c) => sum + c.data_mb, 0),
      failedCount: failed.length,
    };
  }, [claims]);

  const filteredClaims = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return claims.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.phone_number.toLowerCase().includes(q) ||
        c.network_provider.toLowerCase().includes(q) ||
        (c.user_email || '').toLowerCase().includes(q) ||
        c.user_id.toLowerCase().includes(q) ||
        (c.provider_reference || '').toLowerCase().includes(q)
      );
    });
  }, [claims, statusFilter, searchTerm]);

  const handleCopyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      toast.success(`Copied ${phone}`);
    } catch {
      toast.error('Could not copy phone number');
    }
  };

  const handleMarkProcessing = async (claim: AdminNetworkDataClaim) => {
    setSubmittingId(claim.id);
    try {
      const updated = await OfflineStudyRewardService.updateDataClaimStatus({
        claimId: claim.id,
        status: 'processing',
      });
      setClaims((prev) => prev.map((row) => (row.id === claim.id ? { ...row, ...updated } : row)));
      toast.success(`Marked ${claim.phone_number} (${claim.data_mb} MB) as processing`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setSubmittingId(null);
    }
  };

  const openActionDialog = (claim: AdminNetworkDataClaim, mode: 'fulfill' | 'fail') => {
    setActionClaim(claim);
    setActionMode(mode);
    setProviderRef(claim.provider_reference || '');
    setFailureReason(claim.failure_reason || '');
  };

  const handleConfirmDialog = async () => {
    if (!actionClaim || !actionMode) return;
    setSubmittingId(actionClaim.id);
    try {
      const updated = await OfflineStudyRewardService.updateDataClaimStatus({
        claimId: actionClaim.id,
        status: actionMode === 'fulfill' ? 'fulfilled' : 'failed',
        providerReference: actionMode === 'fulfill' ? providerRef : null,
        failureReason: actionMode === 'fail' ? failureReason : null,
      });

      setClaims((prev) =>
        prev.map((row) => (row.id === actionClaim.id ? { ...row, ...updated } : row))
      );

      toast.success(
        actionMode === 'fulfill'
          ? `Sent & marked ${actionClaim.data_mb} MB (${actionClaim.network_provider}) to ${actionClaim.phone_number} as fulfilled`
          : `Marked request as failed — ${actionClaim.data_mb} MB refunded to user's claimable balance`
      );
      setActionClaim(null);
      setActionMode(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update claim');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Wifi className="h-7 w-7 text-emerald-500" />
            Student Data Requests
          </h1>
          <p className="text-muted-foreground">
            Review verified offline study data claims (500 MB/hr) and dispatch mobile data to students.
          </p>
        </div>
        <Button variant="outline" onClick={() => void loadClaims()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending Requests</CardTitle>
            <Clock className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.pendingCount}</div>
            <p className="text-xs text-muted-foreground">{stats.pendingMb.toLocaleString()} MB awaiting dispatch</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Fulfilled</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.fulfilledCount}</div>
            <p className="text-xs text-muted-foreground">{stats.fulfilledMb.toLocaleString()} MB sent to users</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Failed / Refunded</CardTitle>
            <XCircle className="h-4 w-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.failedCount}</div>
            <p className="text-xs text-muted-foreground">Returned to user claimable balance</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Requests</CardTitle>
            <Wifi className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalCount}</div>
            <p className="text-xs text-muted-foreground">All-time data claim submissions</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Data Claim Queue</CardTitle>
          <CardDescription>
            Send data to the student&apos;s phone number on MTN, Airtel, Glo, or 9mobile, then mark the request as fulfilled.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
              <Input
                placeholder="Search by phone, email, network, or ref..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {(['all', 'pending', 'processing', 'fulfilled', 'failed'] as StatusFilter[]).map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant={statusFilter === status ? 'default' : 'outline'}
                  onClick={() => setStatusFilter(status)}
                  className="capitalize"
                >
                  {status}
                </Button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : filteredClaims.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No data requests match your current filter.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Phone Number</TableHead>
                    <TableHead>Network</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead>Verified Study</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Requested</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredClaims.map((claim) => {
                    const isBusy = submittingId === claim.id;
                    return (
                      <TableRow key={claim.id}>
                        <TableCell>
                          <div className="font-medium text-sm">
                            {claim.user_email || `${claim.user_id.slice(0, 8)}...`}
                          </div>
                          {claim.provider_reference && (
                            <div className="text-xs text-muted-foreground">
                              Ref: {claim.provider_reference}
                            </div>
                          )}
                          {claim.failure_reason && claim.status === 'failed' && (
                            <div className="text-xs text-red-500">
                              Reason: {claim.failure_reason}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 font-mono text-sm">
                            <span>{claim.phone_number}</span>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => void handleCopyPhone(claim.phone_number)}
                              title="Copy phone number"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{claim.network_provider}</Badge>
                        </TableCell>
                        <TableCell className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {claim.data_mb} MB
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {Number(claim.hours_spent || 0).toFixed(2)} hrs
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`capitalize ${STATUS_BADGE_CLASS[claim.status]}`}>
                            {claim.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {new Date(claim.created_at).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            {claim.status === 'pending' && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => void handleMarkProcessing(claim)}
                              >
                                Processing
                              </Button>
                            )}
                            {(claim.status === 'pending' || claim.status === 'processing') && (
                              <>
                                <Button
                                  size="sm"
                                  disabled={isBusy}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                  onClick={() => openActionDialog(claim, 'fulfill')}
                                >
                                  <Send className="h-3.5 w-3.5 mr-1" />
                                  Send Data
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  disabled={isBusy}
                                  onClick={() => openActionDialog(claim, 'fail')}
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                            {claim.status === 'fulfilled' && claim.fulfilled_at && (
                              <span className="text-xs text-muted-foreground">
                                Sent {new Date(claim.fulfilled_at).toLocaleDateString()}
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

      <Dialog
        open={Boolean(actionClaim && actionMode)}
        onOpenChange={(open) => {
          if (!open) {
            setActionClaim(null);
            setActionMode(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {actionMode === 'fulfill' ? 'Confirm Data Dispatch' : 'Mark Request as Failed'}
            </DialogTitle>
            <DialogDescription>
              {actionClaim
                ? `${actionClaim.data_mb} MB (${actionClaim.network_provider}) → ${actionClaim.phone_number}`
                : ''}
            </DialogDescription>
          </DialogHeader>

          {actionMode === 'fulfill' ? (
            <div className="space-y-2 py-2">
              <Label htmlFor="admin-provider-ref">Transaction / VTU Reference (Optional)</Label>
              <Input
                id="admin-provider-ref"
                placeholder="e.g., MTN-VTU-948201"
                value={providerRef}
                onChange={(e) => setProviderRef(e.target.value)}
              />
            </div>
          ) : (
            <div className="space-y-2 py-2">
              <Label htmlFor="admin-fail-reason">Failure / Rejection Reason</Label>
              <Input
                id="admin-fail-reason"
                placeholder="e.g., Invalid or ported phone number"
                value={failureReason}
                onChange={(e) => setFailureReason(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Marking as failed returns the {actionClaim?.data_mb} MB to the student&apos;s claimable balance.
              </p>
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setActionClaim(null);
                setActionMode(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant={actionMode === 'fail' ? 'destructive' : 'default'}
              onClick={() => void handleConfirmDialog()}
              disabled={Boolean(submittingId)}
            >
              {submittingId ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              {actionMode === 'fulfill' ? 'Mark Fulfilled' : 'Mark Failed'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminDataRequests;
