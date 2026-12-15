// Progressive enhancement only: the page is complete without this file.

// ---------- mobile menu ----------
const toggle = document.querySelector(".menu-toggle");
const nav = document.getElementById("site-nav");
if (toggle && nav) {
  const setOpen = (open) => {
    toggle.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("is-open", open);
    toggle.textContent = open ? "Close" : "Menu";
  };
  toggle.addEventListener("click", () => setOpen(toggle.getAttribute("aria-expanded") !== "true"));
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("is-open")) { setOpen(false); toggle.focus(); }
  });
}

// ---------- open a project's details when linked to it (#project-<id>) ----------
function openFromHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id.startsWith("project-")) return;
  const card = document.getElementById(id);
  const details = card?.querySelector("details");
  if (details && !details.open) {
    details.open = true;
    requestAnimationFrame(() => card.scrollIntoView({ block: "start" }));
  }
}
window.addEventListener("hashchange", openFromHash);
openFromHash();

// Keep the "for" flag when people follow in-page links, so chips stay consistent.
// (Hash links keep the query string by default; nothing else needed.)

// ---------- highlight the current section in the nav ----------
const links = [...document.querySelectorAll(".site-nav a[href^='#']")];
const byId = new Map(links.map((a) => [a.getAttribute("href").slice(1), a]));
const sections = [...byId.keys()].map((id) => document.getElementById(id)).filter(Boolean);
if ("IntersectionObserver" in window && sections.length) {
  const visible = new Set();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id);
      const current = sections.find((s) => visible.has(s.id));
      links.forEach((a) => a.removeAttribute("aria-current"));
      if (current) byId.get(current.id).setAttribute("aria-current", "true");
    },
    { rootMargin: "-45% 0px -50% 0px" }
  );
  sections.forEach((s) => io.observe(s));
}
