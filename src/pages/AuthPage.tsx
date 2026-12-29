
import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { getAuthRedirectUrl, signInWithGoogle } from '@/utils/nativeAuth';
import { toast } from 'sonner';
import { useAuth } from '@/providers/AuthProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { VenoLogo } from '@/components/ui/logo';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { GoogleIcon } from '@/components/ui/GoogleIcon';
import { FaIcon } from '@/components/ui/fa-icon';
import { AvatarPicker } from '@/components/profile/AvatarPicker';
import { FUNNY_DEFAULT_AVATARS } from '@/data/funnyAvatars';
import {
  checkUsernameAvailability,
  normalizeUsername,
  validateUsernameFormat,
} from '@/services/profileIdentityService';

interface AuthPageProps {
  initialMode?: 'login' | 'signup';
}

const AuthPage: React.FC<AuthPageProps> = ({ initialMode = 'login' }) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot-password'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [selectedAvatarUrl, setSelectedAvatarUrl] = useState<string>(FUNNY_DEFAULT_AVATARS[0].url);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'invalid' | 'taken'>('idle');
  const [usernameHint, setUsernameHint] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  // Get the return URL from query params or location state; default to unified Home Dashboard (/)
  const returnTo = searchParams.get('returnTo') || location.state?.from?.pathname || '/';

  useEffect(() => {
    if (user) {
      console.log('User authenticated, redirecting to:', returnTo);
      navigate(returnTo);
    }
  }, [user, navigate, returnTo]);

  useEffect(() => {
    if (mode !== 'signup') return;
    const trimmed = username.trim();
    if (!trimmed) {
      setUsernameStatus('idle');
      setUsernameHint('Pick a unique @username (3-20 lowercase letters, numbers, or _)');
      return;
    }

    const fmt = validateUsernameFormat(trimmed);
    if (!fmt.valid) {
      setUsernameStatus('invalid');
      setUsernameHint(fmt.error || 'Invalid username');
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    setUsernameHint('Checking availability...');

    const t = window.setTimeout(async () => {
      const res = await checkUsernameAvailability(fmt.normalized);
      if (cancelled) return;
      if (res.available) {
        setUsernameStatus('available');
        setUsernameHint(`@${res.normalized} is available!`);
      } else {
        setUsernameStatus('taken');
        setUsernameHint(res.error || `@${res.normalized} is taken`);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [username, mode]);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    try {
      const { error } = await signInWithGoogle(returnTo);

      if (error) {
        console.error('Google sign in error:', error);
        toast.error(error.message);
      }
    } catch (error) {
      console.error('Unexpected Google sign in error:', error);
      toast.error('An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  const sendCustomEmail = async (userEmail: string, actionUrl: string, type: 'confirmation' | 'password_reset') => {
    try {
      console.log(`Sending custom ${type} email to:`, userEmail);
      const { error } = await supabase.functions.invoke('brevo-email-confirmation', {
        body: {
          email: userEmail,
          name: userEmail.split('@')[0],
          confirmationUrl: actionUrl,
          type: type,
        },
      });

      if (error) {
        console.error(`Error sending custom ${type} email:`, error);
      } else {
        console.log(`Custom ${type} email sent successfully`);
      }
    } catch (err) {
      console.error(`Failed to send custom ${type} email:`, err);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const redirectUrl = getAuthRedirectUrl('/auth?mode=reset');
      
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: redirectUrl,
      });

      if (error) {
        toast.error(error.message);
      } else {
        // Send custom password reset email
        await sendCustomEmail(email, redirectUrl, 'password_reset');
        setResetEmailSent(true);
        toast.success('Password reset email sent! Check your inbox.');
      }
    } catch (error) {
      console.error('Password reset error:', error);
      toast.error('An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (mode === 'signup') {
        if (password !== confirmPassword) {
          toast.error('Passwords do not match');
          setLoading(false);
          return;
        }

        const cleanUsername = normalizeUsername(username);
        if (cleanUsername) {
          const fmt = validateUsernameFormat(cleanUsername);
          if (!fmt.valid) {
            toast.error(fmt.error || 'Please enter a valid username');
            setLoading(false);
            return;
          }
          const availability = await checkUsernameAvailability(fmt.normalized);
          if (!availability.available) {
            toast.error(availability.error || 'That username is already taken');
            setLoading(false);
            return;
          }
        }

        const redirectUrl = getAuthRedirectUrl(returnTo);
        console.log('Sign up redirect URL:', redirectUrl);
        
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: redirectUrl,
            data: {
              username: cleanUsername || undefined,
              full_name: cleanUsername || undefined,
              avatar_url: selectedAvatarUrl,
            },
          },
        });

        if (error) {
          if (error.message.includes('already registered')) {
            toast.error('Email already registered. Try signing in instead.');
          } else {
            toast.error(error.message);
          }
        } else {
          // Send custom confirmation email via Brevo
          if (data?.user?.id) {
            const confirmationUrl = `https://oavauprgngpftanumlzs.supabase.co/auth/v1/verify?token=${data.user.id}&type=signup&redirect_to=${encodeURIComponent(redirectUrl)}`;
            await sendCustomEmail(email, confirmationUrl, 'confirmation');
          }
          toast.success('Please check your email to confirm your account');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          if (error.message.includes('Invalid login credentials')) {
            toast.error('Invalid email or password');
          } else {
            toast.error(error.message);
          }
        } else {
          toast.success('Successfully signed in!');
          console.log('Login successful, redirecting to:', returnTo);
          navigate(returnTo);
        }
      }
    } catch (error) {
      console.error('Auth error:', error);
      toast.error('An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  // Forgot Password View
  if (mode === 'forgot-password') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md border-primary/20">
          <CardHeader className="space-y-1">
            <div className="flex items-center justify-center gap-2 mb-4">
              <VenoLogo className="h-8 w-8" />
              <span className="text-2xl font-bold">VenoBot</span>
            </div>
            <CardTitle className="text-2xl text-center">
              {resetEmailSent ? 'Check Your Email' : 'Reset Password'}
            </CardTitle>
            <CardDescription className="text-center">
              {resetEmailSent 
                ? 'We sent a password reset link to your email' 
                : 'Enter your email to receive a password reset link'
              }
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {resetEmailSent ? (
              <div className="text-center space-y-4">
                <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto">
                  <FaIcon icon="fa-envelope" className="text-2xl text-veno-primary" />
                </div>
                <p className="text-sm text-muted-foreground">
                  Didn't receive the email? Check your spam folder or try again.
                </p>
                <Button
                  variant="outline"
                  onClick={() => setResetEmailSent(false)}
                  className="w-full"
                >
                  Try Again
                </Button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="reset-email">Email</Label>
                  <Input
                    id="reset-email"
                    type="email"
                    placeholder="Enter your email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={loading}
                  />
                </div>

                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? (
                    <FaIcon icon="fa-spinner" className="mr-2 fa-spin text-xs" />
                  ) : null}
                  Send Reset Link
                </Button>
              </form>
            )}
          </CardContent>

          <CardFooter>
            <button
              onClick={() => {
                setMode('login');
                setResetEmailSent(false);
              }}
              className="text-primary hover:underline font-medium text-sm w-full text-center flex items-center justify-center gap-2"
              disabled={loading}
            >
              <FaIcon icon="fa-arrow-left" className="text-xs" />
              Back to Sign In
            </button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md border-primary/20">
        <CardHeader className="space-y-1">
          <div className="flex items-center justify-center gap-2 mb-4">
            <VenoLogo className="h-8 w-8" />
            <span className="text-2xl font-bold">VenoBot</span>
          </div>
          <CardTitle className="text-2xl text-center">
            {mode === 'login' ? 'Welcome back' : 'Create account'}
          </CardTitle>
          <CardDescription className="text-center">
            {mode === 'login' 
              ? 'Sign in to your account to continue' 
              : 'Pick a username, funny avatar & get started'
            }
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <Button
            variant="outline"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full"
          >
            {loading ? (
              <FaIcon icon="fa-spinner" className="mr-2 fa-spin text-xs" />
            ) : (
              <GoogleIcon className="mr-2 h-4 w-4" />
            )}
            Continue with Google
          </Button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <Separator className="w-full" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">
                Or continue with
              </span>
            </div>
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-4">
            {mode === 'signup' && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-username">Username</Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-mono text-sm">
                      @
                    </span>
                    <Input
                      id="signup-username"
                      type="text"
                      placeholder="e.g. quiz_champ24"
                      value={username}
                      onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                      maxLength={20}
                      disabled={loading}
                      className="pl-7 pr-9 font-mono"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs">
                      {usernameStatus === 'checking' && (
                        <FaIcon icon="fa-spinner" className="fa-spin text-muted-foreground" />
                      )}
                      {usernameStatus === 'available' && (
                        <FaIcon icon="fa-circle-check" className="text-emerald-600" />
                      )}
                      {(usernameStatus === 'taken' || usernameStatus === 'invalid') && (
                        <FaIcon icon="fa-circle-xmark" className="text-destructive" />
                      )}
                    </span>
                  </div>
                  {usernameHint && (
                    <p
                      className={`text-[11px] ${
                        usernameStatus === 'available'
                          ? 'text-emerald-600'
                          : usernameStatus === 'taken' || usernameStatus === 'invalid'
                            ? 'text-destructive'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {usernameHint}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1.5">
                    <FaIcon icon="fa-face-grin-squint" className="text-xs text-veno-primary" />
                    <span>Pick a Funny Avatar</span>
                  </Label>
                  <AvatarPicker
                    value={selectedAvatarUrl}
                    onChange={setSelectedAvatarUrl}
                    allowUpload={false}
                    compact
                  />
                </div>
              </>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={loading}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => setMode('forgot-password')}
                    className="text-xs text-primary hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={loading}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  tabIndex={-1}
                >
                  <FaIcon icon={showPassword ? 'fa-eye-slash' : 'fa-eye'} className="text-xs" />
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm Password</Label>
                <div className="relative">
                  <Input
                    id="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder="Confirm your password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    disabled={loading}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    tabIndex={-1}
                  >
                    <FaIcon icon={showConfirmPassword ? 'fa-eye-slash' : 'fa-eye'} className="text-xs" />
                  </button>
                </div>
              </div>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? (
                <FaIcon icon="fa-spinner" className="mr-2 fa-spin text-xs" />
              ) : null}
              {mode === 'login' ? 'Sign In' : 'Sign Up'}
            </Button>
          </form>
        </CardContent>

        <CardFooter>
          <p className="text-center text-sm text-muted-foreground w-full">
            {mode === 'login' ? "Don't have an account? " : "Already have an account? "}
            <button
              onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
              className="text-primary hover:underline font-medium"
              disabled={loading}
            >
              {mode === 'login' ? 'Sign up' : 'Sign in'}
            </button>
          </p>
        </CardFooter>
      </Card>
    </div>
  );
};

export default AuthPage;
