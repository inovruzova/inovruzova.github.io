// Builds index.html from content/content.json.
//
//   node build.mjs
//
// 1. Runs tools/optimize_images.py (photos/ -> assets/img/*.webp + manifest.json).
// 2. Renders every section as plain HTML, so the page reads fully without JavaScript.
// 3. Lists images that are referenced in content.json but not yet in photos/
//    in the "Missing images" part of README.md.
//
// No dependencies: needs only Node 18+ (and Python with Pillow for step 1).

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";

const ROOT = new URL(".", import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), "utf8");
const write = (p, s) => writeFileSync(new URL(p, ROOT), s, "utf8");

// ---------- 1. images ----------
for (const py of ["python", "py", "python3"]) {
  const r = spawnSync(py, ["tools/optimize_images.py"], { cwd: ROOT, stdio: "inherit" });
  if (!r.error) break;
}
const manifestPath = new URL("assets/img/manifest.json", ROOT);
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};

// Content fingerprints for CSS/JS URLs, so browsers never mix a new page with old cached files.
const ver = (p) => createHash("sha1").update(readFileSync(new URL(p, ROOT))).digest("hex").slice(0, 8);
const V = { css: ver("css/site.css"), main: ver("js/main.js"), tree: ver("js/tree.js") };

const C = JSON.parse(read("content/content.json"));
const SHOW_PLACEHOLDERS = C.site.showPlaceholders !== false;
const missing = new Map(); // name -> description

// ---------- helpers ----------
const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ext = (url, label, cls = "") =>
  `<a${cls ? ` class="${cls}"` : ""} href="${esc(url)}" rel="noopener">${esc(label)}</a>`;
const list = (items, fn, cls) => (items?.length ? `<ul${cls ? ` class="${cls}"` : ""}>${items.map(fn).join("")}</ul>` : "");

