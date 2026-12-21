import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Clock,
  Users,
  Globe,
  Lock,
  Sparkles,
  Loader2,
  Zap,
  Gamepad2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/providers/AuthProvider';
import { toast } from '@/hooks/use-toast';
import { generateRoomCode } from '@/types/challengeRoom';

interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultSubject?: string;
}

const POPULAR_SUBJECTS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'English Language',
  'Economics',
  'Government',
  'Computer Science',
  'Current Affairs',
];

const DURATION_OPTIONS = [
  { value: 60, label: '1 min', questions: 5 },
  { value: 120, label: '2 mins', questions: 10 },
  { value: 240, label: '4 mins ⚡', questions: 15, isHighStakes: true },
  { value: 300, label: '5 mins', questions: 20 },
];

const DIFFICULTY_OPTIONS: Array<{ value: 'easy' | 'medium' | 'hard' | 'expert'; label: string }> = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
  { value: 'expert', label: 'Expert' },
];

const MAX_PLAYER_OPTIONS = [5, 10, 20, 50];

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({
  isOpen,
  onClose,
  defaultSubject = '',
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [roomTitle, setRoomTitle] = useState('');
  const [subjectInput, setSubjectInput] = useState(defaultSubject);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard' | 'expert'>('medium');
  const [durationSeconds, setDurationSeconds] = useState<number>(120);
  const [maxPlayers, setMaxPlayers] = useState<number>(20);
  const [isPublic, setIsPublic] = useState<boolean>(true);
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    if (defaultSubject) {
      setSubjectInput(defaultSubject);
    }
  }, [defaultSubject]);

  const selectedDurationMeta =
    DURATION_OPTIONS.find((d) => d.value === durationSeconds) || DURATION_OPTIONS[1];

  const handleCreateRoom = async () => {
    const cleanSubject = subjectInput.trim();
    if (!cleanSubject || !user) return;

    setIsCreating(true);
    try {
      // Fetch host display name
      const { data: profile } = await supabase
        .from('profiles')
        .select('display_name, email')
        .eq('id', user.id)
        .maybeSingle();

      const hostName =
        profile?.display_name ||
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        profile?.email?.split('@')[0] ||
        user.email?.split('@')[0] ||
        'Host';

      // Generate fresh, verified questions using upgraded AI generator
      const { data: questionsData, error: questionsError } = await supabase.functions.invoke(
        'generate-challenge-questions',
        {
          body: {
            subject: cleanSubject,
            durationSeconds,
            difficulty,
            questionCount: selectedDurationMeta.questions,
          },
        }
      );

      if (questionsError) throw questionsError;
      if (!questionsData?.questions || !Array.isArray(questionsData.questions) || questionsData.questions.length === 0) {
        throw new Error(questionsData?.error || 'Could not generate questions for this room');
      }

      const roomCode = generateRoomCode();
      const finalTitle = roomTitle.trim() || `${cleanSubject} Arena`;

      const { data: room, error: roomError } = await (supabase as any)
        .from('challenge_rooms')
        .insert({
          room_code: roomCode,
          title: finalTitle,
          host_id: user.id,
          host_name: hostName,
          subject: cleanSubject,
          difficulty: questionsData.difficulty || difficulty,
          duration_seconds: durationSeconds,
          max_players: maxPlayers,
          is_public: isPublic,
          status: 'waiting',
          questions: questionsData.questions,
          expires_at: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        })
        .select()
        .single();

      if (roomError) throw roomError;

      // Auto-join host into the room
      const { error: joinError } = await (supabase as any)
        .from('challenge_room_participants')
        .insert({
          room_id: room.id,
          user_id: user.id,
          display_name: hostName,
        });

      if (joinError) throw joinError;

      toast({
        title: isPublic ? 'Open Room Created!' : 'Private Room Created!',
        description: `Room code ${roomCode} is ready. Invite players or wait for them to join!`,
      });

      onClose();
      navigate(`/cbt/room/${roomCode}`);
    } catch (err: any) {
      console.error('Error creating game room:', err);
      const msg = err?.message || 'Failed to create room. Please try again.';
      toast({
        title: 'Could not create room',
        description: msg.includes('challenge_rooms')
          ? 'Open Rooms database tables are not set up yet. Please run the Supabase SQL script.'
          : msg,
        variant: 'destructive',
      });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isCreating && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Gamepad2 className="w-5 h-5 text-veno-primary" />
            Create Multiplayer Game Room
          </DialogTitle>
          <DialogDescription>
            Host an open multiplayer quiz arena where multiple players compete live on the same fresh questions.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Visibility Toggle */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Room Visibility</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                className={`p-3 rounded-lg border-2 text-left transition-all ${
                  isPublic
                    ? 'border-veno-primary bg-veno-primary/10'
                    : 'border-border hover:border-muted-foreground/50'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <Globe className="w-4 h-4 text-veno-primary shrink-0" />
                  Open Public Room
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Listed live in the lobby for anyone to join
                </p>
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                className={`p-3 rounded-lg border-2 text-left transition-all ${
                  !isPublic
                    ? 'border-veno-primary bg-veno-primary/10'
                    : 'border-border hover:border-muted-foreground/50'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <Lock className="w-4 h-4 text-orange-500 shrink-0" />
                  Private Code Room
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Only friends with your room code or link
                </p>
              </button>
            </div>
          </div>

          {/* Subject / Topic */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-veno-primary" />
              Subject / Topic
            </label>
            <Input
              value={subjectInput}
              onChange={(e) => setSubjectInput(e.target.value)}
              placeholder="e.g., Physics, Organic Chemistry, World Football, Algebra..."
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {POPULAR_SUBJECTS.map((subj) => (
                <button
                  key={subj}
                  type="button"
                  onClick={() => setSubjectInput(subj)}
                  className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                    subjectInput.toLowerCase() === subj.toLowerCase()
                      ? 'bg-veno-primary text-white border-veno-primary'
                      : 'bg-muted/50 hover:bg-muted text-muted-foreground border-border'
                  }`}
                >
                  {subj}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Room Name */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Room Name (optional)</label>
            <Input
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              placeholder={subjectInput.trim() ? `${subjectInput.trim()} Arena` : 'e.g., Friday Night Physics Cup'}
              maxLength={60}
            />
          </div>

          {/* Difficulty */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              Difficulty Level
            </label>
            <div className="grid grid-cols-4 gap-2">
              {DIFFICULTY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDifficulty(opt.value)}
                  className={`py-2 px-2 rounded-lg border-2 text-xs sm:text-sm font-medium transition-all ${
                    difficulty === opt.value
                      ? 'border-veno-primary bg-veno-primary/10 text-veno-primary'
                      : 'border-border hover:border-muted-foreground/50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Duration & Questions */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <Clock className="w-4 h-4 text-veno-primary" />
              Match Length
            </label>
            <div className="grid grid-cols-2 gap-2">
              {DURATION_OPTIONS.map((opt) => (
                <motion.button
                  key={opt.value}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setDurationSeconds(opt.value)}
                  className={`p-2.5 rounded-lg border-2 text-left transition-all ${
                    durationSeconds === opt.value
                      ? opt.isHighStakes
                        ? 'border-orange-500 bg-orange-500/10'
                        : 'border-veno-primary bg-veno-primary/10'
                      : 'border-border hover:border-muted-foreground/50'
                  }`}
                >
                  <div className="font-semibold text-sm">{opt.label}</div>
                  <div className="text-xs text-muted-foreground">{opt.questions} fresh AI questions</div>
                </motion.button>
              ))}
            </div>
          </div>

          {/* Max Players */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <Users className="w-4 h-4 text-veno-primary" />
              Max Players
            </label>
            <div className="grid grid-cols-4 gap-2">
              {MAX_PLAYER_OPTIONS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setMaxPlayers(count)}
                  className={`py-2 rounded-lg border-2 text-sm font-semibold transition-all ${
                    maxPlayers === count
                      ? 'border-veno-primary bg-veno-primary/10 text-veno-primary'
                      : 'border-border hover:border-muted-foreground/50'
                  }`}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>

          {/* Submit */}
          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isCreating}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleCreateRoom}
              disabled={!subjectInput.trim() || isCreating}
              className="flex-1 bg-veno-primary hover:bg-veno-primary/90"
            >
              {isCreating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Generating Fresh Questions...
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4 mr-2" />
                  Launch Room
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
