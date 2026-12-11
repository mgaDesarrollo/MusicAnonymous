export type TrackSource = "youtube" | "local";

export type Track = {
  id: string;
  title: string;
  artist: string;
  source: TrackSource;
  duration: number;
  addedAt: number;
  youtubeId?: string;
  fileName?: string;
  objectUrl?: string;
  playlistIds: string[];
};

export type Playlist = {
  id: string;
  name: string;
  color: string;
};

export const DEFAULT_PLAYLISTS: Playlist[] = [
  { id: "favoritas", name: "Favoritas", color: "from-rose-500 to-orange-400" },
  { id: "chill-study", name: "Chill & Study", color: "from-violet-500 to-blue-400" },
];

export const DEFAULT_TRACKS: Track[] = [
  {
    id: "demo-1",
    title: "Noche de neón",
    artist: "CloudWave Sessions",
    source: "youtube",
    youtubeId: "dQw4w9WgXcQ",
    duration: 213,
    addedAt: 4,
    playlistIds: ["favoritas"],
  },
  {
    id: "demo-2",
    title: "Café de domingo",
    artist: "Marea Azul",
    source: "local",
    fileName: "cafe-de-domingo.mp3",
    duration: 186,
    addedAt: 3,
    playlistIds: ["favoritas", "chill-study"],
  },
  {
    id: "demo-3",
    title: "Respira despacio",
    artist: "Lo-Fi Garden",
    source: "youtube",
    youtubeId: "jfKfPfyJRdk",
    duration: 242,
    addedAt: 2,
    playlistIds: ["chill-study"],
  },
  {
    id: "demo-4",
    title: "Luces de la ciudad",
    artist: "Los Satélites",
    source: "local",
    fileName: "luces-de-la-ciudad.ogg",
    duration: 204,
    addedAt: 1,
    playlistIds: [],
  },
  {
    id: "demo-5",
    title: "Un lugar tranquilo",
    artist: "Nube Norte",
    source: "youtube",
    youtubeId: "5qap5aO4i9A",
    duration: 197,
    addedAt: 0,
    playlistIds: ["chill-study"],
  },
];

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60);
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function getYouTubeId(value: string): string | null {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, "");

    if (host === "youtu.be") return url.pathname.split("/").filter(Boolean)[0] ?? null;
    if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
      if (url.pathname === "/watch") return url.searchParams.get("v");
      const match = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/);
      return match?.[1] ?? null;
    }
  } catch {
    return null;
  }

  return null;
}

export function getTotalDuration(tracks: Track[]): number {
  return tracks.reduce((total, track) => total + track.duration, 0);
}
