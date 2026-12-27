import { createCanvas, loadImage, type SKRSContext2D } from '@napi-rs/canvas';
import dns from 'dns/promises';
import fs from 'fs';
import net from 'net';
import path from 'path';
import type { WelcomeCardConfig } from '../src/types/zenith.ts';

export const WELCOME_CARD_WIDTH = 1024;
export const WELCOME_CARD_HEIGHT = 420;

export interface WelcomeSampleData {
  username: string;
  userId: string;
  serverName: string;
  memberCount: number;
  ordinal: string;
  avatarUrl?: string;
}

export function formatOrdinal(n: number): string {
  const num = Math.max(0, Math.floor(n));
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
  switch (num % 10) {
    case 1:
      return `${num}st`;
    case 2:
      return `${num}nd`;
    case 3:
      return `${num}rd`;
    default:
      return `${num}th`;
  }
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::' || normalized === '0:0:0:0:0:0:0:1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe80') || normalized.startsWith('ff')) return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

export function isSafeHttpsUrlSyntax(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host === 'metadata.google.internal'
  ) {
    return false;
  }
  if (net.isIP(host)) {
    return !isPrivateOrReservedIp(host);
  }
  return true;
}

export async function isSafeExternalHttpsUrl(raw: string): Promise<boolean> {
  if (!isSafeHttpsUrlSyntax(raw)) return false;
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host)) {
      return !isPrivateOrReservedIp(host);
    }
    const records = await dns.lookup(host, { all: true, verbatim: false });
    if (!records.length) return false;
    return records.every((r) => !isPrivateOrReservedIp(r.address));
  } catch {
    return false;
  }
}

export function isAllowedLocalAssetPath(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return raw.startsWith('/uploads/') || raw.startsWith('/assets/');
}

function resolveSafeLocalFile(rawPath: string): string | null {
  const cleanRel = rawPath.split('?')[0].split('#')[0];
  if (cleanRel.includes('..') || cleanRel.includes('\0')) return null;

  if (cleanRel.startsWith('/uploads/')) {
    const uploadsBase = path.resolve(process.cwd(), 'uploads');
    const target = path.resolve(uploadsBase, cleanRel.slice('/uploads/'.length));
    if (!target.startsWith(uploadsBase + path.sep)) return null;
    return fs.existsSync(target) ? target : null;
  }
  if (cleanRel.startsWith('/assets/')) {
    const publicBase = path.resolve(process.cwd(), 'public', 'assets');
    const target = path.resolve(publicBase, cleanRel.slice('/assets/'.length));
    if (!target.startsWith(publicBase + path.sep)) return null;
    return fs.existsSync(target) ? target : null;
  }
  return null;
}

