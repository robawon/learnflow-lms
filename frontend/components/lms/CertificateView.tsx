"use client";

import { useMemo } from "react";
import {
  type CertificateDisplayData,
  formatCertificateDate,
  getCertificateYear,
} from "./certificatePdf";

// Deterministic PRNG matching the PDF exporter so glitter halftone ribbons stay crisp and watermark-free.
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface GlitterDot {
  x: number;
  y: number;
  r: number;
  fill: string;
  opacity: number;
  square: boolean;
}

function buildGlitterDots(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  seed: number,
  cols: number,
  rows: number
): GlitterDot[] {
  const rng = createRng(seed);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const palette = ["#f9e59f", "#ecc368", "#d49f47", "#fff2ca", "#f3c6b6", "#b87e3c", "#ffe08b"];

  const dots: GlitterDot[] = [];
  for (let r = 0; r < rows; r++) {
    const v = (r + 0.5) / rows;
    const offsetN = (v - 0.5) * width;
    const density = Math.pow(1 - Math.abs(v - 0.5) * 1.55, 1.1);
    for (let c = 0; c < cols; c++) {
      if (rng() > Math.max(0.2, density * 0.9)) continue;
      const t = (c + 0.5) / cols;
      const px = x1 + dx * t + nx * offsetN;
      const py = y1 + dy * t + ny * offsetN;
      dots.push({
        x: px,
        y: py,
        r: 1.5 + rng() * 3.1,
        fill: palette[Math.floor(rng() * palette.length)],
        opacity: 0.25 + rng() * 0.72,
        square: rng() < 0.35,
      });
    }
  }
  return dots;
}

