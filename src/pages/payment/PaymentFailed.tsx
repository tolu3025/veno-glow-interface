import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle,
  ArrowLeft,
  Calendar,
  CreditCard,
  Tag,
  Printer,
  XCircle,
  AlertCircle,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { supabase } from '@/integrations/supabase/client';
import { BillingService, FeatureType } from '@/services/billingService';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';

interface VerifiedPaymentDetails {
  id: string;
  planName: string;
  formattedAmount: string;
  expires_at: string | null;
  payment_type: string;
}

const PaymentFailed = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [paymentDetails, setPaymentDetails] = useState<VerifiedPaymentDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRetrying, setIsRetrying] = useState(false);

  const txRef = searchParams.get('tx_ref');
  const transactionId = searchParams.get('transaction_id');
  const paymentId = searchParams.get('payment_id');
  const featureType = searchParams.get('feature_type');
  const callbackStatus = searchParams.get('status');
  const errorParam = searchParams.get('error');

  const verifyWithBackend = useCallback(
    async (silent = false) => {
      if (!transactionId && !txRef) {
        if (!silent) toast.error('Missing transaction reference. Please try paying again.');
        return false;
      }

      setIsRetrying(true);
      try {
        const result = await BillingService.verifyPayment({
          paymentId,
          transactionId,
          txRef,
          featureType,
        });

        if (result?.success) {
          toast.success('Payment verified successfully!');
          const successParams = new URLSearchParams();
          const resolvedPaymentId = result.payment_id || paymentId;
          const resolvedFeatureType = result.feature_type || featureType;
          if (resolvedPaymentId) successParams.set('payment_id', resolvedPaymentId);
          if (resolvedFeatureType) successParams.set('feature_type', resolvedFeatureType);
          navigate(`/payment/success?${successParams.toString()}`, { replace: true });
          return true;
        }

        if (!silent) {
          toast.error(result?.message || 'Payment verification failed or not yet completed.');
        }
        return false;
      } catch (error) {
        console.error('Retry verification error:', error);
        if (!silent) toast.error('Failed to verify payment. Please try again.');
        return false;
      } finally {
        setIsRetrying(false);
      }
    },
    [transactionId, txRef, paymentId, featureType, navigate]
  );

  useEffect(() => {
    const checkPaymentStatus = async () => {
      if (paymentId) {
        try {
          const { data: payment, error } = await supabase
            .from('user_payments')
            .select('*')
            .eq('id', paymentId)
            .maybeSingle();

          if (!error && payment && payment.status === 'completed') {
            const pricing = BillingService.getFeaturePricing(payment.payment_type as FeatureType);
            setPaymentDetails({
              ...payment,
              planName: pricing.planName,
              formattedAmount: `₦${(payment.amount / 100).toLocaleString()}`,
            });
            setLoading(false);
            return;
          }
        } catch (error) {
          console.error('Error checking payment status:', error);
        }
      }

      // If we have a transaction reference and it wasn't explicitly cancelled, auto-verify once
      if ((transactionId || txRef) && callbackStatus !== 'cancelled' && callbackStatus !== 'failed') {
        await verifyWithBackend(true);
      }

      setLoading(false);
    };

    checkPaymentStatus();
  }, [paymentId, transactionId, txRef, callbackStatus, verifyWithBackend]);

  const handlePrintReceipt = () => {
    window.print();
  };

  if (paymentDetails) {
    const targetPath =
      paymentDetails.payment_type === 'ai_test'
        ? '/cbt/ai-create'
        : paymentDetails.payment_type === 'voice_tutor'
          ? '/voice-tutor'
          : '/cbt/create';

    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-md space-y-6">
          <div className="text-center space-y-4">
            <div className="flex justify-center">
              <CheckCircle className="h-20 w-20 text-green-500" />
            </div>
            <div className="space-y-2">
              <h1 className="text-3xl font-bold">Payment Successful!</h1>
              <p className="text-muted-foreground">
                Your subscription has been activated successfully.
              </p>
            </div>
          </div>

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

                <Separator />

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Calendar className="h-4 w-4" />
                    <span className="text-sm">Valid Until</span>
                  </div>
                  <span className="font-semibold">
                    {paymentDetails.expires_at
                      ? new Date(paymentDetails.expires_at).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })
                      : 'N/A'}
                  </span>
                </div>
              </div>

              <div className="pt-2 text-center">
                <p className="text-xs text-muted-foreground">
                  Transaction ID: {paymentDetails.id.slice(0, 8)}...
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-3">
            <Button onClick={handlePrintReceipt} className="w-full" variant="outline">
              <Printer className="mr-2 h-4 w-4" />
              Print Receipt
            </Button>
            <Button onClick={() => navigate(targetPath)} className="w-full" size="lg">
              Continue to Feature
            </Button>
            <Button variant="outline" onClick={() => navigate('/cbt')} className="w-full">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Go to CBT Dashboard
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center space-y-3">
            <Loader2 className="h-12 w-12 text-veno-primary animate-spin" />
            <p className="text-sm text-muted-foreground">Checking payment status...</p>
          </div>
          <Card>
            <CardContent className="pt-6 space-y-4">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const isCancelled = callbackStatus === 'cancelled' || errorParam === 'cancelled';
  const hasVerifiableReference = Boolean(txRef || transactionId);
  const retryPath = featureType === 'voice_tutor' ? '/voice-tutor' : '/pricing';

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="text-center space-y-6 max-w-md w-full">
        <div className="flex justify-center">
          {isCancelled ? (
            <AlertCircle className="h-20 w-20 text-amber-500" />
          ) : (
            <XCircle className="h-20 w-20 text-destructive" />
          )}
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl font-bold">
            {isCancelled ? 'Payment Cancelled' : 'Payment Not Completed'}
          </h1>
          <p className="text-muted-foreground">
            {isCancelled
              ? 'You cancelled the Flutterwave checkout. No charge was applied. You can try again whenever you are ready.'
              : hasVerifiableReference
                ? 'We could not confirm your payment yet. If you completed the transfer or card payment, click below to verify with Flutterwave.'
                : 'Your payment could not be completed. Please try again or choose another payment method.'}
          </p>
        </div>

        <div className="space-y-3">
          {hasVerifiableReference && (
            <Button
              onClick={() => verifyWithBackend(false)}
              disabled={isRetrying}
              className="w-full"
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${isRetrying ? 'animate-spin' : ''}`} />
              {isRetrying ? 'Verifying with Flutterwave...' : 'Verify Payment Status'}
            </Button>
          )}
          <Button
            onClick={() => navigate(retryPath)}
            className="w-full bg-veno-primary hover:bg-veno-primary/90 text-white"
          >
            Try Payment Again
          </Button>
          <Button variant="outline" onClick={() => navigate('/cbt')} className="w-full">
            Go to CBT Dashboard
          </Button>
          <Button variant="ghost" onClick={() => navigate('/')} className="w-full">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Home
          </Button>
        </div>

        <p className="text-sm text-muted-foreground">
          Need help? Contact support at support@venobot.online
        </p>
      </div>
    </div>
  );
};

export default PaymentFailed;
