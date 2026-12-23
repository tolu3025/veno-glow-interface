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
import {
  FALLBACK_NIGERIAN_BANKS,
  NigerianBankOption,
  formatNaira,
} from '@/types/challengeRoom';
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

  const [banks, setBanks] = useState<NigerianBankOption[]>(FALLBACK_NIGERIAN_BANKS);
  const [bankSearch, setBankSearch] = useState('');
  const [selectedBankCode, setSelectedBankCode] = useState('100004'); // OPay default on Flutterwave
  const [amountInput, setAmountInput] = useState(String(claimableNgn || 0));
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [isVerifyingAccount, setIsVerifyingAccount] = useState(false);
  const [accountVerified, setAccountVerified] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAmountInput(claimableNgn > 0 ? String(claimableNgn) : '');
      PrizeRoomService.getNigerianBanks().then((liveBanks) => {
        if (liveBanks.length > 0) {
          setBanks(liveBanks);
        }
      });
    }
  }, [isOpen, claimableNgn]);

  const digitsOnly = accountNumber.replace(/\D/g, '');
  const selectedBank = banks.find((b) => b.code === selectedBankCode) || banks[0];

  // Auto-resolve Nigerian bank account name when 10-digit account number is entered
  useEffect(() => {
    if (!isOpen || digitsOnly.length !== 10 || !selectedBankCode) {
      setAccountVerified(false);
      setVerifyMessage(null);
      return;
    }

    let cancelled = false;
    setIsVerifyingAccount(true);
    setVerifyMessage(null);

    const timer = setTimeout(async () => {
      const res = await PrizeRoomService.resolveBankAccount(selectedBankCode, digitsOnly);
      if (cancelled) return;
      setIsVerifyingAccount(false);

      if (res.success && res.accountName) {
        setAccountName(res.accountName);
        setAccountVerified(true);
        setVerifyMessage('Account name verified');
      } else {
        setAccountVerified(false);
        setVerifyMessage('Enter account holder name manually to proceed');
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, selectedBankCode, digitsOnly]);

  const filteredBanks = bankSearch.trim()
    ? banks.filter((b) => b.name.toLowerCase().includes(bankSearch.trim().toLowerCase()))
    : banks;

  const requestedAmount = Math.floor(parseInt(amountInput.replace(/\D/g, ''), 10) || 0);
  const isValid =
    requestedAmount >= 100 &&
    requestedAmount <= claimableNgn &&
    Boolean(selectedBank?.code) &&
    digitsOnly.length === 10 &&
    accountName.trim().length >= 3;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || !user || !selectedBank) return;

    setIsSubmitting(true);
    try {
      const displayName =
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        user.email?.split('@')[0] ||
        'Student';

      const result = await PrizeRoomService.requestWithdrawal({
        amountNgn: requestedAmount,
        bankCode: selectedBank.code,
        bankName: selectedBank.name,
        accountNumber: digitsOnly,
        accountName: accountName.trim(),
        userEmail: user.email,
        userName: displayName,
      });

      toast({
        title:
          result.autoStatus === 'paid'
            ? 'Withdrawal Paid Automatically!'
            : 'Automatic Withdrawal Dispatched!',
        description:
          result.autoStatus === 'paid'
            ? `${formatNaira(requestedAmount)} has been sent to ${accountName.trim()} (${selectedBank.name}).`
            : `${formatNaira(requestedAmount)} to ${selectedBank.name} (${digitsOnly}). Your withdrawal will land between 10 mins and 1 hr.`,
      });

      setAccountNumber('');
      setAccountName('');
      setAccountVerified(false);
      onSuccess?.();
      onClose();
    } catch (err: any) {
      toast({
        title: 'Withdrawal Failed',
        description: err?.message || 'Could not process withdrawal.',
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
            <span>Automatic Bank Withdrawal</span>
          </DialogTitle>
          <DialogDescription>
            Transfers are dispatched automatically to your Nigerian bank account via Flutterwave.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {/* Payout Delivery Time Notice */}
          <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
            <FaIcon icon="fa-clock" className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 text-sm" />
            <div>
              <p className="font-bold">Automatic Payout Notice</p>
              <p className="mt-0.5">
                Withdrawals are sent automatically and will land in your bank account between{' '}
                <strong>10 minutes and 1 hour</strong>.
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
            <FaIcon icon="fa-bolt" className="text-2xl text-emerald-500 shrink-0" />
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

          {/* Bank Selector with Search */}
          <div className="space-y-1.5">
            <Label htmlFor="withdraw-bank" className="flex items-center gap-1.5">
              <FaIcon icon="fa-building-columns" className="text-muted-foreground text-xs" />
              Bank / Fintech
            </Label>
            <Input
              value={bankSearch}
              onChange={(e) => setBankSearch(e.target.value)}
              placeholder="Filter bank name (e.g., OPay, GTBank, Kuda)..."
              className="h-8 text-xs"
            />
            <Select value={selectedBankCode} onValueChange={setSelectedBankCode}>
              <SelectTrigger id="withdraw-bank">
                <SelectValue placeholder="Select your bank" />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {filteredBanks.map((bank) => (
                  <SelectItem key={bank.code} value={bank.code}>
                    {bank.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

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

          {/* Account Name (Auto-Verified) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="withdraw-acc-name">Account Holder Name</Label>
              {isVerifyingAccount && (
                <span className="text-[11px] text-veno-primary flex items-center gap-1">
                  <FaIcon icon="fa-spinner" className="fa-spin text-[10px]" />
                  Verifying...
                </span>
              )}
              {!isVerifyingAccount && accountVerified && (
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                  <FaIcon icon="fa-circle-check" className="text-[10px]" />
                  Verified
                </span>
              )}
            </div>
            <Input
              id="withdraw-acc-name"
              value={accountName}
              onChange={(e) => {
                setAccountName(e.target.value);
                setAccountVerified(false);
              }}
              placeholder="Auto-fills on 10-digit account number"
              required
            />
            {verifyMessage && !accountVerified && (
              <p className="text-[11px] text-muted-foreground">{verifyMessage}</p>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!isValid || isSubmitting || isVerifyingAccount}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {isSubmitting ? (
                <>
                  <FaIcon icon="fa-spinner" className="mr-2 fa-spin text-xs" />
                  Sending Transfer...
                </>
              ) : (
                <>
                  <FaIcon icon="fa-bolt" className="mr-2 text-xs" />
                  Withdraw {formatNaira(requestedAmount)} Now
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
