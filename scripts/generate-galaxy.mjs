import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRng, escapeXml, fmt, OBSIDIAN_THEME, writeHashedSvg } from "./svg-utils.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const configPath = path.join(rootDir, "galaxy.config.json");
const assetsDir = path.join(rootDir, "assets");
const readmePath = path.join(rootDir, "README.md");

const WIDTH = 960;
const HEIGHT = 480;
const GALAXY_CX = 648;
const GALAXY_CY = 244;

/** Label safety boxes so dust particles don't obscure repo text. */
function getLabelExclusions(repos) {
  return repos.map((repo) => {
    const labelLen = repo.name.length * 7.6 + 34;
    if (repo.align === "left") {
      return {
        x1: repo.x - 18 - labelLen,
        x2: repo.x + 12,
        y1: repo.y - 14,
        y2: repo.y + 14,
      };
    }
    return {
      x1: repo.x - 12,
      x2: repo.x + 18 + labelLen,
      y1: repo.y - 14,
      y2: repo.y + 14,
    };
  });
}

function inExclusions(x, y, boxes) {
  if (x < 290 && y > 40 && y < 425) return true;
  return boxes.some((b) => x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2);
}

function generateBackgroundStars(rng, exclusions) {
  const stars = [];
  const palette = ["#e2e8f0", "#cbd5e1", "#93c5fd", "#c4b5fd", "#fef08a"];
  for (let i = 0; i < 155; i++) {
    const x = 18 + rng() * (WIDTH - 36);
    const y = 18 + rng() * (HEIGHT - 36);
    if (inExclusions(x, y, exclusions)) continue;
    const r = 0.55 + rng() * 1.15;
    const opacity = 0.14 + rng() * 0.45;
    const color = palette[Math.floor(rng() * palette.length)];
    stars.push(
      `    <circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(r)}" fill="${color}" opacity="${fmt(opacity)}" />`
    );
  }
  return stars.join("\n");
}

function generateSpiralArms(rng, exclusions, arms) {
  const particles = [];
  const defaultColors = ["#3b82f6", "#eab308", "#a855f7", "#4c8cb5"];
  const colors = arms.map((a, idx) => a.color || defaultColors[idx % defaultColors.length]);
  const armSpecs = [
    { baseAngle: 2.85, color: colors[0] || defaultColors[0], count: 95, maxR: 270, turns: 1.15 },
    { baseAngle: -0.35, color: colors[1] || defaultColors[1], count: 85, maxR: 260, turns: 1.18 },
    { baseAngle: 1.25, color: colors[2] || defaultColors[2], count: 78, maxR: 255, turns: 1.16 },
    { baseAngle: 4.35, color: colors[3] || defaultColors[3], count: 52, maxR: 245, turns: 1.10 },
  ];

  const tilt = (-15 * Math.PI) / 180;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  for (const arm of armSpecs) {
    for (let i = 0; i < arm.count; i++) {
      const progress = Math.pow(rng(), 0.78);
      const radius = 26 + progress * arm.maxR;
      const theta = arm.baseAngle + progress * Math.PI * arm.turns;
      const spread = (rng() - 0.5) * (14 + progress * 30);
      const radialJitter = (rng() - 0.5) * 14;

      const lx = (radius + radialJitter) * Math.cos(theta) + spread * Math.cos(theta + Math.PI / 2);
      const ly = ((radius + radialJitter) * Math.sin(theta) + spread * Math.sin(theta + Math.PI / 2)) * 0.62;

      const x = GALAXY_CX + (lx * cosT - ly * sinT);
      const y = GALAXY_CY + (lx * sinT + ly * cosT);

      if (x < 260 || x > WIDTH - 16 || y < 16 || y > HEIGHT - 16) continue;
      if (inExclusions(x, y, exclusions)) continue;

      const r = 0.75 + (1 - progress * 0.45) * (0.7 + rng() * 1.15);
      const opacity = 0.25 + (1 - progress * 0.4) * (0.2 + rng() * 0.48);
      particles.push(
        `    <circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(r)}" fill="${arm.color}" opacity="${fmt(opacity)}" />`
      );
    }
  }
  return particles.join("\n");
}