// Scalloped metallic gold award rosette seal with laurel wreath, stars, and dual notched satin ribbons.
function GoldAwardRosette({ year }: { year: string }) {
  const scallopedPath = useMemo(() => {
    const lobes = 24;
    const cx = 110;
    const cy = 96;
    const baseR = 66;
    const pts: string[] = [];
    for (let i = 0; i <= lobes * 6; i++) {
      const t = (i / (lobes * 6)) * Math.PI * 2;
      const r = baseR * (0.94 + 0.065 * Math.cos(lobes * t));
      pts.push(`${(cx + Math.cos(t) * r).toFixed(2)},${(cy + Math.sin(t) * r).toFixed(2)}`);
    }
    return `M ${pts.join(" L ")} Z`;
  }, []);

  const leaves = useMemo(() => {
    const arr: Array<{ cx: number; cy: number; rot: number }> = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const a = ((116 - i * 18.5) * Math.PI) / 180;
        arr.push({
          cx: 110 + side * Math.sin(a) * 35.5,
          cy: 96 + Math.cos(a) * 35.5,
          rot: (side * (-a * 180)) / Math.PI + side * 28,
        });
      }
    }
    return arr;
  }, []);

  return (
    <svg
      viewBox="0 0 220 265"
      className="w-full h-auto drop-shadow-[0_14px_22px_rgba(0,0,0,0.58)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="lfGoldRibbonL" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#a77224" />
          <stop offset="32%" stopColor="#fce7a2" />
          <stop offset="62%" stopColor="#c99030" />
          <stop offset="88%" stopColor="#f5d77c" />
          <stop offset="100%" stopColor="#8f5f1b" />
        </linearGradient>
        <linearGradient id="lfGoldRibbonR" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#9e6b21" />
          <stop offset="30%" stopColor="#f7dd8b" />
          <stop offset="56%" stopColor="#cf9635" />
          <stop offset="84%" stopColor="#fce7a2" />
          <stop offset="100%" stopColor="#a77224" />
        </linearGradient>
        <linearGradient id="lfGoldOuter" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f9e396" />
          <stop offset="28%" stopColor="#c58e2f" />
          <stop offset="54%" stopColor="#fff0b5" />
          <stop offset="80%" stopColor="#9f6c1f" />
          <stop offset="100%" stopColor="#e7be62" />
        </linearGradient>
        <linearGradient id="lfGoldInnerRim" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8d5d1a" />
          <stop offset="48%" stopColor="#f7dc84" />
          <stop offset="100%" stopColor="#b47c24" />
        </linearGradient>
        <radialGradient id="lfSealCore" cx="40%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#262850" />
          <stop offset="100%" stopColor="#121329" />
        </radialGradient>
        <linearGradient id="lfSealText" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff2bd" />
          <stop offset="52%" stopColor="#ecc15f" />
          <stop offset="100%" stopColor="#c48b2d" />
        </linearGradient>
      </defs>

      {/* Dual notched satin ribbons */}
      <g transform="translate(110, 96) rotate(16)">
        <polygon points="-20,24 20,24 20,136 0,118 -20,136" fill="url(#lfGoldRibbonL)" />
      </g>
      <g transform="translate(110, 96) rotate(-16)">
        <polygon points="-20,24 20,24 20,136 0,118 -20,136" fill="url(#lfGoldRibbonR)" />
      </g>

      {/* Scalloped gold rosette */}
      <path d={scallopedPath} fill="url(#lfGoldOuter)" />
      <circle cx="110" cy="96" r="52" fill="url(#lfGoldInnerRim)" />
      <circle cx="110" cy="96" r="46" fill="url(#lfSealCore)" />
      <circle cx="110" cy="96" r="42" fill="none" stroke="#e8c064" strokeWidth="1.6" />

      {/* Laurel wreath */}
      <g fill="#f2cf71">
        {leaves.map((l, idx) => (
          <ellipse
            key={idx}
            cx={l.cx}
            cy={l.cy}
            rx={4.6}
            ry={1.8}
            transform={`rotate(${l.rot.toFixed(1)} ${l.cx.toFixed(1)} ${l.cy.toFixed(1)})`}
          />
        ))}
      </g>

      {/* Year & AWARD */}
      <text
        x="110"
        y="91"
        textAnchor="middle"
        fill="url(#lfSealText)"
        style={{ fontFamily: '"Montserrat", sans-serif', fontWeight: 700, fontSize: "15px" }}
      >
        {year}
      </text>
      <text
        x="110"
        y="106"
        textAnchor="middle"
        fill="url(#lfSealText)"
        style={{
          fontFamily: '"Montserrat", sans-serif',
          fontWeight: 700,
          fontSize: "10.5px",
          letterSpacing: "0.14em",
        }}
      >
        AWARD
      </text>

      {/* 3 mini stars */}
      <g fill="#f3d274">
        <polygon points="99,113 100.2,116.1 103.5,116.1 100.8,118 101.8,121.1 99,119.2 96.2,121.1 97.2,118 94.5,116.1 97.8,116.1" />
        <polygon points="110,115 111.5,118.6 115.3,118.6 112.2,120.8 113.4,124.4 110,122.2 106.6,124.4 107.8,120.8 104.7,118.6 108.5,118.6" />
        <polygon points="121,113 122.2,116.1 125.5,116.1 122.8,118 123.8,121.1 121,119.2 118.2,121.1 119.2,118 116.5,116.1 119.8,116.1" />
      </g>
    </svg>
  );
}

