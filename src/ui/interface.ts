import type { CelestialType, Universe, UniverseNode } from "../../shared/universe-types.ts";
import { loadAiOverview } from "./load_ai_overview.ts";
import { renderBasicMarkdown } from "./markdown.ts";

const TYPES: readonly CelestialType[] = ["star", "planet", "moon", "asteroid", "comet"];

export class UniverseInterface {
  private readonly fps = document.querySelector<HTMLElement>("#fps")!;
  private readonly physics = document.querySelector<HTMLElement>("#physics-rate")!;
  private readonly renderCount = document.querySelector<HTMLElement>("#render-count")!;
  private readonly typeCount = document.querySelector<HTMLElement>("#type-count")!;
  private readonly pause = document.querySelector<HTMLButtonElement>("#pause")!;
  private readonly timeScale = document.querySelector<HTMLInputElement>("#time-scale")!;
  private readonly timeScaleValue = document.querySelector<HTMLElement>("#time-scale-value")!;
  private readonly panel = document.querySelector<HTMLElement>("#details")!;
  private readonly searchInput = document.querySelector<HTMLInputElement>("#package-search-input")!;
  private readonly searchResults = document.querySelector<HTMLElement>("#package-search-results")!;
  private readonly navBackHud = document.querySelector<HTMLButtonElement>("#nav-back-control");
  private lastFrame = performance.now();
  private frames = 0;
  private fpsValue = 0;
  private steps = 0;
  private lastRate = performance.now();
  private paused = false;
  private overviewRequest = 0;

  constructor(
    private readonly universe: Universe,
    private readonly handlers: {
      pause: (paused: boolean) => void;
      timeScale: (value: number) => void;
      selectId: (id: string) => void;
      deselect: () => void;
      navigateBack: () => void;
    },
  ) {
    this.typeCount.textContent = TYPES.map(
      (type) => `${type.charAt(0).toUpperCase()}${type.slice(1)} ${universe.nodes.filter((node) => node.celestialType === type).length}`,
    ).join(" · ");
    this.pause.addEventListener("click", () => {
      this.paused = !this.paused;
      this.pause.textContent = this.paused ? "Resume" : "Pause";
      handlers.pause(this.paused);
    });
    this.timeScale.addEventListener("input", () => {
      const value = Number(this.timeScale.value);
      this.timeScaleValue.textContent = `${value.toFixed(1)}×`;
      handlers.timeScale(value);
    });
    this.navBackHud?.addEventListener("click", () => {
      handlers.navigateBack();
    });
    this.searchInput.addEventListener("input", () => this.searchPackages(handlers.selectId));
    this.searchResults.addEventListener("click", (event) => {
      const target = event.target as HTMLElement;
      const result = target.closest<HTMLElement>("[data-search-node-id]");
      const id = result?.dataset.searchNodeId;
      if (id) {
        handlers.selectId(id);
        this.searchResults.replaceChildren();
      }
    });
    this.panel.addEventListener("click", (event) => {
      const target = event.target as HTMLElement;
      // Close button
      if (target.closest(".panel-close")) {
        handlers.deselect();
        return;
      }
      // Navigate back button
      if (target.closest(".panel-nav-back")) {
        handlers.navigateBack();
        return;
      }
      const button = target.closest<HTMLElement>("[data-node-id]");
      const id = button?.dataset.nodeId;
      if (id) handlers.selectId(id);
    });
  }

  frame(rendered: number): void {
    const now = performance.now();
    this.frames++;
    if (now - this.lastFrame >= 500) {
      this.fpsValue = this.frames * 1000 / (now - this.lastFrame);
      this.frames = 0;
      this.lastFrame = now;
      this.fps.textContent = `${this.fpsValue.toFixed(0)} FPS`;
    }
    this.renderCount.textContent = `${rendered}/${this.universe.nodes.length} rendered`;
    if (now - this.lastRate >= 1_000) {
      this.physics.textContent = `${this.steps} physics steps/s`;
      this.steps = 0;
      this.lastRate = now;
    }
  }

