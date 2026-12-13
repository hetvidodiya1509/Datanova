import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const CARD_SELECTOR = [
  '.card',
  '.stat-card',
  '.model-card',
  '.queue-item',
  '.team-card',
  '.tpl-card',
  '.clean-side',
  '.dataset-mini',
  '.dropzone',
  '.pricing-card',
  '.compare-card',
  '.faq-card',
  '.pipeline-step',
  '.login-card-surface',
  '.notif-popup-card',
].join(', ');

const INTERACTIVE_SELECTOR = [
  'button:not(:disabled)',
  'a[href]',
  'a',
  '[role="button"]',
  '.nav-item',
  '.tab-btn',
  '.pg-btn',
  '.sidebar-cta',
  '.card-clickable',
  '.pipeline-step',
  '.account-type-card',
  '.topbar-plan-pill',
  '.icon-btn',
  '.faq-q',
  '.login-role-opt',
  '.notif-item.clickable',
].join(', ');

const INPUT_SELECTOR = [
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"])',
  'textarea',
  'select',
  '[contenteditable="true"]',
].join(', ');

export default function PointerEffects() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;

    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarseMq = window.matchMedia('(hover: none), (pointer: coarse)');

    const evaluate = () => {
      const ok = !motionMq.matches && !coarseMq.matches;
      setEnabled(ok);
      document.documentElement.classList.toggle('has-custom-cursor', ok);
    };

    evaluate();

    const onTouch = () => {
      setEnabled(false);
      document.documentElement.classList.remove('has-custom-cursor');
    };

    motionMq.addEventListener?.('change', evaluate);
    coarseMq.addEventListener?.('change', evaluate);
    window.addEventListener('touchstart', onTouch, { passive: true, once: true });

    return () => {
      document.documentElement.classList.remove('has-custom-cursor');
      motionMq.removeEventListener?.('change', evaluate);
      coarseMq.removeEventListener?.('change', evaluate);
      window.removeEventListener('touchstart', onTouch);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;

    const hexPos = document.getElementById('dn-cursor-hex');
    const hexSvg = document.getElementById('dn-cursor-hex-svg');
    const glow = document.getElementById('dn-pointer-glow');
    if (!hexPos || !hexSvg || !glow) return undefined;

    let visible = false;
    let overInput = false;
    let isInteractive = false;
    let activeCard = null;
    let clickTimer = 0;
    let rotAngle = 0;
    let currentSpeed = 30; // 30 deg/s = 1 full rotation in 12s
    let lastTime = performance.now();
    let rafId = 0;

    const clearActiveCard = () => {
      if (activeCard) {
        activeCard.style.setProperty('--spot-alpha', '0');
        activeCard = null;
      }
    };

    const setVisibility = (show) => {
      visible = show;
      hexPos.style.opacity = show && !overInput ? '1' : '0';
      glow.style.opacity = show ? '1' : '0';
    };

    const updateTargetState = (target) => {
      if (!(target instanceof Element)) {
        overInput = false;
        isInteractive = false;
        clearActiveCard();
        hexPos.classList.remove('is-hover-interactive');
        hexPos.style.opacity = visible ? '1' : '0';
        return;
      }

      const inInput = Boolean(target.closest(INPUT_SELECTOR));
      overInput = inInput;

      const card = target.closest(CARD_SELECTOR);
      if (activeCard && activeCard !== card) {
        activeCard.style.setProperty('--spot-alpha', '0');
      }
      activeCard = card;

      isInteractive = !inInput && Boolean(target.closest(INTERACTIVE_SELECTOR));
      hexPos.classList.toggle('is-hover-interactive', isInteractive);
      hexPos.style.opacity = visible && !overInput ? '1' : '0';
    };

    const onMouseMove = (e) => {
      const x = e.clientX;
      const y = e.clientY;
      if (!visible) setVisibility(true);

      // Zero-lag direct transform update from mousemove coordinates
      hexPos.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
      glow.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;

      updateTargetState(e.target);

      if (activeCard) {
        const rect = activeCard.getBoundingClientRect();
        activeCard.style.setProperty('--spot-x', `${(x - rect.left).toFixed(1)}px`);
        activeCard.style.setProperty('--spot-y', `${(y - rect.top).toFixed(1)}px`);
        activeCard.style.setProperty('--spot-alpha', isInteractive ? '0.16' : '0.13');
      }
    };

    const onMouseDown = (e) => {
      if (e.button !== 0 || overInput) return;

      hexPos.classList.add('is-clicking');
      if (clickTimer) window.clearTimeout(clickTimer);
      clickTimer = window.setTimeout(() => {
        hexPos.classList.remove('is-clicking');
      }, 170);

      const pulse = document.createElement('span');
      pulse.className = 'cursor-click-ring';
      pulse.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%) scale(0.45)`;
      pulse.style.setProperty('--cx', `${e.clientX}px`);
      pulse.style.setProperty('--cy', `${e.clientY}px`);
      document.body.appendChild(pulse);
      pulse.addEventListener('animationend', () => pulse.remove(), { once: true });
      window.setTimeout(() => pulse.remove(), 500);
    };

    const onMouseLeave = () => {
      setVisibility(false);
      isInteractive = false;
      hexPos.classList.remove('is-hover-interactive', 'is-clicking');
      clearActiveCard();
    };

    // Inner SVG rotation loop (separate from zero-lag positioning wrapper)
    const tickRotation = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      const targetSpeed = isInteractive ? 115 : 30;
      currentSpeed += (targetSpeed - currentSpeed) * 0.14;
      rotAngle = (rotAngle + currentSpeed * dt) % 360;
      hexSvg.style.transform = `rotate(${rotAngle.toFixed(2)}deg)`;
      rafId = window.requestAnimationFrame(tickRotation);
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mousedown', onMouseDown, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    window.addEventListener('blur', onMouseLeave);
    rafId = window.requestAnimationFrame(tickRotation);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (clickTimer) window.clearTimeout(clickTimer);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('blur', onMouseLeave);
      clearActiveCard();
    };
  }, [enabled]);

  if (!enabled) return null;

  return createPortal(
    <>
      <div id="dn-pointer-glow" className="pointer-page-glow" aria-hidden="true" />
      <div id="dn-cursor-hex" className="hex-cursor-pos" aria-hidden="true">
        <span className="hex-cursor-shell">
          <svg
            id="dn-cursor-hex-svg"
            className="hex-cursor-svg"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <polygon
              className="hex-cursor-poly"
              points="12,2.4 20.31,7.2 20.31,16.8 12,21.6 3.69,16.8 3.69,7.2"
              stroke="#22D3C4"
              strokeWidth="1.5"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </span>
        <span className="hex-cursor-dot" />
      </div>
    </>,
    document.body
  );
}
