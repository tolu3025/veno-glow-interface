import React, { useState } from 'react';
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
import { FaIcon } from '@/components/ui/fa-icon';
import { PrizeRoomService } from '@/services/prizeRoomService';
import { formatNaira } from '@/types/challengeRoom';
import { toast } from '@/hooks/use-toast';

interface WalletDepositModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentBalanceNgn: number;
}

const QUICK_AMOUNTS = [500, 1000, 2500, 5000, 10000, 25000];

export const WalletDepositModal: React.FC<WalletDepositModalProps> = ({
  isOpen,
  onClose,
  currentBalanceNgn,
}) => {
  const [amountInput, setAmountInput] = useState('2500');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const numericAmount = Math.floor(parseInt(amountInput.replace(/\D/g, ''), 10) || 0);
  const isValid = numericAmount >= 200 && numericAmount <= 5000000;

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;

    setIsSubmitting(true);
    try {
      toast({
        title: 'Opening Flutterwave Checkout...',
        description: `Complete your ${formatNaira(numericAmount)} deposit to credit your wallet instantly.`,
      });
      await PrizeRoomService.initiateWalletDeposit(numericAmount);
      onClose();
    } catch (err: any) {
      toast({
        title: 'Deposit Failed',
        description: err?.message || 'Could not start Flutterwave wallet deposit.',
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
            <FaIcon icon="fa-wallet" className="text-veno-primary" />
            <span>Deposit Funds to Student Wallet</span>
          </DialogTitle>
          <DialogDescription>
            Top up your Veno Cash Wallet via Flutterwave (Card, Bank Transfer, or USSD). Use your balance to host Open House Prize Rooms instantly or withdraw anytime.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleDeposit} className="space-y-4 py-2">
          <div className="p-3.5 rounded-xl bg-muted/40 border flex items-center justify-between">
            <span className="text-xs text-muted-foreground font-medium">Current Wallet Balance</span>
            <span className="text-lg font-extrabold text-veno-primary">
              {formatNaira(currentBalanceNgn)}
            </span>
          </div>

          <div className="space-y-2">
            <Label htmlFor="wallet-deposit-amount">Deposit Amount (NGN • Min ₦200)</Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-veno-primary">
                ₦
              </span>
              <Input
                id="wallet-deposit-amount"
                inputMode="numeric"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value.replace(/\D/g, ''))}
                placeholder="2500"
                className="pl-8 font-bold text-lg"
                required
              />
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {QUICK_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setAmountInput(String(amt))}
                  className={`text-xs px-2.5 py-1 rounded-full border font-semibold transition-colors ${
                    numericAmount === amt
                      ? 'bg-veno-primary text-white border-veno-primary'
                      : 'bg-background hover:bg-muted border-border'
                  }`}
                >
                  {formatNaira(amt)}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
            <FaIcon icon="fa-shield-halved" className="shrink-0 mt-0.5 text-sm" />
            <span>
              Secured by Flutterwave. Your wallet is credited automatically as soon as your payment confirms.
            </span>
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!isValid || isSubmitting}
              className="bg-veno-primary hover:bg-veno-primary/90 text-white"
            >
              {isSubmitting ? (
                <>
                  <FaIcon icon="fa-spinner" className="mr-2 fa-spin text-xs" />
                  Connecting...
                </>
              ) : (
                <>
                  <FaIcon icon="fa-circle-plus" className="mr-2 text-xs" />
                  Deposit {formatNaira(numericAmount)}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
