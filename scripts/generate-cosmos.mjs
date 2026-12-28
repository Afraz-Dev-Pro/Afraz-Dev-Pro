import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRng, escapeXml, flarePath, fmt, OBSIDIAN_THEME, writeHashedSvg } from "./svg-utils.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const configPath = path.join(rootDir, "galaxy.config.json");
const assetsDir = path.join(rootDir, "assets");

function synthesizeFallbackCalendar(totalTarget, longestStreakDays) {
  const rng = createRng(20261228);
  const monthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const streakLen = Math.max(1, Math.min(20, longestStreakDays || 12));
  const activeDays = [];

  for (let i = 0; i < 25; i++) {
    const m = Math.min(10, Math.floor((i / 25) * 11));
    activeDays.push({
      month: m,
      week: Math.max(0.5, Math.min(46.5, m * 4.33 + rng() * 3.8)),
      day: Math.floor(rng() * 7),
      inStreak: false,
      weight: 0.45 + rng() * 1.35,
    });
  }
  for (let i = 0; i < streakLen; i++) {
    activeDays.push({
      month: 11,
      week: 47.4 + i * 0.34,
      day: i % 7,
      inStreak: true,
      weight: 1.7 + rng() * 1.9,
    });
  }

  const totalWeight = activeDays.reduce((s, d) => s + d.weight, 0);
  let assigned = 0;
  for (let i = 0; i < activeDays.length; i++) {
    const count =
      i === activeDays.length - 1
        ? Math.max(1, totalTarget - assigned)
        : Math.max(1, Math.round((activeDays[i].weight / totalWeight) * totalTarget));
    activeDays[i].count = count;
    assigned += count;
  }

  const months = monthNames.map((name, idx) => ({
    name,
    count: activeDays.filter((d) => d.month === idx).reduce((s, d) => s + d.count, 0),
  }));

  return { activeDays, months, activeNights: activeDays.length };
}

function resolveCalendarData(config) {
  const cal = config.calendar;
  if (cal?.months?.length === 12 && cal?.activeDays?.length > 0) {
    return {
      activeDays: cal.activeDays,
      months: cal.months,
      activeNights: cal.activeNights ?? cal.activeDays.length,
    };
  }
  return synthesizeFallbackCalendar(
    Math.max(1, Number(config.contributionsLastYear) || 1),
    Number(config.longestStreakDays) || 12
  );
}

