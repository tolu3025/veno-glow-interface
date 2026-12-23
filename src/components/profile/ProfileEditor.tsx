import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { FaIcon } from '@/components/ui/fa-icon';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/providers/AuthProvider';
import { AvatarPicker } from '@/components/profile/AvatarPicker';
import { getDeterministicFunnyAvatar } from '@/data/funnyAvatars';
import {
  checkUsernameAvailability,
  fetchProfileIdentity,
  normalizeUsername,
  saveProfileIdentity,
  validateUsernameFormat,
} from '@/services/profileIdentityService';

interface ProfileEditorProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (identity: { username: string | null; display_name: string | null; avatar_url: string | null }) => void;
}

const ProfileEditor: React.FC<ProfileEditorProps> = ({ open, onClose, onSaved }) => {
  const { user } = useAuth();
  const { toast } = useToast();

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'invalid' | 'taken'>('idle');
  const [usernameFeedback, setUsernameFeedback] = useState('');

  useEffect(() => {
    if (!open || !user) return;

    let active = true;
    const defaultFunny = getDeterministicFunnyAvatar(user.id).url;

    // Immediately populate from auth metadata while loading latest DB row
    setUsername(user.user_metadata?.username || '');
    setDisplayName(user.user_metadata?.full_name || '');
    setAvatarUrl(user.user_metadata?.avatar_url || defaultFunny);

    fetchProfileIdentity(user.id).then((profile) => {
      if (!active || !profile) return;
      setUsername(profile.username || user.user_metadata?.username || '');
      setDisplayName(profile.display_name || user.user_metadata?.full_name || '');
      setAvatarUrl(profile.avatar_url || user.user_metadata?.avatar_url || defaultFunny);
    });

    return () => {
      active = false;
    };
  }, [open, user]);

  // Debounced live username availability check
  useEffect(() => {
    if (!open || !user) return;
    const trimmed = username.trim();
    if (!trimmed) {
      setUsernameStatus('idle');
      setUsernameFeedback('3-20 chars: lowercase letters, numbers, and underscores.');
      return;
    }

    const fmt = validateUsernameFormat(trimmed);
    if (!fmt.valid) {
      setUsernameStatus('invalid');
      setUsernameFeedback(fmt.error || 'Invalid username format.');
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    setUsernameFeedback('Checking availability...');

    const timer = window.setTimeout(async () => {
      const res = await checkUsernameAvailability(fmt.normalized, user.id);
      if (cancelled) return;
      if (res.available) {
        setUsernameStatus('available');
        setUsernameFeedback(`@${res.normalized} is available!`);
      } else {
        setUsernameStatus('taken');
        setUsernameFeedback(res.error || `@${res.normalized} is already taken.`);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, open, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const cleanUsername = normalizeUsername(username);
    if (cleanUsername) {
      const fmt = validateUsernameFormat(cleanUsername);
      if (!fmt.valid) {
        toast({
          title: 'Invalid username',
          description: fmt.error,
          variant: 'destructive',
        });
        return;
      }
      if (usernameStatus === 'taken') {
        toast({
          title: 'Username taken',
          description: 'Please pick a different username.',
          variant: 'destructive',
        });
        return;
      }
    }

    setIsLoading(true);
    try {
      const saved = await saveProfileIdentity({
        userId: user.id,
        username: cleanUsername || undefined,
        displayName: displayName.trim() || undefined,
        avatarUrl: avatarUrl || undefined,
      });

      toast({
        title: 'Profile saved!',
        description: saved.username
          ? `You are now @${saved.username} with your updated avatar.`
          : 'Your profile and avatar have been updated.',
      });

      onSaved?.({
        username: saved.username,
        display_name: saved.display_name,
        avatar_url: saved.avatar_url,
      });
      onClose();
    } catch (err: any) {
      console.error('Error updating profile:', err);
      toast({
        title: 'Update failed',
        description: err?.message || 'Failed to update profile. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FaIcon icon="fa-user-pen" className="text-veno-primary" />
            <span>Customize Your Profile &amp; Avatar</span>
          </DialogTitle>
          <DialogDescription>
            Create your unique @username and choose a funny default avatar or upload your own photo.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Live Identity Preview */}
          <div className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 border border-border">
            <Avatar className="w-14 h-14 border-2 border-veno-primary/50 shrink-0">
              <AvatarImage src={avatarUrl} alt="Avatar preview" className="object-cover" />
              <AvatarFallback className="bg-veno-primary/15 text-veno-primary font-bold">
                {(displayName || username || user?.email || 'U').charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="font-bold text-base truncate">
                {displayName.trim() || (username ? `@${normalizeUsername(username)}` : 'Your Display Name')}
              </p>
              <p className="text-xs text-veno-primary font-mono truncate">
                {username ? `@${normalizeUsername(username)}` : '@choose_your_username'}
              </p>
            </div>
          </div>

          {/* Username Field */}
          <div className="space-y-1.5">
            <Label htmlFor="profile-username" className="flex items-center gap-1.5">
              <FaIcon icon="fa-at" className="text-xs text-veno-primary" />
              <span>Username</span>
            </Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-mono text-sm">
                @
              </span>
              <Input
                id="profile-username"
                value={username}
                onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                placeholder="e.g. physics_king99"
                maxLength={20}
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
            <p
              className={`text-xs ${
                usernameStatus === 'available'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : usernameStatus === 'taken' || usernameStatus === 'invalid'
                    ? 'text-destructive'
                    : 'text-muted-foreground'
              }`}
            >
              {usernameFeedback}
            </p>
          </div>

          {/* Display Name */}
          <div className="space-y-1.5">
            <Label htmlFor="profile-display-name" className="flex items-center gap-1.5">
              <FaIcon icon="fa-id-card" className="text-xs text-veno-primary" />
              <span>Display Name</span>
            </Label>
            <Input
              id="profile-display-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name shown on your profile"
              maxLength={40}
            />
          </div>

          {/* Funny Default Avatars + Custom Photo Upload */}
          <div className="space-y-2">
            <Label className="flex items-center gap-1.5">
              <FaIcon icon="fa-masks-theater" className="text-xs text-veno-primary" />
              <span>Avatar</span>
            </Label>
            <AvatarPicker
              value={avatarUrl}
              onChange={setAvatarUrl}
              userId={user?.id}
              allowUpload
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isLoading || usernameStatus === 'taken' || usernameStatus === 'invalid' || usernameStatus === 'checking'}
              className="bg-veno-primary hover:bg-veno-primary/90 text-white"
            >
              <FaIcon
                icon={isLoading ? 'fa-spinner' : 'fa-floppy-disk'}
                className={`mr-2 text-xs ${isLoading ? 'fa-spin' : ''}`}
              />
              {isLoading ? 'Saving...' : 'Save Profile'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ProfileEditor;
