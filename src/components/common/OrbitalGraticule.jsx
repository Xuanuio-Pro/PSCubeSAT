import { useEffect, useRef } from 'react';

// Decorative graticule (latitude/longitude grid) of a globe, orthographic projection, near side only.
const GLOBE_W = 1200;
const GLOBE_H = 640;
const GLOBE_STEP = 15; // degrees between grid lines
const GLOBE_SPEED = 1.6; // degrees of rotation per second

function projectGlobe(latDeg, lonDeg) {
  const R = 760;
  const tilt = (-24 * Math.PI) / 180;
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const x = Math.cos(lat) * Math.sin(lon);
  const y = Math.sin(lat);
  const z = Math.cos(lat) * Math.cos(lon);
  const y2 = y * Math.cos(tilt) - z * Math.sin(tilt);
  const z2 = y * Math.sin(tilt) + z * Math.cos(tilt);
  return { x: GLOBE_W / 2 + R * x, y: GLOBE_H * 0.62 - R * y2, visible: z2 > 0 };
}

function traceGlobe(samples) {
  let d = '';
  let drawing = false;
  samples.forEach(([lat, lon]) => {
    const p = projectGlobe(lat, lon);
    if (!p.visible) { drawing = false; return; }
    d += `${drawing ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    drawing = true;
  });
  return d;
}

// Parallels keep their shape while the globe spins, so they are built once.
const GLOBE_PARALLELS = (() => {
  const paths = [];
  for (let lat = -75; lat <= 75; lat += GLOBE_STEP) {
    const samples = [];
    for (let lon = -180; lon <= 180; lon += 4) samples.push([lat, lon]);
    paths.push(traceGlobe(samples));
  }
  return paths.join('');
})();

function buildMeridians(rotation) {
  const paths = [];
  for (let lon = -180; lon < 180; lon += GLOBE_STEP) {
    const samples = [];
    for (let lat = -90; lat <= 90; lat += 4) samples.push([lat, lon + rotation]);
    paths.push(traceGlobe(samples));
  }
  return paths.join('');
}

export default function OrbitalGraticule() {
  const meridianRef = useRef(null);
  useEffect(() => {
    const path = meridianRef.current;
    if (!path) return undefined;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return undefined;
    let frame = 0;
    let last = performance.now();
    let rotation = 0;
    const tick = (now) => {
      // The pattern repeats every GLOBE_STEP degrees, so the loop is seamless.
      rotation = (rotation + ((now - last) / 1000) * GLOBE_SPEED) % GLOBE_STEP;
      last = now;
      path.setAttribute('d', buildMeridians(rotation));
      frame = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div className="hp-waves" aria-hidden="true">
      <svg className="hp-waves-grid" viewBox={`0 0 ${GLOBE_W} ${GLOBE_H}`} preserveAspectRatio="xMidYMid slice">
        <g fill="none" stroke="#fff" strokeWidth="1.3">
          <path d={GLOBE_PARALLELS} />
          <path ref={meridianRef} d={buildMeridians(0)} />
        </g>
      </svg>
    </div>
  );
}