// Responsive luxury midnight-navy and gold certificate preview matching the downloadable A4 PDF.
export default function CertificateView({ data }: { data: CertificateDisplayData }) {
  const year = getCertificateYear(data.issuedAt);
  const formattedDate = formatCertificateDate(data.issuedAt);

  const topDots = useMemo(() => buildGlitterDots(175, 420, 740, -60, 88, 4219, 44, 7), []);
  const bottomDots = useMemo(() => buildGlitterDots(860, 875, 1235, 365, 86, 9871, 36, 7), []);

  return (
    <div
      className="relative w-full aspect-[297/210] overflow-hidden rounded-2xl shadow-[0_28px_70px_rgba(4,5,18,0.65)] print:rounded-none print:shadow-none select-text"
      style={{
        background:
          "radial-gradient(ellipse at 52% 44%, #26274d 0%, #191a39 55%, #12132b 100%)",
      }}
    >
      {/* Decorative diagonal navy facets & gold halftone glitter ribbons */}
      <svg
        viewBox="0 0 1188 840"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="lfSoftGlow" cx="55%" cy="32%" r="48%">
            <stop offset="0%" stopColor="rgba(130, 140, 210, 0.14)" />
            <stop offset="100%" stopColor="rgba(130, 140, 210, 0)" />
          </radialGradient>
          <linearGradient id="lfTopFold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#141530" />
            <stop offset="60%" stopColor="#1f2043" />
            <stop offset="100%" stopColor="#161733" />
          </linearGradient>
          <linearGradient id="lfBottomFold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1a1b3a" />
            <stop offset="100%" stopColor="#13142c" />
          </linearGradient>
          <filter id="lfFacetShadow" x="-15%" y="-15%" width="140%" height="140%">
            <feDropShadow dx="8" dy="8" stdDeviation="20" floodColor="#050510" floodOpacity="0.82" />
          </filter>
          <filter id="lfBottomShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="-8" dy="-6" stdDeviation="18" floodColor="#050510" floodOpacity="0.82" />
          </filter>
        </defs>

        <rect width="1188" height="840" fill="url(#lfSoftGlow)" />

        {/* Upper-left glitter backing strip & dots */}
        <polygon points="118,448 690,-82 775,-20 205,510" fill="rgba(10,10,26,0.9)" />
        {topDots.map((d, i) =>
          d.square ? (
            <rect
              key={`t-${i}`}
              x={d.x - d.r * 0.8}
              y={d.y - d.r * 0.8}
              width={d.r * 1.6}
              height={d.r * 1.6}
              fill={d.fill}
              opacity={d.opacity}
            />
          ) : (
            <circle key={`t-${i}`} cx={d.x} cy={d.y} r={d.r} fill={d.fill} opacity={d.opacity} />
          )
        )}

        {/* Top-left overlaying navy fold */}
        <polygon points="0,0 618,0 0,530" fill="url(#lfTopFold)" filter="url(#lfFacetShadow)" />

        {/* Lower-right glitter backing strip & dots */}
        <polygon points="815,870 1205,345 1270,395 885,915" fill="rgba(10,10,26,0.9)" />
        {bottomDots.map((d, i) =>
          d.square ? (
            <rect
              key={`b-${i}`}
              x={d.x - d.r * 0.8}
              y={d.y - d.r * 0.8}
              width={d.r * 1.6}
              height={d.r * 1.6}
              fill={d.fill}
              opacity={d.opacity}
            />
          ) : (
            <circle key={`b-${i}`} cx={d.x} cy={d.y} r={d.r} fill={d.fill} opacity={d.opacity} />
          )
        )}

        {/* Bottom-right overlaying navy fold */}
        <polygon points="1188,840 902,840 1188,486" fill="url(#lfBottomFold)" filter="url(#lfBottomShadow)" />
      </svg>

      {/* Top-left Gold Rosette Medallion */}
      <div className="absolute left-[7%] top-[9%] w-[13.5%] z-10">
        <GoldAwardRosette year={year} />
      </div>

      {/* Top-right Certificate Title */}
      <div className="absolute right-[8.5%] top-[9.5%] z-10 text-right w-[45%]">
        <h1
          className="font-semibold uppercase leading-[1.02] tracking-[0.2em] text-transparent bg-clip-text"
          style={{
            fontFamily: '"Montserrat", sans-serif',
            fontSize: "clamp(1.25rem, 4vw, 3.1rem)",
            backgroundImage: "linear-gradient(90deg, #d79f44 0%, #fae49a 50%, #d59b3f 100%)",
          }}
        >
          Certificate
        </h1>
        <p
          className="mt-1 font-light uppercase tracking-[0.26em] text-transparent bg-clip-text"
          style={{
            fontFamily: '"Montserrat", sans-serif',
            fontSize: "clamp(0.7rem, 2.5vw, 1.95rem)",
            backgroundImage: "linear-gradient(90deg, #d79f44 0%, #fae49a 55%, #d59b3f 100%)",
          }}
        >
          Of Completion
        </p>
        <div className="mt-[4%] ml-auto h-[1.5px] w-[78%] bg-gradient-to-r from-[#d79f44]/80 via-[#fae49a] to-[#d59b3f]" />
      </div>

      {/* Center Content */}
      <div className="absolute inset-x-[10%] top-[34.5%] z-10 flex flex-col items-center text-center">
        <p
          className="font-semibold uppercase tracking-[0.34em] text-[#e6e7f2]"
          style={{
            fontFamily: '"Montserrat", sans-serif',
            fontSize: "clamp(0.48rem, 1.4vw, 1.05rem)",
          }}
        >
          Proudly Presented To
        </p>

        <p
          className="mt-[1.5%] leading-[1.12] px-2 text-transparent bg-clip-text drop-shadow-[0_4px_14px_rgba(0,0,0,0.35)]"
          style={{
            fontFamily: '"Great Vibes", "Fraunces", cursive',
            fontSize: "clamp(1.7rem, 6.9vw, 5.4rem)",
            backgroundImage: "linear-gradient(180deg, #fceda8 0%, #e6b84f 52%, #c78d31 100%)",
          }}
        >
          {data.studentName || "LearnFlow Student"}
        </p>

        <p
          className="mt-[1%] font-bold uppercase tracking-[0.2em] text-[#f1f2f9] max-w-[92%]"
          style={{
            fontFamily: '"Montserrat", sans-serif',
            fontSize: "clamp(0.5rem, 1.45vw, 1.12rem)",
          }}
        >
          {data.courseTitle || "LearnFlow Course"}
        </p>

        <p
          className="mt-[2.2%] max-w-[78%] leading-[1.6] text-[#cfd1e3]"
          style={{
            fontFamily: '"Montserrat", sans-serif',
            fontSize: "clamp(0.42rem, 1.05vw, 0.82rem)",
          }}
        >
          For successfully completing all required lessons, practical coursework, and graded assessments in this
          LearnFlow Academy program. Awarded in recognition of dedication, mastery, and commitment to continuous
          learning.
        </p>
      </div>

      {/* Bottom Date & Signature Lines */}
      <div className="absolute inset-x-[11%] bottom-[10.5%] z-10 grid grid-cols-12 items-end gap-4">
        <div className="col-span-4 text-center">
          <p
            className="mb-[5%] font-medium text-[#f4f5fa] truncate"
            style={{
              fontFamily: '"Montserrat", sans-serif',
              fontSize: "clamp(0.45rem, 1.2vw, 0.92rem)",
            }}
          >
            {formattedDate}
          </p>
          <div className="h-[1px] w-full bg-[#cfd1e3]/90" />
          <p
            className="mt-[6%] font-semibold uppercase tracking-[0.24em] text-[#d5d7e8]"
            style={{
              fontFamily: '"Montserrat", sans-serif',
              fontSize: "clamp(0.4rem, 0.95vw, 0.72rem)",
            }}
          >
            Date
          </p>
        </div>

        <div className="col-span-2" />

        <div className="col-span-4 text-center">
          <p
            className="mb-[2%] leading-none text-[#f4df95] truncate"
            style={{
              fontFamily: '"Great Vibes", "Fraunces", cursive',
              fontSize: "clamp(0.95rem, 2.5vw, 2rem)",
            }}
          >
            {data.instructorName || "LearnFlow Faculty"}
          </p>
          <div className="h-[1px] w-full bg-[#cfd1e3]/90" />
          <p
            className="mt-[6%] font-semibold uppercase tracking-[0.24em] text-[#d5d7e8]"
            style={{
              fontFamily: '"Montserrat", sans-serif',
              fontSize: "clamp(0.4rem, 0.95vw, 0.72rem)",
            }}
          >
            Signature
          </p>
        </div>
      </div>

      {/* Subtle Verification Code Footer */}
      <p
        className="absolute inset-x-[10%] bottom-[3.2%] z-10 text-center uppercase tracking-[0.18em] text-[#d5d7e8]/70"
        style={{
          fontFamily: '"Montserrat", sans-serif',
          fontSize: "clamp(0.36rem, 0.8vw, 0.62rem)",
        }}
      >
        LearnFlow Academy &middot; Verification Code: {data.code}
      </p>
    </div>
  );
}
