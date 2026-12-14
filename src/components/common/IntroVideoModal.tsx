import React, { useState, useEffect, useRef } from 'react';
import { Volume2, VolumeX, Play } from 'lucide-react';

interface IntroVideoModalProps {
  onFinish: () => void;
}

/**
 * V6.6 Intro Video Modal:
 * - Starts /magizh_intro.mp4 immediately on website open (NO black circular logo splash screen!)
 * - Uses muted + playsInline + autoPlay for reliable mobile & PWA autoplay
 * - If browser autoplay restrictions block playback, displays a clear tap-to-play fallback
 * - Preserves the original intro video design without redrawing or replacing any brand logo
 */
export const IntroVideoModal: React.FC<IntroVideoModalProps> = ({ onFinish }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Guaranteed mobile autoplay: start muted + playsInline immediately on mount
    video.muted = true;
    video.defaultMuted = true;
    setIsMuted(true);

    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          setIsPlaying(true);
          setNeedsTapToPlay(false);
        })
        .catch(() => {
          // Browser strictly blocked autoplay (e.g. Low Power Mode): show clear tap-to-play fallback
          setIsPlaying(false);
          setNeedsTapToPlay(true);
        });
    }
  }, []);

  const handleManualPlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    setIsMuted(false);
    video
      .play()
      .then(() => {
        setIsPlaying(true);
        setNeedsTapToPlay(false);
      })
      .catch(() => {
        video.muted = true;
        setIsMuted(true);
        video
          .play()
          .then(() => {
            setIsPlaying(true);
            setNeedsTapToPlay(false);
          })
          .catch(() => {
            handleComplete();
          });
      });
  };

  const handleToggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (videoRef.current) {
      const nextMuted = !isMuted;
      videoRef.current.muted = nextMuted;
      setIsMuted(nextMuted);
    }
  };

  const handleScreenTap = () => {
    if (needsTapToPlay) {
      const video = videoRef.current;
      if (video) {
        video.muted = false;
        setIsMuted(false);
        video.play().then(() => {
          setIsPlaying(true);
          setNeedsTapToPlay(false);
        }).catch(() => {});
      }
      return;
    }
    if (videoRef.current && isMuted) {
      videoRef.current.muted = false;
      setIsMuted(false);
    }
  };

  const handleComplete = () => {
    try {
      sessionStorage.setItem('magizh_intro_shown_v65', 'true');
    } catch {}
    onFinish();
  };

  return (
    <div
      data-testid="intro-video-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black overflow-hidden select-none"
      onClick={handleScreenTap}
    >
      {/* Video Container — starts directly into the existing intro video with zero separate logo splash */}
      <div className="relative z-10 w-full h-full flex items-center justify-center bg-black">
        <video
          ref={videoRef}
          data-testid="intro-video-element"
          src="/magizh_intro.mp4"
          autoPlay
          muted
          playsInline
          webkit-playsinline="true"
          x5-playsinline="true"
          preload="auto"
          onPlaying={() => {
            setIsPlaying(true);
            setNeedsTapToPlay(false);
          }}
          onEnded={handleComplete}
          onError={handleComplete}
          className="w-full h-full object-contain bg-black max-h-screen"
        />

        {/* Clear Tap-to-Play Fallback ONLY if browser autoplay is strictly blocked */}
        {needsTapToPlay && (
          <div
            data-testid="intro-video-tap-fallback"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/60 backdrop-blur-xs gap-4 px-6 text-center"
          >
            <button
              type="button"
              onClick={handleManualPlay}
              className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-full bg-gradient-to-r from-emerald-600 to-magizh-800 hover:from-emerald-500 hover:to-magizh-700 text-white font-extrabold text-sm shadow-2xl border border-emerald-400/50 transition-transform active:scale-95 cursor-pointer"
            >
              <Play className="w-5 h-5 fill-white" />
              <span>Tap to Play Intro Video</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleComplete();
              }}
              className="text-xs font-bold text-cream-200 hover:text-white underline cursor-pointer"
            >
              Continue directly to Magizh Shopping →
            </button>
          </div>
        )}

        {/* Minimalist Sound Toggle + Safe Skip Fallback */}
        <div className="absolute top-4 right-4 z-30 flex items-center gap-2">
          {isPlaying && (
            <button
              type="button"
              onClick={handleToggleSound}
              className="p-2 sm:px-3 sm:py-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-md text-xs font-bold border border-white/20 transition-all flex items-center gap-1.5 shadow-lg cursor-pointer"
              aria-label="Sound Toggle"
            >
              {isMuted ? (
                <>
                  <VolumeX className="w-4 h-4 text-amber-400" />
                  <span className="text-[11px] text-amber-200 font-bold">Unmute</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                  <span className="text-[11px] text-emerald-200 font-bold">Audio On</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            data-testid="intro-video-skip-btn"
            onClick={(e) => {
              e.stopPropagation();
              handleComplete();
            }}
            className="px-3 py-1.5 rounded-full bg-black/60 hover:bg-black/85 text-cream-100 backdrop-blur-md text-[11px] font-bold border border-white/20 transition-all shadow-lg cursor-pointer"
          >
            Skip →
          </button>
        </div>
      </div>
    </div>
  );
};
