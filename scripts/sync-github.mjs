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
  { x: 588, y: 206, color: "#facc15", coreColor: "#fefce8", align: "left" },
  { x: 582, y: 268, color: "#3b82f6", coreColor: "#eff6ff", align: "left" },
  { x: 644, y: 324, color: "#e11d48", coreColor: "#ffe4e6", align: "left" },
  { x: 714, y: 214, color: "#ef5b25", coreColor: "#ffedd5", align: "right" },
  { x: 706, y: 278, color: "#a855f7", coreColor: "#f3e8ff", align: "right" },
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
export function applyGitHubData(config, userData) {
  const repos = userData.repositories?.nodes || [];
  const totalStars = repos.reduce((sum, repo) => sum + (repo.stargazerCount || 0), 0);
  const totalRepos = userData.repositories?.totalCount ?? repos.length;
  const calendar = userData.contributionsCollection?.contributionCalendar;
  const contributionsLastYear = calendar?.totalContributions ?? config.contributionsLastYear;
  const longestStreakDays = calendar?.weeks
    ? computeLongestStreak(calendar.weeks)
    : config.longestStreakDays;
  const followers = userData.followers?.totalCount ?? config.followers;

  return {
    ...config,
    username: userData.login || config.username,
    totalStars,
    totalRepos,
    contributionsLastYear,
    longestStreakDays,
    followers,
    arms: computeArms(repos, config.arms),
    featuredRepos: computeFeaturedRepos(repos, config.featuredRepos),
  };
}

export function updateReadmeStats(readmeText, config, svgRelPath = null) {
  const formattedContribs = Number(config.contributionsLastYear).toLocaleString("en-US");
  const newAlt = `${config.username} Repo Galaxy — ${config.totalStars} stars across ${config.totalRepos} repositories and ${formattedContribs} contributions`;
  const newStatsLine =
    `**${config.totalRepos}** public repositories · **${config.totalStars}** stars · **${formattedContribs}** contributions in the last year · **${config.longestStreakDays}-day** longest streak · **${config.followers}** followers`;

  let updated = readmeText;
  if (svgRelPath) {
    const normalized = svgRelPath.replace(/\\/g, "/").replace(/^\.\//, "");
    updated = updated.replace(
      /src="\.\/assets\/repo-galaxy[^"]*\.svg"/,
      `src="./${normalized}"`
    );
  }
  updated = updated.replace(
    /alt="[^"]*Repo Galaxy[^"]*"/,
    `alt="${newAlt}"`
  );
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
  const svgRelPath = generateGalaxy();

  if (fs.existsSync(readmePath)) {
    const readmeText = fs.readFileSync(readmePath, "utf8");
    const nextReadme = updateReadmeStats(readmeText, nextConfig, svgRelPath);
    if (nextReadme !== readmeText) {
      fs.writeFileSync(readmePath, nextReadme, "utf8");
    }
  }

  console.log(
    `Synced @${nextConfig.username}: ${nextConfig.totalRepos} repos, ${nextConfig.totalStars} stars, ${nextConfig.contributionsLastYear} contributions, ${nextConfig.longestStreakDays}d streak, ${nextConfig.followers} followers -> ${svgRelPath}`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
