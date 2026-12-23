import React, { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { FaIcon } from '@/components/ui/fa-icon';
import { FUNNY_DEFAULT_AVATARS, pickRandomFunnyAvatar } from '@/data/funnyAvatars';
import { uploadCustomAvatar } from '@/services/profileIdentityService';
import { toast } from 'sonner';

interface AvatarPickerProps {
  /** Currently selected avatar URL (either /avatars/...svg or uploaded storage URL) */
  value: string;
  onChange: (nextUrl: string) => void;
  /** User ID required to upload to Supabase Storage; omit on unauthenticated signup */
  userId?: string;
  /** Compact mode for signup forms (hides upload tab if unauthenticated) */
  allowUpload?: boolean;
  compact?: boolean;
}

export const AvatarPicker: React.FC<AvatarPickerProps> = ({
  value,
  onChange,
  userId,
  allowUpload = true,
  compact = false,
}) => {
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canUpload = allowUpload && Boolean(userId);
  const selectedPreset = FUNNY_DEFAULT_AVATARS.find((a) => a.url === value);

  const handleRandomize = () => {
    const picked = pickRandomFunnyAvatar(value);
    onChange(picked.url);
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !userId) return;

    setIsUploading(true);
    try {
      const publicUrl = await uploadCustomAvatar(userId, file);
      onChange(publicUrl);
      toast.success('Photo uploaded! Remember to save your profile.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not upload avatar photo.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const renderFunnyGrid = () => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {selectedPreset
            ? `${selectedPreset.name} — ${selectedPreset.tagline}`
            : 'Pick a funny character avatar'}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRandomize}
          className="h-7 px-2.5 text-xs"
        >
          <FaIcon icon="fa-dice" className="mr-1.5 text-veno-primary" />
          Surprise Me
        </Button>
      </div>

      <div
        className={`grid gap-2 ${
          compact ? 'grid-cols-4 sm:grid-cols-6' : 'grid-cols-3 sm:grid-cols-4'
        }`}
      >
        {FUNNY_DEFAULT_AVATARS.map((avatar) => {
          const isSelected = value === avatar.url;
          return (
            <button
              key={avatar.id}
              type="button"
              onClick={() => onChange(avatar.url)}
              title={`${avatar.name} — ${avatar.tagline}`}
              className={`relative flex flex-col items-center p-2 rounded-xl border-2 transition-all text-center ${
                isSelected
                  ? 'border-veno-primary bg-veno-primary/10'
                  : 'border-border bg-card hover:border-veno-primary/50 hover:bg-muted/40'
              }`}
            >
              {isSelected && (
                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-veno-primary text-white flex items-center justify-center text-[9px]">
                  <FaIcon icon="fa-check" />
                </span>
              )}
              <img
                src={avatar.url}
                alt={avatar.name}
                className={`${compact ? 'w-10 h-10' : 'w-12 h-12 sm:w-14 sm:h-14'} rounded-full object-cover`}
              />
              {!compact && (
                <span className="text-[11px] font-semibold mt-1.5 leading-tight line-clamp-1">
                  {avatar.name}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (!canUpload) {
    return renderFunnyGrid();
  }

  return (
    <Tabs defaultValue="funny" className="w-full">
      <TabsList className="grid w-full grid-cols-2 h-auto p-1">
        <TabsTrigger value="funny" className="py-2 text-xs sm:text-sm gap-1.5">
          <FaIcon icon="fa-face-grin-squint" className="text-xs" />
          <span>Funny Avatars</span>
        </TabsTrigger>
        <TabsTrigger value="upload" className="py-2 text-xs sm:text-sm gap-1.5">
          <FaIcon icon="fa-camera" className="text-xs" />
          <span>Upload Photo</span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="funny" className="mt-3">
        {renderFunnyGrid()}
      </TabsContent>

      <TabsContent value="upload" className="mt-3">
        <div className="p-4 rounded-xl border border-dashed border-border bg-muted/30 flex flex-col items-center text-center gap-3">
          <Avatar className="w-20 h-20 border-2 border-veno-primary/40">
            <AvatarImage src={value} alt="Selected avatar preview" className="object-cover" />
            <AvatarFallback className="bg-veno-primary/15 text-veno-primary font-bold">
              <FaIcon icon="fa-user" className="text-2xl" />
            </AvatarFallback>
          </Avatar>

          <div className="space-y-1">
            <p className="text-sm font-semibold">Upload Your Own Photo</p>
            <p className="text-xs text-muted-foreground">
              JPG, PNG, WEBP, or GIF up to 5 MB. Auto-cropped to a sharp circle.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileSelected}
          />

          <Button
            type="button"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="border-veno-primary text-veno-primary hover:bg-veno-primary/10"
          >
            <FaIcon
              icon={isUploading ? 'fa-spinner' : 'fa-cloud-arrow-up'}
              className={`mr-2 text-xs ${isUploading ? 'fa-spin' : ''}`}
            />
            {isUploading ? 'Uploading Photo...' : 'Choose Image from Device'}
          </Button>
        </div>
      </TabsContent>
    </Tabs>
  );
};