async function safeLoadImage(src: string | undefined): Promise<Awaited<ReturnType<typeof loadImage>> | null> {
  if (!src || typeof src !== 'string') return null;
  const trimmed = src.trim();
  if (!trimmed) return null;

  try {
    if (isAllowedLocalAssetPath(trimmed)) {
      const localPath = resolveSafeLocalFile(trimmed);
      if (!localPath) return null;
      const buf = fs.readFileSync(localPath);
      return await loadImage(buf);
    }
    if (await isSafeExternalHttpsUrl(trimmed)) {
      const resp = await fetch(trimmed, {
        signal: AbortSignal.timeout(4000),
        redirect: 'error',
      });
      if (!resp.ok) return null;
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (!ct.startsWith('image/')) return null;
      const arr = await resp.arrayBuffer();
      if (arr.byteLength > 8 * 1024 * 1024) return null;
      return await loadImage(Buffer.from(arr));
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeHex(color: string | undefined, fallback: string): string {
  if (!color || typeof color !== 'string') return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed) || /^#[0-9a-fA-F]{3}$/.test(trimmed)) return trimmed;
  return fallback;
}

function replaceWelcomeVars(text: string, sample: WelcomeSampleData): string {
  const now = new Date();
  return String(text || '')
    .replace(/\{user\}/gi, `@${sample.username}`)
    .replace(/\{username\}/gi, sample.username)
    .replace(/\{usertag\}/gi, sample.username)
    .replace(/\{userid\}/gi, sample.userId)
    .replace(/\{server\}/gi, sample.serverName)
    .replace(/\{guild\}/gi, sample.serverName)
    .replace(/\{membercount\}/gi, String(sample.memberCount))
    .replace(/\{ordinal\}/gi, sample.ordinal)
    .replace(/\{date\}/gi, now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))
    .replace(/\{time\}/gi, now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
}

function drawRoundedRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawFittedText(
  ctx: SKRSContext2D,
  text: string,
  x: number,
  y: number,
  baseSize: number,
  color: string,
  weight: string,
  maxWidth: number,
  minSize = 16
): number {
  let size = Math.max(minSize, Math.min(96, Math.round(baseSize)));
  const family = 'ui-monospace, "SF Mono", "DejaVu Sans Mono", Menlo, Consolas, monospace';
  ctx.font = `${weight} ${size}px ${family}`;
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${family}`;
  }

  let displayText = text;
  if (ctx.measureText(displayText).width > maxWidth) {
    while (displayText.length > 3 && ctx.measureText(`${displayText}...`).width > maxWidth) {
      displayText = displayText.slice(0, -1);
    }
    displayText = `${displayText}...`;
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = color;
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 3;
  ctx.fillText(displayText, x, y);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  return size;
}

function drawGeometricAccents(ctx: SKRSContext2D, w: number, h: number, primary: string, secondary: string): void {
  ctx.save();

  // Top-right bold angular ribbon
  const topGrad = ctx.createLinearGradient(w * 0.55, 0, w, h * 0.65);
  topGrad.addColorStop(0, primary);
  topGrad.addColorStop(1, secondary);
  ctx.fillStyle = topGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.58, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h * 0.56);
  ctx.lineTo(w * 0.87, h * 0.34);
  ctx.lineTo(w * 0.68, h * 0.14);
  ctx.closePath();
  ctx.globalAlpha = 0.92;
  ctx.fill();

  // Top-right inner bright shard
  ctx.fillStyle = '#e879f9';
  ctx.globalAlpha = 0.38;
  ctx.beginPath();
  ctx.moveTo(w * 0.72, 0);
  ctx.lineTo(w * 0.96, 0);
  ctx.lineTo(w * 0.91, h * 0.28);
  ctx.lineTo(w * 0.78, h * 0.14);
  ctx.closePath();
  ctx.fill();

  // Top-right dark cutout notch for sharp sci-fi look
  ctx.fillStyle = '#0d0d14';
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.moveTo(w * 0.82, h * 0.08);
  ctx.lineTo(w * 0.94, h * 0.04);
  ctx.lineTo(w, h * 0.34);
  ctx.lineTo(w * 0.88, h * 0.22);
  ctx.closePath();
  ctx.fill();

  // Bottom-left sweeping angular ribbon
  const botGrad = ctx.createLinearGradient(0, h * 0.42, w * 0.42, h);
  botGrad.addColorStop(0, primary);
  botGrad.addColorStop(1, secondary);
  ctx.fillStyle = botGrad;
  ctx.globalAlpha = 0.92;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.32);
  ctx.lineTo(w * 0.14, h * 0.58);
  ctx.lineTo(w * 0.36, h * 0.84);
  ctx.lineTo(w * 0.44, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Bottom-left inner bright shard
  ctx.fillStyle = '#d946ef';
  ctx.globalAlpha = 0.36;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.52);
  ctx.lineTo(w * 0.21, h * 0.78);
  ctx.lineTo(w * 0.3, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Subtle corner edge slashes
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.65;
  ctx.beginPath();
  ctx.moveTo(w * 0.61, 0);
  ctx.lineTo(w * 0.71, h * 0.14);
  ctx.lineTo(w * 0.99, h * 0.46);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, h * 0.42);
  ctx.lineTo(w * 0.14, h * 0.64);
  ctx.lineTo(w * 0.39, h);
  ctx.stroke();

  ctx.restore();
}

export async function renderWelcomeCardPng(
  rawCfg: Partial<WelcomeCardConfig> | undefined,
  sample: WelcomeSampleData
): Promise<Buffer> {
  const w = WELCOME_CARD_WIDTH;
  const h = WELCOME_CARD_HEIGHT;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const cfg: WelcomeCardConfig = {
    bgType: rawCfg?.bgType === 'solid' || rawCfg?.bgType === 'image' ? rawCfg.bgType : 'gradient',
    bgColor1: normalizeHex(rawCfg?.bgColor1, '#110d1b'),
    bgColor2: normalizeHex(rawCfg?.bgColor2, '#7c2ae8'),
    bgImageUrl: typeof rawCfg?.bgImageUrl === 'string' ? rawCfg.bgImageUrl : '',
    showAvatar: typeof rawCfg?.showAvatar === 'boolean' ? rawCfg.showAvatar : true,
    avatarShape:
      rawCfg?.avatarShape === 'rounded' || rawCfg?.avatarShape === 'square' ? rawCfg.avatarShape : 'circle',
    avatarSize: Math.max(64, Math.min(184, Math.round(Number(rawCfg?.avatarSize) || 142))),
    glowColor: normalizeHex(rawCfg?.glowColor, '#a855f7'),
    line1: {
      text: rawCfg?.line1?.text ?? '{username}',
      size: Number(rawCfg?.line1?.size) || 40,
      color: normalizeHex(rawCfg?.line1?.color, '#ffffff'),
    },
    line2: {
      text: rawCfg?.line2?.text ?? 'Welcome to the server!',
      size: Number(rawCfg?.line2?.size) || 34,
      color: normalizeHex(rawCfg?.line2?.color, '#f3f4f6'),
    },
    line3: {
      text: rawCfg?.line3?.text ?? '{ordinal} member!',
      size: Number(rawCfg?.line3?.size) || 32,
      color: normalizeHex(rawCfg?.line3?.color, '#e9d5ff'),
    },
  };

  // Clip rounded card border
  drawRoundedRect(ctx, 0, 0, w, h, 24);
  ctx.clip();

  // 1. Background
  if (cfg.bgType === 'solid') {
    ctx.fillStyle = cfg.bgColor1;
    ctx.fillRect(0, 0, w, h);
  } else {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, cfg.bgColor1);
    grad.addColorStop(0.55, '#110d1b');
    grad.addColorStop(1, '#1d1233');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  if (cfg.bgType === 'image' && cfg.bgImageUrl) {
    const bgImg = await safeLoadImage(cfg.bgImageUrl);
    if (bgImg) {
      const scale = Math.max(w / bgImg.width, h / bgImg.height);
      const dw = bgImg.width * scale;
      const dh = bgImg.height * scale;
      ctx.drawImage(bgImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.fillStyle = 'rgba(10, 10, 18, 0.48)';
      ctx.fillRect(0, 0, w, h);
    }
  }

  // Subtle ambient center glow
  const glow = ctx.createRadialGradient(w / 2, h * 0.42, 30, w / 2, h * 0.42, 420);
  glow.addColorStop(0, `${cfg.glowColor}33`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Subtle geometric shards (skip if user explicitly uploaded full custom BG image)
  if (cfg.bgType !== 'image' || !cfg.bgImageUrl) {
    drawGeometricAccents(ctx, w, h, cfg.glowColor, cfg.bgColor2);
  }

  // Dark inner vignette for guaranteed text legibility
  const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.22, w / 2, h / 2, w * 0.65);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // 2. Measure 3 lines to compute non-overlapping vertical layout
  const lines = [
    { ...cfg.line1, rendered: replaceWelcomeVars(cfg.line1.text, sample).trim(), weight: '800' },
    { ...cfg.line2, rendered: replaceWelcomeVars(cfg.line2.text, sample).trim(), weight: '700' },
    { ...cfg.line3, rendered: replaceWelcomeVars(cfg.line3.text, sample).trim(), weight: '700' },
  ].filter((l) => l.rendered.length > 0);

  const lineGap = 10;
  const maxTextWidth = w - 120;
  const approxLineHeight = (size: number) => Math.round(Math.max(18, Math.min(72, size)) * 1.18);
  const totalTextHeight = lines.reduce((acc, l, i) => acc + approxLineHeight(l.size) + (i > 0 ? lineGap : 0), 0);

  const avatarSize = cfg.showAvatar ? Math.min(cfg.avatarSize, h - totalTextHeight - 92) : 0;
  const effectiveAvatarSize = cfg.showAvatar ? Math.max(64, avatarSize) : 0;
  const avatarToTextGap = cfg.showAvatar && lines.length > 0 ? 30 : 0;
  const totalContentHeight = effectiveAvatarSize + avatarToTextGap + totalTextHeight;
  let currentY = Math.max(28, Math.round((h - totalContentHeight) / 2));

  // 3. Draw Avatar (strictly ABOVE text lines, zero overlap!)
  if (cfg.showAvatar) {
    const ax = Math.round((w - effectiveAvatarSize) / 2);
    const ay = currentY;
    const radius =
      cfg.avatarShape === 'circle'
        ? effectiveAvatarSize / 2
        : cfg.avatarShape === 'rounded'
          ? Math.round(effectiveAvatarSize * 0.2)
          : 6;

    // Outer glow aura
    ctx.save();
    ctx.shadowColor = cfg.glowColor;
    ctx.shadowBlur = 32;
    drawRoundedRect(ctx, ax, ay, effectiveAvatarSize, effectiveAvatarSize, radius);
    ctx.fillStyle = cfg.glowColor;
    ctx.fill();
    ctx.restore();

    // Clip avatar image
    ctx.save();
    drawRoundedRect(ctx, ax, ay, effectiveAvatarSize, effectiveAvatarSize, radius);
    ctx.clip();

    const avatarImg = await safeLoadImage(sample.avatarUrl || '/assets/aistudio/zenith_logo_512.png');
    if (avatarImg) {
      ctx.fillStyle = '#14141d';
      ctx.fillRect(ax, ay, effectiveAvatarSize, effectiveAvatarSize);
      const scale = Math.max(effectiveAvatarSize / avatarImg.width, effectiveAvatarSize / avatarImg.height);
      const dw = avatarImg.width * scale;
      const dh = avatarImg.height * scale;
      ctx.drawImage(avatarImg, ax + (effectiveAvatarSize - dw) / 2, ay + (effectiveAvatarSize - dh) / 2, dw, dh);
    } else {
      const avGrad = ctx.createLinearGradient(ax, ay, ax + effectiveAvatarSize, ay + effectiveAvatarSize);
      avGrad.addColorStop(0, '#2a223b');
      avGrad.addColorStop(1, cfg.glowColor);
      ctx.fillStyle = avGrad;
      ctx.fillRect(ax, ay, effectiveAvatarSize, effectiveAvatarSize);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(effectiveAvatarSize * 0.44)}px sans-serif`;
      ctx.fillText((sample.username[0] || 'Z').toUpperCase(), w / 2, ay + effectiveAvatarSize / 2);
    }
    ctx.restore();

    // Crisp rim border
    ctx.save();
    drawRoundedRect(ctx, ax, ay, effectiveAvatarSize, effectiveAvatarSize, radius);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();

    currentY += effectiveAvatarSize + avatarToTextGap;
  }

  // 4. Draw 3 text lines with auto-shrink & zero overflow
  for (const line of lines) {
    const fittedSize = drawFittedText(ctx, line.rendered, w / 2, currentY, line.size, line.color, line.weight, maxTextWidth, 18);
    currentY += Math.round(fittedSize * 1.18) + lineGap;
  }

  // Subtle inner card frame
  ctx.save();
  drawRoundedRect(ctx, 1, 1, w - 2, h - 2, 23);
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  return canvas.toBuffer('image/png');
}
