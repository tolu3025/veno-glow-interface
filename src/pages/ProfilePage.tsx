import React, { useState, useRef, ChangeEvent, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { FaIcon } from '@/components/ui/fa-icon';
import { VenoLogo } from '@/components/ui/logo';
import { useAuth } from '@/providers/AuthProvider';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import AppNavigation from '@/components/cbt/AppNavigation';
import ProfileEditor from '@/components/profile/ProfileEditor';
import { OfflineDataRewardCard } from '@/components/cbt/OfflineDataRewardCard';
import { supabase } from '@/integrations/supabase/client';
import { ensureUserProfile, normalizeActivities, UserActivityItem } from '@/utils/activityHelpers';
import {
  ProfileIdentity,
  fetchProfileIdentity,
  resolvePlayerAvatarUrl,
  saveProfileIdentity,
  uploadCustomAvatar,
} from '@/services/profileIdentityService';
import { FUNNY_DEFAULT_AVATARS } from '@/data/funnyAvatars';

interface UserProfile {
  points: number;
  activities: UserActivityItem[];
  email?: string;
  id?: string;
  user_id?: string;
  created_at?: string;
  updated_at?: string;
}

interface Activity {
  type: string;
  description: string;
  timestamp: string;
  points?: number;
  score?: number;
}

const ProfilePage = () => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [savingAvatarId, setSavingAvatarId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [identity, setIdentity] = useState<ProfileIdentity | null>(null);
  const [testStats, setTestStats] = useState({
    completedTests: 0,
    averageScore: 0,
    achievements: 0,
  });
  const [recentActivity, setRecentActivity] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user) {
      fetchUserProfile();
      fetchTestStats();
      fetchProfileIdentity(user.id).then((idData) => {
        if (idData) setIdentity(idData);
      });

      const channel = supabase
        .channel('profile-changes')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'user_profiles',
            filter: `id=eq.${user.id}`,
          },
          () => {
            fetchUserProfile();
          }
        )
        .subscribe();

      const testAttemptsChannel = supabase
        .channel('test-attempts-changes')
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'test_attempts',
            filter: `user_id=eq.${user.id}`,
          },
          () => {
            fetchTestStats();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
        supabase.removeChannel(testAttemptsChannel);
      };
    } else {
      setLoading(false);
    }
  }, [user]);

  const fetchUserProfile = async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }

    try {
      const data = await ensureUserProfile(user.id, user.email);
      if (!data) return;

      const activities = normalizeActivities(data.activities);
      setUserProfile({
        points: data.points || 0,
        activities,
        email: data.email || undefined,
        id: data.id,
        user_id: data.user_id || undefined,
      });

      const sorted = [...activities].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
      setRecentActivity(sorted.slice(0, 3) as Activity[]);

      const uniqueActivityTypes = new Set<string>();
      activities.forEach((activity) => {
        if (activity.type) uniqueActivityTypes.add(activity.type);
      });
      setTestStats((prev) => ({
        ...prev,
        achievements: Math.min(7, uniqueActivityTypes.size),
      }));
    } catch (error) {
      console.error('Error fetching profile data:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchTestStats = async () => {
    if (!user?.id) return;

    try {
      const { data: attempts, error: attemptsError } = await supabase
        .from('test_attempts')
        .select('*')
        .eq('user_id', user.id);

      if (attemptsError) throw attemptsError;

      const validAttempts = (attempts || []).filter((a) => (a.total_questions || 0) > 0);
      const completedTests = validAttempts.length;

      let totalScore = 0;
      validAttempts.forEach((attempt) => {
        totalScore += (attempt.score / attempt.total_questions) * 100;
      });

      const averageScore = completedTests > 0 ? Math.round(totalScore / completedTests) : 0;

      setTestStats((prev) => ({
        ...prev,
        completedTests,
        averageScore,
      }));
    } catch (error) {
      console.error('Error fetching test stats:', error);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setIsUploading(true);
    try {
      const uploadedUrl = await uploadCustomAvatar(user.id, file);
      const saved = await saveProfileIdentity({
        userId: user.id,
        avatarUrl: uploadedUrl,
      });
      setIdentity((prev) => ({
        id: user.id,
        username: saved.username ?? prev?.username ?? null,
        display_name: saved.display_name ?? prev?.display_name ?? null,
        avatar_url: saved.avatar_url ?? uploadedUrl,
      }));
      toast.success('Profile photo updated!');
    } catch (error: any) {
      console.error('Error updating profile picture:', error);
      toast.error(error?.message || 'Failed to update profile picture');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleQuickSelectFunnyAvatar = async (avatarId: string, url: string, name: string) => {
    if (!user) return;
    setSavingAvatarId(avatarId);
    try {
      const saved = await saveProfileIdentity({
        userId: user.id,
        avatarUrl: url,
      });
      setIdentity((prev) => ({
        id: user.id,
        username: saved.username ?? prev?.username ?? null,
        display_name: saved.display_name ?? prev?.display_name ?? null,
        avatar_url: saved.avatar_url ?? url,
      }));
      toast.success(`Avatar changed to ${name}!`);
    } catch (error: any) {
      toast.error(error?.message || 'Could not update avatar');
    } finally {
      setSavingAvatarId(null);
    }
  };

  const formatDate = (dateString: string) => {
    try {
      const date = new Date(dateString);
      return date.toLocaleDateString() + ' ' + date.toLocaleTimeString();
    } catch {
      return 'Invalid date';
    }
  };

  const currentUsername = identity?.username || user?.user_metadata?.username || null;
  const currentDisplayName =
    identity?.display_name ||
    user?.user_metadata?.full_name ||
    (currentUsername ? `@${currentUsername}` : user?.email?.split('@')[0] || 'User');
  const currentAvatarUrl = resolvePlayerAvatarUrl(user, identity);

  return (
    <div className="pb-20 md:pb-6 md:pl-64">
      <AppNavigation />

      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)} className="mr-2">
            <FaIcon icon="fa-arrow-left" className="text-sm" />
          </Button>
          <div className="flex items-center">
            <VenoLogo className="h-6 w-6 mr-2" />
            <h1 className="text-2xl font-bold">Profile</h1>
          </div>
        </div>
      </div>

      {loading ? (
        <Card>
          <CardContent className="p-8 flex justify-center">
            <FaIcon icon="fa-spinner" className="text-3xl fa-spin text-veno-primary" />
          </CardContent>
        </Card>
      ) : user ? (
        <div className="space-y-6">
          {/* Prompt to claim a unique @username if user doesn't have one yet */}
          {!currentUsername && (
            <Card className="border-2 border-veno-primary/50 bg-veno-primary/5">
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-veno-primary text-white flex items-center justify-center shrink-0">
                    <FaIcon icon="fa-at" />
                  </div>
                  <div>
                    <p className="font-bold text-sm">Create Your Unique @Username</p>
                    <p className="text-xs text-muted-foreground">
                      Stand out in live Challenge Rooms and leaderboards instead of showing your email.
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => setIsEditModalOpen(true)}
                  className="bg-veno-primary hover:bg-veno-primary/90 text-white font-semibold shrink-0"
                >
                  <FaIcon icon="fa-user-pen" className="mr-1.5 text-xs" />
                  Claim Username
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Profile Hero Card */}
          <Card>
            <CardContent className="p-6">
              <div className="flex flex-col md:flex-row gap-6 items-center">
                <div className="relative">
                  <Avatar className="w-24 h-24 border-2 border-veno-primary/40">
                    <AvatarImage src={currentAvatarUrl} alt={currentDisplayName} className="object-cover" />
                    <AvatarFallback className="text-3xl bg-veno-primary/15 text-veno-primary font-bold">
                      {currentDisplayName.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>

                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    title="Upload custom avatar photo"
                    className="absolute bottom-0 right-0 h-8 w-8 rounded-full bg-background border-veno-primary/50"
                  >
                    <FaIcon
                      icon={isUploading ? 'fa-spinner' : 'fa-camera'}
                      className={`text-xs text-veno-primary ${isUploading ? 'fa-spin' : ''}`}
                    />
                  </Button>

                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                  />
                </div>

                <div className="flex-1 text-center md:text-left min-w-0">
                  <h2 className="text-2xl font-bold mb-0.5 truncate">{currentDisplayName}</h2>
                  {currentUsername && (
                    <p className="text-sm font-mono font-semibold text-veno-primary mb-1">
                      @{currentUsername}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground mb-2.5 truncate">{user.email}</p>
                  <div className="flex flex-wrap gap-2 justify-center md:justify-start">
                    <Badge variant="secondary" className="gap-1">
                      <FaIcon icon="fa-graduation-cap" className="text-[11px]" />
                      Quiz Master
                    </Badge>
                    <Badge
                      variant="outline"
                      className="bg-veno-primary/10 text-veno-primary border-veno-primary/25 gap-1"
                    >
                      <FaIcon icon="fa-star" className="text-[11px]" />
                      {userProfile?.points || 0} Points
                    </Badge>
                  </div>
                </div>

                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => setIsEditModalOpen(true)}
                    className="bg-veno-primary hover:bg-veno-primary/90 text-white"
                  >
                    <FaIcon icon="fa-user-pen" className="mr-1.5 text-xs" />
                    Edit Username &amp; Avatar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive border-destructive/30 hover:bg-destructive/10"
                    onClick={signOut}
                  >
                    <FaIcon icon="fa-right-from-bracket" className="mr-1.5 text-xs" />
                    Sign Out
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Quick Funny Default Avatar Shelf */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <FaIcon icon="fa-face-grin-squint" className="text-veno-primary" />
                    <span>Funny Default Avatars</span>
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Tap any character to equip instantly, or upload your own photo with the camera button.
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                >
                  <FaIcon icon="fa-cloud-arrow-up" className="mr-1.5 text-xs" />
                  Upload Photo
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                {FUNNY_DEFAULT_AVATARS.map((avatar) => {
                  const isActive = currentAvatarUrl === avatar.url;
                  const isSavingThis = savingAvatarId === avatar.id;
                  return (
                    <button
                      key={avatar.id}
                      type="button"
                      disabled={Boolean(savingAvatarId)}
                      onClick={() => handleQuickSelectFunnyAvatar(avatar.id, avatar.url, avatar.name)}
                      className={`relative flex flex-col items-center p-2.5 rounded-xl border-2 transition-all text-center ${
                        isActive
                          ? 'border-veno-primary bg-veno-primary/10'
                          : 'border-border bg-card hover:border-veno-primary/50 hover:bg-muted/40'
                      }`}
                    >
                      {isActive && (
                        <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-veno-primary text-white flex items-center justify-center text-[9px]">
                          <FaIcon icon="fa-check" />
                        </span>
                      )}
                      {isSavingThis ? (
                        <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
                          <FaIcon icon="fa-spinner" className="fa-spin text-veno-primary" />
                        </div>
                      ) : (
                        <img
                          src={avatar.url}
                          alt={avatar.name}
                          className="w-12 h-12 rounded-full object-cover"
                        />
                      )}
                      <span className="text-[11px] font-semibold mt-1.5 leading-tight line-clamp-1">
                        {avatar.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <ProfileEditor
            open={isEditModalOpen}
            onClose={() => setIsEditModalOpen(false)}
            onSaved={(saved) => {
              setIdentity((prev) => ({
                id: user.id,
                username: saved.username ?? prev?.username ?? null,
                display_name: saved.display_name ?? prev?.display_name ?? null,
                avatar_url: saved.avatar_url ?? prev?.avatar_url ?? null,
              }));
            }}
          />

          <OfflineDataRewardCard
            page="offline-courses"
            activityType="reading"
            trackSession={false}
          />

          <div className="grid md:grid-cols-3 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <FaIcon icon="fa-book-open" className="text-veno-primary" />
                  <span>Completed Tests</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{testStats.completedTests}</p>
                <p className="text-sm text-muted-foreground">Tests completed</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <FaIcon icon="fa-trophy" className="text-veno-primary" />
                  <span>Average Score</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{testStats.averageScore}%</p>
                <div className="w-full mt-2 bg-secondary rounded-full h-2.5">
                  <div
                    className="bg-veno-primary h-2.5 rounded-full"
                    style={{ width: `${testStats.averageScore}%` }}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <FaIcon icon="fa-award" className="text-veno-primary" />
                  <span>Achievements</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{testStats.achievements}/12</p>
                <Progress value={(testStats.achievements / 12) * 100} className="h-2.5 mt-2" />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>Your latest quiz results and achievements</CardDescription>
            </CardHeader>
            <CardContent>
              {recentActivity.length > 0 ? (
                <div className="space-y-4">
                  {recentActivity.map((activity, i) => (
                    <div key={i} className="flex items-center gap-4 p-3 rounded-lg border">
                      <div
                        className={`rounded-full w-9 h-9 flex items-center justify-center shrink-0 ${
                          activity.type === 'test_completed'
                            ? 'bg-emerald-500/20 text-emerald-600'
                            : 'bg-amber-500/20 text-amber-600'
                        }`}
                      >
                        <FaIcon
                          icon={activity.type === 'test_completed' ? 'fa-trophy' : 'fa-book-open'}
                          className="text-sm"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium break-words">{activity.description}</p>
                        <p className="text-sm text-muted-foreground">
                          {formatDate(activity.timestamp)}
                        </p>
                      </div>
                      {activity.points && (
                        <Badge className="text-sm shrink-0" variant="outline">
                          +{activity.points} points
                        </Badge>
                      )}
                      {activity.score !== undefined && (
                        <Badge className="text-sm shrink-0" variant="outline">
                          {activity.score}%
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center p-6 text-muted-foreground">
                  <p>No activity recorded yet</p>
                  <p className="text-sm mt-2">Complete tests to see your activity here</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardContent className="p-8 text-center">
            <h2 className="text-xl font-medium mb-4">Please Sign In</h2>
            <p className="text-muted-foreground mb-6">
              You need to be signed in to view your profile.
            </p>
            <Button
              className="bg-veno-primary hover:bg-veno-primary/90 text-white"
              onClick={() => navigate('/auth')}
            >
              Sign In
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default ProfilePage;
