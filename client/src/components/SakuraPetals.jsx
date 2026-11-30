import React, { useEffect, useRef } from 'react';

export default function SakuraPetals({ theme = 'sakura', intense = false }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (prefersReducedMotion) return;

    let animId = null;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncSize();
    window.addEventListener('resize', syncSize);

    const count = intense ? 24 : 14;
    const particles = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: theme === 'sakura' ? 5 + Math.random() * 6 : 1.5 + Math.random() * 2.5,
      speedY: theme === 'sakura' ? 0.35 + Math.random() * 0.55 : -(0.18 + Math.random() * 0.32),
      speedX: theme === 'sakura' ? -0.25 + Math.random() * 0.6 : -0.15 + Math.random() * 0.3,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.018,
      swayPhase: Math.random() * Math.PI * 2,
      opacity: theme === 'sakura' ? 0.25 + Math.random() * 0.35 : 0.14 + Math.random() * 0.28,
    }));

    const drawPetal = (p) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.globalAlpha = p.opacity;

      ctx.beginPath();
      ctx.moveTo(0, -p.size);
      ctx.bezierCurveTo(p.size * 0.85, -p.size * 0.5, p.size * 0.75, p.size * 0.65, 0, p.size);
      ctx.bezierCurveTo(-p.size * 0.75, p.size * 0.65, -p.size * 0.85, -p.size * 0.5, 0, -p.size);
      ctx.fillStyle = p.opacity > 0.45 ? '#F2B5C0' : '#F8D4DA';
      ctx.fill();
      ctx.restore();
    };

    const drawEmber = (p) => {
      ctx.globalAlpha = p.opacity;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = '#E11D48';
      ctx.fill();
      ctx.globalAlpha = 1;
    };

    const render = () => {
      if (document.hidden) {
        animId = null;
        return;
      }
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.swayPhase += 0.015;
        p.x += p.speedX + Math.sin(p.swayPhase) * 0.28;
        p.y += p.speedY;
        p.angle += p.spin;

        if (p.x > width + 20) p.x = -20;
        if (p.x < -20) p.x = width + 20;

        if (theme === 'sakura') {
          if (p.y > height + 20) {
            p.y = -20;
            p.x = Math.random() * width;
          }
          drawPetal(p);
        } else {
          if (p.y < -20) {
            p.y = height + 20;
            p.x = Math.random() * width;
          }
          drawEmber(p);
        }
      }
      animId = requestAnimationFrame(render);
    };

    const onVisibility = () => {
      if (!document.hidden && animId === null) {
        animId = requestAnimationFrame(render);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    animId = requestAnimationFrame(render);

    return () => {
      if (animId !== null) cancelAnimationFrame(animId);
      window.removeEventListener('resize', syncSize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [theme, intense]);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <div
        className={`absolute inset-0 transition-opacity duration-500 ${
          theme === 'sakura' ? 'sakura-backdrop' : 'crimson-backdrop'
        }`}
      />
      {/* Subtle Japanese sumi-e branch silhouette in Sakura theme */}
      {theme === 'sakura' && (
        <svg
          className="absolute -top-6 -right-10 w-80 h-64 opacity-[0.07] text-[#5C1E2B]"
          viewBox="0 0 320 240"
          fill="none"
        >
          <path
            d="M320 20 C250 55, 210 70, 145 95 C105 110, 70 115, 35 140 M210 70 C190 40, 165 25, 130 15 M155 92 C140 120, 120 140, 95 160"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <circle cx="130" cy="15" r="7" fill="#C87D87" />
          <circle cx="145" cy="24" r="5" fill="#C87D87" />
          <circle cx="95" cy="160" r="6" fill="#C87D87" />
          <circle cx="35" cy="140" r="8" fill="#C87D87" />
        </svg>
      )}
      <canvas ref={canvasRef} className="w-full h-full" />
    </div>
  );
}
