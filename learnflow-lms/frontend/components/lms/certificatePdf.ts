export interface CertificateDisplayData {
  studentName: string;
  courseTitle: string;
  instructorName: string;
  issuedAt: string;
  code: string;
}

// Formats an ISO date into a clean formal certificate date (e.g. "December 23, 2026").
export function formatCertificateDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

// Extracts the 4-digit award year from the issued date.
export function getCertificateYear(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(new Date().getFullYear());
  return String(date.getFullYear());
}

// Deterministic pseudo-random generator so halftone glitter bands look identical on every export.
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Draws spaced uppercase/tracked text on a 2D canvas.
function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  align: "left" | "center" | "right" = "center"
) {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth = widths.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * tracking;

  let cursor = x;
  if (align === "center") cursor = x - totalWidth / 2;
  if (align === "right") cursor = x - totalWidth;

  ctx.textAlign = "left";
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursor, y);
    cursor += widths[i] + tracking;
  }
}

// Wraps paragraph text cleanly within maxWidth.
function wrapParagraph(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// Draws a diagonal glittering gold/champagne/rose-gold halftone ribbon between two points.
function drawGlitterBand(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  bandWidth: number,
  seed: number,
  fadeSide: "right" | "left"
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const rng = createRng(seed);

  const palette = [
    "#f9e59f",
    "#ecc368",
    "#d49f47",
    "#fff2ca",
    "#f3c6b6",
    "#b87e3c",
    "#9b6b58",
    "#ffe08b",
  ];

  ctx.save();
  ctx.translate(x1, y1);
  ctx.rotate(angle);

  // Dark backing strip under the glitter dots for crisp contrast.
  const stripGrad = ctx.createLinearGradient(0, -bandWidth / 2, 0, bandWidth / 2);
  stripGrad.addColorStop(0, "rgba(10, 10, 26, 0.92)");
  stripGrad.addColorStop(0.5, "rgba(15, 14, 34, 0.85)");
  stripGrad.addColorStop(1, "rgba(10, 10, 26, 0.92)");
  ctx.fillStyle = stripGrad;
  ctx.fillRect(-40, -bandWidth / 2, length + 80, bandWidth);

  const spacing = 19;
  const cols = Math.ceil((length + 80) / spacing);
  const rows = Math.ceil(bandWidth / spacing);

  for (let r = 0; r < rows; r++) {
    const v = (r + 0.5) / rows; // 0 (top edge) .. 1 (bottom edge)
    const py = -bandWidth / 2 + (r + 0.5) * spacing;
    const density = fadeSide === "right" ? Math.pow(1 - Math.abs(v - 0.55) * 1.65, 1.1) : Math.pow(1 - Math.abs(v - 0.45) * 1.65, 1.1);

    for (let c = 0; c < cols; c++) {
      const px = -40 + (c + 0.5) * spacing;
      const roll = rng();
      if (roll > Math.max(0.18, density * 0.92)) continue;

      const color = palette[Math.floor(rng() * palette.length)];
      const alpha = 0.25 + rng() * 0.72;
      const radius = 2.6 + rng() * 5.2;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      if (rng() > 0.35) {
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(px - radius * 0.85, py - radius * 0.85, radius * 1.7, radius * 1.7);
      }
    }
  }

  ctx.restore();
}

// Draws the ornate 3D metallic gold rosette seal, laurel wreath, stars, and dual satin ribbons.
function drawGoldAwardBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  year: string
) {
  ctx.save();
  ctx.translate(cx, cy);

  // Soft shadow underneath entire badge.
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 32;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 14;

  // Dual notched satin gold ribbons hanging beneath the rosette.
  const drawRibbon = (angleDeg: number, flip: boolean) => {
    ctx.save();
    ctx.rotate((angleDeg * Math.PI) / 180);
    const w = radius * 0.56;
    const h = radius * 1.48;
    const grad = ctx.createLinearGradient(-w / 2, radius * 0.4, w / 2, radius * 0.4 + h);
    if (flip) {
      grad.addColorStop(0, "#9e6b21");
      grad.addColorStop(0.28, "#f7dd8b");
      grad.addColorStop(0.55, "#cf9635");
      grad.addColorStop(0.82, "#fce7a2");
      grad.addColorStop(1, "#a77224");
    } else {
      grad.addColorStop(0, "#a77224");
      grad.addColorStop(0.3, "#fce7a2");
      grad.addColorStop(0.6, "#c99030");
      grad.addColorStop(0.88, "#f5d77c");
      grad.addColorStop(1, "#8f5f1b");
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-w / 2, radius * 0.35);
    ctx.lineTo(w / 2, radius * 0.35);
    ctx.lineTo(w / 2, radius * 0.35 + h);
    ctx.lineTo(0, radius * 0.35 + h - w * 0.42);
    ctx.lineTo(-w / 2, radius * 0.35 + h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawRibbon(16, false);
  drawRibbon(-16, true);

  // Scalloped rosette outer rim.
  const outerGrad = ctx.createLinearGradient(-radius, -radius, radius, radius);
  outerGrad.addColorStop(0, "#f9e396");
  outerGrad.addColorStop(0.25, "#c58e2f");
  outerGrad.addColorStop(0.52, "#fff0b5");
  outerGrad.addColorStop(0.78, "#9f6c1f");
  outerGrad.addColorStop(1, "#e7be62");

  const lobes = 24;
  ctx.fillStyle = outerGrad;
  ctx.beginPath();
  for (let i = 0; i <= lobes * 8; i++) {
    const t = (i / (lobes * 8)) * Math.PI * 2;
    const r = radius * (0.94 + 0.065 * Math.cos(lobes * t));
    const x = Math.cos(t) * r;
    const y = Math.sin(t) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  // Disable drop shadow for crisp inner medallion layers.
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Inner metallic ring.
  const innerRimGrad = ctx.createLinearGradient(radius * 0.75, -radius * 0.75, -radius * 0.75, radius * 0.75);
  innerRimGrad.addColorStop(0, "#8d5d1a");
  innerRimGrad.addColorStop(0.45, "#f7dc84");
  innerRimGrad.addColorStop(1, "#b47c24");
  ctx.fillStyle = innerRimGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.79, 0, Math.PI * 2);
  ctx.fill();

  // Dark midnight navy core face.
  const faceGrad = ctx.createRadialGradient(-radius * 0.15, -radius * 0.2, 0, 0, 0, radius * 0.72);
  faceGrad.addColorStop(0, "#262850");
  faceGrad.addColorStop(1, "#121329");
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.71, 0, Math.PI * 2);
  ctx.fill();

  // Subtle gold inner border stroke.
  ctx.strokeStyle = "#e8c064";
  ctx.lineWidth = radius * 0.025;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.65, 0, Math.PI * 2);
  ctx.stroke();

  // Stylized laurel wreath leaves along left and right arcs.
  ctx.fillStyle = "#f2cf71";
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const a = ((118 - i * 16.5) * Math.PI) / 180;
      const lx = side * Math.sin(a) * radius * 0.54;
      const ly = Math.cos(a) * radius * 0.54;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(side * (-a + Math.PI * 0.18));
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 0.068, radius * 0.026, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Dynamic year + "AWARD" text inside the seal.
  const textGrad = ctx.createLinearGradient(0, -radius * 0.3, 0, radius * 0.25);
  textGrad.addColorStop(0, "#fff2bd");
  textGrad.addColorStop(0.5, "#ecc15f");
  textGrad.addColorStop(1, "#c48b2d");
  ctx.fillStyle = textGrad;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${Math.round(radius * 0.22)}px "Montserrat", "Inter", sans-serif`;
  ctx.fillText(year, 0, -radius * 0.12);
  ctx.font = `700 ${Math.round(radius * 0.155)}px "Montserrat", "Inter", sans-serif`;
  drawTrackedText(ctx, "AWARD", 0, radius * 0.09, radius * 0.02, "center");

  // Three tiny stars underneath AWARD.
  const drawStar = (sx: number, sy: number, sr: number) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? sr : sr * 0.45;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const px = sx + Math.cos(a) * r;
      const py = sy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  };
  drawStar(-radius * 0.16, radius * 0.27, radius * 0.045);
  drawStar(0, radius * 0.30, radius * 0.056);
  drawStar(radius * 0.16, radius * 0.27, radius * 0.045);

  ctx.restore();
}

// Renders the complete luxury navy-and-gold certificate onto a high-res canvas and downloads it as an A4 landscape PDF.
export async function exportCertificatePdf(data: CertificateDisplayData): Promise<void> {
  // Wait for Google Fonts (Great Vibes + Montserrat) so canvas text matches the on-screen design exactly.
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await Promise.all([
        document.fonts.load('400 120px "Great Vibes"'),
        document.fonts.load('600 40px "Montserrat"'),
        document.fonts.load('300 40px "Montserrat"'),
      ]);
      await document.fonts.ready;
    } catch {
      // Proceed gracefully with fallback fonts if browser blocks font preloading.
    }
  }

  const W = 2384; // A4 landscape @ ~204 DPI
  const H = 1684;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not initialize PDF canvas.");

  // 1. Base midnight navy radial gradient background.
  const bgGrad = ctx.createRadialGradient(W * 0.52, H * 0.44, W * 0.05, W * 0.5, H * 0.5, W * 0.72);
  bgGrad.addColorStop(0, "#26274d");
  bgGrad.addColorStop(0.55, "#191a39");
  bgGrad.addColorStop(1, "#12132b");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle top-center soft vignette highlight.
  const topLight = ctx.createRadialGradient(W * 0.55, H * 0.3, 0, W * 0.55, H * 0.3, W * 0.48);
  topLight.addColorStop(0, "rgba(130, 140, 210, 0.14)");
  topLight.addColorStop(1, "rgba(130, 140, 210, 0)");
  ctx.fillStyle = topLight;
  ctx.fillRect(0, 0, W, H);

  // 2. Top-left diagonal glitter halftone ribbon + overlaying navy fold facet.
  drawGlitterBand(ctx, W * 0.16, H * 0.48, W * 0.62, -H * 0.06, 175, 4219, "right");

  ctx.save();
  ctx.shadowColor = "rgba(5, 5, 16, 0.78)";
  ctx.shadowBlur = 70;
  ctx.shadowOffsetX = 18;
  ctx.shadowOffsetY = 14;
  const topFoldGrad = ctx.createLinearGradient(0, 0, W * 0.45, H * 0.45);
  topFoldGrad.addColorStop(0, "#141530");
  topFoldGrad.addColorStop(0.6, "#1f2043");
  topFoldGrad.addColorStop(1, "#161733");
  ctx.fillStyle = topFoldGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W * 0.52, 0);
  ctx.lineTo(0, H * 0.63);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 3. Bottom-right diagonal glitter halftone ribbon + overlaying navy fold facet.
  drawGlitterBand(ctx, W * 0.73, H * 1.04, W * 1.04, H * 0.46, 165, 9871, "left");

  ctx.save();
  ctx.shadowColor = "rgba(5, 5, 16, 0.8)";
  ctx.shadowBlur = 65;
  ctx.shadowOffsetX = -16;
  ctx.shadowOffsetY = -12;
  const bottomFoldGrad = ctx.createLinearGradient(W * 0.7, H * 0.7, W, H);
  bottomFoldGrad.addColorStop(0, "#1a1b3a");
  bottomFoldGrad.addColorStop(1, "#13142c");
  ctx.fillStyle = bottomFoldGrad;
  ctx.beginPath();
  ctx.moveTo(W, H);
  ctx.lineTo(W * 0.76, H);
  ctx.lineTo(W, H * 0.58);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 4. Ornate gold rosette medallion (top-left).
  drawGoldAwardBadge(ctx, W * 0.135, H * 0.255, 128, getCertificateYear(data.issuedAt));

  // 5. Right-aligned "CERTIFICATE / OF COMPLETION" header in metallic gold.
  const goldHeaderGrad = ctx.createLinearGradient(W * 0.52, H * 0.1, W * 0.92, H * 0.24);
  goldHeaderGrad.addColorStop(0, "#d79f44");
  goldHeaderGrad.addColorStop(0.5, "#fae49a");
  goldHeaderGrad.addColorStop(1, "#d59b3f");
  ctx.fillStyle = goldHeaderGrad;
  ctx.textBaseline = "alphabetic";
  ctx.font = '600 94px "Montserrat", "Inter", sans-serif';
  drawTrackedText(ctx, "CERTIFICATE", W * 0.915, H * 0.158, 17, "right");

  ctx.font = '300 64px "Montserrat", "Inter", sans-serif';
  drawTrackedText(ctx, "OF COMPLETION", W * 0.915, H * 0.222, 16, "right");

  // Thin horizontal gold line underneath header.
  ctx.strokeStyle = "#e8c46f";
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(W * 0.565, H * 0.252);
  ctx.lineTo(W * 0.915, H * 0.252);
  ctx.stroke();

  // 6. "PROUDLY PRESENTED TO" subtitle.
  ctx.fillStyle = "#e6e7f2";
  ctx.font = '600 34px "Montserrat", "Inter", sans-serif';
  drawTrackedText(ctx, "PROUDLY PRESENTED TO", W * 0.5, H * 0.378, 12, "center");

  // 7. Recipient Name in flowing metallic gold script ("Great Vibes").
  const studentName = data.studentName.trim() || "LearnFlow Student";
  let scriptSize = 186;
  ctx.font = `400 ${scriptSize}px "Great Vibes", "Fraunces", cursive`;
  while (scriptSize > 92 && ctx.measureText(studentName).width > W * 0.78) {
    scriptSize -= 8;
    ctx.font = `400 ${scriptSize}px "Great Vibes", "Fraunces", cursive`;
  }
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  const nameGrad = ctx.createLinearGradient(0, H * 0.42, 0, H * 0.56);
  nameGrad.addColorStop(0, "#fceda8");
  nameGrad.addColorStop(0.5, "#e6b84f");
  nameGrad.addColorStop(1, "#c78d31");
  ctx.fillStyle = nameGrad;
  ctx.textAlign = "center";
  ctx.fillText(studentName, W * 0.5, H * 0.515);
  ctx.restore();

  // 8. Course title uppercase tracked line.
  const courseUpper = (data.courseTitle || "LEARNFLOW COURSE").toUpperCase();
  let courseFontSize = 36;
  ctx.font = `700 ${courseFontSize}px "Montserrat", "Inter", sans-serif`;
  while (courseFontSize > 24 && ctx.measureText(courseUpper).width + courseUpper.length * 7 > W * 0.78) {
    courseFontSize -= 2;
    ctx.font = `700 ${courseFontSize}px "Montserrat", "Inter", sans-serif`;
  }
  ctx.fillStyle = "#f1f2f9";
  drawTrackedText(ctx, courseUpper, W * 0.5, H * 0.59, 7, "center");

  // 9. Descriptive completion paragraph.
  ctx.fillStyle = "#cfd1e3";
  ctx.font = '400 26px "Montserrat", "Inter", sans-serif';
  ctx.textAlign = "center";
  const bodyCopy =
    "For successfully completing all required lessons, practical coursework, and graded assessments in this LearnFlow Academy program. Awarded in recognition of dedication, mastery, and commitment to continuous learning.";
  const lines = wrapParagraph(ctx, bodyCopy, W * 0.66);
  let lineY = H * 0.652;
  for (const line of lines.slice(0, 4)) {
    ctx.fillText(line, W * 0.5, lineY);
    lineY += 40;
  }

  // 10. Bottom DATE and SIGNATURE lines.
  const lineBaseY = H * 0.855;
  ctx.strokeStyle = "#cfd1e3";
  ctx.lineWidth = 2.6;

  // Date block (left)
  const dateCenterX = W * 0.205;
  ctx.beginPath();
  ctx.moveTo(dateCenterX - 185, lineBaseY);
  ctx.lineTo(dateCenterX + 185, lineBaseY);
  ctx.stroke();

  ctx.fillStyle = "#f4f5fa";
  ctx.font = '500 30px "Montserrat", "Inter", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText(formatCertificateDate(data.issuedAt), dateCenterX, lineBaseY - 20);

  ctx.fillStyle = "#d5d7e8";
  ctx.font = '600 24px "Montserrat", "Inter", sans-serif';
  drawTrackedText(ctx, "DATE", dateCenterX, lineBaseY + 42, 6, "center");

  // Signature block (right-center)
  const sigCenterX = W * 0.605;
  ctx.beginPath();
  ctx.moveTo(sigCenterX - 195, lineBaseY);
  ctx.lineTo(sigCenterX + 195, lineBaseY);
  ctx.stroke();

  const instructorName = data.instructorName.trim() || "LearnFlow Faculty";
  ctx.fillStyle = "#f4df95";
  ctx.font = '400 58px "Great Vibes", "Fraunces", cursive';
  ctx.textAlign = "center";
  ctx.fillText(instructorName, sigCenterX, lineBaseY - 18);

  ctx.fillStyle = "#d5d7e8";
  ctx.font = '600 24px "Montserrat", "Inter", sans-serif';
  drawTrackedText(ctx, "SIGNATURE", sigCenterX, lineBaseY + 42, 6, "center");

  // Subtle verification code footer.
  ctx.fillStyle = "rgba(213, 215, 232, 0.72)";
  ctx.font = '500 20px "Montserrat", "Inter", sans-serif';
  drawTrackedText(ctx, `LEARNFLOW ACADEMY  ·  VERIFICATION CODE: ${data.code}`, W * 0.41, H * 0.948, 3, "center");

  // Export high-res PNG into A4 Landscape jsPDF.
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });
  const imgData = canvas.toDataURL("image/png", 1.0);
  pdf.addImage(imgData, "PNG", 0, 0, 297, 210, undefined, "FAST");

  const safeCode = (data.code || "learnflow").replace(/[^a-zA-Z0-9_-]/g, "");
  pdf.save(`LearnFlow-Certificate-${safeCode}.pdf`);
}
