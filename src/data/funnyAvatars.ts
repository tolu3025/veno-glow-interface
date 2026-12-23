export interface FunnyAvatarOption {
  id: string;
  name: string;
  tagline: string;
  url: string;
}

export const FUNNY_DEFAULT_AVATARS: FunnyAvatarOption[] = [
  {
    id: 'professor-potato',
    name: 'Prof. Potato',
    tagline: 'Crooked specs, big brain',
    url: '/avatars/professor-potato.svg',
  },
  {
    id: 'cool-banana',
    name: 'Cool Banana',
    tagline: 'Too chill for exams',
    url: '/avatars/cool-banana.svg',
  },
  {
    id: 'sleepy-owl',
    name: 'Night-Owl Crammer',
    tagline: '3AM coffee survivor',
    url: '/avatars/sleepy-owl.svg',
  },
  {
    id: 'brainy-alien',
    name: '3-Eye Genius',
    tagline: 'Out-of-this-world IQ',
    url: '/avatars/brainy-alien.svg',
  },
  {
    id: 'shocked-cat',
    name: 'Derpy Cat',
    tagline: 'Forgot formula mid-quiz',
    url: '/avatars/shocked-cat.svg',
  },
  {
    id: 'nerd-frog',
    name: 'Nerd Frog',
    tagline: 'Straight-A amphibian',
    url: '/avatars/nerd-frog.svg',
  },
  {
    id: 'silly-robot',
    name: 'Glitch Bot',
    tagline: '99% accurate, 1% chaos',
    url: '/avatars/silly-robot.svg',
  },
  {
    id: 'crown-duck',
    name: 'Boss Ducky',
    tagline: 'Born for the podium',
    url: '/avatars/crown-duck.svg',
  },
  {
    id: 'ninja-panda',
    name: 'Ninja Panda',
    tagline: 'Silent speed-answering',
    url: '/avatars/ninja-panda.svg',
  },
  {
    id: 'taco-boss',
    name: 'Taco Don',
    tagline: 'Crunchy & confident',
    url: '/avatars/taco-boss.svg',
  },
  {
    id: 'astro-dog',
    name: 'Astro Pup',
    tagline: 'Good boy in orbit',
    url: '/avatars/astro-dog.svg',
  },
  {
    id: 'genius-cactus',
    name: 'Sharp Cactus',
    tagline: 'Extra prickly answers',
    url: '/avatars/genius-cactus.svg',
  },
];

/**
 * Deterministically picks a funny default avatar for any user ID or string
 * so users who haven't chosen one yet still get a fun character instead of a plain blank circle.
 */
export function getDeterministicFunnyAvatar(seed: string | null | undefined): FunnyAvatarOption {
  const safe = seed || 'veno-student';
  let hash = 0;
  for (let i = 0; i < safe.length; i++) {
    hash = (hash * 31 + safe.charCodeAt(i)) >>> 0;
  }
  return FUNNY_DEFAULT_AVATARS[hash % FUNNY_DEFAULT_AVATARS.length];
}

export function pickRandomFunnyAvatar(excludeUrl?: string): FunnyAvatarOption {
  const candidates = FUNNY_DEFAULT_AVATARS.filter((a) => a.url !== excludeUrl);
  const list = candidates.length > 0 ? candidates : FUNNY_DEFAULT_AVATARS;
  return list[Math.floor(Math.random() * list.length)];
}
