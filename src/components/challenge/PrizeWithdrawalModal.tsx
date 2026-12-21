import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { FaIcon } from '@/components/ui/fa-icon';
import { useAuth } from '@/providers/AuthProvider';
import { PrizeRoomService } from '@/services/prizeRoomService';
import { NIGERIAN_BANKS, formatNaira } from '@/types/challengeRoom';
import { toast } from '@/hooks/use-toast';

interface PrizeWithdrawalModalProps {
  isOpen: boolean;
  onClose: () => void;
  claimableNgn: number;
  onSuccess?: () => void;
}

export const PrizeWithdrawalModal: React.FC<PrizeWithdrawalModalProps> = ({
  isOpen,
  onClose,
  claimableNgn,
  onSuccess,
}) => {
  const { user } = useAuth();

  const [amountInput, setAmountInput] = useState(String(claimableNgn || 0));
  const [bankName, setBankName] = useState('OPay');
  const [customBank, setCustomBank] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAmountInput(claimableNgn > 0 ? String(claimableNgn) : '');
    }
  }, [isOpen, claimableNgn]);

  const requestedAmount = Math.floor(parseInt(amountInput.replace(/\D/g, ''), 10) || 0);
  const resolvedBank = bankName === 'Other Nigerian Bank' ? customBank.trim() : bankName;
  const digitsOnly = accountNumber.replace(/\D/g, '');
  const isValid =
    requestedAmount >= 100 &&
    requestedAmount <= claimableNgn &&
    resolvedBank.length >= 2 &&
    digitsOnly.length === 10 &&
    accountName.trim().length >= 3;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || !user) return;

    setIsSubmitting(true);
    try {
      const displayName =
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        user.email?.split('@')[0] ||
        'Student';

      await PrizeRoomService.requestWithdrawal({
        amountNgn: requestedAmount,
        bankName: resolvedBank,
        accountNumber: digitsOnly,
        accountName: accountName.trim(),
        userEmail: user.email,
        userName: displayName,
      });

      toast({
        title: 'Withdrawal Request Submitted!',
        description: `${formatNaira(requestedAmount)} to ${resolvedBank} (${digitsOnly}). Your withdrawal will land within 10 mins to 1 hr.`,
      });

      setAccountNumber('');
      setAccountName('');
      onSuccess?.();
      onClose();
    } catch (err: any) {
      toast({
        title: 'Withdrawal Failed',
        description: err?.message || 'Could not submit withdrawal request.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <FaIcon icon="fa-wallet" className="text-emerald-500" />
            <span>Withdraw from Student Wallet</span>
          </DialogTitle>
          <DialogDescription>
            Enter your Nigerian bank details to withdraw funds from your Veno Cash Wallet.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {/* Payout Delivery Time Notice */}
          <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
            <FaIcon icon="fa-clock" className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 text-sm" />
            <div>
              <p className="font-bold">Withdrawal Notice</p>
              <p className="mt-0.5">
                Your bank transfer will land between <strong>10 minutes and 1 hour</strong> after submitting your request.
              </p>
            </div>
          </div>

          {/* Available Balance */}
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Available Wallet Balance</p>
              <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {formatNaira(claimableNgn)}
              </p>
            </div>
            <FaIcon icon="fa-circle-check" className="text-2xl text-emerald-500 shrink-0" />
          </div>

          {claimableNgn < 100 && (
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-xs text-destructive flex items-center gap-2">
              <FaIcon icon="fa-circle-exclamation" className="shrink-0" />
              Minimum withdrawal amount is ₦100. Deposit funds or win an Open House Prize Room first.
            </div>
          )}

          {/* Withdrawal Amount */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="withdraw-amount">Amount to Withdraw (Min ₦100)</Label>
              {claimableNgn >= 100 && (
                <button
                  type="button"
                  onClick={() => setAmountInput(String(claimableNgn))}
                  className="text-xs font-semibold text-veno-primary hover:underline"
                >
                  Withdraw All ({formatNaira(claimableNgn)})
                </button>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-emerald-600 dark:text-emerald-400">
                ₦
              </span>
              <Input
                id="withdraw-amount"
                inputMode="numeric"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value.replace(/\D/g, ''))}
                placeholder="1000"
                className="pl-8 font-bold"
                required
              />
            </div>
            {requestedAmount > claimableNgn && (
              <p className="text-xs text-destructive">
                Amount exceeds your available wallet balance ({formatNaira(claimableNgn)}).
              </p>
            )}
          </div>

          {/* Bank Name */}
          <div className="space-y-1.5">
            <Label htmlFor="withdraw-bank" className="flex items-center gap-1.5">
              <FaIcon icon="fa-building-columns" className="text-muted-foreground text-xs" />
              Bank / Fintech
            </Label>
            <Select value={bankName} onValueChange={setBankName}>
              <SelectTrigger id="withdraw-bank">
                <SelectValue placeholder="Select your bank" />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {NIGERIAN_BANKS.map((bank) => (
                  <SelectItem key={bank} value={bank}>
                    {bank}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {bankName === 'Other Nigerian Bank' && (
            <div className="space-y-1.5">
              <Label htmlFor="withdraw-custom-bank">Enter Bank Name</Label>
              <Input
                id="withdraw-custom-bank"
                value={customBank}
                onChange={(e) => setCustomBank(e.target.value)}
                placeholder="e.g., FairMoney MFB"
                required
              />
            </div>
          )}

          {/* Account Number */}
          <div className="space-y-1.5">
            <Label htmlFor="withdraw-acc-number">Account Number (10 digits)</Label>
            <Input
              id="withdraw-acc-number"
              inputMode="numeric"
              maxLength={10}
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="0123456789"
              className="font-mono tracking-wider"
              required
            />
          </div>

          {/* Account Name */}
          <div className="space-y-1.5">
            <Label htmlFor="withdraw-acc-name">Account Holder Name</Label>
            <Input
              id="withdraw-acc-name"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              placeholder="e.g., Adewale Chinedu Musa"
              required
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!isValid || isSubmitting}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {isSubmitting ? (
                <>
                  <FaIcon icon="fa-spinner" className="mr-2 fa-spin text-xs" />
                  Submitting...
                </>
              ) : (
                <>
                  <FaIcon icon="fa-wallet" className="mr-2 text-xs" />
                  Withdraw {formatNaira(requestedAmount)}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
