import { useEffect, useRef } from 'react';
import { useApp } from '../state/store';

// Strictly teal and cyan palette (no blue or purple)
const TEAL_DARK = [15, 156, 143];
const CYAN_DARK = [34, 211, 238];
const HIGHLIGHT_DARK = [215, 252, 250];

// Deeper, richer teal & cyan tones for Light Mode so nodes and lines read clearly
const TEAL_LIGHT = [11, 118, 108];
const CYAN_LIGHT = [8, 154, 172];
const HIGHLIGHT_LIGHT = [165, 243, 252];

function rgba(rgb, a) {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a.toFixed(3)})`;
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
    const TEAL = isDark ? TEAL_DARK : TEAL_LIGHT;
    const CYAN = isDark ? CYAN_DARK : CYAN_LIGHT;
    const HIGHLIGHT = isDark ? HIGHLIGHT_DARK : HIGHLIGHT_LIGHT;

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

    // Stratified 3D grid across edge-to-edge & corner-to-corner (-0.58..0.58)
    // and across 3 depth strata so there are no empty patches or center clumps.
    const COLS = 9;
    const ROWS = 6;
    const SIZE_TIERS = [2.2, 3.2, 4.4];
    const nodes = [];

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        const jx = Math.sin(idx * 17.3 + 1.1) * 0.34;
        const jy = Math.cos(idx * 23.7 + 2.4) * 0.34;
        const jz = Math.sin(idx * 31.1 + 0.7);

        const nx = ((c + 0.5 + jx) / COLS - 0.5) * 1.16;
        const ny = ((r + 0.5 + jy) / ROWS - 0.5) * 1.16;
        const zBand = ((idx % 3) / 2) * 340 + jz * 75;

        nodes.push({
          id: idx,
          nx,
          ny,
          baseZ: 140 + zBand,
          size: SIZE_TIERS[idx % SIZE_TIERS.length],
          isCyan: (r + c) % 2 === 0,
          driftAmp: 7 + (idx % 4) * 3.5,
          driftSpeed: 0.45 + (idx % 5) * 0.14,
          phase: idx * 0.93,
          pulseGlow: 0,
        });
      }
    }

    // Build an even connected web: connect each node to its nearest neighbors in 3D
    const edges = [];
    const edgeSet = new Set();
    const adj = Array.from({ length: nodes.length }, () => []);

    nodes.forEach((a) => {
      const neighbors = nodes
        .filter((b) => b.id !== a.id)
        .map((b) => {
          const dx = (a.nx - b.nx) * 1.5;
          const dy = a.ny - b.ny;
          const dz = (a.baseZ - b.baseZ) / 900;
          return { b, dist: Math.hypot(dx, dy, dz) };
        })
        .sort((u, v) => u.dist - v.dist)
        .slice(0, 3);

      neighbors.forEach(({ b, dist }) => {
        if (dist > 0.46) return;
        const lo = Math.min(a.id, b.id);
        const hi = Math.max(a.id, b.id);
        const key = `${lo}-${hi}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          const edgeIdx = edges.length;
          edges.push({ a: nodes[lo], b: nodes[hi] });
          adj[lo].push({ edgeIdx, nextId: hi, dir: 1 });
          adj[hi].push({ edgeIdx, nextId: lo, dir: -1 });
        }
      });
    });

    // Distribute cyan light pulses evenly across the whole network
    const pulseCount = Math.min(34, Math.max(16, Math.floor(edges.length * 0.42)));
    const pulses = Array.from({ length: pulseCount }, (_, i) => {
      const edgeIdx = Math.floor((i / pulseCount) * edges.length);
      return {
        edgeIdx,
        dir: i % 2 === 0 ? 1 : -1,
        progress: (i * 0.37) % 1,
        speed: 0.0042 + (i % 4) * 0.0012,
      };
    });

    let mouseX = 0;
    let mouseY = 0;
    let smoothX = 0;
    let smoothY = 0;

    const onMove = (e) => {
      mouseX = (e.clientX / Math.max(1, width) - 0.5) * 2;
      mouseY = (e.clientY / Math.max(1, height) - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('resize', resize);

    let rafId = 0;
    let t = 0;
    const FOV = 680;

    const projectNode = (n) => {
      const driftY = Math.sin(t * n.driftSpeed + n.phase) * n.driftAmp;
      const worldX = n.nx * width * 1.18;
      const worldY = n.ny * height * 1.18 + driftY;
      const worldZ = n.baseZ;

      const depth = FOV + worldZ;
      if (depth <= 40) return null;
      const scale = FOV / depth;

      const parallax = scale * 26;
      const px = width * 0.5 + worldX * scale - smoothX * parallax;
      const py = height * 0.5 + worldY * scale - smoothY * parallax;

      const depthFade = Math.max(0.16, Math.min(1, 1.15 - worldZ / 560));

      return { x: px, y: py, z: worldZ, scale, depthFade };
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      if (!prefersReduced) {
        t += 0.015;
        smoothX += (mouseX - smoothX) * 0.05;
        smoothY += (mouseY - smoothY) * 0.05;
      }

      const projected = new Array(nodes.length);
      for (let i = 0; i < nodes.length; i++) {
        if (!prefersReduced) nodes[i].pulseGlow *= 0.94;
        projected[i] = projectNode(nodes[i]);
      }

      // 1. Thin, soft, semi-transparent connecting web lines
      for (let i = 0; i < edges.length; i++) {
        const edge = edges[i];
        const pa = projected[edge.a.id];
        const pb = projected[edge.b.id];
        if (!pa || !pb) continue;

        const fade = Math.min(pa.depthFade, pb.depthFade);
        const alpha = (isDark ? 0.17 : 0.24) * fade;
        const grad = ctx.createLinearGradient(pa.x, pa.y, pb.x, pb.y);
        grad.addColorStop(0, rgba(edge.a.isCyan ? CYAN : TEAL, alpha));
        grad.addColorStop(1, rgba(edge.b.isCyan ? CYAN : TEAL, alpha));

        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = Math.max(0.65, ((pa.scale + pb.scale) * 0.5) * (isDark ? 0.95 : 1.05));
        ctx.stroke();
      }

      // 2. Small bright cyan pulses traveling node-to-node across the entire web
      if (edges.length > 0) {
        for (let i = 0; i < pulses.length; i++) {
          const p = pulses[i];
          const edge = edges[p.edgeIdx];
          if (!edge) continue;

          if (!prefersReduced) {
            p.progress += p.speed;
            if (p.progress >= 1) {
              const arrivedNode = p.dir === 1 ? edge.b : edge.a;
              arrivedNode.pulseGlow = 0.75;

              const choices = adj[arrivedNode.id].filter((c) => c.edgeIdx !== p.edgeIdx);
              const pool = choices.length > 0 ? choices : adj[arrivedNode.id];
              if (pool.length > 0) {
                const pick = pool[Math.floor(Math.random() * pool.length)];
                p.edgeIdx = pick.edgeIdx;
                p.dir = pick.dir;
              }
              p.progress = 0;
            }
          }

          const startNode = p.dir === 1 ? edge.a : edge.b;
          const endNode = p.dir === 1 ? edge.b : edge.a;
          const pa = projected[startNode.id];
          const pb = projected[endNode.id];
          if (!pa || !pb) continue;

          const px = pa.x + (pb.x - pa.x) * p.progress;
          const py = pa.y + (pb.y - pa.y) * p.progress;
          const pScale = pa.scale + (pb.scale - pa.scale) * p.progress;
          const fade = pa.depthFade + (pb.depthFade - pa.depthFade) * p.progress;

          const tail = Math.max(0, p.progress - 0.22);
          const tx = pa.x + (pb.x - pa.x) * tail;
          const ty = pa.y + (pb.y - pa.y) * tail;

          const trailGrad = ctx.createLinearGradient(tx, ty, px, py);
          trailGrad.addColorStop(0, rgba(CYAN, 0));
          trailGrad.addColorStop(1, rgba(CYAN, (isDark ? 0.52 : 0.62) * fade));
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(px, py);
          ctx.strokeStyle = trailGrad;
          ctx.lineWidth = Math.max(0.9, 1.6 * pScale);
          ctx.stroke();

          const glowR = 6.5 * pScale;
          const orb = ctx.createRadialGradient(px, py, 0, px, py, glowR);
          orb.addColorStop(0, isDark ? `rgba(220,253,255,${(0.9 * fade).toFixed(3)})` : rgba(CYAN, 0.95 * fade));
          orb.addColorStop(0.45, rgba(CYAN, (isDark ? 0.55 : 0.5) * fade));
          orb.addColorStop(1, rgba(CYAN, 0));
          ctx.beginPath();
          ctx.arc(px, py, glowR, 0, Math.PI * 2);
          ctx.fillStyle = orb;
          ctx.fill();
        }
      }

      // 3. Depth-sorted glowing 3D teal & cyan spheres
      const order = nodes
        .map((n, idx) => ({ n, p: projected[idx] }))
        .filter((item) => item.p)
        .sort((a, b) => b.p.z - a.p.z);

      for (let i = 0; i < order.length; i++) {
        const { n, p } = order[i];
        const rgb = n.isCyan ? CYAN : TEAL;
        const boost = n.pulseGlow * 0.4;
        const r = (n.size + boost * 1.4) * p.scale;

        const haloR = r * 3.8;
        const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, haloR);
        halo.addColorStop(0, rgba(rgb, ((isDark ? 0.28 : 0.24) + boost * 0.22) * p.depthFade));
        halo.addColorStop(1, rgba(rgb, 0));
        ctx.beginPath();
        ctx.arc(p.x, p.y, haloR, 0, Math.PI * 2);
        ctx.fillStyle = halo;
        ctx.fill();

        const sphereGrad = ctx.createRadialGradient(
          p.x - r * 0.32,
          p.y - r * 0.32,
          r * 0.1,
          p.x,
          p.y,
          r
        );
        sphereGrad.addColorStop(0, rgba(HIGHLIGHT, Math.min(0.95, (isDark ? 0.65 : 0.85) + boost) * p.depthFade));
        sphereGrad.addColorStop(0.45, rgba(rgb, Math.min(0.92, (isDark ? 0.62 : 0.78) + boost) * p.depthFade));
        sphereGrad.addColorStop(1, rgba(TEAL, ((isDark ? 0.28 : 0.45) + boost * 0.3) * p.depthFade));

        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.2, r), 0, Math.PI * 2);
        ctx.fillStyle = sphereGrad;
        ctx.fill();
      }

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
  }, [state.theme, variant]);

  return (
    <div className={'ambient-bg ambient-' + variant} aria-hidden="true">
      <div className="ambient-cyan-wash" />
      <canvas ref={canvasRef} className="ambient-canvas" />
    </div>
  );
}