export function buildConstellationCosmosSvg(config) {
  const rng = createRng(7741);
  const W = 960;
  const H = 460;
  const { activeDays, months, activeNights } = resolveCalendarData(config);

  const anchors = activeDays.map((day, idx) => {
    const nx = Math.max(0, Math.min(1, (day.week ?? idx) / 52));
    const ny = ((day.day ?? idx % 7) - 3) / 3.5;
    const wave = Math.sin(nx * Math.PI * 2.1 + 0.4) * 48 + Math.cos(nx * Math.PI * 4.2) * 16;
    const z = day.inStreak ? 0.85 : 0.25 + rng() * 0.7;
    const perspective = 0.72 + z * 0.36;

    const x = 48 + nx * (W - 96) + (rng() - 0.5) * 20;
    const baseCenterY = 162 + wave + ny * 68 * perspective;
    const y = Math.max(32, Math.min(286, baseCenterY));
    return { ...day, idx, x, y, z };
  });

  const constellationLines = [];
  const streakAnchors = anchors.filter((a) => a.inStreak);
  const regularAnchors = anchors.filter((a) => !a.inStreak);

  for (let i = 0; i < regularAnchors.length - 1; i++) {
    const a = regularAnchors[i];
    const b = regularAnchors[i + 1];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 135) {
      constellationLines.push(
        `    <line x1="${fmt(a.x)}" y1="${fmt(a.y)}" x2="${fmt(b.x)}" y2="${fmt(b.y)}" stroke="#60a5fa" stroke-width="0.85" opacity="0.34" />`
      );
    }
    if (i + 2 < regularAnchors.length) {
      const c = regularAnchors[i + 2];
      if (Math.hypot(c.x - a.x, c.y - a.y) < 105 && rng() > 0.45) {
        constellationLines.push(
          `    <line x1="${fmt(a.x)}" y1="${fmt(a.y)}" x2="${fmt(c.x)}" y2="${fmt(c.y)}" stroke="#a78bfa" stroke-width="0.7" opacity="0.24" />`
        );
      }
    }
  }

  for (let i = 0; i < streakAnchors.length - 1; i++) {
    const a = streakAnchors[i];
    const b = streakAnchors[i + 1];
    constellationLines.push(
      `    <line x1="${fmt(a.x)}" y1="${fmt(a.y)}" x2="${fmt(b.x)}" y2="${fmt(b.y)}" stroke="#fde047" stroke-width="1.35" opacity="0.64" />`
    );
  }

  const farStars = [];
  const midStars = [];
  const nearStars = [];
  let totalStars = 0;

  const farColors = ["#e2e8f0", "#cbd5e1", "#bfdbfe", "#ddd6fe"];
  const midColors = ["#f8fafc", "#93c5fd", "#c4b5fd", "#e0e7ff", "#fef9c3"];

  for (const anchor of anchors) {
    const dayStars = Math.max(0, Number(anchor.count) || 0);
    for (let s = 0; s < dayStars; s++) {
      totalStars++;
      const isAnchorStar = s === 0;
      const layerRoll = isAnchorStar ? 0.98 : rng();

      let sx;
      let sy;
      if (isAnchorStar) {
        sx = anchor.x;
        sy = anchor.y;
      } else if (rng() < 0.62) {
        const angle = rng() * Math.PI * 2;
        const radius = Math.pow(rng(), 0.72) * (38 + (1 - anchor.z) * 52);
        sx = anchor.x + Math.cos(angle) * radius * 1.4;
        sy = anchor.y + Math.sin(angle) * radius * 0.88;
      } else {
        sx = 14 + rng() * (W - 28);
        sy = 14 + rng() * (H - 40);
      }

      sx = Math.max(10, Math.min(W - 10, sx));
      sy = Math.max(10, Math.min(H - 12, sy));

      if (layerRoll < 0.60) {
        const r = 0.42 + rng() * 0.45;
        const op = 0.28 + rng() * 0.46;
        const col = farColors[Math.floor(rng() * farColors.length)];
        farStars.push(`<circle cx="${fmt(sx)}" cy="${fmt(sy)}" r="${fmt(r)}" fill="${col}" opacity="${fmt(op)}"/>`);
      } else if (layerRoll < 0.96) {
        const r = 0.78 + rng() * 0.62;
        const op = 0.62 + rng() * 0.36;
        const col = anchor.inStreak && rng() > 0.35 ? "#fef08a" : midColors[Math.floor(rng() * midColors.length)];
        midStars.push(`<circle cx="${fmt(sx)}" cy="${fmt(sy)}" r="${fmt(r)}" fill="${col}" opacity="${fmt(op)}"/>`);
        if (rng() > 0.94 && sy < 295) {
          midStars.push(`<circle cx="${fmt(sx)}" cy="${fmt(sy)}" r="${fmt(r * 2.6)}" fill="${col}" opacity="0.16"/>`);
        }
      } else {
        const r = isAnchorStar ? 1.7 + anchor.z * 0.75 : 1.25 + rng() * 0.5;
        const glowColor = anchor.inStreak ? "#facc15" : rng() > 0.5 ? "#60a5fa" : "#a855f7";
        const coreColor = anchor.inStreak ? "#fefce8" : "#ffffff";
        nearStars.push(`<circle cx="${fmt(sx)}" cy="${fmt(sy)}" r="${fmt(r * 3.3)}" fill="${glowColor}" opacity="0.22"/>`);
        nearStars.push(`<circle cx="${fmt(sx)}" cy="${fmt(sy)}" r="${fmt(r)}" fill="${coreColor}" opacity="0.98"/>`);
        if (isAnchorStar || rng() > 0.55) {
          const spikeLen = isAnchorStar ? r * 4.3 : r * 3.1;
          nearStars.push(`<path d="${flarePath(sx, sy, spikeLen)}" fill="${coreColor}" opacity="${isAnchorStar ? 0.9 : 0.72}"/>`);
        }
      }
    }
  }

  const displayedTotal = Number(config.contributionsLastYear) || totalStars;
  const formattedTotal = displayedTotal.toLocaleString("en-US");
  const maxMonth = Math.max(...months.map((m) => m.count), 1);

  const monthCols = months
    .map((m, idx) => {
      const x = 62 + (idx / 11) * (W - 124);
      const isPeak = m.count > 0 && m.count >= maxMonth * 0.75;
      const hasActivity = m.count > 0;
      const labelColor = isPeak ? "#fde047" : hasActivity ? "#94a3b8" : "#475569";
      const valColor = isPeak ? "#fef08a" : hasActivity ? "#e2e8f0" : "#475569";
      const dotColor = isPeak ? "#facc15" : hasActivity ? "#38bdf8" : "#334155";
      return `    <g>
      <circle cx="${fmt(x)}" cy="312" r="${isPeak ? 3.2 : 2.1}" fill="${dotColor}" opacity="${hasActivity ? 0.95 : 0.45}"/>
      <text x="${fmt(x)}" y="330" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10.5" font-weight="600" letter-spacing="0.8" fill="${labelColor}">${escapeXml(m.name)}</text>
      <text x="${fmt(x)}" y="347" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="12" font-weight="700" fill="${valColor}">${Number(m.count).toLocaleString("en-US")}</text>
    </g>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="cosmosTitle cosmosDesc">
  <title id="cosmosTitle">@${escapeXml(config.username)} Constellation Cosmos</title>
  <desc id="cosmosDesc">${formattedTotal} contributions rendered as ${totalStars} 3D stars across ${activeNights} active nights.</desc>
  <defs>
    <clipPath id="clipCosmos"><rect width="${W}" height="${H}" rx="18"/></clipPath>
    <linearGradient id="obsidianBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${OBSIDIAN_THEME.bgStart}"/>
      <stop offset="52%" stop-color="${OBSIDIAN_THEME.bgMid}"/>
      <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgEnd}"/>
    </linearGradient>
    <radialGradient id="nebulaA" cx="28%" cy="40%" r="45%">
      <stop offset="0%" stop-color="#1d4ed8" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgStart}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="nebulaB" cx="72%" cy="48%" r="45%">
      <stop offset="0%" stop-color="#6d28d9" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgStart}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="nebulaC" cx="86%" cy="34%" r="28%">
      <stop offset="0%" stop-color="#ca8a04" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgStart}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="textScrim" x1="0%" y1="100%" x2="0%" y2="0%">
      <stop offset="0%" stop-color="${OBSIDIAN_THEME.bgStart}" stop-opacity="0.95"/>
      <stop offset="70%" stop-color="${OBSIDIAN_THEME.bgStart}" stop-opacity="0.65"/>
      <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgStart}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="monthLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#1e293b" stop-opacity="0.2"/>
      <stop offset="50%" stop-color="#334155" stop-opacity="0.8"/>
      <stop offset="100%" stop-color="#eab308" stop-opacity="0.6"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#clipCosmos)">
    <rect width="${W}" height="${H}" fill="url(#obsidianBg)"/>
    <rect width="${W}" height="${H}" fill="url(#nebulaA)"/>
    <rect width="${W}" height="${H}" fill="url(#nebulaB)"/>
    <rect width="${W}" height="${H}" fill="url(#nebulaC)"/>

    <g>${farStars.join("")}</g>
    <g>
${constellationLines.join("\n")}
    </g>
    <g>${midStars.join("")}</g>
    <g>${nearStars.join("")}</g>

    <rect x="0" y="294" width="${W}" height="166" fill="url(#textScrim)"/>

    <line x1="52" y1="312" x2="908" y2="312" stroke="url(#monthLineGrad)" stroke-width="1"/>
${monthCols}

    <text x="52" y="384" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="11" font-weight="600" letter-spacing="2.3" fill="#7c8eb6">CONSTELLATION COSMOS &#183; 1 STAR = 1 CONTRIBUTION</text>
    <text x="52" y="424" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="36" font-weight="800" letter-spacing="-0.8" fill="#f8fafc">${formattedTotal}</text>
    <text x="160" y="424" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="14" font-weight="500" fill="#93c5fd">stars in the sky &#183; ${activeNights} active nights</text>
    <text x="908" y="424" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="12.5" font-weight="500" fill="#7c8eb6">@${escapeXml(config.username)}</text>
  </g>
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="17.25" fill="none" stroke="${OBSIDIAN_THEME.border}" stroke-width="1.2"/>
</svg>
`;
}

export function buildDeepSpaceGravitySvg(config) {
  const rng = createRng(9101);
  const W = 960;
  const H = 270;
  const centerY = 112;
  const palette = ["#f8fafc", "#cbd5e1", "#93c5fd", "#c4b5fd", "#fef9c3", "#99f6e4"];
  const stars = [];
  for (let i = 0; i < 185; i++) {
    const x = 14 + rng() * (W - 28);
    const y = 12 + rng() * (H - 24);
    const r = 0.4 + rng() * 0.95;
    const op = 0.16 + rng() * 0.55;
    const c = palette[Math.floor(rng() * palette.length)];
    stars.push(`<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(r)}" fill="${c}" opacity="${fmt(op)}"/>`);
  }

  const pulsars = [
    { x: 300, y: centerY, val: String(config.totalStars), label: "stars", color: "#2dd4bf", core: "#f0fdfa", tilt: -32 },
    { x: 482, y: centerY, val: String(config.followers), label: "followers", color: "#f472b6", core: "#fdf2f8", tilt: 28 },
    { x: 664, y: centerY, val: String(config.totalRepos), label: "repositories", color: "#fb923c", core: "#fff7ed", tilt: -24 },
    { x: 846, y: centerY, val: String(config.longestStreakDays), label: "days in a row", color: "#38bdf8", core: "#f0f9ff", tilt: 34 },
  ];

  const pulsarNodes = pulsars
    .map(
      (p, idx) => `    <g>
      <defs>
        <radialGradient id="pg${idx}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${p.core}"/>
          <stop offset="28%" stop-color="${p.color}" stop-opacity="0.65"/>
          <stop offset="68%" stop-color="${p.color}" stop-opacity="0.14"/>
          <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgStart}" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="jet${idx}" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="${p.color}" stop-opacity="0"/>
          <stop offset="48%" stop-color="${p.core}" stop-opacity="0.65"/>
          <stop offset="52%" stop-color="${p.core}" stop-opacity="0.65"/>
          <stop offset="100%" stop-color="${p.color}" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <circle cx="${p.x}" cy="${p.y}" r="32" fill="none" stroke="${p.color}" stroke-width="0.9" opacity="0.34"/>
      <circle cx="${p.x}" cy="${p.y}" r="38" fill="none" stroke="#eab308" stroke-width="0.65" stroke-dasharray="1 6" opacity="0.3"/>
      <g transform="translate(${p.x} ${p.y}) rotate(${p.tilt})">
        <rect x="-1.4" y="-44" width="2.8" height="88" rx="1.4" fill="url(#jet${idx})"/>
        <ellipse cx="0" cy="0" rx="22" ry="7" fill="none" stroke="${p.color}" stroke-width="0.9" opacity="0.32"/>
      </g>
      <circle cx="${p.x}" cy="${p.y}" r="30" fill="url(#pg${idx})"/>
      <circle cx="${p.x}" cy="${p.y}" r="5.5" fill="${p.core}"/>
      <path d="${flarePath(p.x, p.y, 16)}" fill="${p.core}" opacity="0.88"/>
      <text x="${p.x}" y="182" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="27" font-weight="800" fill="#f8fafc">${escapeXml(p.val)}</text>
      <text x="${p.x}" y="203" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="13" fill="#8899be">${escapeXml(p.label)}</text>
    </g>`
    )
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="gravityTitle gravityDesc">
  <title id="gravityTitle">@${escapeXml(config.username)} Deep Space Gravity</title>
  <desc id="gravityDesc">${config.totalStars} stars, ${config.followers} followers, ${config.totalRepos} repositories, ${config.longestStreakDays} days in a row.</desc>
  <defs>
    <clipPath id="clipAC"><rect width="${W}" height="${H}" rx="18"/></clipPath>
    <linearGradient id="bgAC" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${OBSIDIAN_THEME.bgStart}"/>
      <stop offset="55%" stop-color="#090a13"/>
      <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgEnd}"/>
    </linearGradient>
    <radialGradient id="bhHalo" cx="50%" cy="50%" r="50%">
      <stop offset="28%" stop-color="#f59e0b" stop-opacity="0.45"/>
      <stop offset="55%" stop-color="#7c3aed" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgStart}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="diskGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#7c3aed" stop-opacity="0.2"/>
      <stop offset="30%" stop-color="#f59e0b" stop-opacity="0.85"/>
      <stop offset="50%" stop-color="#fef9c3" stop-opacity="0.98"/>
      <stop offset="70%" stop-color="#ea580c" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#7c3aed" stop-opacity="0.2"/>
    </linearGradient>
    <linearGradient id="auroraFloor" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#14b8a6" stop-opacity="0.16"/>
      <stop offset="35%" stop-color="#ec4899" stop-opacity="0.14"/>
      <stop offset="68%" stop-color="#f59e0b" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.18"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#clipAC)">
    <rect width="${W}" height="${H}" fill="url(#bgAC)"/>
    ${stars.join("")}

    <circle cx="480" cy="365" r="345" fill="none" stroke="#1e294b" stroke-width="1" opacity="0.68"/>
    <circle cx="480" cy="365" r="295" fill="none" stroke="#eab308" stroke-width="0.7" stroke-dasharray="2 12" opacity="0.36"/>
    <line x1="60" y1="${centerY}" x2="900" y2="${centerY}" stroke="#1c2542" stroke-width="0.9"/>
    <line x1="188" y1="${centerY}" x2="900" y2="${centerY}" stroke="#334155" stroke-width="0.7" stroke-dasharray="2 8" opacity="0.5"/>

    <path d="M 0 236 Q 240 206 480 230 T 960 222 L 960 270 L 0 270 Z" fill="url(#auroraFloor)"/>

    <text x="52" y="38" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="11.5" font-weight="600" letter-spacing="2.4" fill="#7c8eb6">DEEP SPACE GRAVITY</text>

    <circle cx="114" cy="${centerY + 8}" r="88" fill="url(#bhHalo)"/>
    <g transform="translate(114 ${centerY + 8}) rotate(-14)">
      <ellipse cx="0" cy="-10" rx="34" ry="26" fill="none" stroke="#fde68a" stroke-width="3.2" opacity="0.55"/>
      <ellipse cx="0" cy="6" rx="32" ry="22" fill="none" stroke="#c084fc" stroke-width="2.2" opacity="0.35"/>
      <ellipse cx="0" cy="0" rx="76" ry="16" fill="none" stroke="url(#diskGrad)" stroke-width="7" opacity="0.48"/>
      <ellipse cx="0" cy="0" rx="58" ry="12" fill="none" stroke="#fef08a" stroke-width="2.5" opacity="0.65"/>
    </g>
    <circle cx="114" cy="${centerY + 8}" r="27" fill="#020306" stroke="#fde047" stroke-width="1.6"/>
    <g transform="translate(114 ${centerY + 8}) rotate(-14)">
      <path d="M -76 0 A 76 16 0 0 0 76 0" fill="none" stroke="url(#diskGrad)" stroke-width="7" opacity="0.88"/>
      <path d="M -58 0 A 58 12 0 0 0 58 0" fill="none" stroke="#fefce8" stroke-width="2.6" opacity="0.95"/>
    </g>

${pulsarNodes}
  </g>
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="17.25" fill="none" stroke="${OBSIDIAN_THEME.border}" stroke-width="1.2"/>
</svg>
`;
}

export function generateCosmosCards(providedConfig = null) {
  const config = providedConfig || JSON.parse(fs.readFileSync(configPath, "utf8"));
  const cosmosRelPath = writeHashedSvg(assetsDir, "constellation-cosmos", buildConstellationCosmosSvg(config));
  const gravityRelPath = writeHashedSvg(assetsDir, "deep-space-gravity", buildDeepSpaceGravitySvg(config));
  return { cosmosRelPath, gravityRelPath };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { cosmosRelPath, gravityRelPath } = generateCosmosCards();
  console.log(`Generated ${cosmosRelPath} and ${gravityRelPath}`);
}