  addPhysicsSteps(steps: number): void { this.steps += steps; }

  private searchPackages(selectId: (id: string) => void): void {
    const query = this.searchInput.value.trim();
    this.searchResults.replaceChildren();
    if (!query) return;

    const normalizedQuery = normalizeSearchValue(query);
    const matches = this.universe.nodes
      .map((node) => ({
        node,
        name: normalizeSearchValue(node.name),
        id: normalizeSearchValue(node.id),
      }))
      .filter(({ name, id }) => name.includes(normalizedQuery) || id.includes(normalizedQuery))
      .sort((left, right) => {
        const leftExact = left.name === normalizedQuery || left.id === normalizedQuery;
        const rightExact = right.name === normalizedQuery || right.id === normalizedQuery;
        if (leftExact !== rightExact) return leftExact ? -1 : 1;
        const leftStarts = left.name.startsWith(normalizedQuery) || left.id.startsWith(normalizedQuery);
        const rightStarts = right.name.startsWith(normalizedQuery) || right.id.startsWith(normalizedQuery);
        return Number(rightStarts) - Number(leftStarts) || left.node.name.localeCompare(right.node.name);
      })
      .slice(0, 5);

    for (const match of matches) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "package-search-result";
      button.dataset.searchNodeId = match.node.id;
      button.setAttribute("role", "option");
      button.textContent = `${match.node.name} · ${match.node.ecosystem} · ${match.node.version}`;
      this.searchResults.append(button);
    }

    const exactMatch = this.universe.nodes.find((node) => {
      const name = normalizeSearchValue(node.name);
      const id = normalizeSearchValue(node.id);
      return name === normalizedQuery || id === normalizedQuery;
    });
    if (exactMatch) {
      selectId(exactMatch.id);
      this.searchResults.replaceChildren();
    }
  }

  showNode(node: UniverseNode, dependents: readonly UniverseNode[]): void {
    if (this.navBackHud) this.navBackHud.style.display = "inline-flex";
    const physics = node.physics!;
    this.panel.replaceChildren();

    // Header row with name + navigate back button + close button
    const header = document.createElement("div");
    header.className = "panel-header";
    const heading = document.createElement("h2");
    heading.textContent = node.name;

    const navBackBtn = document.createElement("button");
    navBackBtn.className = "panel-nav-back";
    navBackBtn.title = "Navigate back to selected body";
    navBackBtn.setAttribute("aria-label", "Navigate back to selected body");
    const navIcon = document.createElement("i");
    navIcon.className = "bi bi-arrow-counterclockwise";
    navBackBtn.append(navIcon);

    const closeBtn = document.createElement("button");
    closeBtn.className = "panel-close";
    closeBtn.title = "Deselect (Esc)";
    closeBtn.textContent = "✕";
    header.append(heading, navBackBtn, closeBtn);

    const version = document.createElement("p");
    version.className = "muted";
    version.textContent = `${node.ecosystem} · ${node.version} · ${node.celestialType}`;

    const metrics = document.createElement("dl");
    appendMetric(metrics, "Mass", physics.mass.toFixed(3));
    appendMetric(metrics, "Activity", physics.activity.toFixed(3));
    appendMetric(metrics, "Age", physics.age.toFixed(3));
    appendMetric(metrics, "Centrality", physics.centrality.toFixed(3));
    appendMetric(metrics, "Dependents", String(node.raw.dependentCount ?? node.raw.crawlDependentCount));
    appendMetric(metrics, "Releases (365d)", String(node.raw.releasesLast365d));
    appendMetric(metrics, "Versions", String(node.raw.versionCount));
    if (node.parentId) appendMetric(metrics, "Parent", node.parentId);

    const hint = document.createElement("p");
    hint.className = "muted orbit-hint";
    hint.textContent = "Orbit trail active · Esc or ✕ to deselect";

    this.panel.append(
      header, version, hint, metrics,
      this.createIntroduction(node),
      relationDropdown("Dependencies", node.dependencies, (id) => this.handlers.selectId(id)),
      relationDropdown("Dependents", dependents.map((dependent) => dependent.id), (id) => this.handlers.selectId(id)),
    );
  }

  private createIntroduction(node: UniverseNode): HTMLElement {
    const section = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = "Introduction";
    const status = document.createElement("p");
    status.className = "muted ai-overview-loading";
    status.textContent = "Loading package overview…";
    section.append(heading, status);

    const request = ++this.overviewRequest;
    void loadAiOverview(`${node.ecosystem}:${node.name}`).then((result) => {
      if (request !== this.overviewRequest) return;
      status.remove();
      const copy = document.createElement("div");
      copy.className = "ai-overview-copy";
      copy.append(renderBasicMarkdown(result.model_output.text));
      section.append(copy);

      const citations = uniqueCitations(result.model_output.annotations);
      if (citations.length > 0) {
        const sources = document.createElement("div");
        sources.className = "ai-overview-sources";
        const label = document.createElement("span");
        label.className = "muted";
        label.textContent = "Sources";
        sources.append(label);
        for (const citation of citations) {
          const link = document.createElement("a");
          link.href = citation.url!;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = citation.title || citation.url!;
          sources.append(link);
        }
        section.append(sources);
      }
    }).catch((error: unknown) => {
      if (request !== this.overviewRequest) return;
      status.className = "error";
      status.textContent = error instanceof Error ? error.message : String(error);
    });
    return section;
  }

  showEmpty(): void {
    if (this.navBackHud) this.navBackHud.style.display = "none";
    this.panel.replaceChildren();
    const heading = document.createElement("h2");
    heading.textContent = "Select a body";
    const copy = document.createElement("p");
    copy.textContent = "Click a celestial body to inspect its metrics. Orbit trail renders automatically.";
    const nav = document.createElement("p");
    nav.className = "muted";
    nav.textContent = "Navigate: WASD (move) · Arrow keys (rotate/look around) · Q/E or scroll to zoom · Press Esc to deselect";
    this.panel.append(heading, copy, nav);
  }
}

