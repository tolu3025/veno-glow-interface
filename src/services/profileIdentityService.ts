import { supabase } from '@/integrations/supabase/client';
import { getDeterministicFunnyAvatar } from '@/data/funnyAvatars';

export interface ProfileIdentity {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  email?: string | null;
}

export const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;

export function normalizeUsername(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
}

export function validateUsernameFormat(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = (raw || '').trim().replace(/^@+/, '').toLowerCase();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Please enter a username.' };
  }
  if (trimmed.length < 3) {
    return { valid: false, normalized: trimmed, error: 'Username must be at least 3 characters.' };
  }
  if (trimmed.length > 20) {
    return { valid: false, normalized: trimmed, error: 'Username must be 20 characters or fewer.' };
  }
  if (!USERNAME_REGEX.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Use only lowercase letters, numbers, and underscores (_).',
    };
  }
  return { valid: true, normalized: trimmed };
}

/**
 * Checks whether a username is valid and available for the current user.
 */
export async function checkUsernameAvailability(
  rawUsername: string,
  currentUserId?: string
): Promise<{ available: boolean; normalized: string; error?: string }> {
  const fmt = validateUsernameFormat(rawUsername);
  if (!fmt.valid) {
    return { available: false, normalized: fmt.normalized, error: fmt.error };
  }

  try {
    const { data, error } = await (supabase as any).rpc('is_username_available', {
      p_username: fmt.normalized,
    });
    if (!error && typeof data === 'boolean') {
      return {
        available: data,
        normalized: fmt.normalized,
        error: data ? undefined : `@${fmt.normalized} is already taken.`,
      };
    }
  } catch {
    // Fallback below if RPC not yet deployed
  }

  const { data: existing } = await (supabase as any)
    .from('profiles')
    .select('id')
    .ilike('username', fmt.normalized)
    .maybeSingle();

  const isTaken = Boolean(existing && existing.id !== currentUserId);
  return {
    available: !isTaken,
    normalized: fmt.normalized,
    error: isTaken ? `@${fmt.normalized} is already taken.` : undefined,
  };
}

/**
 * Fetches a user's profile identity (username, display_name, avatar_url) from public.profiles.
 */
export async function fetchProfileIdentity(userId: string): Promise<ProfileIdentity | null> {
  const { data, error } = await (supabase as any)
    .from('profiles')
    .select('id, username, display_name, avatar_url, email')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;
  return data as ProfileIdentity;
}

/**
 * Resizes and compresses an uploaded image to a crisp 256x256 JPEG Blob (~15-30 KB)
 * so uploads work fast on mobile networks and look sharp in circular avatars.
 */
async function compressImageToAvatarBlob(file: File): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas is unavailable in this browser.'));
          return;
        }

        // Center-crop to square
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to compress avatar image.'));
              return;
            }
            resolve({ blob, dataUrl });
          },
          'image/jpeg',
          0.84
        );
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads a custom avatar image to the public Supabase Storage `avatars` bucket
 * after client-side square center-crop & compression.
 */
export async function uploadCustomAvatar(userId: string, file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, WEBP, or GIF).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image is too large. Maximum file size is 5 MB.');
  }

  const { blob, dataUrl } = await compressImageToAvatarBlob(file);
  const filePath = `${userId}/avatar-${Date.now()}.jpg`;

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(filePath, blob, {
      contentType: 'image/jpeg',
      cacheControl: '3600',
      upsert: true,
    });

  if (uploadError) {
    console.warn('Supabase storage upload warning, using compact compressed avatar:', uploadError);
    return dataUrl;
  }

  const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(filePath);
  return publicUrlData?.publicUrl || dataUrl;
}

/**
 * Atomically updates username, display_name, and avatar_url in BOTH
 * public.profiles (via RPC) AND Supabase auth user_metadata.
 */
export async function saveProfileIdentity(params: {
  userId: string;
  username?: string;
  displayName?: string;
  avatarUrl?: string;
}): Promise<ProfileIdentity> {
  const cleanUsername = params.username ? normalizeUsername(params.username) : undefined;

  if (cleanUsername) {
    const fmt = validateUsernameFormat(cleanUsername);
    if (!fmt.valid) {
      throw new Error(fmt.error || 'Invalid username format.');
    }
  }

  const cleanDisplayName = params.displayName?.trim() || undefined;
  const cleanAvatarUrl = params.avatarUrl?.trim() || undefined;

  let savedProfile: ProfileIdentity | null = null;

  const { data: rpcRows, error: rpcError } = await (supabase as any).rpc(
    'update_my_profile_identity',
    {
      p_username: cleanUsername ?? null,
      p_display_name: cleanDisplayName ?? null,
      p_avatar_url: cleanAvatarUrl ?? null,
    }
  );

  if (rpcError) {
    throw new Error(rpcError.message || 'Could not save username and avatar.');
  }

  if (Array.isArray(rpcRows) && rpcRows.length > 0) {
    savedProfile = rpcRows[0] as ProfileIdentity;
  }

  // Keep Supabase Auth user_metadata in sync so header, mobile menu, and offline views stay instant
  const metadataPatch: Record<string, any> = {};
  if (cleanUsername) metadataPatch.username = cleanUsername;
  if (cleanDisplayName) metadataPatch.full_name = cleanDisplayName;
  if (cleanAvatarUrl) metadataPatch.avatar_url = cleanAvatarUrl;

  if (Object.keys(metadataPatch).length > 0) {
    const { error: metaErr } = await supabase.auth.updateUser({
      data: metadataPatch,
    });
    if (metaErr) {
      console.warn('Metadata sync warning:', metaErr);
    }
  }

  return (
    savedProfile || {
      id: params.userId,
      username: cleanUsername || null,
      display_name: cleanDisplayName || cleanUsername || null,
      avatar_url: cleanAvatarUrl || null,
    }
  );
}

/**
 * Resolves the best display label for a user (prefers @username or display_name over raw email).
 */
export function resolvePlayerDisplayName(
  user?: { id?: string; email?: string; user_metadata?: Record<string, any> } | null,
  profile?: { username?: string | null; display_name?: string | null; email?: string | null } | null
): string {
  const uname = profile?.username || user?.user_metadata?.username;
  if (uname) return `@${uname}`;
  const dname =
    profile?.display_name || user?.user_metadata?.full_name || user?.user_metadata?.name;
  if (dname) return dname;
  const mail = profile?.email || user?.email;
  if (mail) return mail.split('@')[0];
  return 'Player';
}

/**
 * Resolves the user's avatar URL, falling back to a deterministic funny default avatar.
 */
export function resolvePlayerAvatarUrl(
  user?: { id?: string; email?: string; user_metadata?: Record<string, any> } | null,
  profile?: { avatar_url?: string | null; id?: string } | null
): string {
  const url = profile?.avatar_url || user?.user_metadata?.avatar_url;
  if (url && typeof url === 'string' && url.trim().length > 0) {
    return url;
  }
  return getDeterministicFunnyAvatar(profile?.id || user?.id || user?.email).url;
}
