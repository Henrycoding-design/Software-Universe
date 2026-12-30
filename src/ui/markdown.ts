/** Render the small Markdown subset allowed in package overviews. */
export function renderBasicMarkdown(markdown: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const lines = markdown.split("\n");
  let previousWasList = false;

  for (let index = 0; index < lines.length;) {
    const listItem = parseListItem(lines[index]!);
    if (listItem) {
      const list = document.createElement(listItem.kind === "ordered" ? "ol" : "ul");
      while (index < lines.length) {
        const item = parseListItem(lines[index]!);
        if (!item || item.kind !== listItem.kind) break;
        const listEntry = document.createElement("li");
        listEntry.append(renderInlineMarkdown(item.text));
        list.append(listEntry);
        index++;
      }
      fragment.append(list);
      previousWasList = true;
      continue;
    }

    if (index > 0 && !previousWasList) fragment.append(document.createElement("br"));
    fragment.append(renderInlineMarkdown(lines[index]!));
    previousWasList = false;
    index++;
  }
  return fragment;
}

function renderInlineMarkdown(markdown: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const pattern = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g;
  let lastIndex = 0;

  for (const match of markdown.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) fragment.append(document.createTextNode(markdown.slice(lastIndex, index)));

    const token = match[0];
    if (token.startsWith("**")) {
      const bold = document.createElement("strong");
      bold.textContent = token.slice(2, -2);
      fragment.append(bold);
    } else if (token.startsWith("*")) {
      const italic = document.createElement("em");
      italic.textContent = token.slice(1, -1);
      fragment.append(italic);
    } else {
      const code = document.createElement("code");
      code.textContent = token.slice(1, -1);
      fragment.append(code);
    }
    lastIndex = index + token.length;
  }

  if (lastIndex < markdown.length) fragment.append(document.createTextNode(markdown.slice(lastIndex)));
  return fragment;
}

function parseListItem(line: string): { kind: "ordered" | "unordered"; text: string } | null {
  const unordered = /^\s*[-*+]\s+(.+)$/.exec(line);
  if (unordered) return { kind: "unordered", text: unordered[1]! };
  const ordered = /^\s*\d+\.\s+(.+)$/.exec(line);
  if (ordered) return { kind: "ordered", text: ordered[1]! };
  return null;
}
