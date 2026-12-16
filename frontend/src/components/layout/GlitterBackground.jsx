import { useEffect, useRef } from 'react';

/**
 * The signature layer: a field of drifting, twinkling motes and four-point
 * sparkles in mint, gold and pearl, rendered on one canvas behind the UI.
 *
 * Behaviour worth knowing:
 *  - depth parallax: scrolling shifts each mote by its own depth factor, so the
 *    field separates into foreground and background instead of moving as a slab;
 *  - scrolling also "charges" the sparkles, which flare briefly and settle;
 *  - it pauses when the tab is hidden and when the user asks for reduced motion;
 *  - device pixel ratio is capped at 2 so a 4K screen does not melt the GPU.
 */
const PALETTE = ['#7ff0d8', '#b7f7e6', '#f2d79b', '#e0b96f', '#ffffff', '#34d3b8'];

export default function GlitterBackground() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return undefined;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(2, window.devicePixelRatio || 1);
    let motes = [];
    let raf = 0;
    let running = true;
    let scrollTarget = window.scrollY;
    let scrollSmooth = scrollTarget;
    let flare = 0;

    const random = (min, max) => min + Math.random() * (max - min);

    function seed() {
      const density = Math.min(130, Math.max(38, Math.round((width * height) / 15500)));
      motes = Array.from({ length: density }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: random(0.5, 2.2),
        depth: random(0.2, 1.15),
        vx: random(-0.05, 0.05),
        vy: random(-0.16, -0.03),
        phase: Math.random() * Math.PI * 2,
        speed: random(0.35, 1.3),
        color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
        sparkle: Math.random() < 0.2,
        alpha: random(0.22, 0.72),
        drift: random(0.4, 1.6),
      }));
    }

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    }

    function drawDot(mote, x, y, alpha) {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, mote.r * 4.2);
      gradient.addColorStop(0, mote.color);
      gradient.addColorStop(0.35, `${mote.color}88`);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = alpha;
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, mote.r * 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha * 0.95;
      ctx.fillStyle = mote.color;
      ctx.beginPath();
      ctx.arc(x, y, mote.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawSparkle(mote, x, y, alpha, arm) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = mote.color;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x - arm, y);
      ctx.lineTo(x + arm, y);
      ctx.moveTo(x, y - arm);
      ctx.lineTo(x, y + arm);
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.5;
      ctx.beginPath();
      ctx.arc(x, y, arm * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = mote.color;
      ctx.fill();
    }

    function frame(time) {
      if (!running) return;
      scrollSmooth += (scrollTarget - scrollSmooth) * 0.075;
      flare *= 0.955;

      ctx.clearRect(0, 0, width, height);

      for (const mote of motes) {
        mote.x += mote.vx * mote.drift;
        mote.y += mote.vy * mote.drift;

        if (mote.x < -24) mote.x = width + 24;
        if (mote.x > width + 24) mote.x = -24;
        if (mote.y < -40) mote.y = height + 40;

        const shifted = mote.y - scrollSmooth * 0.1 * mote.depth;
        const span = height + 120;
        const y = (((shifted % span) + span) % span) - 60;

        const twinkle = 0.55 + 0.45 * Math.sin(time * 0.0011 * mote.speed + mote.phase);
        const alpha = Math.min(0.95, mote.alpha * twinkle + flare * 0.28 * mote.depth);

        if (mote.sparkle) {
          drawSparkle(mote, mote.x, y, alpha, 2.4 + mote.r * 2.2 + flare * 2.5);
        } else {
          drawDot(mote, mote.x, y, alpha * 0.85);
        }
      }

      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    }

    function onScroll() {
      const next = window.scrollY;
      flare = Math.min(1, flare + Math.min(0.5, Math.abs(next - scrollTarget) / 420));
      scrollTarget = next;
    }

    function onVisibility() {
      running = document.visibilityState === 'visible';
      if (running) {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(frame);
      }
    }

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    if (reduced) {
      // One static, quiet frame: the texture stays, the motion does not.
      frame(0);
      cancelAnimationFrame(raf);
    } else {
      raf = requestAnimationFrame(frame);
    }

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <canvas id="glitter-canvas" ref={canvasRef} aria-hidden="true" />;
}
