import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export const NATIVE_PAYMENT_FRONTEND_URL = 'com.ng.venobot.app://app';

export type FeatureType = 'manual_test' | 'ai_test' | 'voice_tutor';
export type PaymentStatus = 'pending' | 'completed' | 'failed' | 'refunded';

export interface UserFeatureAccess {
  id: string;
  user_id: string;
  feature_type: FeatureType;
  access_count: number;
  unlimited_access: boolean;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserPayment {
  id: string;
  user_id: string;
  payment_type: FeatureType;
  amount: number;
  currency: string;
  stripe_session_id: string | null;
  stripe_payment_intent_id: string | null;
  status: PaymentStatus;
  region: string | null;
  created_at: string;
  completed_at: string | null;
  expires_at: string | null;
}

export interface InitiatedPaymentSession {
  paymentId: string;
  link: string;
  txRef: string;
}

export class BillingService {
  /**
   * Returns the return origin for payment callbacks.
   * On native Android (Capacitor), uses our custom deep-link scheme so
   * Flutterwave redirects straight back into the Veno app.
   */
  static getPaymentFrontendUrl(): string | undefined {
    if (Capacitor.isNativePlatform()) {
      return NATIVE_PAYMENT_FRONTEND_URL;
    }
    return typeof window !== 'undefined' ? window.location.origin : undefined;
  }

