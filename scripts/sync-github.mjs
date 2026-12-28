import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { generateCosmosCards } from "./generate-cosmos.mjs";
import { generateGalaxy } from "./generate-galaxy.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const configPath = path.join(rootDir, "galaxy.config.json");
const readmePath = path.join(rootDir, "README.md");

const MONTH_NAMES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

const LANGUAGE_PALETTE = {
  TypeScript: "#3b82f6",
  JavaScript: "#eab308",
  Kotlin: "#a855f7",
  PLpgSQL: "#4c8cb5",
  Python: "#38bdf8",
  Rust: "#f97316",
  Go: "#06b6d4",
  Java: "#f43f5e",
};

const GALAXY_SLOTS = [
  // Inner core ring (top 5 starred repositories)
  { x: 588, y: 206, color: "#facc15", coreColor: "#fefce8", align: "left" },
  { x: 582, y: 268, color: "#3b82f6", coreColor: "#eff6ff", align: "left" },
  { x: 644, y: 324, color: "#e11d48", coreColor: "#ffe4e6", align: "left" },
  { x: 714, y: 214, color: "#ef5b25", coreColor: "#ffedd5", align: "right" },
  { x: 706, y: 278, color: "#a855f7", coreColor: "#f3e8ff", align: "right" },
  // Outer spiral ring (remaining public repositories)
  { x: 616, y: 62, color: "#38bdf8", coreColor: "#e0f2fe", align: "left" },
  { x: 712, y: 92, color: "#60a5fa", coreColor: "#eff6ff", align: "right" },
  { x: 492, y: 108, color: "#eab308", coreColor: "#fef9c3", align: "left" },
  { x: 760, y: 150, color: "#f59e0b", coreColor: "#fef3c7", align: "right" },
  { x: 462, y: 160, color: "#a855f7", coreColor: "#f3e8ff", align: "left" },
  { x: 764, y: 336, color: "#2dd4bf", coreColor: "#ccfbf1", align: "right" },
  { x: 518, y: 376, color: "#34d399", coreColor: "#d1fae5", align: "left" },
  { x: 676, y: 392, color: "#f472b6", coreColor: "#fdf2f8", align: "right" },
  { x: 474, y: 424, color: "#4c8cb5", coreColor: "#e0f2fe", align: "left" },
  { x: 728, y: 434, color: "#fde047", coreColor: "#fefce8", align: "right" },
  { x: 664, y: 134, color: "#c084fc", coreColor: "#f5f3ff", align: "left" },
];

const OVERFLOW_MINOR_SLOTS = [
  { x: 516, y: 150, color: "#60a5fa", r: 2.4 },
  { x: 658, y: 170, color: "#facc15", r: 2.5 },
  { x: 514, y: 240, color: "#eab308", r: 2.2 },
  { x: 786, y: 260, color: "#f43f5e", r: 2.2 },
  { x: 686, y: 344, color: "#a855f7", r: 2.1 },
];