function renderMinorRepos(minorRepos) {
  return minorRepos
    .map((repo) => {
      const haloR = repo.r * 3.4;
      return [
        `    <circle cx="${repo.x}" cy="${repo.y}" r="${fmt(haloR)}" fill="${repo.color}" opacity="0.22" />`,
        `    <circle cx="${repo.x}" cy="${repo.y}" r="${fmt(repo.r)}" fill="${repo.color}" opacity="0.92" />`,
        `    <circle cx="${repo.x}" cy="${repo.y}" r="${fmt(repo.r * 0.45)}" fill="#ffffff" opacity="0.85" />`,
      ].join("\n");
    })
    .join("\n");
}

function renderFeaturedRepos(repos) {
  return repos
    .map((repo, idx) => {
      const starScale = Math.sqrt(Math.max(1, repo.stars));
      const coreR = 2.6 + starScale * 1.45;
      const midR = coreR * 2.15;
      const outerR = coreR * 4.4;
      const gradId = `starHalo${idx}`;

      const isLeft = repo.align === "left";
      const textX = isLeft ? repo.x - (coreR + 14) : repo.x + (coreR + 14);
      const anchor = isLeft ? "end" : "start";
      const textY = repo.y + 4.5;

      return `  <g>
    <defs>
      <radialGradient id="${gradId}" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${repo.color}" stop-opacity="0.72" />
        <stop offset="45%" stop-color="${repo.color}" stop-opacity="0.24" />
        <stop offset="100%" stop-color="${repo.color}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <circle cx="${repo.x}" cy="${repo.y}" r="${fmt(outerR)}" fill="url(#${gradId})" />
    <circle cx="${repo.x}" cy="${repo.y}" r="${fmt(midR)}" fill="${repo.color}" opacity="0.34" />
    <circle cx="${repo.x}" cy="${repo.y}" r="${fmt(coreR)}" fill="${repo.color}" />
    <circle cx="${repo.x}" cy="${repo.y}" r="${fmt(coreR * 0.48)}" fill="${repo.coreColor}" />
    <text x="${fmt(textX)}" y="${fmt(textY)}" text-anchor="${anchor}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="13" font-weight="600" letter-spacing="-0.15">
      <tspan fill="#f1f5f9">${escapeXml(repo.name)}</tspan><tspan fill="#7c8eb6" font-weight="500">  &#9733; ${repo.stars}</tspan>
    </text>
  </g>`;
    })
    .join("\n");
}

function renderArmsLegend(arms) {
  const startY = 304;
  const rowPitch = 30;
  return arms
    .map((arm, idx) => {
      const y = startY + idx * rowPitch;
      return `  <g>
    <circle cx="58" cy="${y - 4}" r="8.5" fill="${arm.color}" opacity="0.18" />
    <circle cx="58" cy="${y - 4}" r="4.6" fill="${arm.color}" />
    <text x="76" y="${y}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="13.5" font-weight="500" fill="#e2e8f0">${escapeXml(arm.name)}</text>
    <text x="234" y="${y}" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="13" font-weight="500" fill="#7c8eb6">${arm.percent}%</text>
  </g>`;
    })
    .join("\n");
}