function img(name, alt, { sizes = "(min-width: 1100px) 50vw, 100vw", eager = false, cls = "" } = {}) {
  const m = manifest[name];
  if (!m) {
    missing.set(name, alt);
    if (!SHOW_PLACEHOLDERS) return "";
    return `<div class="ph${cls ? " " + cls : ""}" role="img" aria-label="Photo not yet added">
      <svg viewBox="0 0 200 150" aria-hidden="true" focusable="false"><use href="#branch"/></svg></div>`;
  }
  const srcset = m.widths.map((w) => `assets/img/${name}-${w}.webp ${w}w`).join(", ");
  const largest = m.widths[m.widths.length - 1];
  return `<img${cls ? ` class="${cls}"` : ""} src="assets/img/${name}-${largest}.webp" srcset="${srcset}" sizes="${sizes}"
    width="${m.w}" height="${m.h}" alt="${esc(alt)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
}

function figure(item, opts) {
  const inner = img(item.image, item.alt, opts);
  if (!inner) return "";
  return `<figure class="figure">${inner}${item.caption ? `<figcaption>${esc(item.caption)}</figcaption>` : ""}</figure>`;
}

// Deterministic branch drawing (seeded) used for placeholders and decoration.
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function branchPaths(seed, x, y, len, angle, depth) {
  const rnd = mulberry32(seed);
  const segs = [];
  const fruits = [];
  (function grow(x, y, len, a, d) {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    const bend = (rnd() - 0.5) * len * 0.35;
    const cx = (x + x2) / 2 + Math.cos(a + Math.PI / 2) * bend, cy = (y + y2) / 2 + Math.sin(a + Math.PI / 2) * bend;
    segs.push({ d: `M${x.toFixed(1)} ${y.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`, w: Math.max(0.6, d * 0.9) });
    if (d <= 1) { if (rnd() < 0.18) fruits.push([x2, y2]); return; }
    const n = rnd() < 0.3 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const spread = 0.38 + rnd() * 0.32;
      grow(x2, y2, len * (0.68 + rnd() * 0.12), a + (i - (n - 1) / 2) * spread * 1.4 + (rnd() - 0.5) * 0.2, d - 1);
    }
  })(x, y, len, angle, depth);
  return { segs, fruits };
}
function branchSymbol() {
  const { segs, fruits } = branchPaths(1579, 100, 150, 38, -Math.PI / 2, 6);
  return `<symbol id="branch" viewBox="0 0 200 150"><g fill="none" stroke="currentColor" stroke-linecap="round">${segs
    .map((s) => `<path d="${s.d}" stroke-width="${s.w.toFixed(1)}"/>`)
    .join("")}</g>${fruits.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" style="fill:var(--figure)"/>`).join("")}</symbol>`;
}

// Static illustrations (labelled; not real data).
const illustrations = {
  subgroups: `<figure class="illus" aria-label="Illustration: one aggregate bar looks acceptable, while per-subgroup bars show uneven privacy risk.">
    <svg viewBox="0 0 320 200" role="img" aria-hidden="true" focusable="false">
      <g class="illus__axis"><line x1="20" y1="170" x2="300" y2="170"/></g>
      <rect class="illus__bar" x="34" y="108" width="44" height="62" rx="3"/>
      <text class="illus__label" x="56" y="190" text-anchor="middle">All</text>
      <line class="illus__divider" x1="100" y1="40" x2="100" y2="176"/>
      <rect class="illus__bar illus__bar--sub" x="120" y="130" width="30" height="40" rx="3"/>
      <rect class="illus__bar illus__bar--sub" x="162" y="118" width="30" height="52" rx="3"/>
      <rect class="illus__bar illus__bar--sub" x="204" y="124" width="30" height="46" rx="3"/>
      <rect class="illus__bar illus__bar--hot" x="246" y="44" width="30" height="126" rx="3"/>
      <text class="illus__label" x="198" y="190" text-anchor="middle">Subgroups</text>
      <text class="illus__label" x="20" y="24">Privacy risk</text>
    </svg>
    <figcaption>Illustration, not real data</figcaption>
  </figure>`,
  router: `<figure class="illus" aria-label="Illustration: a question is routed by an agent to SQL, hybrid search or a plot reader, and returns an answer with evidence.">
    <svg viewBox="0 0 320 200" role="img" aria-hidden="true" focusable="false">
      <g class="illus__lines">
        <path d="M70 100 H118"/><path d="M162 100 C190 100 190 46 214 46"/><path d="M162 100 H214"/><path d="M162 100 C190 100 190 154 214 154"/>
      </g>
      <rect class="illus__node" x="14" y="82" width="56" height="36" rx="8"/><text class="illus__label" x="42" y="104" text-anchor="middle">Question</text>
      <circle class="illus__hub" cx="140" cy="100" r="22"/><text class="illus__label illus__label--on" x="140" y="104" text-anchor="middle">Agent</text>
      <rect class="illus__node" x="214" y="30" width="92" height="32" rx="8"/><text class="illus__label" x="260" y="50" text-anchor="middle">Text2SQL</text>
      <rect class="illus__node" x="214" y="84" width="92" height="32" rx="8"/><text class="illus__label" x="260" y="104" text-anchor="middle">Hybrid search</text>
      <rect class="illus__node" x="214" y="138" width="92" height="32" rx="8"/><text class="illus__label" x="260" y="158" text-anchor="middle">Plot reader</text>
    </svg>
    <figcaption>Illustration of DDR-RAG routing</figcaption>
  </figure>`,
};

const chips = (themes = [], groups = []) => `
  <ul class="chips chips--neutral" aria-label="Themes">${themes.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
  ${groups.length ? `<p class="chips chips--groups"><span class="chips__lead">Relevant to</span> ${groups.map((g) => `<span class="chip">${esc(g)}</span>`).join(" ")}</p>` : ""}`;

const sectionHead = (title, lede, id) => `
  <header class="section-head">
    <h2 id="${id}-title">${esc(title)}</h2>
    ${lede ? `<p class="lede">${esc(lede)}</p>` : ""}
  </header>`;

// ---------- sections ----------
const S = C.site;

const hero = `
<section class="hero band band--night" aria-labelledby="hero-title">
  <div class="wrap hero__grid">
    <div class="hero__text">
      <p class="hero__role">${esc(S.role)}</p>
      <h1 id="hero-title">${esc(S.name)}</h1>
      <p class="hero__tagline">${esc(S.tagline)}</p>
      <div class="hero__actions">
        <a class="btn btn--accent" href="#selected-work">Selected work</a>
        <a class="btn btn--ghost" href="#journey">My journey</a>
      </div>
      <button class="anim-toggle hero__skip" type="button" aria-pressed="false">Skip animation</button>
    </div>
    <div class="hero__art" aria-hidden="true">
      <svg class="seedling" viewBox="0 0 400 420" focusable="false">
        <defs>
          <radialGradient id="glow" cx="50%" cy="70%" r="60%">
            <stop offset="0" stop-color="var(--teal)" stop-opacity=".35"/>
            <stop offset="1" stop-color="var(--teal)" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <ellipse cx="200" cy="300" rx="200" ry="150" fill="url(#glow)"/>
        <line class="seedling__horizon" x1="0" y1="300" x2="400" y2="300"/>
        <g class="seedling__roots">
          <path d="M200 300 C196 330 178 344 160 372"/><path d="M200 300 C206 334 230 350 252 380"/>
          <path d="M199 312 C186 322 170 324 150 330"/><path d="M202 318 C214 330 236 332 262 334"/>
          <path d="M186 340 C182 356 186 372 180 396"/><path d="M226 346 C232 360 228 378 236 400"/>
        </g>
        <path class="seedling__stem" d="M200 300 C198 262 206 230 200 196 C196 172 204 150 200 128"/>
        <path class="seedling__leaf" d="M201 214 C222 196 248 190 270 194 C252 210 226 218 201 214Z"/>
        <path class="seedling__leaf" d="M199 176 C178 160 154 156 134 162 C152 176 176 182 199 176Z"/>
        <path class="seedling__leaf" d="M201 148 C214 132 230 124 246 122 C236 138 220 146 201 148Z"/>
        <g class="seedling__bud"><circle cx="200" cy="122" r="9"/><path d="M193 116 L196 106 L200 113 L204 106 L207 116Z"/></g>
      </svg>
    </div>
  </div>
</section>`;

const selectedWork = `
<section id="selected-work" class="band band--indigo" aria-labelledby="selected-work-title">
  <div class="wrap">
    ${sectionHead("Selected work", "Four projects, strongest first.", "selected-work")}
    <div class="work-grid">
      ${C.selectedWork
        .map(
          (w, i) => `
      <article class="work-card${i === 0 ? " work-card--lead" : ""}">
        <div class="work-card__media">${w.media.image ? img(w.media.image, w.media.alt, { sizes: i === 0 ? "(min-width: 1100px) 58vw, 100vw" : "(min-width: 1100px) 40vw, 100vw" }) : illustrations[w.media.illustration] || ""}</div>
        <div class="work-card__body">
          <p class="kicker">${esc(w.kicker)}</p>
          <h3><a class="stretched" href="${esc(w.href)}">${esc(w.title)}</a></h3>
          <p>${esc(w.why)}</p>
          ${chips(w.themes, w.groups)}
        </div>
      </article>`
        )
        .join("")}
    </div>
  </div>
</section>`;

// Static knight (same outline as the 3D piece) shown when the 3D tree is not running.
const KNIGHT = [[-0.45, 0], [0.45, 0], [0.45, 0.12], [0.32, 0.2], [0.3, 0.36], [0.4, 0.72], [0.37, 1.04], [0.26, 1.3],
  [0.1, 1.46], [0.04, 1.6], [-0.05, 1.45], [-0.26, 1.33], [-0.48, 1.06], [-0.52, 0.93], [-0.38, 0.86],
  [-0.13, 0.9], [-0.22, 0.6], [-0.31, 0.36], [-0.33, 0.2], [-0.45, 0.12]];
const knightSvg = `<svg class="chess-fallback" viewBox="0 0 120 190" aria-hidden="true" focusable="false">
  <rect x="4" y="168" width="112" height="14" rx="3" class="chess-fallback__board"/>
  <path class="chess-fallback__knight" d="M${KNIGHT.map(([x, y]) => `${(60 + x * 100).toFixed(1)} ${(168 - y * 100).toFixed(1)}`).join("L")}Z"/>
</svg>`;

const treeData = JSON.stringify({ mergeLabel: C.tree.mergeLabel, milestones: C.tree.milestones }).replace(/</g, "\\u003c");

const journey = `
<section id="journey" class="band band--night" aria-labelledby="journey-title">
  <div class="wrap">
    ${sectionHead("Journey", "One trunk that branched as the fields changed: chess, mathematics, computer science, then research, industry and startups.", "journey")}
    <div class="journey">
    <div class="journey__stage" aria-label="Interactive tree of milestones" data-src="js/tree.js?v=${V.tree}">
      <button class="tree-skip anim-toggle" type="button" aria-pressed="false">Skip animation</button>
      <canvas class="tree-canvas" aria-hidden="true"></canvas>
      <div class="tree-leaves" aria-label="Milestones on the tree"></div>
      <p class="tree-label" aria-hidden="true"></p>
      <p class="tree-tip" role="tooltip" hidden></p>
    </div>
    <ol class="chapters">
      ${C.chapters
        .map(
          (c, i) => `
      <li class="chapter${c.id === "merge" ? " chapter--merge" : ""}" id="chapter-${c.id}">
        <p class="chapter__years"><span class="chapter__n">${String(i + 1).padStart(2, "0")}</span> ${esc(c.years)}</p>
        <div class="chapter__body">
          <h3>${esc(c.title)}</h3>
          <p>${esc(c.text)}</p>
          ${list(c.facts, (f) => `<li>${esc(f)}</li>`, "facts")}
          ${c.id === "roots" ? knightSvg : ""}
        </div>
      </li>`
        )
        .join("")}
    </ol>
    </div>
  </div>
  <script type="application/json" id="tree-data">${treeData}</script>
</section>`;

const sd = C.seadar;
const seadar = `
<section id="seadar" class="band band--sea" aria-labelledby="seadar-title">
  <div class="wrap">
    ${sectionHead("SeaDar", sd.lede, "seadar")}
    <p class="meta">${esc(sd.role)}</p>
    <div class="seadar__intro">
      <div class="prose">${sd.story.map((p) => `<p>${esc(p)}</p>`).join("")}</div>
      <div>
        <dl class="metrics">${sd.metrics.map((m) => `<div><dt>${esc(m.label)}</dt><dd>${esc(m.value)}</dd></div>`).join("")}</dl>
        <p class="note">${esc(sd.metricsNote)}</p>
      </div>
    </div>
    <h3 class="subhead">How it works</h3>
    <ol class="pipeline">${sd.pipeline.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>
    <div class="callouts">
      <p class="callout"><strong>Current limit.</strong> ${esc(sd.limitation)}</p>
      <p class="callout"><strong>Context.</strong> ${esc(sd.context)}</p>
    </div>
    <h3 class="subhead">Roadmap</h3>
    <ol class="roadmap">${sd.roadmap
      .map((r) => `<li class="roadmap__step roadmap__step--${esc(r.status)}"><span class="roadmap__status">${r.status === "done" ? "Working now" : r.status === "next" ? "Next" : "Planned"}</span><strong>${esc(r.title)}</strong><span>${esc(r.detail)}</span></li>`)
      .join("")}</ol>
    <h3 class="subhead">Milestones</h3>
    <ul class="milestones">${sd.milestones.map((m) => `<li><span class="milestones__date">${esc(m.date)}</span> ${esc(m.text)}</li>`).join("")}</ul>
    <div class="gallery gallery--seadar">${sd.gallery.map((g) => figure(g, { sizes: "(min-width: 1100px) 33vw, 100vw" })).join("")}</div>
  </div>
</section>`;

const authors = (a) =>
  a.map((x) => (x.me ? `<strong>${esc(x.name)}</strong>` : esc(x.name)) + (x.equal ? "*" : "")).join(", ");
const research = `
<section id="research" class="band band--night" aria-labelledby="research-title">
  <div class="wrap">
    ${sectionHead("Research", "Trustworthy machine learning and retrieval systems. * equal contribution.", "research")}
    <ol class="papers">
      ${C.papers
        .map((p) => {
          const gallery = (p.media || []).map((m) => figure(m, { sizes: "(min-width: 1100px) 220px, 50vw" })).join("");
          const aside = (p.id === "eurosp26" ? illustrations.subgroups : "") + (gallery ? `<div class="gallery gallery--small">${gallery}</div>` : "");
          return `
      <li class="paper${aside ? " paper--aside" : ""}" id="paper-${p.id}">
        <div class="paper__main">
          <p class="paper__venue">${esc(p.venue)}</p>
          <h3>${esc(p.title)}</h3>
          <p class="paper__authors">${authors(p.authors)}</p>
          <p class="paper__role">${esc(p.role)}</p>
          <p class="paper__contribution">${esc(p.contribution)}</p>
          ${p.links.length ? `<p class="paper__links">${p.links.map((l) => ext(l.url, l.label, "btn btn--small")).join(" ")}</p>` : ""}
        </div>
        ${aside ? `<div class="paper__aside">${aside}</div>` : ""}
      </li>`;
        })
        .join("")}
    </ol>
  </div>
</section>`;

const projects = `
<section id="projects" class="band band--night band--alt" aria-labelledby="projects-title">
  <div class="wrap">
    ${sectionHead("Projects", "Each card opens to show what was built and the role played.", "projects")}
    <div class="projects">
      ${C.projects
        .map((p) => {
          const thumb = p.media.find((m) => manifest[m.image]);
          return `
      <article class="project" id="project-${p.id}">
        ${thumb ? `<div class="project__thumb">${img(thumb.image, thumb.alt, { sizes: "(min-width: 1100px) 33vw, 100vw" })}</div>` : `<div class="project__band" aria-hidden="true"></div>`}
        <div class="project__body">
          <p class="kicker">${esc(p.dates)}</p>
          <h3>${esc(p.title)}</h3>
          <p>${esc(p.summary)}</p>
          <ul class="tags">${p.tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
          <details class="project__details">
            <summary>Details<span class="visually-hidden">: ${esc(p.title)}</span></summary>
            <p class="meta">${esc(p.role)}</p>
            ${list(p.details, (d) => `<li>${esc(d)}</li>`, "facts")}
            ${p.more ? `<p><a href="${esc(p.more.href)}">${esc(p.more.label)}</a></p>` : ""}
            ${p.id === "ddr-rag" ? illustrations.router : ""}
            ${p.media.length > 1 || (p.media.length === 1 && !thumb) ? `<div class="gallery gallery--small">${p.media.filter((m) => m !== thumb).map((m) => figure(m, { sizes: "(min-width: 1100px) 33vw, 50vw" })).join("")}</div>` : ""}
          </details>
        </div>
      </article>`;
        })
        .join("")}
    </div>
  </div>
</section>`;

const industry = `
<section id="industry" class="band band--indigo" aria-labelledby="industry-title">
  <div class="wrap">
    ${sectionHead("Industry", "", "industry")}
    <div class="industry">
      ${C.industry
        .map(
          (o) => `
      <article class="org">
        <h3>${esc(o.org)}</h3>
        ${o.note ? `<p class="meta">${esc(o.note)}</p>` : ""}
        <ul class="roles">${o.roles.map((r) => `<li><strong>${esc(r.title)}</strong> <span>${esc(r.dates)}</span></li>`).join("")}</ul>
        ${list(o.points, (p) => `<li>${esc(p)}</li>`, "facts")}
      </article>`
        )
        .join("")}
    </div>
  </div>
</section>`;

const talks = `
<section id="talks" class="band band--night" aria-labelledby="talks-title">
  <div class="wrap">
    ${sectionHead("Talks & community", "", "talks")}
    <ol class="talks">
      ${C.talks
        .map(
          (t) => `
      <li class="talk">
        <p class="talk__date">${esc(t.date)}</p>
        <div class="talk__body">
          <p class="kicker">${esc(t.kind)} · ${esc(t.event)}</p>
          ${t.title ? `<h3>${esc(t.title)}</h3>` : ""}
        </div>
        ${t.image ? `<div class="talk__media">${img(t.image, `${t.kind} at ${t.event}`, { sizes: "200px" })}</div>` : ""}
      </li>`
        )
        .join("")}
    </ol>
    <h3 class="subhead">Community</h3>
    <div class="community">
      ${C.community
        .map((c) => `<article class="community__item"><h4>${esc(c.title)}</h4><p class="meta">${esc(c.dates)}</p><p>${esc(c.text)}</p></article>`)
        .join("")}
    </div>
  </div>
</section>`;

const honors = `
<section id="honors" class="band band--plum" aria-labelledby="honors-title">
  <div class="wrap">
    ${sectionHead("Honors", "", "honors")}
    <div class="honors">
      ${C.honors
        .map(
          (g) => `
      <div class="honors__group">
        <h3>${esc(g.group)}</h3>
        <ul>${g.items.map((i) => `<li><span class="honors__year">${esc(i.year)}</span><span>${esc(i.text)}</span></li>`).join("")}</ul>
      </div>`
        )
        .join("")}
    </div>
  </div>
</section>`;

const A = C.about;
const aboutPhoto = img(A.photo.image, A.photo.alt, { sizes: "(min-width: 1100px) 320px, 60vw", cls: "about__photo" });
const about = `
<section id="about" class="band band--night" aria-labelledby="about-title">
  <div class="wrap about${aboutPhoto ? "" : " about--nophoto"}">
    ${aboutPhoto ? `<div class="about__media">${aboutPhoto}</div>` : ""}
    <div class="about__text">
      ${sectionHead("About", "", "about")}
      <p class="about__bio">${esc(A.bio)}</p>
      <div class="about__lists">
        <div><h3>Languages</h3><ul class="plain">${A.languages.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></div>
        <div><h3>Skills</h3><ul class="tags">${A.skills.map((s) => `<li>${esc(s)}</li>`).join("")}</ul></div>
      </div>
    </div>
  </div>
</section>`;

const contact = `
<section id="contact" class="band band--indigo" aria-labelledby="contact-title">
  <div class="wrap contact">
    ${sectionHead("Contact", "", "contact")}
    <ul class="contact__links">${S.links.map((l) => `<li>${ext(l.url, l.label)}</li>`).join("")}</ul>
  </div>
</section>`;

const year = new Date().getFullYear();
const footer = `
<footer class="footer band band--night">
  <div class="wrap footer__row">
    <p>© ${year} ${esc(S.name)}</p>
    <p>${ext(S.sourceUrl, "Source on GitHub")}</p>
  </div>
</footer>`;

const nav = `
<header class="site-header">
  <div class="wrap site-header__row">
    <a class="brand" href="#top">${esc(S.name)}</a>
    <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav">Menu</button>
    <nav id="site-nav" class="site-nav" aria-label="Sections">
      <ul>${C.nav.map((n) => `<li><a href="${esc(n.href)}">${esc(n.label)}</a></li>`).join("")}</ul>
    </nav>
  </div>
</header>`;

// ---------- page ----------
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(S.title)}</title>
<meta name="description" content="${esc(S.description)}">
<link rel="canonical" href="${esc(S.url)}">
<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#0B1C26" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#F4F6F8" media="(prefers-color-scheme: light)">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(S.title)}">
<meta property="og:description" content="${esc(S.description)}">
<meta property="og:url" content="${esc(S.url)}">
<meta property="og:image" content="${esc(S.url)}assets/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600&family=Fraunces:opsz,wght@9..144,400..600&display=swap">
<link rel="stylesheet" href="css/site.css?v=${V.css}">
<script>
  document.documentElement.classList.add("js");
  if (new URLSearchParams(location.search).get("for") === "medialab") document.documentElement.classList.add("for-medialab");
</script>
<script type="module" src="js/main.js?v=${V.main}"></script>
</head>
<body id="top">
<a class="skip-link" href="#main">Skip to content</a>
<svg width="0" height="0" class="visually-hidden" aria-hidden="true" focusable="false">${branchSymbol()}</svg>
${nav}
<main id="main">
${hero}
${selectedWork}
${journey}
${seadar}
${research}
${projects}
${industry}
${talks}
${honors}
${about}
${contact}
</main>
${footer}
</body>
</html>
`;

write("index.html", html);

// ---------- README: missing images ----------
const readmeUrl = new URL("README.md", ROOT);
if (existsSync(readmeUrl)) {
  const readme = readFileSync(readmeUrl, "utf8");
  const start = "<!-- missing-images:start -->", end = "<!-- missing-images:end -->";
  const body = missing.size
    ? [...missing].map(([n, d]) => `- \`photos/${n}.jpg\` (or .png): ${d}`).join("\n")
    : "None. Every image referenced in content.json is present.";
  if (readme.includes(start) && readme.includes(end)) {
    const next = readme.replace(new RegExp(`${start}[\\s\\S]*?${end}`), `${start}\n${body}\n${end}`);
    if (next !== readme) writeFileSync(readmeUrl, next, "utf8");
  }
}

console.log(`Built index.html (${(html.length / 1024).toFixed(0)} KB). Missing images: ${missing.size}.`);