  /**
   * Opens Flutterwave checkout in a Chrome Custom Tab on native Android,
   * or redirects normally in web browsers.
   */
  static async openPaymentCheckout(checkoutUrl: string): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      await Browser.open({
        url: checkoutUrl,
        presentationStyle: 'popover',
      });
      return;
    }
    window.location.assign(checkoutUrl);
  }

  /**
   * Check if user has access to a specific feature
   */
  static async hasFeatureAccess(featureType: FeatureType): Promise<boolean> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return false;

      const { data, error } = await supabase
        .from('user_feature_access')
        .select('*')
        .eq('user_id', user.id)
        .eq('feature_type', featureType)
        .maybeSingle();

      if (error || !data) {
        return false;
      }

      // Check if access has expired with 3-day grace period
      if (data.expires_at) {
        const expiryDate = new Date(data.expires_at);
        const gracePeriodEnd = new Date(expiryDate);
        gracePeriodEnd.setDate(gracePeriodEnd.getDate() + 3);

        if (new Date() > gracePeriodEnd) {
          return false;
        }
      }

      return Boolean(data.unlimited_access) || (data.access_count ?? 0) > 0;
    } catch (error) {
      console.error('Error checking feature access:', error);
      return false;
    }
  }

  /**
   * Get user's feature access details
   */
  static async getFeatureAccess(featureType: FeatureType): Promise<UserFeatureAccess | null> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;

      const { data, error } = await supabase
        .from('user_feature_access')
        .select('*')
        .eq('user_id', user.id)
        .eq('feature_type', featureType)
        .maybeSingle();

      if (error || !data) {
        return null;
      }

      return data as UserFeatureAccess;
    } catch (error) {
      console.error('Error getting feature access:', error);
      return null;
    }
  }

  /**
   * Consume one access count for a feature
   */
  static async consumeFeatureAccess(featureType: FeatureType): Promise<boolean> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return false;

      const currentAccess = await this.getFeatureAccess(featureType);
      if (!currentAccess) return false;

      if (currentAccess.unlimited_access) return true;
      if (currentAccess.access_count <= 0) return false;

      const { error } = await supabase
        .from('user_feature_access')
        .update({
          access_count: currentAccess.access_count - 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', currentAccess.id);

      if (error) {
        console.error('Error consuming feature access:', error);
        return false;
      }

      return true;
    } catch (error) {
      console.error('Error consuming feature access:', error);
      return false;
    }
  }

  /**
   * Get pricing for a feature
   */
  static getFeaturePricing(
    featureType: FeatureType,
    _region?: string
  ): { amount: number; currency: string; accessCount: number; planName: string; isMonthly: boolean } {
    const pricingPlans = {
      manual_test: {
        amount: 100000, // ₦1000 in kobo for Starter plan
        currency: 'NGN',
        accessCount: -1,
        planName: 'Starter Plan',
        isMonthly: true,
      },
      ai_test: {
        amount: 300000, // ₦3000 in kobo for Pro plan
        currency: 'NGN',
        accessCount: -1,
        planName: 'Pro Plan',
        isMonthly: true,
      },
      voice_tutor: {
        amount: 500000, // ₦5000 in kobo for Voice Tutor
        currency: 'NGN',
        accessCount: -1,
        planName: 'Voice Tutor Premium',
        isMonthly: true,
      },
    };

    return pricingPlans[featureType] || pricingPlans.manual_test;
  }

  /**
   * Create a payment session and return checkout details.
   */
  static async initiatePaymentSession(featureType: FeatureType): Promise<InitiatedPaymentSession | null> {
    let createdPaymentId: string | null = null;

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast.error('Please login to continue');
        return null;
      }

      if (!user.email) {
        toast.error('A verified account email is required to process payment');
        return null;
      }

      const pricing = this.getFeaturePricing(featureType);
      const expiryDate = new Date();
      expiryDate.setMonth(expiryDate.getMonth() + 1);

      const { data: payment, error } = await supabase
        .from('user_payments')
        .insert({
          user_id: user.id,
          payment_type: featureType,
          amount: pricing.amount,
          currency: pricing.currency,
          status: 'pending',
          expires_at: expiryDate.toISOString(),
        })
        .select()
        .single();

      if (error || !payment) {
        console.error('Error creating payment record:', error);
        toast.error('Failed to create payment session');
        return null;
      }

      createdPaymentId = payment.id;

      const userName =
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        user.email.split('@')[0];

      const { data: paymentData, error: paymentError } = await supabase.functions.invoke('flutterwave-payment', {
        body: {
          paymentId: payment.id,
          amount: pricing.amount / 100,
          currency: pricing.currency,
          featureType,
          userEmail: user.email,
          userName,
          frontendUrl: this.getPaymentFrontendUrl(),
        },
      });

      if (paymentError || !paymentData?.success || !paymentData?.link) {
        let errorMsg = paymentData?.error || paymentError?.message || 'Failed to initiate payment';
        const ctx = (paymentError as { context?: { json?: () => Promise<{ error?: string }> } } | null)?.context;
        if (ctx && typeof ctx.json === 'function') {
          try {
            const errJson = await ctx.json();
            if (errJson?.error) errorMsg = errJson.error;
          } catch {
            // Ignore non-JSON error body
          }
        }

        // Clean up pending row as failed so user doesn't accumulate stale pending records
        await supabase
          .from('user_payments')
          .update({ status: 'failed' })
          .eq('id', payment.id)
          .eq('status', 'pending');

        toast.error(errorMsg);
        return null;
      }

      // Persist txRef client-side too as fallback if service role wasn't configured
      if (paymentData.txRef) {
        await supabase
          .from('user_payments')
          .update({ stripe_session_id: paymentData.txRef })
          .eq('id', payment.id);
      }

      return {
        paymentId: payment.id,
        link: paymentData.link,
        txRef: paymentData.txRef || '',
      };
    } catch (error) {
      console.error('Error creating payment session:', error);
      if (createdPaymentId) {
        await supabase
          .from('user_payments')
          .update({ status: 'failed' })
          .eq('id', createdPaymentId)
          .eq('status', 'pending');
      }
      toast.error('Failed to initiate payment session. Please try again.');
      return null;
    }
  }

  /**
   * Create a payment session and redirect to Flutterwave checkout.
   */
  static async createPaymentSession(featureType: FeatureType): Promise<string | null> {
    const session = await this.initiatePaymentSession(featureType);
    if (!session) return null;

    toast.info('Opening Flutterwave payment checkout...');
    await this.openPaymentCheckout(session.link);
    return session.paymentId;
  }

  /**
   * Manually verify a Flutterwave transaction via the callback edge function.
   */
  static async verifyPayment(params: {
    paymentId?: string | null;
    transactionId?: string | null;
    txRef?: string | null;
    featureType?: string | null;
  }): Promise<{ success: boolean; status?: string; payment_id?: string; feature_type?: string; message?: string }> {
    try {
      const { data, error } = await supabase.functions.invoke('flutterwave-callback', {
        body: {
          payment_id: params.paymentId || undefined,
          transaction_id: params.transactionId || undefined,
          tx_ref: params.txRef || undefined,
          feature_type: params.featureType || undefined,
          frontend_url: this.getPaymentFrontendUrl(),
          status: 'successful',
        },
      });

      if (error) {
        return { success: false, message: error.message || 'Verification failed' };
      }

      return data || { success: false, message: 'No verification response received' };
    } catch (err) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Verification request failed',
      };
    }
  }

  /**
   * Get user's payment history
   */
  static async getPaymentHistory(): Promise<UserPayment[]> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return [];

      const { data, error } = await supabase
        .from('user_payments')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching payment history:', error);
        return [];
      }

      return (data || []) as UserPayment[];
    } catch (error) {
      console.error('Error fetching payment history:', error);
      return [];
    }
  }
}