export function buildGalaxySvg(config) {
  const rng = createRng(20261228);
  const exclusions = getLabelExclusions(config.featuredRepos);
  const backgroundStars = generateBackgroundStars(rng, exclusions);
  const spiralParticles = generateSpiralArms(rng, exclusions, config.arms);
  const minorRepos = renderMinorRepos(config.minorRepos || []);
  const featuredRepos = renderFeaturedRepos(config.featuredRepos);
  const armsLegend = renderArmsLegend(config.arms);
  const formattedContributions = Number(config.contributionsLastYear).toLocaleString("en-US");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img" aria-labelledby="galaxyTitle galaxyDesc">
  <title id="galaxyTitle">@${escapeXml(config.username)} Repo Galaxy</title>
  <desc id="galaxyDesc">${config.totalStars} stars across ${config.totalRepos} repositories and ${formattedContributions} contributions. Language arms: ${config.arms.map((a) => `${a.name} ${a.percent}%`).join(", ")}.</desc>
  <defs>
    <clipPath id="cardClip">
      <rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" rx="18" ry="18" />
    </clipPath>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${OBSIDIAN_THEME.bgStart}" />
      <stop offset="50%" stop-color="${OBSIDIAN_THEME.bgMid}" />
      <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgEnd}" />
    </linearGradient>
    <radialGradient id="nebulaBlue" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#2563eb" stop-opacity="0.16" />
      <stop offset="60%" stop-color="#1e3a8a" stop-opacity="0.06" />
      <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgMid}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="nebulaPurple" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#7c3aed" stop-opacity="0.15" />
      <stop offset="60%" stop-color="#4c1d95" stop-opacity="0.05" />
      <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgMid}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="nebulaGold" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#eab308" stop-opacity="0.11" />
      <stop offset="60%" stop-color="#854d0e" stop-opacity="0.03" />
      <stop offset="100%" stop-color="${OBSIDIAN_THEME.bgMid}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95" />
      <stop offset="30%" stop-color="#c7d2fe" stop-opacity="0.55" />
      <stop offset="65%" stop-color="#6366f1" stop-opacity="0.16" />
      <stop offset="100%" stop-color="#312e81" stop-opacity="0" />
    </radialGradient>
  </defs>

  <g clip-path="url(#cardClip)">
    <rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" fill="url(#bgGrad)" />

    <circle cx="${GALAXY_CX - 10}" cy="${GALAXY_CY - 8}" r="260" fill="url(#nebulaBlue)" />
    <circle cx="${GALAXY_CX + 55}" cy="${GALAXY_CY + 34}" r="210" fill="url(#nebulaPurple)" />
    <circle cx="${GALAXY_CX - 65}" cy="${GALAXY_CY - 48}" r="185" fill="url(#nebulaGold)" />

    <g>
${backgroundStars}
    </g>

    <g>
${spiralParticles}
    </g>

    <g transform="translate(${GALAXY_CX} ${GALAXY_CY}) rotate(-15)">
      <ellipse cx="0" cy="0" rx="88" ry="34" fill="#4338ca" opacity="0.11" />
      <ellipse cx="0" cy="0" rx="50" ry="20" fill="#6366f1" opacity="0.22" />
      <ellipse cx="0" cy="0" rx="26" ry="11" fill="#a5b4fc" opacity="0.28" />
    </g>
    <circle cx="${GALAXY_CX}" cy="${GALAXY_CY}" r="24" fill="url(#coreGlow)" />
    <circle cx="${GALAXY_CX}" cy="${GALAXY_CY}" r="3.8" fill="#ffffff" />

    <g>
${minorRepos}
    </g>

${featuredRepos}

    <text x="52" y="66" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="11.5" font-weight="600" letter-spacing="2.4" fill="#7c8eb6">${escapeXml(config.title)}</text>
    <text x="52" y="106" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="31" font-weight="800" letter-spacing="-0.6" fill="#f8fafc">@${escapeXml(config.username)}</text>
    <text x="52" y="136" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="14.5" font-weight="500" fill="#cbd5e1">${config.totalStars} stars &#183; ${config.totalRepos} repositories</text>
    <text x="52" y="159" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="14" font-weight="500" fill="#93c5fd">${formattedContributions} total contributions</text>
    <text x="52" y="185" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="12.5" font-weight="400" fill="#7889ae">Each star is a repository, sized by its stars.</text>

    <text x="52" y="272" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="11" font-weight="600" letter-spacing="2.2" fill="#6f81a8">ARMS</text>
${armsLegend}
  </g>

  <rect x="0.75" y="0.75" width="${WIDTH - 1.5}" height="${HEIGHT - 1.5}" rx="17.25" ry="17.25" fill="none" stroke="${OBSIDIAN_THEME.border}" stroke-width="1.2" />
</svg>
`;
}

export function generateGalaxy(providedConfig = null) {
  const config = providedConfig || JSON.parse(fs.readFileSync(configPath, "utf8"));
  const relPath = writeHashedSvg(assetsDir, "repo-galaxy", buildGalaxySvg(config));
    <g transform="translate(${GALAXY_CX} ${GALAXY_CY}) rotate(-15)">
      <ellipse cx="0" cy="0" rx="88" ry="34" fill="#4338ca" opacity="0.11" />
      <ellipse cx="0" cy="0" rx="50" ry="20" fill="#6366f1" opacity="0.22" />
      <ellipse cx="0" cy="0" rx="26" ry="11" fill="#a5b4fc" opacity="0.28" />
    </g>
    <circle cx="${GALAXY_CX}" cy="${GALAXY_CY}" r="24" fill="url(#coreGlow)" />
    <circle cx="${GALAXY_CX}" cy="${GALAXY_CY}" r="3.8" fill="#ffffff" />

    <!-- Secondary public repositories -->
    <g>
${minorRepos}
    </g>

    <!-- Featured starred repository stars -->
${featuredRepos}

    <!-- Left column header -->
    <text x="52" y="66" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="11.5" font-weight="600" letter-spacing="2.4" fill="#7c8eb6">${escapeXml(config.title)}</text>
    <text x="52" y="106" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="31" font-weight="800" letter-spacing="-0.6" fill="#f8fafc">@${escapeXml(config.username)}</text>
    <text x="52" y="136" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="14.5" font-weight="500" fill="#cbd5e1">${config.totalStars} stars &#183; ${config.totalRepos} repositories</text>
    <text x="52" y="159" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="14" font-weight="500" fill="#93c5fd">${formattedContributions} total contributions</text>
    <text x="52" y="185" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="12.5" font-weight="400" fill="#7889ae">Each star is a repository, sized by its stars.</text>

    <!-- Language arms breakdown -->
    <text x="52" y="272" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="11" font-weight="600" letter-spacing="2.2" fill="#6f81a8">ARMS</text>
${armsLegend}
  </g>

  <!-- Crisp border -->
  <rect x="0.75" y="0.75" width="${WIDTH - 1.5}" height="${HEIGHT - 1.5}" rx="17.25" ry="17.25" fill="none" stroke="#243254" stroke-width="1.2" />
</svg>
`;
}

export function generateGalaxy() {
  const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  const svgContent = buildSvg(config);
  const hash = crypto.createHash("sha256").update(svgContent, "utf8").digest("hex").slice(0, 8);
  const filename = `repo-galaxy-${hash}.svg`;
  const targetPath = path.join(assetsDir, filename);

  fs.mkdirSync(assetsDir, { recursive: true });
  for (const entry of fs.readdirSync(assetsDir)) {
    if (/^repo-galaxy.*\.svg$/.test(entry) && entry !== filename) {
      fs.unlinkSync(path.join(assetsDir, entry));
    }
  }
  fs.writeFileSync(targetPath, svgContent, "utf8");

  const relPath = `assets/${filename}`;
  if (fs.existsSync(readmePath)) {
    const readmeText = fs.readFileSync(readmePath, "utf8");
    const nextReadme = readmeText.replace(
      /src="\.\/assets\/repo-galaxy[^"]*\.svg"/,
      `src="./${relPath}"`
    );
    if (nextReadme !== readmeText) {
      fs.writeFileSync(readmePath, nextReadme, "utf8");
    }
  }

  return relPath;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rel = generateGalaxy();
  console.log(`Generated ${rel}`);
}
