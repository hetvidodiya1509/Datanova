import { useEffect, useId, useRef, useState } from 'react';

export default function NovaRobot() {
  const uid = useId().replace(/:/g, '');
  const botRef = useRef(null);
  const faceRef = useRef(null);
  const headRef = useRef(null);
  const [wink, setWink] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;

    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let rafId = 0;

    const onMove = (e) => {
      const el = botRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.38;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const scale = Math.min(1, dist / 220);
      const angle = Math.atan2(dy, dx);
      targetX = Math.cos(angle) * scale;
      targetY = Math.sin(angle) * scale;
    };

    const onLeave = () => {
      targetX = 0;
      targetY = 0;
    };

    const tick = () => {
      curX += (targetX - curX) * 0.16;
      curY += (targetY - curY) * 0.16;

      if (faceRef.current) {
        const fx = (curX * 7.2).toFixed(2);
        const fy = (curY * 4.8).toFixed(2);
        faceRef.current.style.transform = `translate(${fx}px, ${fy}px)`;
      }

      if (headRef.current) {
        const hx = (curX * 2.4).toFixed(2);
        const hy = (curY * 1.6).toFixed(2);
        const rot = (curX * 3.8).toFixed(2);
        headRef.current.style.transform = `translate(${hx}px, ${hy}px) rotate(${rot}deg)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  const triggerWink = () => {
    setWink(true);
    window.setTimeout(() => setWink(false), 550);
  };

  const gShell = `nvShell-${uid}`;
  const gShellSide = `nvShellSide-${uid}`;
  const gMetal = `nvMetal-${uid}`;
  const gScreen = `nvScreen-${uid}`;
  const gShadow = `nvShadow-${uid}`;
  const fLedGlow = `nvLedGlow-${uid}`;
  const fSoft = `nvSoft-${uid}`;
  const cScreen = `nvClipScreen-${uid}`;

  return (
    <div className="nova-stage" aria-label="Nova mascot greeting">
      <div className="nova-bubble">
        <div className="nova-bubble-tag">
          <span className="nova-wave-dot" />
          <span>Nova</span>
        </div>
        <div className="nova-bubble-title">Hi, I am Nova!</div>
        <div className="nova-bubble-sub">Have a nice day today~</div>
      </div>

      <div
        ref={botRef}
        className={'nova-bot-wrap' + (wink ? ' is-winking' : '')}
        onClick={triggerWink}
        title="Click Nova!"
      >
        <svg className="nova-svg" viewBox="0 0 212 204" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Cute 3D Nova robot waving hello">
          <defs>
            {/* Plush 3D Mint-Pearl-Teal Vinyl Body Shader */}
            <radialGradient id={gShell} cx="35%" cy="22%" r="76%">
              <stop offset="0%" stopColor="#F2FFFD" />
              <stop offset="28%" stopColor="#CEFBF4" />
              <stop offset="65%" stopColor="#65D9CC" />
              <stop offset="92%" stopColor="#1A8C82" />
              <stop offset="100%" stopColor="#0C4A45" />
            </radialGradient>

            {/* Softer Side/Limb Vinyl Shader */}
            <radialGradient id={gShellSide} cx="32%" cy="25%" r="75%">
              <stop offset="0%" stopColor="#EAFFFC" />
              <stop offset="38%" stopColor="#A6F0E6" />
              <stop offset="78%" stopColor="#2EA599" />
              <stop offset="100%" stopColor="#0E544E" />
            </radialGradient>

            {/* Satin Teal Metallic Shader (Bezel, Earmuffs, Shoulder Joints, Trim) */}
            <linearGradient id={gMetal} x1="15%" y1="0%" x2="85%" y2="100%">
              <stop offset="0%" stopColor="#B8FAF1" />
              <stop offset="28%" stopColor="#2DD4BF" />
              <stop offset="68%" stopColor="#0F7E74" />
              <stop offset="100%" stopColor="#063B37" />
            </linearGradient>

            {/* Deep Obsidian-Teal Glossy Visor Screen */}
            <linearGradient id={gScreen} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0A3330" />
              <stop offset="50%" stopColor="#041B1A" />
              <stop offset="100%" stopColor="#020E0E" />
            </linearGradient>

            {/* Soft Contact Shadow */}
            <radialGradient id={gShadow} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(2, 12, 12, 0.56)" />
              <stop offset="65%" stopColor="rgba(2, 12, 12, 0.22)" />
              <stop offset="100%" stopColor="rgba(2, 12, 12, 0)" />
            </radialGradient>

            {/* Glowing Cyan-White LED Filter */}
            <filter id={fLedGlow} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feColorMatrix in="blur" type="matrix" values="0 0 0 0 0.13  0 0 0 0 0.85  0 0 0 0 0.78  0 0 0 0.9 0" result="cyanBlur" />
              <feMerge>
                <feMergeNode in="cyanBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <filter id={fSoft} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="1.4" />
            </filter>

            <clipPath id={cScreen}>
              <rect x="65" y="47" width="80" height="48" rx="19" />
            </clipPath>
          </defs>

          {/* Soft 3D Ground Contact Shadow */}
          <ellipse className="nova-shadow" cx="105" cy="191" rx="46" ry="9" fill={`url(#${gShadow})`} />

          {/* Floating Bot Root */}
          <g className="nova-float-group">
            {/* LEFT & RIGHT CHUBBY BOOTS */}
            <g>
              {/* Left Boot */}
              <rect x="74" y="154" width="27" height="33" rx="13.5" fill={`url(#${gShellSide})`} />
              <path d="M74.5 170 Q87.5 176 100.5 170" stroke={`url(#${gMetal})`} strokeWidth="2.4" strokeLinecap="round" fill="none" />
              <ellipse cx="83" cy="177" rx="5" ry="2.4" fill="rgba(255,255,255,0.35)" transform="rotate(-18 83 177)" />

              {/* Right Boot */}
              <rect x="109" y="154" width="27" height="33" rx="13.5" fill={`url(#${gShellSide})`} />
              <path d="M109.5 170 Q122.5 176 135.5 170" stroke={`url(#${gMetal})`} strokeWidth="2.4" strokeLinecap="round" fill="none" />
              <ellipse cx="118" cy="177" rx="5" ry="2.4" fill="rgba(255,255,255,0.35)" transform="rotate(-18 118 177)" />
            </g>

            {/* LEFT RELAXED ARM (viewer's left) */}
            <g className="nova-arm-left" style={{ transformOrigin: '72px 125px' }}>
              {/* Forearm & cute stubby hand */}
              <path d="M71 126 C62 135, 57 146, 56 154" stroke={`url(#${gShellSide})`} strokeWidth="18" strokeLinecap="round" />
              {/* Cute wrist cuff ring */}
              <path d="M48 148 Q56 153 64 148" stroke={`url(#${gMetal})`} strokeWidth="2.4" strokeLinecap="round" fill="none" />
              {/* Stubby rounded fingers */}
              <ellipse cx="52" cy="158" rx="3.4" ry="5.5" transform="rotate(18 52 158)" fill={`url(#${gShellSide})`} />
              <ellipse cx="57" cy="160" rx="3.4" ry="6" fill={`url(#${gShellSide})`} />
              <ellipse cx="62" cy="158" rx="3.2" ry="5" transform="rotate(-16 62 158)" fill={`url(#${gShellSide})`} />
              {/* Glossy Teal Shoulder Cap */}
              <circle cx="71" cy="126" r="10.5" fill={`url(#${gMetal})`} />
              <ellipse cx="68" cy="122" rx="4" ry="2.2" transform="rotate(-25 68 122)" fill="rgba(255,255,255,0.55)" />
            </g>

            {/* RIGHT RAISED WAVING ARM (viewer's right, matching reference!) */}
            <g className="nova-arm-wave" style={{ transformOrigin: '139px 125px' }}>
              {/* Raised plump forearm */}
              <path d="M139 125 C151 122, 161 114, 168 106" stroke={`url(#${gShellSide})`} strokeWidth="18" strokeLinecap="round" />
              {/* Wrist cuff collar */}
              <path d="M159 101 Q166 108 164 116" stroke={`url(#${gMetal})`} strokeWidth="2.4" strokeLinecap="round" fill="none" />
              {/* Playful 4 stubby spread fingers */}
              <ellipse cx="167" cy="96" rx="3.4" ry="6" transform="rotate(-22 167 96)" fill={`url(#${gShellSide})`} />
              <ellipse cx="174" cy="95" rx="3.5" ry="6.6" transform="rotate(14 174 95)" fill={`url(#${gShellSide})`} />
              <ellipse cx="179" cy="101" rx="3.4" ry="6.2" transform="rotate(42 179 101)" fill={`url(#${gShellSide})`} />
              <ellipse cx="178" cy="108" rx="3.2" ry="5.5" transform="rotate(68 178 108)" fill={`url(#${gShellSide})`} />
              {/* Glossy Teal Shoulder Cap */}
              <circle cx="139" cy="126" r="10.5" fill={`url(#${gMetal})`} />
              <ellipse cx="136" cy="122" rx="4" ry="2.2" transform="rotate(-25 136 122)" fill="rgba(255,255,255,0.55)" />
            </g>

            {/* CHUBBY COMPACT TORSO */}
            <rect x="73" y="110" width="64" height="53" rx="26" fill={`url(#${gShell})`} />
            {/* Torso soft highlight */}
            <ellipse cx="92" cy="126" rx="12" ry="6" transform="rotate(-15 92 126)" fill="rgba(255,255,255,0.34)" />
            {/* Soft shadow under chin */}
            <ellipse cx="105" cy="115" rx="24" ry="6" fill="rgba(6, 52, 48, 0.35)" filter={`url(#${fSoft})`} />

            {/* PLUSH BIG HEAD & HEADPHONE EARMUFFS (with subtle cursor parallax tilt) */}
            <g ref={headRef} className="nova-head-group" style={{ transformOrigin: '105px 72px' }}>
              {/* Left 3D Earmuff */}
              <rect x="30" y="49" width="17" height="44" rx="8.5" fill={`url(#${gMetal})`} />
              <rect x="38" y="45" width="12" height="52" rx="6" fill={`url(#${gMetal})`} stroke="rgba(204,251,241,0.38)" strokeWidth="1" />
              <ellipse cx="35" cy="60" rx="2.2" ry="6" fill="rgba(255,255,255,0.42)" />

              {/* Right 3D Earmuff */}
              <rect x="163" y="49" width="17" height="44" rx="8.5" fill={`url(#${gMetal})`} />
              <rect x="160" y="45" width="12" height="52" rx="6" fill={`url(#${gMetal})`} stroke="rgba(204,251,241,0.38)" strokeWidth="1" />
              <ellipse cx="174" cy="60" rx="2.2" ry="6" fill="rgba(255,255,255,0.32)" />

              {/* Main Wide Plush Vinyl Head */}
              <rect x="42" y="23" width="126" height="94" rx="46" fill={`url(#${gShell})`} />
              {/* Top-left 3D Porcelain Gloss */}
              <ellipse cx="86" cy="34" rx="28" ry="8" transform="rotate(-6 86 34)" fill="rgba(255,255,255,0.52)" />

              {/* Thick Sculpted 3D Metallic-Teal Visor Bezel */}
              <rect x="55" y="38" width="100" height="66" rx="26" fill={`url(#${gMetal})`} stroke="rgba(230,255,252,0.5)" strokeWidth="1.2" />
              {/* Bezel inner highlight rim */}
              <rect x="61" y="43" width="88" height="56" rx="22" fill="#052321" />

              {/* Dark Deep-Teal Glossy Screen */}
              <rect x="65" y="47" width="80" height="48" rx="19" fill={`url(#${gScreen})`} stroke="rgba(45,212,191,0.35)" strokeWidth="1" />
              {/* Subtle Curved Glass Sheen */}
              <path d="M72 51 Q105 48 138 51 Q132 61 105 60 Q78 61 72 51 Z" fill="rgba(180,255,248,0.08)" />

              {/* Cursor-Tracking Cute Mischievous LED Eyes + Smile */}
              <g clipPath={`url(#${cScreen})`}>
                <g ref={faceRef} className="nova-face-track">
                  {/* Left Glowing Pill Eye */}
                  <g className="nova-eye-blink" style={{ transformOrigin: '87px 69px' }}>
                    <rect x="81.5" y="59" width="11" height="19" rx="5.5" fill="#FFFFFF" filter={`url(#${fLedGlow})`} />
                  </g>

                  {/* Right Glowing Pill Eye (winks playfully on click) */}
                  <g className="nova-eye-blink" style={{ transformOrigin: '123px 69px' }}>
                    {wink ? (
                      <path
                        d="M116 70 Q123 63 130 70"
                        stroke="#FFFFFF"
                        strokeWidth="3.6"
                        strokeLinecap="round"
                        filter={`url(#${fLedGlow})`}
                      />
                    ) : (
                      <rect x="117.5" y="59" width="11" height="19" rx="5.5" fill="#FFFFFF" filter={`url(#${fLedGlow})`} />
                    )}
                  </g>

                  {/* Cute Cheeky Smile (U-curve with slight mischievous lift) */}
                  <path
                    d="M99.5 75 Q105.5 82 112 73.5"
                    stroke="#FFFFFF"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    filter={`url(#${fLedGlow})`}
                  />
                </g>
              </g>
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}
