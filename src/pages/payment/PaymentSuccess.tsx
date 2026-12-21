import React, { useEffect, useState } from 'react';
import { CheckCircle, ArrowLeft, Calendar, CreditCard, Tag, Printer, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { supabase } from '@/integrations/supabase/client';
import { BillingService, FeatureType } from '@/services/billingService';
import { Skeleton } from '@/components/ui/skeleton';

function getDestinationForFeature(
  featureType: string | null,
  paymentType?: string | null,
  roomCode?: string | null
) {
  const type = featureType || paymentType;
  if (type === 'wallet_deposit') {
    return {
      path: '/cbt/streak-challenge?tab=prize-house',
      label: 'Open My Cash Wallet',
    };
  }
  if (type === 'prize_room') {
    return {
      path: roomCode ? `/cbt/room/${roomCode}` : '/cbt/streak-challenge',
      label: roomCode ? `Enter Funded Prize Room (${roomCode})` : 'Open House Prize Rooms',
    };
  }
  if (type === 'ai_test') return { path: '/cbt/ai-create', label: 'Create Test with AI' };
  if (type === 'voice_tutor') return { path: '/voice-tutor', label: 'Open AI Voice Tutor' };
  if (type === 'tutorial') return { path: '/marketplace', label: 'Back to Marketplace' };
  return { path: '/cbt/create', label: 'Create Manual Test' };
}

interface PaymentReceiptDetails {
  id: string;
  planName: string;
  formattedAmount: string;
  expires_at: string | null;
  payment_type?: string;
}

const PaymentSuccess = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [paymentDetails, setPaymentDetails] = useState<PaymentReceiptDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);

  const paymentId = searchParams.get('payment_id');
  const featureType = searchParams.get('feature_type');
  const purchaseType = searchParams.get('type');
  const transactionId = searchParams.get('transaction_id');
  const txRef = searchParams.get('tx_ref');
  const roomCode = searchParams.get('room_code');
  const prizeAmount = searchParams.get('amount');

  useEffect(() => {
    const fetchAndVerify = async () => {
      if (purchaseType === 'wallet_deposit') {
        const numericAmount = Number(prizeAmount || 0);
        setPaymentDetails({
          id: txRef || transactionId || 'wallet_deposit',
          planName: 'Veno Student Cash Wallet Deposit',
          formattedAmount: numericAmount > 0 ? `₦${numericAmount.toLocaleString()}` : 'Credited',
          expires_at: null,
        });
        setLoading(false);
        return;
      }

      if (purchaseType === 'prize_room') {
        const numericAmount = Number(prizeAmount || 0);
        setPaymentDetails({
          id: txRef || roomCode || 'prize_room',
          planName: roomCode ? `Open House Prize Room (${roomCode})` : 'Open House Prize Pool',
          formattedAmount: numericAmount > 0 ? `₦${numericAmount.toLocaleString()}` : 'Funded',
          expires_at: null,
        });
        setLoading(false);
        return;
      }

      if (purchaseType === 'tutorial') {
        setPaymentDetails({
          id: txRef || searchParams.get('tutorial_id') || 'tutorial',
          planName: 'Marketplace Tutorial Purchase',
          formattedAmount: 'Completed',
          expires_at: null,
        });
        setLoading(false);
        return;
      }

      if (paymentId) {
        try {
          const { data: initialPayment, error } = await supabase
            .from('user_payments')
            .select('*')
            .eq('id', paymentId)
            .maybeSingle();

          let payment = initialPayment;
          if (!error && payment && payment.status !== 'completed' && (transactionId || txRef)) {
            setVerifying(true);
            const verifyResult = await BillingService.verifyPayment({
              paymentId,
              transactionId,
              txRef,
              featureType,
            });
            setVerifying(false);

            if (verifyResult.success) {
              const refreshed = await supabase
                .from('user_payments')
                .select('*')
                .eq('id', paymentId)
                .maybeSingle();
              if (refreshed.data) {
                payment = refreshed.data;
              }
            }
          }

          if (payment) {
            const pricing = BillingService.getFeaturePricing(payment.payment_type as FeatureType);
            setPaymentDetails({
              ...payment,
              planName: pricing.planName,
              formattedAmount: `₦${(payment.amount / 100).toLocaleString()}`,
            });
          }
        } catch (error) {
          console.error('Error fetching payment details:', error);
        }
      }
      setLoading(false);
    };

    fetchAndVerify();
  }, [paymentId, featureType, purchaseType, transactionId, txRef, roomCode, prizeAmount, searchParams]);

  const destination = getDestinationForFeature(
    purchaseType === 'wallet_deposit'
      ? 'wallet_deposit'
      : purchaseType === 'prize_room'
        ? 'prize_room'
        : purchaseType === 'tutorial'
          ? 'tutorial'
          : featureType,
    paymentDetails?.payment_type,
    roomCode
  );

  useEffect(() => {
    if (loading || verifying) return;
    const timeout = setTimeout(() => {
      navigate(destination.path);
    }, 6000);

    return () => clearTimeout(timeout);
  }, [loading, verifying, navigate, destination.path]);

  const handlePrintReceipt = () => {
    window.print();
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-4">
          <div className="flex justify-center">
            <div className="relative">
              <div className="absolute inset-0 animate-ping opacity-20">
                <div className="h-20 w-20 rounded-full bg-green-500" />
              </div>
              {verifying ? (
                <Loader2 className="h-20 w-20 text-veno-primary animate-spin relative z-10" />
              ) : (
                <CheckCircle className="h-20 w-20 text-green-500 relative z-10" />
              )}
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-3xl font-bold">
              {verifying ? 'Confirming Payment...' : 'Payment Successful!'}
            </h1>
            <p className="text-muted-foreground">
              {purchaseType === 'wallet_deposit'
                ? 'Your Veno Student Cash Wallet has been credited! You can now fund Open House prize rooms or withdraw anytime.'
                : purchaseType === 'prize_room'
                  ? 'Your Open House cash prize pool is now funded and live for players to join!'
                  : purchaseType === 'tutorial'
                    ? 'Your tutorial purchase has been confirmed.'
                    : 'Your subscription has been activated successfully.'}
            </p>
          </div>
        </div>

        {loading ? (
          <Card>
            <CardContent className="pt-6 space-y-4">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </CardContent>
          </Card>
        ) : paymentDetails ? (
          <Card>
            <CardContent className="pt-6 space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Tag className="h-4 w-4" />
                    <span className="text-sm">Plan</span>
                  </div>
                  <span className="font-semibold">{paymentDetails.planName}</span>
                </div>

                <Separator />

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <CreditCard className="h-4 w-4" />
                    <span className="text-sm">Amount Paid</span>
                  </div>
                  <span className="font-semibold text-green-600">{paymentDetails.formattedAmount}</span>
                </div>

                {paymentDetails.expires_at && (
                  <>
                    <Separator />
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Calendar className="h-4 w-4" />
                        <span className="text-sm">Valid Until</span>
                      </div>
                      <span className="font-semibold">
                        {new Date(paymentDetails.expires_at).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })}
                      </span>
                    </div>
                  </>
                )}
              </div>

              <div className="pt-2 text-center">
                <p className="text-xs text-muted-foreground">
                  Transaction ID: {String(paymentDetails.id).slice(0, 12)}...
                </p>
              </div>
            </CardContent>
          </Card>
        ) : null}

        <div className="space-y-3">
          <Button
            onClick={handlePrintReceipt}
            className="w-full"
            variant="outline"
          >
            <Printer className="mr-2 h-4 w-4" />
            Print Receipt
          </Button>
          <Button
            onClick={() => navigate(destination.path)}
            className="w-full bg-veno-primary hover:bg-veno-primary/90 text-white"
            size="lg"
          >
            {destination.label}
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate('/cbt')}
            className="w-full"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Go to CBT Dashboard
          </Button>
        </div>

        <p className="text-sm text-muted-foreground text-center">
          Redirecting in a few seconds...
        </p>
      </div>
    </div>
  );
};

export default PaymentSuccess;
