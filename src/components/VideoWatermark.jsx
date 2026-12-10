import { useEffect, useRef } from "react";
import LogoMark from "./LogoMark.jsx";
import { BRAND } from "../config.js";

/**
 * A video with a small "ranilix.com" badge in the corner, shown on every Drive video and shared video.
 * The file itself isn't changed. When someone presses the player's fullscreen button, the whole box
 * (video + badge) goes fullscreen instead of the bare video, so the badge stays visible there too
 * (on iPhone the system player takes over fullscreen and can't show it).
 */
export default function WatermarkedVideo({ className = "", boxClassName = "", children, caption = "", ...videoProps }) {
  const box = useRef(null);
  const video = useRef(null);
  useEffect(() => {
    const v = video.current;
    const onFs = () => {
      if (document.fullscreenElement === v && box.current?.requestFullscreen) {
        document.exitFullscreen().then(() => box.current.requestFullscreen()).catch(() => {});
      }
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  return (
    <div ref={box} className={`relative w-full bg-black [&:fullscreen]:grid [&:fullscreen]:place-items-center ${boxClassName}`}>
      <video ref={video} className={`${className} [:fullscreen_&]:max-h-screen`} {...videoProps}>{children}</video>
      <a href={`https://${BRAND.domain}`} target="_blank" rel="noopener noreferrer" dir="ltr"
        className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-[#0a1033]/55 py-1 pe-3 ps-1 text-[13px] font-extrabold text-white/95 shadow-lg backdrop-blur-sm transition hover:bg-[#0a1033]/80 sm:text-sm"
        style={{ fontFamily: "'Plus Jakarta Sans', Inter, sans-serif" }}>
        <LogoMark size={22} className="rounded-md" />
        {BRAND.domain}
      </a>
      {caption && (
        <p dir="auto" className="pointer-events-none absolute inset-x-0 bottom-14 mx-auto w-fit max-w-[90%] rounded-lg bg-black/75 px-3 py-1.5 text-center text-base font-semibold leading-snug text-white [unicode-bidi:plaintext] sm:text-lg [:fullscreen_&]:bottom-20 [:fullscreen_&]:text-2xl">
          {caption}
        </p>
      )}
    </div>
  );
}
