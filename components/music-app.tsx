"use client";

import {
  Activity,
  ArrowDownToLine,
  AudioLines,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Disc3,
  Download,
  FileAudio2,
  FolderOpen,
  Heart,
  Headphones,
  ListMusic,
  LoaderCircle,
  Menu,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  Repeat,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
  Youtube,
} from "lucide-react";
import {
  ChangeEvent,
  DragEvent,
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  DEFAULT_PLAYLISTS,
  DEFAULT_TRACKS,
  formatTime,
  getTotalDuration,
  getYouTubeId,
  Playlist,
  Track,
  TrackSource,
} from "@/lib/music";

type View = "inicio" | "local" | "youtube" | `playlist:${string}`;
type Filter = "all" | TrackSource;
type SortOrder = "recent" | "alphabetical" | "duration";
type YouTubePlayerInstance = {
  loadVideoById(videoId: string): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  destroy(): void;
};

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement,
        options: {
          width: string;
          height: string;
          videoId: string;
          playerVars: Record<string, number>;
          events: {
            onReady: (event: { target: YouTubePlayerInstance }) => void;
            onStateChange: (event: { data: number }) => void;
            onError: () => void;
          };
        },
      ) => YouTubePlayerInstance;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

const STORAGE_KEY = "cloudwave-library-v1";
const PLAYLIST_COLORS = [
  "from-fuchsia-500 to-rose-400",
  "from-cyan-500 to-blue-500",
  "from-amber-400 to-orange-500",
  "from-violet-500 to-indigo-500",
];

function isTrack(value: unknown): value is Track {
  if (!value || typeof value !== "object") return false;
  const track = value as Partial<Track>;
  return (
    typeof track.id === "string" &&
    typeof track.title === "string" &&
    typeof track.artist === "string" &&
    (track.source === "local" || track.source === "youtube") &&
    typeof track.duration === "number" &&
    Array.isArray(track.playlistIds)
  );
}

function CoverArt({ track, size = "regular" }: { track: Track; size?: "small" | "regular" | "large" }) {
  const color =
    track.source === "youtube"
      ? "from-rose-500/90 via-orange-400/80 to-amber-300/70"
      : "from-cyan-400/90 via-blue-500/80 to-violet-600/90";
  const sizeClass = size === "large" ? "h-14 w-14" : size === "small" ? "h-10 w-10" : "h-12 w-12";
  return (
    <div className={`relative flex ${sizeClass} shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br ${color} shadow-lg`}>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(255,255,255,.55),transparent_35%)]" />
      <Music2 className="relative h-5 w-5 text-white drop-shadow" />
    </div>
  );
}

function SourceBadge({ source }: { source: TrackSource }) {
  const local = source === "local";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-wide ${
        local
          ? "border-sky-400/15 bg-sky-400/[0.08] text-sky-300"
          : "border-rose-400/15 bg-rose-400/[0.08] text-rose-300"
      }`}
    >
      {local ? <FileAudio2 className="h-3 w-3" /> : <Youtube className="h-3 w-3" />}
      {local ? "Archivo local" : "YouTube"}
    </span>
  );
}

function IconButton({
  label,
  children,
  onClick,
  active = false,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-white/[0.08] ${
        active ? "text-lime" : "text-slate-400 hover:text-white"
      } ${className}`}
    >
      {children}
    </button>
  );
}