const GRAPHQL_QUERY = `
query($login: String!, $cursor: String) {
  user(login: $login) {
    login
    followers {
      totalCount
    }
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            contributionCount
            date
            weekday
          }
        }
      }
    }
    repositories(
      first: 100
      after: $cursor
      ownerAffiliations: OWNER
      privacy: PUBLIC
      orderBy: { field: STARGAZERS, direction: DESC }
    ) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        name
        stargazerCount
        isFork
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;

export function computeLongestStreak(weeks) {
  const days = [];
  for (const week of weeks || []) {
    for (const day of week.contributionDays || []) {
      days.push(day);
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  let longest = 0;
  let current = 0;
  for (const day of days) {
    if (day.contributionCount > 0) {
      current += 1;
      if (current > longest) longest = current;
    } else {
      current = 0;
    }
  }
  return longest;
}

export function computeCalendarSummary(weeks) {
  const flatDays = [];
  (weeks || []).forEach((week, weekIdx) => {
    (week.contributionDays || []).forEach((day, idx) => {
      flatDays.push({
        date: day.date,
        count: day.contributionCount || 0,
        week: weekIdx,
        day: day.weekday ?? idx,
      });
    });
  });

  flatDays.sort((a, b) => a.date.localeCompare(b.date));
  if (flatDays.length === 0) {
    return {
      longestStreakDays: 0,
      months: MONTH_NAMES.map((name) => ({ name, count: 0 })),
      activeDays: [],
      activeNights: 0,
    };
  }

  // Locate longest streak range so those days render as the highlighted gold constellation
  let longest = 0;
  let bestStart = -1;
  let bestEnd = -1;
  let runStart = -1;
  let runLen = 0;

  for (let i = 0; i < flatDays.length; i++) {
    if (flatDays[i].count > 0) {
      if (runLen === 0) runStart = i;
      runLen += 1;
      if (runLen >= longest) {
        longest = runLen;
        bestStart = runStart;
        bestEnd = i;
      }
    } else {
      runLen = 0;
    }
  }

  const streakDates = new Set();
  if (bestStart !== -1 && bestEnd >= bestStart) {
    for (let i = bestStart; i <= bestEnd; i++) {
      streakDates.add(flatDays[i].date);
    }
  }

  // Build 12 chronological month slots ending at the latest calendar date
  const lastDate = flatDays[flatDays.length - 1].date;
  const [endYear, endMonth] = lastDate.slice(0, 7).split("-").map(Number);
  const monthKeys = [];
  const months = [];
  for (let offset = 11; offset >= 0; offset--) {
    const totalMonths = endYear * 12 + (endMonth - 1) - offset;
    const y = Math.floor(totalMonths / 12);
    const m = (totalMonths % 12) + 1;
    monthKeys.push(`${y}-${String(m).padStart(2, "0")}`);
    months.push({ name: MONTH_NAMES[m - 1], count: 0 });
  }
  const monthIndexMap = new Map(monthKeys.map((k, idx) => [k, idx]));

  const activeDays = [];
  for (const d of flatDays) {
    const ym = d.date.slice(0, 7);
    // Fold any 1-4 leading overlap days from a 53-week rolling window into month slot 0
    const mIdx = monthIndexMap.has(ym) ? monthIndexMap.get(ym) : 0;
    months[mIdx].count += d.count;

    if (d.count > 0) {
      activeDays.push({
        week: d.week,
        day: d.day,
        count: d.count,
        inStreak: streakDates.has(d.date),
      });
    }
  }

  return {
    longestStreakDays: longest,
    months,
    activeDays,
    activeNights: activeDays.length,
  };
}

export function computeArms(repos, existingArms = []) {
  const existingColors = new Map(existingArms.map((a) => [a.name, a.color]));
  const nonForks = repos.filter((r) => !r.isFork);
  const sourceRepos = nonForks.length > 0 ? nonForks : repos;

  const byteTotals = new Map();
  const githubColors = new Map();
  let totalBytes = 0;

  for (const repo of sourceRepos) {
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      if (!name || !edge.size) continue;
      byteTotals.set(name, (byteTotals.get(name) || 0) + edge.size);
      if (edge.node.color && !githubColors.has(name)) {
        githubColors.set(name, edge.node.color);
      }
      totalBytes += edge.size;
    }
  }

  if (totalBytes === 0) return existingArms;

  const ranked = [...byteTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, size]) => ({
      name,
      percent: Math.round((size / totalBytes) * 100),
      color: existingColors.get(name) || LANGUAGE_PALETTE[name] || githubColors.get(name) || "#60a5fa",
    }))
    .filter((arm) => arm.percent > 0);

  return ranked.length > 0 ? ranked : existingArms;
}

export function computeFeaturedRepos(repos, existingFeatured = []) {
  const sortedRepos = [...repos].sort(
    (a, b) => b.stargazerCount - a.stargazerCount || a.name.localeCompare(b.name)
  );
  const labeledRepos = sortedRepos.slice(0, GALAXY_SLOTS.length);

  if (labeledRepos.length === 0) return existingFeatured;

  const existingByName = new Map(existingFeatured.map((r) => [r.name, r]));
  const usedSlots = new Set();
  const result = new Array(labeledRepos.length);

  labeledRepos.forEach((repo, i) => {
    const prev = existingByName.get(repo.name);
    if (!prev) return;
    const slotIdx = GALAXY_SLOTS.findIndex((s) => s.x === prev.x && s.y === prev.y);
    if (slotIdx === -1 || usedSlots.has(slotIdx)) return;
    usedSlots.add(slotIdx);
    result[i] = {
      name: repo.name,
      stars: repo.stargazerCount,
      x: prev.x,
      y: prev.y,
      color: prev.color,
      coreColor: prev.coreColor,
      align: prev.align,
    };
  });

  let nextSlot = 0;
  for (let i = 0; i < labeledRepos.length; i++) {
    if (result[i]) continue;
    while (usedSlots.has(nextSlot) && nextSlot < GALAXY_SLOTS.length - 1) {
      nextSlot += 1;
    }
    usedSlots.add(nextSlot);
    const slot = GALAXY_SLOTS[nextSlot % GALAXY_SLOTS.length];
    result[i] = {
      name: labeledRepos[i].name,
      stars: labeledRepos[i].stargazerCount,
      ...slot,
    };
  }

  return result;
}

export function computeMinorRepos(repos) {
  const overflowCount = Math.max(0, repos.length - GALAXY_SLOTS.length);
  return OVERFLOW_MINOR_SLOTS.slice(0, overflowCount);
}

export function applyGitHubData(config, userData) {
  const repos = userData.repositories?.nodes || [];
  const totalStars = repos.reduce((sum, repo) => sum + (repo.stargazerCount || 0), 0);
  const totalRepos = userData.repositories?.totalCount ?? repos.length;
  const calendar = userData.contributionsCollection?.contributionCalendar;
  const contributionsLastYear = calendar?.totalContributions ?? config.contributionsLastYear;
  const calendarSummary = calendar?.weeks ? computeCalendarSummary(calendar.weeks) : null;
  const longestStreakDays = calendarSummary ? calendarSummary.longestStreakDays : config.longestStreakDays;
  const followers = userData.followers?.totalCount ?? config.followers;

  const next = {
    ...config,
    username: userData.login || config.username,
    totalStars,
    totalRepos,
    contributionsLastYear,
    longestStreakDays,
    followers,
    arms: computeArms(repos, config.arms),
    featuredRepos: computeFeaturedRepos(repos, config.featuredRepos),
    minorRepos: computeMinorRepos(repos),
  };

  if (calendarSummary) {
    next.calendar = {
      months: calendarSummary.months,
      activeDays: calendarSummary.activeDays,
      activeNights: calendarSummary.activeNights,
    };
  }

  return next;
}

function normalizeRel(p) {
  return p.replace(/\\/g, "/").replace(/^\.\//, "");
}

export function updateReadmeStats(readmeText, config, svgPaths = null) {
  const formattedContribs = Number(config.contributionsLastYear).toLocaleString("en-US");
  const galaxyAlt = `${config.username} Repo Galaxy — ${config.totalStars} stars across ${config.totalRepos} repositories and ${formattedContribs} contributions`;
  const cosmosAlt = `${config.username} Constellation Cosmos — ${formattedContribs} contribution stars`;
  const gravityAlt = `${config.username} Deep Space Gravity — ${config.totalStars} stars, ${config.followers} followers, ${config.totalRepos} repositories, ${config.longestStreakDays}-day streak`;
  const newStatsLine =
    `**${config.totalRepos}** public repositories · **${config.totalStars}** stars · **${formattedContribs}** contributions in the last year · **${config.longestStreakDays}-day** longest streak · **${config.followers}** followers`;

  let updated = readmeText;
  const paths =
    typeof svgPaths === "string"
      ? { galaxyRelPath: svgPaths }
      : svgPaths || {};

  if (paths.galaxyRelPath) {
    updated = updated.replace(
      /src="\.\/assets\/repo-galaxy[^"]*\.svg"/,
      `src="./${normalizeRel(paths.galaxyRelPath)}"`
    );
  }
  if (paths.cosmosRelPath) {
    updated = updated.replace(
      /src="\.\/assets\/constellation-cosmos[^"]*\.svg"/,
      `src="./${normalizeRel(paths.cosmosRelPath)}"`
    );
  }
  if (paths.gravityRelPath) {
    updated = updated.replace(
      /src="\.\/assets\/deep-space-gravity[^"]*\.svg"/,
      `src="./${normalizeRel(paths.gravityRelPath)}"`
    );
  }

  updated = updated.replace(/alt="[^"]*Repo Galaxy[^"]*"/, `alt="${galaxyAlt}"`);
  updated = updated.replace(/alt="[^"]*Constellation Cosmos[^"]*"/, `alt="${cosmosAlt}"`);
  updated = updated.replace(/alt="[^"]*Deep Space Gravity[^"]*"/, `alt="${gravityAlt}"`);
  updated = updated.replace(
    /\*\*\d[\d,]*\*\* public repositories · \*\*\d[\d,]*\*\* stars · \*\*\d[\d,]*\*\* contributions in the last year · \*\*\d+-day\*\* longest streak · \*\*\d[\d,]*\*\* followers/,
    newStatsLine
  );
  return updated;
}

async function fetchGitHubUser(login, token) {
  let cursor = null;
  let userSummary = null;
  const allNodes = [];

  while (true) {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": `${login}-readme-sync`,
      },
      body: JSON.stringify({
        query: GRAPHQL_QUERY,
        variables: { login, cursor },
      }),
    });

    if (!res.ok) {
      throw new Error(`GitHub GraphQL HTTP ${res.status}: ${await res.text()}`);
    }

    const payload = await res.json();
    if (payload.errors?.length) {
      throw new Error(`GitHub GraphQL errors: ${JSON.stringify(payload.errors)}`);
    }

    const user = payload.data?.user;
    if (!user) {
      throw new Error(`GitHub user '${login}' not found`);
    }

    if (!userSummary) {
      userSummary = user;
    }
    allNodes.push(...(user.repositories?.nodes || []));

    if (!user.repositories?.pageInfo?.hasNextPage) break;
    cursor = user.repositories.pageInfo.endCursor;
  }

  return {
    ...userSummary,
    repositories: {
      totalCount: userSummary.repositories.totalCount,
      nodes: allNodes,
    },
  };
}

async function main() {
  const token = process.env.GH_STATS_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) {
    throw new Error("Missing GITHUB_TOKEN or GH_STATS_TOKEN environment variable.");
  }

  const currentConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
  const userData = await fetchGitHubUser(currentConfig.username, token);
  const nextConfig = applyGitHubData(currentConfig, userData);

  fs.writeFileSync(configPath, `${JSON.stringify(nextConfig, null, 2)}\n`, "utf8");

  const galaxyRelPath = generateGalaxy(nextConfig);
  const { cosmosRelPath, gravityRelPath } = generateCosmosCards(nextConfig);

  if (fs.existsSync(readmePath)) {
    const readmeText = fs.readFileSync(readmePath, "utf8");
    const nextReadme = updateReadmeStats(readmeText, nextConfig, {
      galaxyRelPath,
      cosmosRelPath,
      gravityRelPath,
    });
    if (nextReadme !== readmeText) {
      fs.writeFileSync(readmePath, nextReadme, "utf8");
    }
  }

  console.log(
    `Synced @${nextConfig.username}: ${nextConfig.totalRepos} repos, ${nextConfig.totalStars} stars, ${nextConfig.contributionsLastYear} contributions, ${nextConfig.longestStreakDays}d streak, ${nextConfig.followers} followers -> ${galaxyRelPath}, ${cosmosRelPath}, ${gravityRelPath}`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
