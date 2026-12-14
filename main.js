const { Plugin, MarkdownView } = require("obsidian");

class NotionNavigation extends Plugin {
  onload() {
    this.tocs = new Map(); // view -> { el, headings }
    const refresh = () => this.refreshAll();
    this.registerEvent(this.app.workspace.on("layout-change", refresh));
    this.registerEvent(this.app.workspace.on("active-leaf-change", refresh));
    this.registerEvent(this.app.workspace.on("file-open", refresh));
    this.registerEvent(this.app.metadataCache.on("changed", refresh));
    // scroll doesn't bubble, so listen in capture phase to track the current heading
    this.registerDomEvent(document, "scroll", () => this.updateActiveAll(), true);
    this.app.workspace.onLayoutReady(refresh);
  }

  onunload() {
    for (const { el } of this.tocs.values()) el.remove();
    this.tocs.clear();
  }

  refreshAll() {
    const live = new Set();
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof MarkdownView) {
        live.add(leaf.view);
        this.render(leaf.view);
      }
    });
    for (const [view, toc] of this.tocs) {
      if (!live.has(view)) { toc.el.remove(); this.tocs.delete(view); }
    }
  }

  render(view) {
    const file = view.file;
    const headings = (file && this.app.metadataCache.getFileCache(file)?.headings) || [];
    let toc = this.tocs.get(view);
    if (!toc) {
      const el = view.contentEl.createDiv({ cls: "notion-navigation" });
      toc = { el, headings: [] };
      this.tocs.set(view, toc);
    }
    if (!toc.el.isConnected) view.contentEl.appendChild(toc.el);
    toc.headings = headings;
    toc.el.empty();
    toc.el.toggleClass("is-hidden", headings.length < 2);
    if (headings.length < 2) return;

    const minLevel = Math.min(...headings.map((h) => h.level));
    toc.el.toggleClass("is-mixed", headings.some((h) => h.level !== minLevel));
    const bars = toc.el.createDiv({ cls: "notion-navigation-bars" });
    const panel = toc.el.createDiv({ cls: "notion-navigation-panel" });
    toc.bars = []; toc.items = [];

    headings.forEach((h, i) => {
      const depth = h.level - minLevel;
      const bar = bars.createDiv({ cls: "notion-navigation-bar" });
      bar.style.width = Math.max(6, 16 - depth * 4) + "px";
      toc.bars.push(bar);

      const item = panel.createDiv({ cls: ["notion-navigation-item", "depth-" + Math.min(depth, 3)], text: h.heading });
      item.style.paddingLeft = 8 + depth * 12 + "px";
      item.addEventListener("click", () => this.jump(view, h));
      toc.items.push(item);
    });
    this.updateActive(view);
  }

  jump(view, h) {
    const line = h.position.start.line;
    view.setEphemeralState({ line });
    if (view.getMode() === "source") {
      view.editor.setCursor({ line, ch: 0 });
      view.editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, false);
      // put the heading near the top instead of just in view
      const cm = view.editor.cm;
      if (cm?.dispatch) {
        try {
          const pos = view.editor.posToOffset({ line, ch: 0 });
          const { EditorView } = require("@codemirror/view");
          cm.dispatch({ effects: EditorView.scrollIntoView(pos, { y: "start", yMargin: 20 }) });
        } catch (e) {}
      }
    }
    setTimeout(() => this.updateActive(view), 50);
  }

  updateActiveAll() {
    for (const view of this.tocs.keys()) this.updateActive(view);
  }

  updateActive(view) {
    const toc = this.tocs.get(view);
    if (!toc || !toc.items || !toc.headings.length) return;
    let top = 0;
    try { top = view.currentMode.getScroll() || 0; } catch (e) {}
    let active = 0;
    toc.headings.forEach((h, i) => { if (h.position.start.line <= top + 1) active = i; });
    toc.items.forEach((el, i) => el.toggleClass("is-active", i === active));
    toc.bars.forEach((el, i) => el.toggleClass("is-active", i === active));
  }
}

module.exports = NotionNavigation;
