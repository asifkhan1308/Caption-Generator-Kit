import React, { useEffect, useRef, useState } from "react";
import { CaptionItem, PresetStyle, VideoMetadata } from "../types";
import { Play, Pause, Loader2, RefreshCw } from "lucide-react";
import { isHighlighted } from "../../shared/afterEffects";
import { drawCaption } from "../../shared/renderCaption";
import { sfxFires } from "../../shared/sfx";
import { playSfx, resumeAudio } from "../lib/audioEngine";
import AdSlot from "./AdSlot";

interface VideoCanvasPreviewProps {
  videoFile: File | null;
  videoUrl: string | null;
  captions: CaptionItem[];
  style: PresetStyle;
  currentTime: number;
  setCurrentTime: (time: number) => void;
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  onVideoLoad: (metadata: VideoMetadata) => void;
  isExporting: boolean;
  exportProgress: number;
  /** Draw a brand watermark (free plan). */
  watermark?: boolean;
}

export default function VideoCanvasPreview({
  videoFile,
  videoUrl,
  captions,
  style,
  currentTime,
  setCurrentTime,
  isPlaying,
  setIsPlaying,
  videoRef,
  canvasRef,
  onVideoLoad,
  isExporting,
  exportProgress,
  watermark = false,
}: VideoCanvasPreviewProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dimensions, setDimensions] = useState({ width: 360, height: 640 });
  const [videoLoaded, setVideoLoaded] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("Loading video player...");
  const [resolvedVideoSrc, setResolvedVideoSrc] = useState<string>("");
  const animationFrameRef = useRef<number | null>(null);
  const lastSfxTimeRef = useRef(0);

  // Sync refs so parent can access
  useEffect(() => {
    if (localVideoRef.current) {
      videoRef.current = localVideoRef.current;
    }
  }, [localVideoRef.current]);

  // Handle source changes robustly without generating multiple temporary object URLs on every render
  useEffect(() => {
    setVideoLoaded(false);
    setLoadingMsg("Processing video source...");

    let url = "";
    if (videoFile) {
      url = URL.createObjectURL(videoFile);
    } else {
      url = videoUrl || "";
    }

    setResolvedVideoSrc(url);

    if (localVideoRef.current) {
      localVideoRef.current.load();
    }

    return () => {
      if (videoFile && url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [videoFile, videoUrl]);

  // Resize canvas according to video aspect ratio and container boundaries
  const resizeCanvas = () => {
    const video = localVideoRef.current;
    const container = containerRef.current;
    if (!video || !container || video.videoWidth === 0) return;

    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;

    const videoAspect = video.videoWidth / video.videoHeight;
    const containerAspect = containerWidth / containerHeight;

    let targetWidth = containerWidth;
    let targetHeight = containerHeight;

    if (videoAspect > containerAspect) {
      // Landscape constrained by width
      targetWidth = containerWidth;
      targetHeight = containerWidth / videoAspect;
    } else {
      // Portrait constrained by height
      targetHeight = containerHeight;
      targetWidth = containerHeight * videoAspect;
    }

    setDimensions({
      width: Math.floor(targetWidth),
      height: Math.floor(targetHeight),
    });
  };

  useEffect(() => {
    window.addEventListener("resize", resizeCanvas);
    return () => window.removeEventListener("resize", resizeCanvas);
  }, []);

  const handleLoadedMetadata = () => {
    const video = localVideoRef.current;
    if (!video) return;

    onVideoLoad({
      name: videoFile ? videoFile.name : "Demo Video.mp4",
      size: videoFile ? videoFile.size : 12400000,
      duration: video.duration,
      width: video.videoWidth,
      height: video.videoHeight,
    });

    resizeCanvas();
    setVideoLoaded(true);
    // A paused, hidden <video> may not decode any frame until it plays;
    // a tiny seek makes the first frame (and first caption) show right away.
    if (video.paused && video.currentTime === 0) {
      try {
        video.currentTime = 0.001;
      } catch {
        // ignore
      }
    }
  };

  // The main rendering loop on the Canvas
  useEffect(() => {
    let active = true;

    const renderLoop = () => {
      if (!active) return;

      const video = localVideoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || !videoLoaded) {
        animationFrameRef.current = requestAnimationFrame(renderLoop);
        return;
      }

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      // Preview renders at display size; export renders at the source video's
      // native resolution (long edge capped at 1920px) for a crisp master.
      let targetW = dimensions.width;
      let targetH = dimensions.height;
      if (isExporting && video.videoWidth > 0 && video.videoHeight > 0) {
        const cap = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
        // even dimensions keep video encoders happy
        targetW = Math.round((video.videoWidth * cap) / 2) * 2;
        targetH = Math.round((video.videoHeight * cap) / 2) * 2;
      }
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const cw = canvas.width;
      const ch = canvas.height;
      // Style values in raw pixels were tuned against the on-screen preview;
      // scale them so exports look identical at higher resolution.
      const px = ch / Math.max(1, dimensions.height);

      // 1. Draw current video frame onto canvas
      try {
        ctx.drawImage(video, 0, 0, cw, ch);
      } catch (err) {
        // Log once or ignore to avoid spamming, but prevent halting render loop
        console.warn("Could not draw video frame onto canvas", err);
      }

      // 2. Find the active caption matching current timestamp
      const time = video.currentTime;
      if (!isExporting) {
        setCurrentTime(time);
      }

      // Caption sound effects: fire once as playback crosses a caption's
      // start. Seeks and paused frames never trigger.
      const lastT = lastSfxTimeRef.current;
      lastSfxTimeRef.current = time;
      if (!video.paused && style.sfxType && style.sfxType !== "none" && time > lastT && time - lastT < 0.5) {
        const from = lastT <= 0.01 ? -1 : lastT;
        for (const c of captions) {
          if (c.start >= from && c.start < time && sfxFires(style, isHighlighted(c.text, style.highlightTriggerWords))) {
            playSfx(style.sfxType, style.sfxVolume ?? 0.6);
          }
        }
      }

      const activeCaption = captions.find(
        (c) => time >= c.start && time <= c.end
      );

      // 3. Render captions if active
      if (activeCaption) {
        drawCaption(ctx, activeCaption, time, style, cw, ch, px);
      }

      // 4. Free-plan watermark (always drawn last, above captions)
      if (watermark) {
        const wmSize = Math.max(11, Math.round(Math.min(cw, ch) * 0.032));
        ctx.save();
        ctx.font = `600 ${wmSize}px -apple-system, "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.shadowColor = "rgba(0,0,0,0.6)";
        ctx.shadowBlur = wmSize * 0.4;
        ctx.fillStyle = "rgba(255,255,255,0.72)";
        ctx.fillText("Made with Caption Studio Pro", cw - wmSize * 0.9, ch - wmSize * 0.9);
        ctx.restore();
      }

      animationFrameRef.current = requestAnimationFrame(renderLoop);
    };

    renderLoop();

    return () => {
      active = false;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [dimensions, videoLoaded, captions, style, isExporting, watermark]);

  const togglePlayback = () => {
    const video = localVideoRef.current;
    if (!video || !videoLoaded || isExporting) return;

    if (isPlaying) {
      video.pause();
      setIsPlaying(false);
    } else {
      void resumeAudio();
      video.play().catch(console.error);
      setIsPlaying(true);
    }
  };

  const formatTime = (time: number) => {
    if (isNaN(time)) return "00:00.00";
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    const ms = Math.floor((time % 1) * 100);
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}.${ms.toString().padStart(2, "0")}`;
  };

  return (
    <div className="flex flex-col items-center justify-between w-full h-full bg-[#1C1C1E]/90 backdrop-blur-2xl rounded-2xl border border-white/[0.08] p-4 md:p-5 overflow-hidden select-none shadow-[0_24px_48px_-12px_rgba(0,0,0,0.6)]">
      {/* Top Studio Viewer Header */}
      <div className="w-full flex items-center justify-between mb-3 px-1">
        <div className="flex items-center gap-2 text-xs text-[#86868B] font-medium">
          <span className="text-[#F5F5F7] font-semibold">Canvas Viewer</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[11px]">
            {dimensions.width} × {dimensions.height}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-[#86868B]">
          <span>30 fps</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#F5F5F7] font-medium capitalize">{style.animationType || "pop"} transition</span>
        </div>
      </div>

      {/* Dynamic Canvas Container */}
      <div
        ref={containerRef}
        className="relative flex items-center justify-center w-full flex-1 min-h-[340px] overflow-hidden rounded-xl bg-[#000000] ring-1 ring-white/[0.07] shadow-inner"
      >
        {/* Hidden video element that sources the frames */}
        <video
          ref={localVideoRef}
          src={resolvedVideoSrc || undefined}
          crossOrigin="anonymous"
          preload="auto"
          playsInline
          className="hidden"
          onLoadedMetadata={handleLoadedMetadata}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
        />

        {/* High-Performance Rendering Canvas */}
        {videoLoaded && (
          <canvas
            ref={canvasRef}
            onClick={togglePlayback}
            className="cursor-pointer max-w-full max-h-full aspect-video md:aspect-[9/16] bg-black rounded-lg shadow-[0_12px_36px_rgba(0,0,0,0.85)] ring-1 ring-white/10 transition-opacity duration-200"
            style={{ width: dimensions.width, height: dimensions.height }}
            id="video-caption-canvas"
          />
        )}

        {/* Loader Overlays */}
        {!videoLoaded && (
          <div className="flex flex-col items-center space-y-3 p-6 text-center">
            <Loader2 className="w-8 h-8 text-[#0A84FF] animate-spin" id="canvas-loading-icon" />
            <p className="text-[#86868B] font-medium text-xs tracking-tight">{loadingMsg}</p>
          </div>
        )}

        {/* Play/Pause Apple Glass Overlay */}
        {videoLoaded && !isPlaying && !isExporting && (
          <button
            onClick={togglePlayback}
            aria-label="Play video"
            className="absolute flex items-center justify-center w-16 h-16 rounded-full bg-black/55 text-white backdrop-blur-xl border border-white/20 shadow-[0_8px_32px_rgba(0,0,0,0.5)] hover:bg-black/70 hover:scale-105 active:scale-95 transition-all duration-150 cursor-pointer"
            id="canvas-play-btn"
          >
            <Play className="w-7 h-7 fill-white ml-1" />
          </button>
        )}

        {/* Export Progress Apple Sheet Overlay */}
        {isExporting && (
          <div className="absolute inset-0 bg-black/80 backdrop-blur-2xl flex flex-col items-center justify-center p-6 text-center z-10">
            <div className="w-12 h-12 rounded-2xl bg-[#0A84FF]/15 border border-[#0A84FF]/30 flex items-center justify-center mb-4">
              <RefreshCw className="w-6 h-6 text-[#0A84FF] animate-spin" />
            </div>
            <h3 className="text-base font-semibold text-[#F5F5F7] tracking-tight">Rendering 1080p Master</h3>
            <p className="text-xs text-[#86868B] max-w-xs mt-1.5 mb-6 leading-relaxed">
              Encoding frame-accurate captions and transitions directly from the canvas stream. Keep this window active.
            </p>
            <div className="w-64 h-1.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0A84FF] rounded-full transition-all duration-200"
                style={{ width: `${exportProgress}%` }}
              />
            </div>
            <span className="text-xs font-mono tabular-nums font-medium text-[#F5F5F7] mt-2.5">
              {exportProgress}% completed
            </span>
            <AdSlot placement="export" className="mt-5 max-w-xs" />
          </div>
        )}
      </div>

      {/* QuickTime-Style Transport Bar */}
      <div className="w-full flex items-center gap-3.5 mt-3.5 bg-[#2C2C2E]/75 backdrop-blur-xl border border-white/[0.08] px-3.5 py-2.5 rounded-xl">
        <button
          onClick={togglePlayback}
          disabled={!videoLoaded || isExporting}
          aria-label={isPlaying ? "Pause" : "Play"}
          className="flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-white/15 text-[#F5F5F7] transition-all duration-150 active:scale-95 disabled:opacity-40 disabled:pointer-events-none cursor-pointer shrink-0"
          id="toolbar-play-toggle-btn"
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        {/* Current Playhead Timestamp */}
        <span className="text-xs font-mono tabular-nums font-medium text-[#F5F5F7] select-none shrink-0">
          {formatTime(currentTime)}
        </span>

        {/* Precision Scrubber */}
        <div className="flex-1 flex items-center">
          <input
            type="range"
            min={0}
            max={localVideoRef.current?.duration || 100}
            step={0.01}
            value={currentTime}
            onChange={(e) => {
              const video = localVideoRef.current;
              if (video && !isExporting) {
                const targetTime = parseFloat(e.target.value);
                video.currentTime = targetTime;
                setCurrentTime(targetTime);
              }
            }}
            disabled={!videoLoaded || isExporting}
            className="w-full apple-slider cursor-pointer focus:outline-none disabled:opacity-40"
            id="toolbar-timeline-scrubber"
          />
        </div>

        {/* Total Duration Timestamp */}
        <span className="text-xs font-mono tabular-nums text-[#86868B] select-none shrink-0">
          {formatTime(localVideoRef.current?.duration || 0)}
        </span>
      </div>
    </div>
  );
}
