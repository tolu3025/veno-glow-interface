import React, { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BillingService, FeatureType, InitiatedPaymentSession } from "@/services/billingService";
import { supabase } from "@/integrations/supabase/client";
import { CreditCard, Loader, CheckCircle, Crown, Zap, Calendar, Mic, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';

interface PaymentDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  featureType: FeatureType;
  onPaymentComplete?: () => void;
}

const PaymentDialog: React.FC<PaymentDialogProps> = ({
  isOpen,
  onOpenChange,
  featureType,
  onPaymentComplete
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [checkoutSession, setCheckoutSession] = useState<InitiatedPaymentSession | null>(null);
  const [paymentCompleted, setPaymentCompleted] = useState(false);

  const pricing = BillingService.getFeaturePricing(featureType);
  const featureName = featureType === 'manual_test'
    ? 'Manual Test Creation'
    : featureType === 'voice_tutor'
      ? 'AI Voice Tutor'
      : 'AI-Powered Test Creation';
  const formattedAmount = `₦${(pricing.amount / 100).toLocaleString()}`;
  const planName = pricing.planName;

  // Listen for realtime completion if user opens checkout in another tab
  useEffect(() => {
    if (!checkoutSession?.paymentId) return;

    const channel = supabase
      .channel(`payment-status-${checkoutSession.paymentId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'user_payments',
          filter: `id=eq.${checkoutSession.paymentId}`,
        },
        (payload) => {
          const newStatus = (payload.new as { status?: string } | null)?.status;
          if (newStatus === 'completed') {
            setPaymentCompleted(true);
            toast.success('Payment confirmed! Your subscription is now active.');
            onPaymentComplete?.();
            onOpenChange(false);
          }
        }
      )
      .subscribe();

    // On native Android, also verify payment status if the user closes the Custom Tab manually
    let browserFinishedHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      Browser.addListener('browserFinished', async () => {
        const { data: latest } = await supabase
          .from('user_payments')
          .select('status')
          .eq('id', checkoutSession.paymentId)
          .maybeSingle();

        if (latest?.status === 'completed') {
          setPaymentCompleted(true);
          toast.success('Payment confirmed! Your subscription is now active.');
          onPaymentComplete?.();
          onOpenChange(false);
        } else if (checkoutSession.txRef) {
          const verified = await BillingService.verifyPayment({
            paymentId: checkoutSession.paymentId,
            txRef: checkoutSession.txRef,
            featureType,
          });
          if (verified.success) {
            setPaymentCompleted(true);
            toast.success('Payment confirmed! Your subscription is now active.');
            onPaymentComplete?.();
            onOpenChange(false);
          }
        }
      })
        .then((handle) => {
          browserFinishedHandle = handle;
        })
        .catch(() => {});
    }

    return () => {
      supabase.removeChannel(channel);
      browserFinishedHandle?.remove().catch(() => {});
    };
  }, [checkoutSession?.paymentId, checkoutSession?.txRef, featureType, onOpenChange, onPaymentComplete]);

  const handlePayment = async () => {
    setIsProcessing(true);

    try {
      const session = await BillingService.initiatePaymentSession(featureType);

      if (session?.link) {
        setCheckoutSession(session);
        setIsProcessing(false);
        toast.info('Opening Flutterwave Checkout...');
        await BillingService.openPaymentCheckout(session.link);
      } else {
        setIsProcessing(false);
      }
    } catch (error) {
      console.error('Payment error:', error);
      toast.error('Payment failed. Please try again.');
      setIsProcessing(false);
    }
  };

  const handleClose = () => {
    if (!isProcessing) {
      onOpenChange(false);
      setPaymentCompleted(false);
      setCheckoutSession(null);
    }
  };

  const IconComponent = featureType === 'manual_test'
    ? Crown
    : featureType === 'voice_tutor'
      ? Mic
      : Zap;

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IconComponent className="h-5 w-5 text-veno-primary" />
            Subscribe to {planName}
          </DialogTitle>
          <DialogDescription>
            Monthly subscription for unlimited {featureName.toLowerCase()} capabilities
          </DialogDescription>
        </DialogHeader>

        {paymentCompleted ? (
          <div className="flex flex-col items-center py-8">
            <CheckCircle className="h-16 w-16 text-green-500 mb-4" />
            <h3 className="text-lg font-semibold mb-2">Payment Confirmed!</h3>
            <p className="text-muted-foreground text-center">
              Your subscription is active. Enjoy unlimited access!
            </p>
          </div>
        ) : checkoutSession ? (
          <div className="flex flex-col items-center py-6 space-y-4 text-center">
            <Loader className="h-10 w-10 text-veno-primary animate-spin" />
            <div>
              <h3 className="text-lg font-semibold">Redirecting to Flutterwave...</h3>
              <p className="text-sm text-muted-foreground mt-1">
                If you are not redirected automatically, click the button below to complete your payment.
              </p>
            </div>
            <div className="flex flex-col w-full gap-2">
              <Button
                className="w-full"
                onClick={() => void BillingService.openPaymentCheckout(checkoutSession.link)}
              >
                <ExternalLink className="mr-2 h-4 w-4" />
                Continue to Flutterwave Checkout
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setCheckoutSession(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <IconComponent className="h-5 w-5" />
                  {planName}
                </CardTitle>
                <CardDescription>
                  {featureType === 'manual_test'
                    ? 'Unlimited manual test creation with full control over your content. Perfect for educators who want complete customization.'
                    : featureType === 'voice_tutor'
                      ? 'Real-time AI voice tutoring for personalized exam preparation. Practice with voice conversations and get instant explanations.'
                      : 'Unlimited AI-powered test generation. Choose from various subjects, topics, and difficulty levels with instant question creation.'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <span className="font-medium">Monthly Price:</span>
                    <span className="text-2xl font-bold text-veno-primary">{formattedAmount}</span>
                  </div>
                  <div className="text-sm text-muted-foreground space-y-1">
                    <div className="font-medium text-foreground mb-2 flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      What's included:
                    </div>
                    {featureType === 'voice_tutor' ? (
                      <>
                        <div>• Real-time voice conversations with AI</div>
                        <div>• Personalized exam preparation</div>
                        <div>• Voice-based Q&A sessions</div>
                        <div>• Unlimited voice sessions</div>
                        <div>• Session history and transcripts</div>
                        <div>• Monthly billing cycle</div>
                        <div>• Cancel anytime</div>
                        <div>• Priority support</div>
                      </>
                    ) : (
                      <>
                        <div>• Unlimited test creations</div>
                        <div>• {featureType === 'manual_test' ? 'Manual question input' : 'AI-powered question generation'}</div>
                        <div>• {featureType === 'manual_test' ? 'Custom subjects and topics' : 'Multiple subjects and difficulty levels'}</div>
                        <div>• Full access to test settings</div>
                        <div>• Results tracking and analytics</div>
                        <div>• Monthly billing cycle</div>
                        <div>• Cancel anytime</div>
                        <div>• {featureType === 'manual_test' ? 'Email support' : 'Priority support'}</div>
                      </>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            <DialogFooter className="flex gap-2">
              <Button variant="outline" onClick={handleClose} disabled={isProcessing}>
                Cancel
              </Button>
              <Button
                onClick={handlePayment}
                disabled={isProcessing}
                className={featureType === 'manual_test'
                  ? "bg-gradient-to-r from-blue-500 to-cyan-500 hover:from-blue-600 hover:to-cyan-600"
                  : featureType === 'voice_tutor'
                    ? "bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600"
                    : "bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600"}
              >
                {isProcessing ? (
                  <>
                    <Loader className="mr-2 h-4 w-4 animate-spin" />
                    Opening Payment...
                  </>
                ) : (
                  <>
                    <CreditCard className="mr-2 h-4 w-4" />
                    Subscribe for {formattedAmount}/month
                  </>
                )}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default PaymentDialog;
