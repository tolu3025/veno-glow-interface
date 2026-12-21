import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { FaIcon } from '@/components/ui/fa-icon';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/providers/AuthProvider';
import { toast } from '@/hooks/use-toast';
import { ChallengeRoom, formatDurationLabel, formatNaira } from '@/types/challengeRoom';

interface OpenRoomsListProps {
  onCreateRoomClick: () => void;
}

interface RoomWithCount extends ChallengeRoom {
  participantCount: number;
  userJoined: boolean;
}

export const OpenRoomsList: React.FC<OpenRoomsListProps> = ({ onCreateRoomClick }) => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [rooms, setRooms] = useState<RoomWithCount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [setupNeeded, setSetupNeeded] = useState(false);

  const fetchOpenRooms = useCallback(
    async (silent = false) => {
      if (!silent) setIsRefreshing(true);
      try {
        const nowIso = new Date().toISOString();
        const { data: roomRows, error } = await (supabase as any)
          .from('challenge_rooms')
          .select('*')
          .eq('is_public', true)
          .in('status', ['waiting', 'in_progress'])
          .gt('expires_at', nowIso)
          .order('created_at', { ascending: false })
          .limit(30);

        if (error) {
          if (
            error.code === '42P01' ||
            error.message?.includes('challenge_rooms') ||
            error.message?.includes('schema cache')
          ) {
            setSetupNeeded(true);
            setRooms([]);
            return;
          }
          throw error;
        }

        setSetupNeeded(false);
        const list = ((roomRows || []) as ChallengeRoom[]).filter(
          (r) => !r.has_prize_pool || r.prize_status === 'funded'
        );
        if (list.length === 0) {
          setRooms([]);
          return;
        }

        const roomIds = list.map((r) => r.id);
        const { data: participantRows } = await (supabase as any)
          .from('challenge_room_participants')
          .select('room_id, user_id')
          .in('room_id', roomIds);

        const countMap = new Map<string, number>();
        const joinedSet = new Set<string>();
        (participantRows || []).forEach((p: { room_id: string; user_id: string }) => {
          countMap.set(p.room_id, (countMap.get(p.room_id) || 0) + 1);
          if (user && p.user_id === user.id) {
            joinedSet.add(p.room_id);
          }
        });

        setRooms(
          list.map((room) => ({
            ...room,
            participantCount: countMap.get(room.id) || 0,
            userJoined: joinedSet.has(room.id),
          }))
        );
      } catch (err) {
        console.error('Failed to load open rooms:', err);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [user]
  );

  useEffect(() => {
    fetchOpenRooms();

    const channel = supabase
      .channel('open-challenge-rooms-lobby')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'challenge_rooms' },
        () => fetchOpenRooms(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'challenge_room_participants' },
        () => fetchOpenRooms(true)
      )
      .subscribe();

    const pollInterval = setInterval(() => fetchOpenRooms(true), 15000);

    return () => {
      clearInterval(pollInterval);
      supabase.removeChannel(channel);
    };
  }, [fetchOpenRooms]);

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length < 4) {
      toast({
        title: 'Enter a valid room code',
        description: 'Room codes are 6 characters (e.g., VN4K8P).',
        variant: 'destructive',
      });
      return;
    }
    navigate(`/cbt/room/${cleaned}`);
  };

  return (
    <Card className="veno-card border-veno-primary/30">
      <CardHeader className="pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-xl">
              <FaIcon icon="fa-gamepad" className="text-veno-primary" />
              <span>Open Game Rooms</span>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Live
              </span>
            </CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Jump into any open multiplayer quiz room or host your own game lobby for friends &amp; testers.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="icon"
              onClick={() => fetchOpenRooms(false)}
              disabled={isRefreshing}
              title="Refresh open rooms"
            >
              <FaIcon
                icon="fa-arrows-rotate"
                className={`text-sm ${isRefreshing ? 'fa-spin' : ''}`}
              />
            </Button>
            <Button
              onClick={onCreateRoomClick}
              className="bg-veno-primary hover:bg-veno-primary/90 text-white"
            >
              <FaIcon icon="fa-plus" className="mr-1.5 text-xs" />
              Create Room
            </Button>
          </div>
        </div>

        {/* Join by 6-char room code */}
        <form onSubmit={handleJoinByCode} className="flex gap-2 mt-4">
          <div className="relative flex-1">
            <FaIcon
              icon="fa-key"
              className="text-xs absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Have a room code? e.g. VN4K8P"
              className="pl-9 uppercase tracking-wider font-mono"
              maxLength={8}
            />
          </div>
          <Button type="submit" variant="secondary" disabled={!joinCode.trim()}>
            <FaIcon icon="fa-right-to-bracket" className="mr-1.5 text-xs" />
            Join
          </Button>
        </form>
      </CardHeader>

      <CardContent>
        {setupNeeded ? (
          <div className="text-center py-8 px-4 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5">
            <FaIcon icon="fa-wand-magic-sparkles" className="text-3xl mb-2 text-amber-500" />
            <h3 className="font-semibold mb-1">Open Rooms Database Setup Needed</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Run the updated Supabase SQL setup script to activate multiplayer Open Rooms.
            </p>
          </div>
        ) : isLoading ? (
          <div className="grid sm:grid-cols-2 gap-3">
            {[1, 2].map((n) => (
              <div key={n} className="h-32 rounded-xl bg-muted/50 animate-pulse" />
            ))}
          </div>
        ) : rooms.length === 0 ? (
          <div className="text-center py-10 px-4 rounded-xl border border-dashed border-border bg-muted/20">
            <FaIcon icon="fa-gamepad" className="text-4xl mb-3 text-veno-primary/70" />
            <h3 className="font-semibold text-base mb-1">No live open rooms right now</h3>
            <p className="text-sm text-muted-foreground mb-4 max-w-sm mx-auto">
              Be the host! Create an open room and anyone online can jump in and compete together.
            </p>
            <Button
              onClick={onCreateRoomClick}
              className="bg-veno-primary hover:bg-veno-primary/90 text-white"
            >
              <FaIcon icon="fa-plus" className="mr-1.5 text-xs" />
              Host the First Open Room
            </Button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {rooms.map((room, idx) => {
              const isFull = room.participantCount >= room.max_players && !room.userJoined;
              const isLive = room.status === 'in_progress';
              const qCount = Array.isArray(room.questions) ? room.questions.length : 0;

              return (
                <motion.div
                  key={room.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04 }}
                  className="p-4 rounded-xl border bg-card hover:border-veno-primary/60 transition-all flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {room.has_prize_pool &&
                          room.prize_status === 'funded' &&
                          Number(room.prize_pool_ngn) > 0 && (
                            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-600 text-white text-[11px] font-bold mb-1">
                              <FaIcon icon="fa-money-bill-wave" className="text-[10px]" />
                              {formatNaira(Number(room.prize_pool_ngn))} CASH PRIZE
                            </div>
                          )}
                        <h3 className="font-bold text-base leading-snug break-words">
                          {room.title}
                        </h3>
                        <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                          <FaIcon icon="fa-crown" className="text-amber-500 text-[11px] shrink-0" />
                          <span className="truncate">Host: {room.host_name}</span>
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className={
                          isLive
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 shrink-0'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 shrink-0'
                        }
                      >
                        {isLive ? 'In Progress' : 'Open Lobby'}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-veno-primary/10 text-veno-primary font-medium">
                        <FaIcon icon="fa-book-open" className="text-[10px]" />
                        {room.subject}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-muted text-muted-foreground capitalize">
                        {room.difficulty}
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-muted text-muted-foreground">
                        <FaIcon icon="fa-clock" className="text-[10px]" />
                        {formatDurationLabel(room.duration_seconds)} • {qCount} Qs
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-border/60 gap-2">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <FaIcon icon="fa-users" className="text-veno-primary" />
                      <span className="font-semibold text-foreground">
                        {room.participantCount} / {room.max_players}
                      </span>
                      <span>players</span>
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-muted">
                        {room.room_code}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      disabled={isFull}
                      onClick={() => navigate(`/cbt/room/${room.room_code}`)}
                      className="bg-veno-primary hover:bg-veno-primary/90 text-white shrink-0"
                    >
                      {room.userJoined
                        ? 'Re-enter'
                        : isFull
                          ? 'Full'
                          : isLive
                            ? 'Join Live'
                            : 'Join Room'}
                    </Button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
