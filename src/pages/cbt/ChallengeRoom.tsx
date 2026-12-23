import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FaIcon } from '@/components/ui/fa-icon';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/providers/AuthProvider';
import { toast } from '@/hooks/use-toast';
import {
  ChallengeRoom as ChallengeRoomType,
  RoomParticipant,
  formatNaira,
} from '@/types/challengeRoom';
import { PrizeRoomService } from '@/services/prizeRoomService';
import { RoomLobby } from '@/components/challenge/RoomLobby';
import { RoomBattleArena } from '@/components/challenge/RoomBattleArena';
import { RoomLeaderboardResults } from '@/components/challenge/RoomLeaderboardResults';
import { CreateRoomModal } from '@/components/challenge/CreateRoomModal';
import { OpenInAppBanner } from '@/components/challenge/OpenInAppBanner';
import {
  resolvePlayerAvatarUrl,
  resolvePlayerDisplayName,
} from '@/services/profileIdentityService';

const ChallengeRoomPage: React.FC = () => {
  const { roomCode } = useParams<{ roomCode: string }>();
  const navigate = useNavigate();
  const { user, isLoading: authLoading } = useAuth();

  const [room, setRoom] = useState<ChallengeRoomType | null>(null);
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [localFinished, setLocalFinished] = useState(false);
  const [userAnswers, setUserAnswers] = useState<(number | null)[]>([]);
  const [showRematchModal, setShowRematchModal] = useState(false);

  const normalizedCode = (roomCode || '').trim().toUpperCase();

  const fetchParticipants = useCallback(async (roomId: string) => {
    const { data, error: pErr } = await (supabase as any)
      .from('challenge_room_participants')
      .select('*')
      .eq('room_id', roomId)
      .order('score', { ascending: false })
      .order('joined_at', { ascending: true });

    if (!pErr && data) {
      setParticipants(data as RoomParticipant[]);
    }
    return (data || []) as RoomParticipant[];
  }, []);

  // Load room & auto-join authenticated player
  useEffect(() => {
    if (authLoading) return;

    const loadRoom = async () => {
      if (!normalizedCode) {
        setError('Invalid room code.');
        setIsLoading(false);
        return;
      }

      if (!user) {
        setIsLoading(false);
        return;
      }

      try {
        const { data: roomData, error: roomErr } = await (supabase as any)
          .from('challenge_rooms')
          .select('*')
          .eq('room_code', normalizedCode)
          .maybeSingle();

        if (roomErr) {
          if (roomErr.code === '42P01' || roomErr.message?.includes('challenge_rooms')) {
            setError('Open Rooms database tables are not set up yet. Please run the Supabase SQL script.');
          } else {
            throw roomErr;
          }
          setIsLoading(false);
          return;
        }

        if (!roomData) {
          setError(`Room "${normalizedCode}" was not found or has closed.`);
          setIsLoading(false);
          return;
        }

        if (roomData.status === 'cancelled') {
          setError('This game room was closed by the host.');
          setIsLoading(false);
          return;
        }

        const typedRoom = roomData as ChallengeRoomType;
        setRoom(typedRoom);

        const existingParticipants = await fetchParticipants(typedRoom.id);
        const alreadyIn = existingParticipants.find((p) => p.user_id === user.id);

        if (alreadyIn) {
          if (alreadyIn.finished) {
            setLocalFinished(true);
          }
        } else if (typedRoom.status === 'waiting' || typedRoom.status === 'in_progress') {
          if (existingParticipants.length >= typedRoom.max_players) {
            setError('This game room is currently full.');
            setIsLoading(false);
            return;
          }

          const { data: profile } = await (supabase as any)
            .from('profiles')
            .select('username, display_name, avatar_url, email')
            .eq('id', user.id)
            .maybeSingle();

          const displayName = resolvePlayerDisplayName(user, profile);
          const avatarUrl = resolvePlayerAvatarUrl(user, profile);

          const { error: joinErr } = await (supabase as any)
            .from('challenge_room_participants')
            .upsert(
              {
                room_id: typedRoom.id,
                user_id: user.id,
                display_name: displayName,
                avatar_url: avatarUrl,
              },
              { onConflict: 'room_id,user_id' }
            );

          if (joinErr) throw joinErr;
          await fetchParticipants(typedRoom.id);
        }
      } catch (err: any) {
        console.error('Error loading challenge room:', err);
        setError(err?.message || 'Could not load game room.');
      } finally {
        setIsLoading(false);
      }
    };

    loadRoom();
  }, [normalizedCode, user, authLoading, fetchParticipants]);

  // Subscribe to realtime updates for room status & participants
  useEffect(() => {
    if (!room?.id || !user) return;

    const channel = supabase
      .channel(`challenge-room-${room.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'challenge_rooms',
          filter: `id=eq.${room.id}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setError('This room was closed by the host.');
            return;
          }
          const updated = payload.new as ChallengeRoomType;
          if (updated.status === 'cancelled') {
            setError('This room was closed by the host.');
            return;
          }
          setRoom(updated);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'challenge_room_participants',
          filter: `room_id=eq.${room.id}`,
        },
        () => {
          fetchParticipants(room.id);
        }
      )
      .subscribe();

    // Gentle safety poll every 6s so flaky mobile networks never miss a start/finish event
    const poll = setInterval(async () => {
      const { data: latestRoom } = await (supabase as any)
        .from('challenge_rooms')
        .select('*')
        .eq('id', room.id)
        .maybeSingle();
      if (latestRoom) {
        if (latestRoom.status === 'cancelled') {
          setError('This room was closed by the host.');
          return;
        }
        setRoom(latestRoom as ChallengeRoomType);
      }
      fetchParticipants(room.id);
    }, 6000);

    return () => {
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [room?.id, user, fetchParticipants]);

  const handleStartGame = async () => {
    if (!room || !user || room.host_id !== user.id) return;
    setIsStarting(true);
    try {
      const { data, error: startErr } = await (supabase as any)
        .from('challenge_rooms')
        .update({
          status: 'in_progress',
          started_at: new Date().toISOString(),
        })
        .eq('id', room.id)
        .select()
        .single();

      if (startErr) throw startErr;
      setRoom(data as ChallengeRoomType);
    } catch (err: any) {
      toast({
        title: 'Failed to start match',
        description: err?.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsStarting(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (room && user) {
      await (supabase as any)
        .from('challenge_room_participants')
        .delete()
        .eq('room_id', room.id)
        .eq('user_id', user.id);
    }
    navigate('/cbt/streak-challenge');
  };

  const handleCancelRoom = async () => {
    if (!room || !user || room.host_id !== user.id) return;
    try {
      const res = await PrizeRoomService.cancelRoom(room.id);
      if (res?.refunded_ngn > 0) {
        toast({
          title: 'Room Closed & Prize Refunded!',
          description: `${formatNaira(res.refunded_ngn)} has been returned to your Student Cash Wallet.`,
        });
      } else {
        toast({ title: 'Room closed' });
      }
      navigate('/cbt/streak-challenge?tab=prize-house');
    } catch (err: any) {
      // Fallback if cancel_challenge_room RPC hasn't been applied yet
      if (String(err?.message || '').includes('cancel_challenge_room')) {
        await (supabase as any)
          .from('challenge_rooms')
          .update({ status: 'cancelled' })
          .eq('id', room.id);
        toast({ title: 'Room closed' });
        navigate('/cbt/streak-challenge');
      } else {
        toast({
          title: 'Could not cancel room',
          description: err?.message || 'Please try again.',
          variant: 'destructive',
        });
      }
    }
  };

  const handleForceComplete = async () => {
    if (!room) return;
    await (supabase as any).rpc('finalize_challenge_room', {
      p_room_id: room.id,
      p_force_complete: true,
    });
    const { data: latestRoom } = await (supabase as any)
      .from('challenge_rooms')
      .select('*')
      .eq('id', room.id)
      .maybeSingle();
    if (latestRoom) setRoom(latestRoom as ChallengeRoomType);
    await fetchParticipants(room.id);
  };

  const handleArenaFinished = (summary: {
    score: number;
    correctCount: number;
    totalAnswered: number;
    timeTakenMs: number;
    userAnswers: (number | null)[];
  }) => {
    setUserAnswers(summary.userAnswers);
    setLocalFinished(true);
    if (room?.id) fetchParticipants(room.id);
  };

  if (authLoading || isLoading) {
    return (
      <div className="min-h-screen bg-background">
        {normalizedCode && (
          <OpenInAppBanner
            appPath={`/cbt/room/${normalizedCode}`}
            label={`Open Room ${normalizedCode} in the Veno App`}
          />
        )}
        <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3">
          <FaIcon icon="fa-spinner" className="text-3xl fa-spin text-veno-primary" />
          <p className="text-sm text-muted-foreground">Entering room {normalizedCode}...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    const returnPath = `/cbt/room/${normalizedCode}`;
    return (
      <div className="min-h-screen bg-background">
        <OpenInAppBanner
          appPath={returnPath}
          label={`Open Room ${normalizedCode} in the Veno App`}
        />
        <div className="min-h-[75vh] flex items-center justify-center p-4">
          <Card className="max-w-md w-full">
            <CardContent className="pt-6 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-veno-primary/15 flex items-center justify-center">
                <FaIcon icon="fa-gamepad" className="text-3xl text-veno-primary" />
              </div>
              <h2 className="text-xl font-bold">Join Multiplayer Game Room</h2>
              <p className="text-sm text-muted-foreground">
                Sign in to enter room{' '}
                <span className="font-mono font-bold text-foreground">{normalizedCode}</span> and
                compete live on the leaderboard!
              </p>
              <Button
                className="w-full bg-veno-primary hover:bg-veno-primary/90 text-white"
                onClick={() => navigate(`/auth?returnTo=${encodeURIComponent(returnPath)}`)}
              >
                Sign In to Join Room
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center space-y-4">
            <FaIcon icon="fa-circle-exclamation" className="text-5xl text-destructive" />
            <h2 className="text-xl font-bold">Room Unavailable</h2>
            <p className="text-sm text-muted-foreground">
              {error || 'This game room could not be found.'}
            </p>
            <Button
              onClick={() => navigate('/cbt/streak-challenge')}
              className="bg-veno-primary hover:bg-veno-primary/90 text-white"
            >
              <FaIcon icon="fa-arrow-left" className="mr-2 text-xs" />
              Back to Open Rooms
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isHost = room.host_id === user.id;
  const myParticipant = participants.find((p) => p.user_id === user.id);
  const showResults = room.status === 'completed' || localFinished || Boolean(myParticipant?.finished);

  return (
    <div className="min-h-screen bg-background">
      {/* Offer Android mobile browser visitors instant handoff back into the Veno app */}
      {(room.status === 'waiting' || showResults) && (
        <OpenInAppBanner
          appPath={`/cbt/room/${normalizedCode}`}
          label={`Open Room ${normalizedCode} in the Veno App`}
        />
      )}

      {/* Top back navigation bar when not actively answering */}
      {(room.status === 'waiting' || showResults) && (
        <div className="max-w-3xl mx-auto px-4 pt-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/cbt/streak-challenge')}
          >
            <FaIcon icon="fa-arrow-left" className="mr-1.5 text-xs" />
            All Open Rooms
          </Button>
        </div>
      )}

      {room.status === 'waiting' && (
        <RoomLobby
          room={room}
          participants={participants}
          currentUserId={user.id}
          isHost={isHost}
          isStarting={isStarting}
          onStartGame={handleStartGame}
          onLeaveRoom={handleLeaveRoom}
          onCancelRoom={handleCancelRoom}
        />
      )}

      {room.status === 'in_progress' && !showResults && (
        <RoomBattleArena
          room={room}
          participants={participants}
          currentUserId={user.id}
          onFinished={handleArenaFinished}
        />
      )}

      {showResults && (
        <RoomLeaderboardResults
          room={room}
          participants={participants}
          currentUserId={user.id}
          isHost={isHost}
          userAnswers={userAnswers}
          onForceComplete={handleForceComplete}
          onCreateNewRoom={() => setShowRematchModal(true)}
          onBackToHub={() => navigate('/cbt/streak-challenge')}
        />
      )}

      <CreateRoomModal
        isOpen={showRematchModal}
        onClose={() => setShowRematchModal(false)}
        defaultSubject={room.subject}
      />
    </div>
  );
};

export default ChallengeRoomPage;
