import React, { useState } from 'react';
import { Wallet, Landmark, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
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

  const [bankName, setBankName] = useState('OPay');
  const [customBank, setCustomBank] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resolvedBank = bankName === 'Other Nigerian Bank' ? customBank.trim() : bankName;
  const digitsOnly = accountNumber.replace(/\D/g, '');
  const isValid =
    claimableNgn >= 100 &&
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
        'Winner';

      await PrizeRoomService.requestWithdrawal({
        bankName: resolvedBank,
        accountNumber: digitsOnly,
        accountName: accountName.trim(),
        userEmail: user.email,
        userName: displayName,
      });

      toast({
        title: 'Withdrawal Request Submitted!',
        description: `Your ${formatNaira(claimableNgn)} payout request has been sent to Veno Admin for bank transfer.`,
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Wallet className="w-5 h-5 text-emerald-500" />
            Request Cash Prize Withdrawal
          </DialogTitle>
          <DialogDescription>
            Enter your Nigerian bank details. Veno Admin reviews and sends your winnings directly to your bank account.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {/* Amount Summary */}
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Available to Withdraw</p>
              <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {formatNaira(claimableNgn)}
              </p>
            </div>
            <CheckCircle2 className="w-8 h-8 text-emerald-500 shrink-0" />
          </div>

          {claimableNgn < 100 && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-600 dark:text-amber-400 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              Minimum withdrawal amount is ₦100. Win an Open House Prize Room to earn claimable cash!
            </div>
          )}

          {/* Bank Name */}
          <div className="space-y-1.5">
            <Label htmlFor="withdraw-bank" className="flex items-center gap-1.5">
              <Landmark className="w-4 h-4 text-muted-foreground" />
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
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <Wallet className="w-4 h-4 mr-2" />
                  Request {formatNaira(claimableNgn)}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
