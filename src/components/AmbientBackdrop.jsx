import { useEffect, useRef } from 'react';
import { useApp } from '../state/store';

function hexToRgb(hex) {
  const clean = (hex || '#0F9C8F').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export default function AmbientBackdrop({ variant = 'app' }) {
  const { state } = useApp();
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isDark = state.theme === 'dark';

    const style = getComputedStyle(document.documentElement);
    const tealRgb = hexToRgb(style.getPropertyValue('--teal').trim() || '#0F9C8F');
    const cyanRgb = hexToRgb(style.getPropertyValue('--cyan').trim() || '#22D3EE');

    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // 3D Terrain Wave Grid (perspective projected)
    const COLS = 22;
    const ROWS = 14;
    const GRID_W = 1900;
    const GRID_D = 1200;

    // 3D Floating Polyhedron (Octahedron / Icosa-style wireframe + orbital nodes)
    const phi = (1 + Math.sqrt(5)) / 2;
    const rawVerts = [
      [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
      [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
      [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
    ].map(([x, y, z]) => {
      const len = Math.hypot(x, y, z);
      return [x / len, y / len, z / len];
    });

    const edges = [];
    for (let i = 0; i < rawVerts.length; i++) {
      for (let j = i + 1; j < rawVerts.length; j++) {
        const d = Math.hypot(
          rawVerts[i][0] - rawVerts[j][0],
          rawVerts[i][1] - rawVerts[j][1],
          rawVerts[i][2] - rawVerts[j][2]
        );
        if (d < 1.15) edges.push([i, j]);
      }
    }

    // 3D Floating Particle Constellation
    const particles = Array.from({ length: 42 }, (_, idx) => ({
      x: (Math.sin(idx * 19.3) * 0.5) * 1400,
      y: (Math.cos(idx * 11.7) * 0.5) * 800,
      z: (idx / 42) * 700 + 120,
      r: (idx % 3) + 1.2,
      speed: 0.22 + (idx % 5) * 0.08,
    }));

    let mouseX = 0;
    let mouseY = 0;
    const onMove = (e) => {
      mouseX = (e.clientX / Math.max(1, width) - 0.5) * 2;
      mouseY = (e.clientY / Math.max(1, height) - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('resize', resize);

    let rafId = 0;
    let t = 0;

    const project = (x, y, z, fov = 620) => {
      const depth = fov + z;
      if (depth <= 20) return null;
      const scale = fov / depth;
      return {
        x: width * 0.5 + x * scale,
        y: height * 0.5 + y * scale,
        scale,
        z,
      };
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      if (!prefersReduced) t += 0.011;

      const camTiltX = mouseY * 0.08;
      const camTiltY = mouseX * 0.08;

      // 1. 3D Undulating Terrain Mesh in lower half
      const projectedGrid = [];
      for (let r = 0; r < ROWS; r++) {
        const rowPts = [];
        const zNorm = r / (ROWS - 1);
        const z = 140 + zNorm * GRID_D;
        for (let c = 0; c < COLS; c++) {
          const xNorm = c / (COLS - 1) - 0.5;
          const x = xNorm * GRID_W + camTiltY * 140;
          const wave =
            Math.sin(c * 0.48 + t * 1.4) * 34 +
            Math.cos(r * 0.55 - t * 1.1) * 28;
          const y = 210 + wave + zNorm * 140 + camTiltX * 90;
          rowPts.push(project(x, y, z, 650));
        }
        projectedGrid.push(rowPts);
      }

      const lineAlphaBase = isDark ? 0.16 : 0.12;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const p = projectedGrid[r][c];
          if (!p) continue;
          const fade = Math.max(0, 1 - r / ROWS) * 0.95;

          if (c < COLS - 1) {
            const pr = projectedGrid[r][c + 1];
            if (pr) {
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(pr.x, pr.y);
              ctx.strokeStyle = `rgba(${cyanRgb[0]},${cyanRgb[1]},${cyanRgb[2]},${(lineAlphaBase * fade).toFixed(3)})`;
              ctx.lineWidth = 1;
              ctx.stroke();
            }
          }
          if (r < ROWS - 1) {
            const pd = projectedGrid[r + 1][c];
            if (pd) {
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(pd.x, pd.y);
              ctx.strokeStyle = `rgba(${tealRgb[0]},${tealRgb[1]},${tealRgb[2]},${(lineAlphaBase * fade * 0.85).toFixed(3)})`;
              ctx.lineWidth = 1;
              ctx.stroke();
            }
          }

          if ((r + c) % 2 === 0) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(1, 2.2 * p.scale), 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${cyanRgb[0]},${cyanRgb[1]},${cyanRgb[2]},${((isDark ? 0.42 : 0.28) * fade).toFixed(3)})`;
            ctx.fill();
          }
        }
      }

      // 2. 3D Rotating Icosahedron Wireframe (upper-right ambient sculpture)
      const polyCenterX = variant === 'login' ? width * 0.74 : width * 0.82;
      const polyCenterY = variant === 'login' ? height * 0.26 : height * 0.24;
      const polyRadius = Math.min(width, height) * 0.16;
      const rotY = t * 0.45 + camTiltY * 1.4;
      const rotX = t * 0.28 + camTiltX * 1.4;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      const polyProj = rawVerts.map(([vx, vy, vz]) => {
        // Rotate around Y then X
        const x1 = vx * cosY - vz * sinY;
        const z1 = vx * sinY + vz * cosY;
        const y2 = vy * cosX - z1 * sinX;
        const z2 = vy * sinX + z1 * cosX;
        const scale = 3.2 / (3.2 + z2);
        return {
          x: polyCenterX + x1 * polyRadius * scale,
          y: polyCenterY + y2 * polyRadius * scale,
          z: z2,
          scale,
        };
      });

      edges.forEach(([i, j]) => {
        const a = polyProj[i];
        const b = polyProj[j];
        const depthAlpha = Math.max(0.05, Math.min(0.32, (1.4 - (a.z + b.z) * 0.35) * (isDark ? 0.18 : 0.13)));
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = `rgba(${cyanRgb[0]},${cyanRgb[1]},${cyanRgb[2]},${depthAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      });

      polyProj.forEach((p) => {
        const alpha = Math.max(0.08, Math.min(0.6, (1.3 - p.z * 0.4) * (isDark ? 0.35 : 0.25)));
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5 * p.scale, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${tealRgb[0]},${tealRgb[1]},${tealRgb[2]},${alpha.toFixed(3)})`;
        ctx.fill();
      });

      // 3. Drifting 3D depth particles
      particles.forEach((pt, idx) => {
        if (!prefersReduced) {
          pt.z -= pt.speed;
          if (pt.z < 60) pt.z = 780;
        }
        const p = project(pt.x + camTiltY * 90, pt.y + camTiltX * 70, pt.z, 540);
        if (!p || p.x < -20 || p.x > width + 20 || p.y < -20 || p.y > height + 20) return;
        const alpha = Math.max(0.04, Math.min(0.55, (1 - pt.z / 820) * (isDark ? 0.42 : 0.25)));
        const rgb = idx % 2 === 0 ? cyanRgb : tealRgb;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.8, pt.r * p.scale), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
        ctx.fill();
      });

      if (!prefersReduced) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('resize', resize);
    };
  }, [state.theme, state.accent, variant]);

  return (
    <div className={'ambient-bg ambient-' + variant} aria-hidden="true">
      <div className="ambient-perspective-floor" />
      <canvas ref={canvasRef} className="ambient-canvas" />
      <div className="ambient-orb orb-1" />
      <div className="ambient-orb orb-2" />
      <div className="ambient-orb orb-3" />
    </div>
  );
}