function normalizeSearchValue(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function uniqueCitations(annotations: readonly { url?: string; title?: string }[]): Array<{ url: string; title?: string }> {
  const seen = new Set<string>();
  const citations: Array<{ url: string; title?: string }> = [];
  for (const annotation of annotations) {
    if (!annotation.url || seen.has(annotation.url)) continue;
    seen.add(annotation.url);
    citations.push({ url: annotation.url, title: annotation.title });
  }
  return citations;
}

function appendMetric(target: HTMLDListElement, label: string, value: string): void {
  const dt = document.createElement("dt"); dt.textContent = label;
  const dd = document.createElement("dd"); dd.textContent = value;
  target.append(dt, dd);
}

function relationDropdown(
  title: string,
  ids: readonly string[],
  onSelect: (id: string) => void,
): HTMLElement {
  const section = document.createElement("section");
  const heading = document.createElement("h3");
  heading.textContent = `${title} (${ids.length})`;

  if (ids.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = `No ${title.toLowerCase()}`;
    section.append(heading, empty);
    return section;
  }

  const select = document.createElement("select");
  select.className = "dependencies-dropdown";
  select.setAttribute("aria-label", `${title} list`);

  const singular = title === "Dependencies" ? "dependency" : "dependent";
  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = `— Select a ${singular} (${ids.length}) —`;
  defaultOption.selected = true;
  select.append(defaultOption);

  for (const id of ids) {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = id;
    select.append(option);
  }

  select.addEventListener("change", () => {
    const id = select.value;
    if (id) {
      onSelect(id);
      select.value = "";
    }
  });

  section.append(heading, select);
  return section;
}
