// Draws the profile cards as SVG files and writes README.md. No packages needed.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const assets = join(here, "assets");
const cfg = JSON.parse(readFileSync(join(here, "config.json"), "utf8"));
mkdirSync(assets, { recursive: true });

const THEMES = {
  dark:  { bg: "#0d1117", line: "#30363d", text: "#e6edf3", dim: "#8b949e", empty: "#161b22", levels: ["#0e4429", "#006d32", "#26a641", "#39d353"] },
  light: { bg: "#ffffff", line: "#d0d7de", text: "#1f2328", dim: "#59636e", empty: "#ebedf0", levels: ["#9be9a8", "#40c463", "#30a14e", "#216e39"] },
};

const FONT = {
  A:"01110 10001 10001 11111 10001 10001 10001", B:"11110 10001 10001 11110 10001 10001 11110",
  C:"01110 10001 10000 10000 10000 10001 01110", D:"11110 10001 10001 10001 10001 10001 11110",
  E:"11111 10000 10000 11110 10000 10000 11111", F:"11111 10000 10000 11110 10000 10000 10000",
  G:"01110 10001 10000 10111 10001 10001 01110", H:"10001 10001 10001 11111 10001 10001 10001",
  I:"11111 00100 00100 00100 00100 00100 11111", J:"00111 00010 00010 00010 00010 10010 01100",
  K:"10001 10010 10100 11000 10100 10010 10001", L:"10000 10000 10000 10000 10000 10000 11111",
  M:"10001 11011 10101 10101 10001 10001 10001", N:"10001 11001 10101 10011 10001 10001 10001",
  O:"01110 10001 10001 10001 10001 10001 01110", P:"11110 10001 10001 11110 10000 10000 10000",
  Q:"01110 10001 10001 10001 10101 10010 01101", R:"11110 10001 10001 11110 10100 10010 10001",
  S:"01111 10000 10000 01110 00001 00001 11110", T:"11111 00100 00100 00100 00100 00100 00100",
  U:"10001 10001 10001 10001 10001 10001 01110", V:"10001 10001 10001 10001 10001 01010 00100",
  W:"10001 10001 10001 10101 10101 10101 01010", X:"10001 10001 01010 00100 01010 10001 10001",
  Y:"10001 10001 01010 00100 00100 00100 00100", Z:"11111 00001 00010 00100 01000 10000 11111",
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
const delay = (s) => `style="animation-delay:${s.toFixed(3)}s"`;
const rect = (x, y, s, fill, d) => `<rect class="p" ${delay(d)} x="${x}" y="${y}" width="${s}" height="${s}" rx="2" fill="${fill}"/>`;
const text = (x, y, str, fill, size = 14, d = 0, extra = "") =>
  `<text class="f" ${delay(d)} x="${x}" y="${y}" fill="${fill}" font-size="${size}" ${extra}>${esc(str)}</text>`;

// Each animation plays once and then stays, so nobody sees a half-empty card.
function svg(w, h, t, label, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<style>
text{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.p{animation:pop .35s ease-out both;transform-box:fill-box;transform-origin:center}
.f{animation:fade .5s ease-out both}
@keyframes pop{from{opacity:0;transform:scale(0)}to{opacity:1;transform:scale(1)}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.p,.f{animation:none}}
</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="10" fill="${t.bg}" stroke="${t.line}"/>
${body}
</svg>
`;
}

// Writes a word in squares. Unknown characters become a gap.
function pixelWord(word, x0, y0, cell, t, start) {
  let out = "";
  [...word.toUpperCase()].forEach((ch, i) => {
    (FONT[ch]?.split(" ") ?? []).forEach((row, r) => [...row].forEach((bit, c) => {
      if (bit === "1") out += rect(x0 + (i * 6 + c) * cell, y0 + r * cell, cell - 2, t.levels[2 + ((r + c) % 2)], start + (i * 6 + c) * 0.025);
    }));
  });
  return out;
}

async function getData() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    if (process.env.GITHUB_ACTIONS) throw new Error("GITHUB_TOKEN is missing");
    return sampleData();
  }
  const query = `query($login:String!){user(login:$login){
    contributionsCollection{totalCommitContributions totalPullRequestContributions totalIssueContributions
      contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}
    repositories(first:100,ownerAffiliations:OWNER,privacy:PUBLIC,isFork:false){totalCount nodes{name stargazerCount
      languages(first:10){edges{size node{name color}}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "User-Agent": "profile-cards" },
    body: JSON.stringify({ query, variables: { login: cfg.username } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors || !json.data?.user) throw new Error("GitHub API failed: " + JSON.stringify(json.errors ?? json.message ?? json));
  return shape(json.data.user);
}

function shape(user) {
  const c = user.contributionsCollection;
  const langs = {};
  let stars = 0;
  for (const repo of user.repositories.nodes) {
    stars += repo.stargazerCount;
    if (repo.name.toLowerCase() === cfg.username.toLowerCase()) continue;
    for (const { size, node } of repo.languages.edges) {
      langs[node.name] ??= { name: node.name, color: node.color ?? "#8b949e", size: 0 };
      langs[node.name].size += size;
    }
  }
  return {
    sample: false,
    stats: [["Commits", c.totalCommitContributions], ["PRs", c.totalPullRequestContributions], ["Issues", c.totalIssueContributions], ["Stars", stars], ["Repos", user.repositories.totalCount]],
    total: c.contributionCalendar.totalContributions,
    weeks: c.contributionCalendar.weeks.map((w) => w.contributionDays.map((d) => ({ date: d.date, n: d.contributionCount }))),
    langs: Object.values(langs).sort((a, b) => b.size - a.size),
  };
}

function sampleData() {
  const weeks = Array.from({ length: 53 }, (_, w) => Array.from({ length: 7 }, (_, d) => ({ date: `${w}-${d}`, n: (w * 7 + d) % 11 === 0 ? 2 : w > 49 && d < 3 ? 3 : 0 })));
  return { sample: true, stats: [["Commits", 24], ["PRs", 2], ["Issues", 1], ["Stars", 3], ["Repos", 4]], total: 88, weeks,
    langs: [{ name: "Python", color: "#3572A5", size: 70 }, { name: "HTML", color: "#e34c26", size: 18 }, { name: "JavaScript", color: "#f1e05a", size: 12 }] };
}

function longestStreak(weeks) {
  const days = weeks.flat();
  let best = 0, bestEnd = -1, run = 0;
  days.forEach((d, i) => {
    run = d.n > 0 ? run + 1 : 0;
    if (run > best) { best = run; bestEnd = i; }
  });
  return { best, from: bestEnd - best + 1, to: bestEnd };
}

// Splits 100 squares between languages so they always add up to exactly 100.
function hundred(langs) {
  let list = langs.slice(0, 5);
  const rest = langs.slice(5).reduce((s, l) => s + l.size, 0);
  if (rest) list = [...list, { name: "Other", color: "#8b949e", size: rest }];
  const sum = list.reduce((s, l) => s + l.size, 0);
  if (!sum) return [];
  const out = list.map((l) => ({ ...l, n: Math.floor((l.size / sum) * 100), rem: ((l.size / sum) * 100) % 1 }));
  let left = 100 - out.reduce((s, l) => s + l.n, 0);
  for (const l of [...out].sort((a, b) => b.rem - a.rem)) { if (left-- <= 0) break; l.n++; }
  return out;
}

const W = 840;
const title = (t, str, data) => text(28, 36, str, t.text, 16, 0, 'font-weight="bold"') +
  (data?.sample ? text(W - 28, 36, "Sample data", t.dim, 12, 0, 'text-anchor="end"') : "");

const cards = {
  header(t) {
    const big = 18, textX = 28 + cfg.initials.length * 6 * big + 24;
    return svg(W, 180, t, `${cfg.name}, ${cfg.tagline}`,
      pixelWord(cfg.initials, 28, 27, big, t, 0.1) +
      text(textX, 88, cfg.name, t.text, 40, 0.8, 'font-weight="bold"') +
      text(textX, 122, cfg.tagline, t.dim, 14, 1.1));
  },
  about(t) {
    const n = cfg.about.length;
    let body = title(t, "$ git log --oneline") + `<line class="f" x1="36" y1="66" x2="36" y2="${66 + (n - 1) * 30}" stroke="${t.levels[1]}" stroke-width="2"/>`;
    cfg.about.forEach((line, i) => { body += rect(30, 60 + i * 30, 12, t.levels[3], 0.3 + i * 0.35) + text(58, 71 + i * 30, line, t.text, 14, 0.4 + i * 0.35); });
    return svg(W, 80 + n * 30, t, "About: " + cfg.about.join("; "), body);
  },
  stack(t) {
    let body = title(t, "Tech stack"), x = 28, y = 56;
    cfg.stack.forEach((s, i) => {
      const w = Math.round(s.length * 8.6) + 44;
      if (x + w > W - 28) { x = 28; y += 46; }
      body += `<rect class="p" ${delay(0.2 + i * 0.15)} x="${x}" y="${y}" width="${w}" height="34" rx="6" fill="${t.empty}" stroke="${t.line}"/>` +
        rect(x + 12, y + 11, 12, t.levels[i % 4], 0.3 + i * 0.15) + text(x + 32, y + 22, s, t.text, 14, 0.3 + i * 0.15);
      x += w + 12;
    });
    return svg(W, y + 56, t, "Tech stack: " + cfg.stack.join(", "), body);
  },
  stats(t, data) {
    let body = title(t, "Stats, past year", data);
    const max = Math.max(1, ...data.stats.map(([, n]) => n));
    data.stats.forEach(([label, n], i) => {
      const x = 60 + i * 156, blocks = n ? Math.max(1, Math.round((n / max) * 8)) : 0;
      for (let b = 0; b < 8; b++) {
        const on = b < blocks;
        body += rect(x + 18, 164 - b * 13, 11, on ? t.levels[Math.min(3, b >> 1)] : t.empty, 0.2 + i * 0.1 + b * 0.07) +
          rect(x + 31, 164 - b * 13, 11, on ? t.levels[Math.min(3, b >> 1)] : t.empty, 0.2 + i * 0.1 + b * 0.07);
      }
      body += text(x + 30, 200, n, t.text, 18, 0.8, 'text-anchor="middle" font-weight="bold"') +
        text(x + 30, 220, i === 4 ? "Public repos" : label, t.dim, 12, 0.8, 'text-anchor="middle"');
    });
    return svg(W, 240, t, "Stats: " + data.stats.map(([l, n]) => `${n} ${l}`).join(", "), body);
  },
  languages(t, data) {
    const parts = hundred(data.langs);
    let body = title(t, "Languages in public repos", data), i = 0;
    for (const l of parts) for (let k = 0; k < l.n; k++, i++) body += rect(28 + (i % 25) * 18, 58 + Math.floor(i / 25) * 18, 14, l.color, 0.2 + i * 0.012);
    parts.forEach((l, k) => { body += rect(520, 60 + k * 24, 12, l.color, 0.5 + k * 0.1) + text(542, 71 + k * 24, `${l.name} ${l.n}%`, t.text, 13, 0.5 + k * 0.1); });
    if (!parts.length) body += text(28, 80, "No language data yet", t.dim);
    return svg(W, Math.max(150, 76 + parts.length * 24), t, "Languages: " + parts.map((l) => `${l.name} ${l.n}%`).join(", "), body);
  },
  streak(t, data) {
    const s = longestStreak(data.weeks);
    const max = Math.max(1, ...data.weeks.flat().map((d) => d.n));
    let body = title(t, `${data.total} contributions · longest streak: ${s.best} day${s.best === 1 ? "" : "s"}`, data), i = 0;
    data.weeks.forEach((week, w) => week.forEach((day, d) => {
      const fill = day.n ? t.levels[Math.min(3, Math.ceil((day.n / max) * 4) - 1)] : t.empty;
      const inStreak = s.best > 0 && i >= s.from && i <= s.to;
      const x = 28 + w * 14.8, y = 56 + d * 14.8;
      body += rect(x.toFixed(1), y.toFixed(1), 11, fill, 0.1 + w * 0.02);
      if (inStreak) body += `<rect class="p" ${delay(1.4 + (i - s.from) * 0.12)} x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="11" height="11" rx="2" fill="none" stroke="${t.text}" stroke-width="1.5"/>`;
      i++;
    }));
    return svg(W, 182, t, `${data.total} contributions, longest streak ${s.best} days`, body);
  },
  footer(t) {
    let body = text(28, 36, "$ git push origin main", t.text);
    for (let i = 0; i < 40; i++) body += rect(28 + i * 14, 50, 11, t.levels[Math.min(3, i / 10 | 0)], 0.3 + i * 0.04);
    body += text(600, 60, "Everything up-to-date", t.dim, 13, 2);
    return svg(W, 80, t, "git push origin main: Everything up-to-date", body);
  },
};

cfg.projects.forEach((p, i) => {
  cards[`project-${i + 1}`] = (t) => {
    let body = text(22, 36, p.title, t.text, 17, 0.1, 'font-weight="bold"');
    p.lines.forEach((l, k) => { body += text(22, 66 + k * 22, l, t.dim, 13, 0.3 + k * 0.2); });
    for (let k = 0; k < 20; k++) body += rect(22 + k * 19, 112, 12, t.levels[(k * 7 + i) % 4], 0.3 + k * 0.04);
    return svg(410, 140, t, `${p.title}: ${p.lines.join(". ")}`, body);
  };
});
cfg.links.forEach((l, i) => {
  cards[`link-${i + 1}`] = (t) => svg(170, 46, t, l.label,
    rect(20, 17, 12, t.levels[3], 0.2) + text(44, 28, l.label, t.text, 15, 0.3));
});

const data = await getData();
for (const [name, draw] of Object.entries(cards))
  for (const [mode, theme] of Object.entries(THEMES))
    writeFileSync(join(assets, `${name}-${mode}.svg`), draw(theme, data));

const pic = (name, alt, width) => `<picture><source media="(prefers-color-scheme: light)" srcset="profile/assets/${name}-light.svg"><img src="profile/assets/${name}-dark.svg" alt="${esc(alt)}" width="${width}"></picture>`;
const link = (url, inner) => `<a href="${esc(url)}">${inner}</a>`;
const block = (inner) => `<p align="center">\n${inner}\n</p>\n`;
const u = encodeURIComponent(cfg.username);

const readme = [
  block(pic("header", `${cfg.name}, ${cfg.tagline}`, "100%")),
  block(pic("about", "About: " + cfg.about.join("; "), "100%")),
  block(pic("stack", "Tech stack: " + cfg.stack.join(", "), "100%")),
  block(pic("stats", "GitHub stats", "100%")),
  block(pic("languages", "Languages", "100%")),
  block(pic("streak", "Contribution streak", "100%")),
  block(cfg.projects.map((p, i) => link(`https://github.com/${cfg.username}/${p.repo}`, pic(`project-${i + 1}`, p.title, "49%"))).join("\n")),
  cfg.showFifaCard ? block(link(`https://gitfut.blessingmwiti.com/${u}`, `<img src="https://gitfut.blessingmwiti.com/${u}.png" alt="My GitFut card" width="300">`)) : "",
  block(cfg.links.map((l, i) => link(l.url, pic(`link-${i + 1}`, l.label, "170"))).join("\n")),
  block(pic("footer", "Everything up-to-date", "100%")),
].filter(Boolean).join("\n");
writeFileSync(join(root, "README.md"), readme);
console.log(`Done: ${Object.keys(cards).length * 2} cards written (${data.sample ? "sample data" : "live data"}).`);