export default function MusicApp() {
  const [tracks, setTracks] = useState<Track[]>(DEFAULT_TRACKS);
  const [playlists, setPlaylists] = useState<Playlist[]>(DEFAULT_PLAYLISTS);
  const [storageReady, setStorageReady] = useState(false);
  const [view, setView] = useState<View>("inicio");
  const [filter, setFilter] = useState<Filter>("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("recent");
  const [search, setSearch] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(72);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState<"add" | "convert" | null>(null);
  const [convertProgress, setConvertProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState<Track | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editArtist, setEditArtist] = useState("");
  const [newPlaylistOpen, setNewPlaylistOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const youtubeHostRef = useRef<HTMLDivElement>(null);
  const youtubePlayerRef = useRef<YouTubePlayerInstance | null>(null);
  const youtubeReadyRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const convertTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const currentTrack = tracks.find((track) => track.id === currentId) ?? null;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          const data = parsed as { tracks?: unknown; playlists?: unknown };
          if (Array.isArray(data.tracks) && data.tracks.every(isTrack)) {
            setTracks(data.tracks.map((track) => ({ ...track, objectUrl: undefined })));
          }
          if (
            Array.isArray(data.playlists) &&
            data.playlists.every(
              (playlist) =>
                playlist &&
                typeof playlist.id === "string" &&
                typeof playlist.name === "string" &&
                typeof playlist.color === "string",
            )
          ) {
            setPlaylists(data.playlists);
          }
        }
      }
    } catch (error) {
      console.error("No se pudo cargar la biblioteca guardada.", error);
      notify("No se pudo cargar la biblioteca guardada.");
    } finally {
      setStorageReady(true);
    }
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    try {
      const persistedTracks = tracks.map(({ objectUrl: _objectUrl, ...track }) => track);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ tracks: persistedTracks, playlists }));
    } catch (error) {
      console.error("No se pudo guardar la biblioteca.", error);
      notify("No hay espacio disponible para guardar los cambios.");
    }
  }, [tracks, playlists, storageReady]);

  useEffect(() => {
    if (!toast) return;
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 4200);
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [toast]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack || currentTrack.source !== "local") return;
    if (!currentTrack.objectUrl) {
      setPlaying(false);
      return;
    }
    audio.src = currentTrack.objectUrl;
    audio.volume = volume / 100;
    if (playing) {
      void audio.play().catch(() => {
        setPlaying(false);
        notify("No se pudo reproducir este archivo. Vuelve a subirlo para escucharlo.");
      });
    } else {
      audio.pause();
    }
  }, [currentId, currentTrack?.source, currentTrack?.objectUrl, playing, volume]);

  useEffect(() => {
    if (!currentTrack || currentTrack.source !== "youtube" || !youtubeHostRef.current) {
      youtubePlayerRef.current?.destroy();
      youtubePlayerRef.current = null;
      youtubeReadyRef.current = false;
      return;
    }

    let disposed = false;
    const host = youtubeHostRef.current;
    const videoId = currentTrack.youtubeId;
    if (!videoId) return;

    const createPlayer = () => {
      if (disposed || !window.YT || !host) return;
      youtubeReadyRef.current = false;
      youtubePlayerRef.current?.destroy();
      youtubePlayerRef.current = new window.YT.Player(host, {
        width: "100%",
        height: "210",
        videoId,
        playerVars: { autoplay: playing ? 1 : 0, controls: 1, playsinline: 1, rel: 0 },
        events: {
          onReady: (event) => {
            if (disposed) return;
            youtubePlayerRef.current = event.target;
            youtubeReadyRef.current = true;
            event.target.setVolume(volume);
            if (playing) event.target.playVideo();
          },
          onStateChange: (event) => {
            if (event.data === 1) setPlaying(true);
            if (event.data === 2) setPlaying(false);
            if (event.data === 0) {
              if (repeatRef.current) {
                youtubePlayerRef.current?.seekTo(0, true);
                youtubePlayerRef.current?.playVideo();
              } else {
                playNextRef.current();
              }
            }
          },
          onError: () => notify("No se pudo cargar este video de YouTube."),
        },
      });
    };

    if (window.YT?.Player) {
      createPlayer();
    } else {
      const previousCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previousCallback?.();
        createPlayer();
      };
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.async = true;
        document.head.appendChild(script);
      }
    }

    return () => {
      disposed = true;
      youtubePlayerRef.current?.destroy();
      youtubePlayerRef.current = null;
      youtubeReadyRef.current = false;
    };
    // The player is recreated only when the selected YouTube video changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.source, currentTrack?.youtubeId]);

  useEffect(() => {
    if (currentTrack?.source !== "youtube" || !youtubeReadyRef.current) return;
    if (playing) youtubePlayerRef.current?.playVideo();
    else youtubePlayerRef.current?.pauseVideo();
  }, [playing, currentTrack?.source]);

  useEffect(() => {
    if (currentTrack?.source === "youtube" && youtubeReadyRef.current) {
      youtubePlayerRef.current?.setVolume(volume);
    }
    if (audioRef.current) audioRef.current.volume = volume / 100;
  }, [volume, currentTrack?.source]);

  useEffect(() => {
    if (currentTrack?.source !== "youtube" || !playing) return;
    const timer = setInterval(() => {
      const player = youtubePlayerRef.current;
      if (player && youtubeReadyRef.current) {
        setCurrentTime(player.getCurrentTime());
        const duration = player.getDuration();
        if (Number.isFinite(duration) && duration > 0) {
          setTracks((existing) =>
            existing.map((track) =>
              track.id === currentTrack.id && track.duration !== duration
                ? { ...track, duration }
                : track,
            ),
          );
        }
      }
    }, 500);
    return () => clearInterval(timer);
  }, [currentTrack?.id, currentTrack?.source, playing]);

  const notify = useCallback((message: string) => setToast(message), []);

  const changeTrackById = useCallback(
    (id: string, startPlaying = true) => {
      const track = tracks.find((item) => item.id === id);
      if (!track) return;
      if (track.source === "local" && !track.objectUrl) {
        setCurrentId(id);
        setPlaying(false);
        notify("Este archivo de muestra no está disponible. Sube el MP3 original para reproducirlo.");
        return;
      }
      setCurrentTime(0);
      setCurrentId(id);
      setPlaying(startPlaying);
    },
    [notify, tracks],
  );

  const visibleTracks = useMemo(() => {
    let result = tracks;
    if (view === "local") result = result.filter((track) => track.source === "local");
    else if (view === "youtube") result = result.filter((track) => track.source === "youtube");
    else if (view.startsWith("playlist:")) {
      const playlistId = view.slice("playlist:".length);
      result = result.filter((track) => track.playlistIds.includes(playlistId));
    } else if (filter !== "all") {
      result = result.filter((track) => track.source === filter);
    }

    const query = search.trim().toLocaleLowerCase("es");
    if (query) {
      result = result.filter(
        (track) =>
          track.title.toLocaleLowerCase("es").includes(query) ||
          track.artist.toLocaleLowerCase("es").includes(query),
      );
    }

    return [...result].sort((a, b) => {
      if (sortOrder === "alphabetical") return a.title.localeCompare(b.title, "es");
      if (sortOrder === "duration") return a.duration - b.duration;
      return b.addedAt - a.addedAt;
    });
  }, [filter, search, sortOrder, tracks, view]);

  const activePlaylist = view.startsWith("playlist:")
    ? playlists.find((playlist) => playlist.id === view.slice("playlist:".length))
    : null;
  const totalDuration = getTotalDuration(tracks);
  const activeTrackIndex = currentTrack ? tracks.findIndex((track) => track.id === currentTrack.id) : -1;
  const playNextRef = useRef<() => void>(() => undefined);
  const repeatRef = useRef(repeat);
  repeatRef.current = repeat;

  function playNext() {
    if (!tracks.length) return;
    if (shuffle && tracks.length > 1) {
      const options = tracks.filter((track) => track.id !== currentId);
      changeTrackById(options[Math.floor(Math.random() * options.length)].id);
      return;
    }
    const next = activeTrackIndex < 0 ? 0 : (activeTrackIndex + 1) % tracks.length;
    changeTrackById(tracks[next].id);
  }
  playNextRef.current = playNext;

  function playPrevious() {
    if (!tracks.length) return;
    if (currentTime > 3) {
      seekTo(0);
      return;
    }
    const previous = activeTrackIndex <= 0 ? tracks.length - 1 : activeTrackIndex - 1;
    changeTrackById(tracks[previous].id);
  }

  function seekTo(seconds: number) {
    setCurrentTime(seconds);
    if (currentTrack?.source === "local" && audioRef.current) audioRef.current.currentTime = seconds;
    if (currentTrack?.source === "youtube" && youtubeReadyRef.current) {
      youtubePlayerRef.current?.seekTo(seconds, true);
    }
  }

  function togglePlayback(track?: Track) {
    if (track && track.id !== currentId) {
      changeTrackById(track.id);
      return;
    }
    if (!currentTrack) {
      if (tracks[0]) changeTrackById(tracks[0].id);
      return;
    }
    if (currentTrack.source === "local" && !currentTrack.objectUrl) {
      notify("Este archivo de muestra no está disponible. Sube el MP3 original para reproducirlo.");
      return;
    }
    setPlaying((isPlaying) => !isPlaying);
  }

  async function importYouTubeTrack(url: string): Promise<Track | null> {
    const youtubeId = getYouTubeId(url);
    if (!youtubeId) {
      notify("Pega un enlace válido de YouTube para continuar.");
      return null;
    }
    const alreadyAdded = tracks.find((track) => track.youtubeId === youtubeId);
    if (alreadyAdded) {
      notify("Este video ya está en tu biblioteca.");
      return alreadyAdded;
    }

    let title = "Video de YouTube";
    let artist = "YouTube";
    let thumbnail: string | undefined;
    try {
      const response = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`)}&format=json`,
      );
      if (response.ok) {
        const metadata: { title?: string; author_name?: string; thumbnail_url?: string } =
          await response.json();
        title = metadata.title || title;
        artist = metadata.author_name || artist;
        thumbnail = metadata.thumbnail_url;
      }
    } catch (error) {
      console.error("No se pudieron consultar los datos del video.", error);
    }

    const track: Track = {
      id: `yt-${youtubeId}-${Date.now()}`,
      title,
      artist,
      source: "youtube",
      youtubeId,
      duration: 0,
      addedAt: Date.now(),
      playlistIds: [],
    };
    setTracks((existing) => [track, ...existing]);
    if (thumbnail) notify(`“${title}” se agregó a tu biblioteca.`);
    return track;
  }

  async function handleYouTubeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("add");
    try {
      const track = await importYouTubeTrack(youtubeUrl);
      if (track && !currentId) changeTrackById(track.id, false);
      if (track) setYoutubeUrl("");
    } finally {
      setBusy(null);
    }
  }

  async function handleConvert() {
    if (busy) return;
    const youtubeId = getYouTubeId(youtubeUrl);
    if (!youtubeId) {
      notify("Pega un enlace válido de YouTube para continuar.");
      return;
    }
    setBusy("convert");
    setConvertProgress(5);
    try {
      await importYouTubeTrack(youtubeUrl);
      convertTimerRef.current = setInterval(() => {
        setConvertProgress((progress) => {
          if (progress >= 92) {
            if (convertTimerRef.current) clearInterval(convertTimerRef.current);
            convertTimerRef.current = null;
            setBusy(null);
            setYoutubeUrl("");
            notify("YouTube no permite descargar MP3 desde esta app. El video quedó guardado para reproducirlo aquí.");
            return 100;
          }
          return progress + 12;
        });
      }, 120);
    } catch (error) {
      setBusy(null);
      notify("No se pudo agregar el video. Comprueba el enlace e inténtalo de nuevo.");
      console.error("Falló la importación de YouTube.", error);
    }
  }

  function uploadFiles(files: FileList | File[]) {
    const validFiles = Array.from(files).filter((file) => {
      const extension = file.name.split(".").pop()?.toLowerCase();
      return ["mp3", "wav", "ogg"].includes(extension || "");
    });
    if (!validFiles.length) {
      notify("Elige archivos MP3, WAV u OGG para subirlos.");
      return;
    }

    const uploads: Track[] = validFiles.map((file) => {
      const objectUrl = URL.createObjectURL(file);
      const audio = new Audio();
      audio.preload = "metadata";
      audio.src = objectUrl;
      const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const name = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
      const track: Track = {
        id,
        title: name,
        artist: "Archivo local",
        source: "local",
        fileName: file.name,
        objectUrl,
        duration: 0,
        addedAt: Date.now(),
        playlistIds: [],
      };
      audio.addEventListener(
        "loadedmetadata",
        () =>
          setTracks((existing) =>
            existing.map((item) =>
              item.id === id && Number.isFinite(audio.duration)
                ? { ...item, duration: audio.duration }
                : item,
            ),
          ),
        { once: true },
      );
      return track;
    });
    setTracks((existing) => [...uploads, ...existing]);
    setView("local");
    setFilter("all");
    notify(`${uploads.length} ${uploads.length === 1 ? "archivo agregado" : "archivos agregados"} a tu biblioteca.`);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) uploadFiles(event.target.files);
    event.target.value = "";
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length) uploadFiles(event.dataTransfer.files);
  }

  function downloadTrack(track: Track) {
    if (track.source === "youtube") {
      notify("No se pueden descargar MP3 desde YouTube. Puedes guardar el enlace y reproducirlo desde aquí.");
      return;
    }
    if (!track.objectUrl) {
      notify("Vuelve a subir este archivo para descargarlo desde el navegador.");
      return;
    }
    const link = document.createElement("a");
    link.href = track.objectUrl;
    link.download = track.fileName || `${track.title}.mp3`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function removeTrack(track: Track) {
    if (track.objectUrl) URL.revokeObjectURL(track.objectUrl);
    setTracks((existing) => existing.filter((item) => item.id !== track.id));
    if (currentId === track.id) {
      setCurrentId(null);
      setPlaying(false);
    }
    notify("Canción eliminada de tu biblioteca.");
  }

  function addPlaylist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newPlaylistName.trim();
    if (!name) return;
    const playlist = {
      id: `playlist-${Date.now()}`,
      name,
      color: PLAYLIST_COLORS[playlists.length % PLAYLIST_COLORS.length],
    };
    setPlaylists((existing) => [...existing, playlist]);
    setNewPlaylistName("");
    setNewPlaylistOpen(false);
    setView(`playlist:${playlist.id}`);
    notify(`Playlist “${name}” creada.`);
  }

  function togglePlaylist(trackId: string, playlistId: string) {
    setTracks((existing) =>
      existing.map((track) =>
        track.id !== trackId
          ? track
          : {
              ...track,
              playlistIds: track.playlistIds.includes(playlistId)
                ? track.playlistIds.filter((id) => id !== playlistId)
                : [...track.playlistIds, playlistId],
            },
      ),
    );
  }

  function saveTrackEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setTracks((existing) =>
      existing.map((track) =>
        track.id === editing.id
          ? { ...track, title: editTitle.trim() || track.title, artist: editArtist.trim() || track.artist }
          : track,
      ),
    );
    setEditing(null);
    notify("Información de la canción actualizada.");
  }

  function sidebarNavigate(nextView: View) {
    setView(nextView);
    setMobileMenuOpen(false);
    setFilter("all");
  }

  const pageTitle = activePlaylist?.name || (view === "local" ? "Mis subidas" : view === "youtube" ? "Desde YouTube" : "Tu biblioteca");

  return (
    <div
      className="min-h-screen bg-ink"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      <div className="flex min-h-screen">
        <aside
          className={`fixed inset-y-0 left-0 z-30 flex w-[264px] flex-col border-r border-white/[0.06] bg-[#0c0e16] px-5 py-6 transition-transform lg:static lg:translate-x-0 ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="mb-10 flex items-center gap-3 px-1">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-lime text-ink shadow-glow">
              <AudioLines className="h-5 w-5" strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-[15px] font-bold tracking-tight text-white">CloudWave</div>
              <div className="text-[10px] font-medium uppercase tracking-[0.2em] text-slate-500">Tu espacio musical</div>
            </div>
          </div>

          <div className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600">Menú principal</div>
          <nav className="space-y-1">
            <SidebarLink active={view === "inicio"} icon={<Headphones />} label="Inicio" onClick={() => sidebarNavigate("inicio")} />
            <SidebarLink active={view === "local"} icon={<FolderOpen />} label="Mis subidas" onClick={() => sidebarNavigate("local")} />
            <SidebarLink active={view === "youtube"} icon={<Youtube />} label="Desde YouTube" onClick={() => sidebarNavigate("youtube")} />
          </nav>

          <div className="mb-3 mt-9 flex items-center justify-between px-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600">Tus playlists</div>
            <button
              onClick={() => setNewPlaylistOpen(true)}
              className="rounded-md p-1 text-slate-500 transition hover:bg-white/[0.06] hover:text-lime"
              aria-label="Crear una playlist"
              title="Crear una playlist"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-1">
            {playlists.map((playlist) => (
              <button
                key={playlist.id}
                onClick={() => sidebarNavigate(`playlist:${playlist.id}`)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] transition ${
                  view === `playlist:${playlist.id}`
                    ? "bg-white/[0.07] font-semibold text-white"
                    : "text-slate-400 hover:bg-white/[0.04] hover:text-white"
                }`}
              >
                <span className={`flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br ${playlist.color}`}>
                  <ListMusic className="h-3.5 w-3.5 text-white" />
                </span>
                <span className="truncate">{playlist.name}</span>
              </button>
            ))}
            <button
              onClick={() => setNewPlaylistOpen(true)}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[12px] font-medium text-slate-500 transition hover:text-lime"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-dashed border-slate-700">
                <Plus className="h-3.5 w-3.5" />
              </span>
              Nueva playlist
            </button>
          </div>

          <div className="mt-auto">
            <div className="mb-4 rounded-2xl border border-white/[0.06] bg-gradient-to-br from-white/[0.045] to-transparent p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">Tu biblioteca</span>
                <Activity className="h-4 w-4 text-lime" />
              </div>
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-2xl font-bold tracking-tight text-white">{tracks.length}</div>
                  <div className="mt-0.5 text-[10px] text-slate-500">canciones</div>
                </div>
                <div className="text-right">
                  <div className="text-[15px] font-semibold text-slate-200">{formatTime(totalDuration)}</div>
                  <div className="mt-0.5 text-[10px] text-slate-500">de música</div>
                </div>
              </div>
              <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/[0.07]">
                <div className="h-full w-[68%] rounded-full bg-gradient-to-r from-lime to-emerald-400" />
              </div>
              <div className="mt-2 text-[9px] text-slate-600">Tu colección, siempre a mano</div>
            </div>
            <button className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] text-slate-500 hover:bg-white/[0.04] hover:text-slate-300">
              <CircleHelp className="h-4 w-4" />
              Ayuda y sugerencias
            </button>
          </div>
        </aside>

        {mobileMenuOpen && (
          <button
            className="fixed inset-0 z-20 bg-black/60 lg:hidden"
            aria-label="Cerrar menú"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        <main className="min-w-0 flex-1 pb-32">
          <header className="sticky top-0 z-10 border-b border-white/[0.06] bg-ink/90 px-4 py-4 backdrop-blur-xl md:px-8">
            <div className="mx-auto flex max-w-[1440px] items-center gap-3">
              <button
                className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.06] lg:hidden"
                aria-label="Abrir menú"
                onClick={() => setMobileMenuOpen(true)}
              >
                <Menu className="h-5 w-5" />
              </button>
              <form onSubmit={handleYouTubeSubmit} className="flex min-w-0 flex-1 items-center gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-white/[0.08] bg-panel px-3.5 py-2.5 transition focus-within:border-lime/40 md:max-w-[560px]">
                  <Youtube className="h-[17px] w-[17px] shrink-0 text-rose-400" />
                  <input
                    value={youtubeUrl}
                    onChange={(event) => setYoutubeUrl(event.target.value)}
                    placeholder="Pega aquí el enlace de YouTube..."
                    aria-label="Enlace de YouTube"
                    className="min-w-0 flex-1 bg-transparent text-[12px] text-slate-200 outline-none placeholder:text-slate-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={Boolean(busy)}
                  aria-label="Agregar a la cola"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] px-2.5 py-2.5 text-[11px] font-semibold text-slate-300 transition hover:border-white/20 hover:bg-white/[0.04] disabled:opacity-50 sm:px-3.5"
                >
                  {busy === "add" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  <span className="hidden xl:inline">Agregar a la cola</span>
                  <span className="hidden sm:inline xl:hidden">Agregar</span>
                </button>
                <button
                  type="button"
                  onClick={handleConvert}
                  disabled={Boolean(busy)}
                  aria-label="Convertir y Bajar MP3"
                  className="inline-flex items-center gap-2 rounded-xl bg-lime px-2.5 py-2.5 text-[11px] font-bold text-ink transition hover:bg-[#d6ff80] disabled:opacity-50 md:px-3.5"
                >
                  {busy === "convert" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
                  <span className="hidden xl:inline">Convertir y Bajar MP3</span>
                  <span className="hidden md:inline xl:hidden">Bajar MP3</span>
                </button>
              </form>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.035] px-3 py-2.5 text-[11px] font-semibold text-slate-200 transition hover:border-lime/30 hover:bg-lime/5 hover:text-lime md:px-4"
              >
                <Upload className="h-4 w-4" />
                <span className="hidden sm:inline">Subir MP3</span>
                <span className="sm:hidden">Subir</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg"
                multiple
                className="hidden"
                onChange={handleFileChange}
              />
            </div>
            {busy === "convert" && (
              <div className="mx-auto mt-3 max-w-[1440px]">
                <div className="mb-1.5 flex justify-between text-[10px] text-slate-500">
                  <span>Preparando enlace...</span>
                  <span>{Math.min(convertProgress, 100)}%</span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-white/[0.07]">
                  <div className="h-full rounded-full bg-lime transition-all duration-200" style={{ width: `${convertProgress}%` }} />
                </div>
              </div>
            )}
          </header>

          <div className="mx-auto max-w-[1440px] px-4 py-7 md:px-8 md:py-9">
            <div className="mb-8 flex flex-col justify-between gap-5 xl:flex-row xl:items-end">
              <div>
                <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-lime">
                  <Sparkles className="h-3.5 w-3.5" />
                  Tu música, a tu manera
                </div>
                <h1 className="text-[30px] font-bold tracking-[-0.04em] text-white md:text-[38px]">{pageTitle}</h1>
                <p className="mt-2 text-[12px] text-slate-500">
                  {view.startsWith("playlist:")
                    ? `${visibleTracks.length} canciones en esta playlist`
                    : "Todo lo que te gusta, en un solo lugar."}
                </p>
              </div>

              {currentTrack?.source === "youtube" && (
                <div className="flex max-w-full items-center gap-4 rounded-2xl border border-white/[0.07] bg-panel p-3 pr-5 shadow-xl">
                  <div ref={youtubeHostRef} className="h-[118px] w-[210px] shrink-0 overflow-hidden rounded-xl bg-black sm:h-[150px] sm:w-[267px]" />
                  <div className="min-w-0">
                    <div className="mb-2 inline-flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.16em] text-rose-300">
                      <Radio className="h-3.5 w-3.5" /> Reproduciendo en YouTube
                    </div>
                    <div className="max-w-[210px] truncate text-[13px] font-semibold text-white">{currentTrack.title}</div>
                    <div className="mt-1 truncate text-[11px] text-slate-500">{currentTrack.artist}</div>
                    <a
                      href={`https://www.youtube.com/watch?v=${currentTrack.youtubeId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 hover:text-lime"
                    >
                      Abrir en YouTube <ArrowDownToLine className="h-3 w-3 rotate-[-45deg]" />
                    </a>
                  </div>
                </div>
              )}
            </div>

            <section className="mb-7 overflow-hidden rounded-[22px] border border-white/[0.07] bg-[radial-gradient(ellipse_at_90%_0%,rgba(197,244,103,.13),transparent_36%),linear-gradient(120deg,#151923,#10131b_65%,#121825)] p-5 md:p-7">
              <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
                <div className="flex items-center gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-lime/15 bg-lime/[0.08] text-lime">
                    <Disc3 className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="text-[14px] font-semibold text-white">Tu espacio, tu sonido</div>
                    <div className="mt-1 max-w-[490px] text-[11px] leading-relaxed text-slate-500">
                      Importa enlaces para reproducirlos desde YouTube o arrastra tus archivos de audio aquí.
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-lime/20 bg-lime/[0.08] px-4 py-2.5 text-[11px] font-semibold text-lime transition hover:bg-lime/[0.14]"
                >
                  <Upload className="h-4 w-4" />
                  Añadir canciones
                </button>
              </div>
            </section>

            <section>
              <div className="mb-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="flex items-center gap-1 rounded-xl border border-white/[0.06] bg-panel p-1">
                  {([
                    ["all", "Todas"],
                    ["local", "Archivos locales"],
                    ["youtube", "YouTube"],
                  ] as [Filter, string][]).map(([item, label]) => (
                    <button
                      key={item}
                      onClick={() => {
                        setFilter(item);
                        setView("inicio");
                      }}
                      className={`rounded-lg px-3.5 py-2 text-[10px] font-semibold transition ${
                        filter === item && view === "inicio"
                          ? "bg-white/[0.09] text-white shadow-sm"
                          : "text-slate-500 hover:text-slate-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex h-9 min-w-[180px] flex-1 items-center gap-2 rounded-xl border border-white/[0.07] bg-panel px-3 text-slate-500 sm:flex-none">
                    <Search className="h-3.5 w-3.5" />
                    <input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Buscar canción o artista..."
                      aria-label="Buscar canción o artista"
                      className="w-full bg-transparent text-[10px] text-slate-200 outline-none placeholder:text-slate-600 sm:w-[170px]"
                    />
                    {search && (
                      <button onClick={() => setSearch("")} aria-label="Limpiar búsqueda" className="text-slate-500 hover:text-white">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </label>
                  <label className="flex h-9 items-center gap-2 rounded-xl border border-white/[0.07] bg-panel px-3 text-slate-500">
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <select
                      value={sortOrder}
                      onChange={(event) => setSortOrder(event.target.value as SortOrder)}
                      aria-label="Ordenar canciones"
                      className="max-w-[126px] appearance-none bg-transparent text-[10px] font-medium text-slate-300 outline-none"
                    >
                      <option value="recent">Recientes</option>
                      <option value="alphabetical">A-Z</option>
                      <option value="duration">Duración</option>
                    </select>
                    <ChevronDown className="h-3 w-3" />
                  </label>
                </div>
              </div>

              <div className="overflow-hidden rounded-[18px] border border-white/[0.06] bg-panel/70">
                <div className="hidden grid-cols-[minmax(230px,1.8fr)_minmax(95px,.75fr)_minmax(115px,1fr)_70px_90px] items-center gap-4 border-b border-white/[0.06] px-5 py-3 text-[9px] font-bold uppercase tracking-[0.16em] text-slate-600 md:grid">
                  <span>Título</span>
                  <span>Origen</span>
                  <span>Playlist</span>
                  <span className="text-right">Tiempo</span>
                  <span className="text-right">Acciones</span>
                </div>
                {visibleTracks.length ? (
                  <div>
                    {visibleTracks.map((track, index) => (
                      <div
                        key={track.id}
                        className={`group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-white/[0.045] px-3 py-3 transition last:border-0 hover:bg-white/[0.025] md:grid-cols-[minmax(230px,1.8fr)_minmax(95px,.75fr)_minmax(115px,1fr)_70px_90px] md:gap-4 md:px-5`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="relative">
                            <CoverArt track={track} />
                            <button
                              onClick={() => togglePlayback(track)}
                              aria-label={currentId === track.id && playing ? "Pausar canción" : "Reproducir canción"}
                              className={`absolute inset-0 flex items-center justify-center rounded-xl bg-black/55 text-white opacity-0 transition group-hover:opacity-100 focus:opacity-100 ${
                                currentId === track.id ? "opacity-100" : ""
                              }`}
                            >
                              {currentId === track.id && playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                            </button>
                          </div>
                          <div className="min-w-0">
                            <button
                              onClick={() => {
                                setEditing(track);
                                setEditTitle(track.title);
                                setEditArtist(track.artist);
                              }}
                              className={`block max-w-full truncate text-left text-[12px] font-semibold hover:text-lime ${
                                currentId === track.id ? "text-lime" : "text-slate-100"
                              }`}
                              title="Editar título y artista"
                            >
                              {track.title}
                            </button>
                            <div className="mt-1 truncate text-[10px] text-slate-500">{track.artist}</div>
                            <div className="mt-2 flex items-center gap-2 md:hidden">
                              <SourceBadge source={track.source} />
                              <span className="text-[10px] text-slate-500">{formatTime(track.duration)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="hidden md:block"><SourceBadge source={track.source} /></div>
                        <div className="hidden md:block">
                          {playlists.length ? (
                            <select
                              multiple
                              value={track.playlistIds}
                              onChange={(event) => {
                                const selected = Array.from(event.target.selectedOptions).map((option) => option.value);
                                setTracks((existing) =>
                                  existing.map((item) => item.id === track.id ? { ...item, playlistIds: selected } : item),
                                );
                              }}
                              aria-label={`Playlists de ${track.title}`}
                              className="w-full max-w-[160px] cursor-pointer appearance-none rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-[10px] text-slate-500 outline-none hover:border-white/[0.08] hover:text-slate-300 focus:border-lime/30"
                            >
                              <option value="" disabled>+ Añadir a playlist</option>
                              {playlists.map((playlist) => (
                                <option key={playlist.id} value={playlist.id}>{playlist.name}</option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-[10px] text-slate-600">Sin playlists</span>
                          )}
                        </div>
                        <div className="hidden text-right text-[10px] tabular-nums text-slate-500 md:block">
                          {track.duration ? formatTime(track.duration) : "--:--"}
                        </div>
                        <div className="flex items-center justify-end gap-0.5">
                          <IconButton label="Descargar MP3" onClick={() => downloadTrack(track)} className="h-8 w-8">
                            <Download className="h-3.5 w-3.5" />
                          </IconButton>
                          <IconButton label="Eliminar canción" onClick={() => removeTrack(track)} className="h-8 w-8 hover:text-rose-300">
                            <Trash2 className="h-3.5 w-3.5" />
                          </IconButton>
                          <span className="ml-1 hidden w-4 text-[9px] text-slate-700 lg:inline">{String(index + 1).padStart(2, "0")}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex min-h-[220px] flex-col items-center justify-center px-6 text-center">
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.04] text-slate-500">
                      <Search className="h-5 w-5" />
                    </div>
                    <div className="text-[13px] font-semibold text-slate-300">No encontramos canciones</div>
                    <div className="mt-1.5 max-w-[280px] text-[10px] leading-relaxed text-slate-600">
                      Prueba con otra búsqueda o añade archivos a tu biblioteca.
                    </div>
                    <button
                      onClick={() => {
                        setSearch("");
                        setView("inicio");
                        setFilter("all");
                      }}
                      className="mt-4 text-[10px] font-semibold text-lime hover:text-white"
                    >
                      Ver toda la música
                    </button>
                  </div>
                )}
              </div>
              <div className="mt-4 flex items-center justify-between px-1 text-[9px] text-slate-600">
                <span>Mostrando {visibleTracks.length} de {tracks.length} canciones</span>
                <span className="hidden items-center gap-1 sm:flex"><Clock3 className="h-3 w-3" /> La música siempre encuentra su camino</span>
              </div>
            </section>
          </div>
        </main>
      </div>

      <audio
        ref={audioRef}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          const duration = event.currentTarget.duration;
          if (!Number.isFinite(duration) || !currentId) return;
          setTracks((existing) => existing.map((track) => track.id === currentId ? { ...track, duration } : track));
        }}
        onEnded={() => {
          if (repeat && audioRef.current) {
            audioRef.current.currentTime = 0;
            void audioRef.current.play().catch(() => setPlaying(false));
          } else {
            playNext();
          }
        }}
        onError={() => {
          if (currentTrack?.source === "local" && currentTrack.objectUrl) {
            setPlaying(false);
            notify("No se pudo reproducir este archivo de audio.");
          }
        }}
        className="hidden"
      />

      <footer className="fixed bottom-0 left-0 right-0 z-20 border-t border-white/[0.08] bg-[#0d0f17]/95 px-3 py-3 backdrop-blur-2xl md:px-6">
        <div className="mx-auto grid max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {currentTrack ? (
              <>
                <CoverArt track={currentTrack} size="large" />
                <div className="min-w-0">
                  <div className="max-w-[180px] truncate text-[11px] font-semibold text-white sm:max-w-[250px]">{currentTrack.title}</div>
                  <div className="mt-1 max-w-[180px] truncate text-[9px] text-slate-500 sm:max-w-[250px]">{currentTrack.artist}</div>
                  <div className="mt-1.5 hidden sm:block"><SourceBadge source={currentTrack.source} /></div>
                </div>
                <button
                  onClick={() => {
                    if (!currentTrack.playlistIds.includes("favoritas")) togglePlaylist(currentTrack.id, "favoritas");
                    else togglePlaylist(currentTrack.id, "favoritas");
                  }}
                  aria-label="Añadir o quitar de Favoritas"
                  className={`ml-1 hidden sm:block ${currentTrack.playlistIds.includes("favoritas") ? "text-lime" : "text-slate-600 hover:text-white"}`}
                >
                  <Heart className={`h-4 w-4 ${currentTrack.playlistIds.includes("favoritas") ? "fill-current" : ""}`} />
                </button>
              </>
            ) : (
              <>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.025] text-slate-600">
                  <Music2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-400">Elige una canción</div>
                  <div className="mt-1 text-[9px] text-slate-600">Tu próxima favorita te espera</div>
                </div>
              </>
            )}
          </div>

          <div className="flex min-w-0 flex-col items-center">
            <div className="flex items-center gap-1 sm:gap-3">
              <IconButton label={shuffle ? "Desactivar aleatorio" : "Activar aleatorio"} active={shuffle} onClick={() => setShuffle(!shuffle)} className="hidden sm:inline-flex">
                <Shuffle className="h-4 w-4" />
              </IconButton>
              <IconButton label="Canción anterior" onClick={playPrevious} className="h-8 w-8">
                <SkipBack className="h-4 w-4 fill-current" />
              </IconButton>
              <button
                onClick={() => togglePlayback()}
                aria-label={playing ? "Pausar" : "Reproducir"}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-lime text-ink transition hover:scale-105 hover:bg-[#d6ff80]"
              >
                {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
              </button>
              <IconButton label="Siguiente canción" onClick={playNext} className="h-8 w-8">
                <SkipForward className="h-4 w-4 fill-current" />
              </IconButton>
              <IconButton label={repeat ? "Desactivar repetir" : "Repetir canción"} active={repeat} onClick={() => setRepeat(!repeat)} className="hidden sm:inline-flex">
                <Repeat className="h-4 w-4" />
              </IconButton>
            </div>
            <div className="mt-2 flex w-full max-w-[410px] items-center gap-2">
              <span className="w-7 text-right text-[8px] tabular-nums text-slate-600">{formatTime(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={Math.max(currentTrack?.duration || 0, 1)}
                value={Math.min(currentTime, currentTrack?.duration || 0)}
                onChange={(event) => seekTo(Number(event.target.value))}
                aria-label="Posición de reproducción"
                className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-white/[0.1]"
              />
              <span className="w-7 text-[8px] tabular-nums text-slate-600">{formatTime(currentTrack?.duration || 0)}</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-1 sm:gap-2">
            {currentTrack && <IconButton label="Descargar canción" onClick={() => downloadTrack(currentTrack)} className="hidden sm:inline-flex"><Download className="h-4 w-4" /></IconButton>}
            <IconButton label={volume === 0 ? "Activar volumen" : "Silenciar"} onClick={() => setVolume(volume === 0 ? 72 : 0)} className="hidden sm:inline-flex">
              {volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </IconButton>
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              aria-label="Volumen"
              className="hidden w-20 cursor-pointer appearance-none rounded-full bg-white/[0.1] sm:block"
            />
            <IconButton label="Más opciones" onClick={() => notify("Tus controles están listos para disfrutar la música.")} className="hidden md:inline-flex">
              <MoreHorizontal className="h-4 w-4" />
            </IconButton>
          </div>
        </div>
      </footer>

      {dragging && (
        <div className="pointer-events-none fixed inset-4 z-40 flex items-center justify-center rounded-[28px] border-2 border-dashed border-lime/70 bg-ink/90 backdrop-blur-sm">
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-lime/10 text-lime">
              <Upload className="h-7 w-7" />
            </div>
            <div className="text-lg font-semibold text-white">Suelta tus canciones aquí</div>
            <div className="mt-2 text-xs text-slate-500">Archivos MP3, WAV u OGG</div>
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed bottom-28 left-1/2 z-50 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-2.5 rounded-xl border border-white/[0.1] bg-[#1a1e29] px-4 py-3 text-[11px] text-slate-200 shadow-2xl">
          <Check className="h-4 w-4 shrink-0 text-lime" />
          <span>{toast}</span>
          <button onClick={() => setToast("")} aria-label="Cerrar aviso" className="ml-2 text-slate-500 hover:text-white"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {newPlaylistOpen && (
        <Modal title="Crear playlist" onClose={() => setNewPlaylistOpen(false)}>
          <form onSubmit={addPlaylist}>
            <label className="mb-2 block text-[11px] font-medium text-slate-400" htmlFor="playlist-name">Nombre de la playlist</label>
            <input
              id="playlist-name"
              autoFocus
              value={newPlaylistName}
              onChange={(event) => setNewPlaylistName(event.target.value)}
              placeholder="Por ejemplo: Para el camino"
              className="w-full rounded-xl border border-white/[0.1] bg-[#0b0d14] px-3.5 py-3 text-[12px] text-white outline-none placeholder:text-slate-600 focus:border-lime/40"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setNewPlaylistOpen(false)} className="rounded-lg px-4 py-2.5 text-[11px] font-semibold text-slate-400 hover:bg-white/[0.05]">Cancelar</button>
              <button type="submit" className="rounded-lg bg-lime px-4 py-2.5 text-[11px] font-bold text-ink hover:bg-[#d6ff80]">Crear playlist</button>
            </div>
          </form>
        </Modal>
      )}

      {editing && (
        <Modal title="Editar canción" onClose={() => setEditing(null)}>
          <form onSubmit={saveTrackEdit}>
            <label className="mb-2 block text-[11px] font-medium text-slate-400" htmlFor="track-title">Título</label>
            <input
              id="track-title"
              autoFocus
              value={editTitle}
              onChange={(event) => setEditTitle(event.target.value)}
              className="mb-4 w-full rounded-xl border border-white/[0.1] bg-[#0b0d14] px-3.5 py-3 text-[12px] text-white outline-none focus:border-lime/40"
            />
            <label className="mb-2 block text-[11px] font-medium text-slate-400" htmlFor="track-artist">Artista</label>
            <input
              id="track-artist"
              value={editArtist}
              onChange={(event) => setEditArtist(event.target.value)}
              className="w-full rounded-xl border border-white/[0.1] bg-[#0b0d14] px-3.5 py-3 text-[12px] text-white outline-none focus:border-lime/40"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg px-4 py-2.5 text-[11px] font-semibold text-slate-400 hover:bg-white/[0.05]">Cancelar</button>
              <button type="submit" className="rounded-lg bg-lime px-4 py-2.5 text-[11px] font-bold text-ink hover:bg-[#d6ff80]">Guardar cambios</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function SidebarLink({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[12px] font-medium transition ${
        active ? "bg-lime/[0.09] text-lime" : "text-slate-400 hover:bg-white/[0.045] hover:text-white"
      }`}
    >
      <span className="[&>svg]:h-[17px] [&>svg]:w-[17px]">{icon}</span>
      {label}
    </button>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-[420px] rounded-[22px] border border-white/[0.08] bg-[#141722] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-white">{title}</h2>
          <button onClick={onClose} aria-label="Cerrar ventana" className="rounded-lg p-1.5 text-slate-500 hover:bg-white/[0.06] hover:text-white"><X className="h-4 w-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
