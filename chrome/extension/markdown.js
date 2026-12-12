// Markdown files (local file:// or raw links ending in .md) shown rendered in
// the dark glass style instead of as plain text, with a pill to flip to the
// raw text and back. Styles live in userContent.css (html.custom-markdown):
// user stylesheets aren't blocked by sites' content security policies.
//
// A small renderer: headings, paragraphs, bold/italic/strikethrough, inline
// code, fenced code blocks, links, images, block quotes, nested and task
// lists, tables and rules. Any raw HTML in the file is shown as text, never
// run, and javascript: links are dropped, since raw links can come from
// anywhere.
//
// Runs two ways: as the extension's content script for web links, and, for
// local files (whose pages extensions can't reach), injected into the tab as
// a frame script by userChrome.js, where the page is `content`.

(function () {
  const win = typeof content != "undefined" ? content : window;
  const document = win.document;
  const location = win.location;
  if (!/\.(md|markdown|mdown|mkd)$/i.test(location.pathname) || !/^text\//.test(document.contentType) ||
      document.documentElement.classList.contains("custom-markdown")) {
    return;
  }

  const escapeHtml = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // URLs arrive already escaped; only drop script-like schemes.
  const safeUrl = u => (/^\s*(javascript|vbscript|data):/i.test(u) && !/^\s*data:image\//i.test(u) ? "#" : u);
  const slug = s => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-");

  const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
  const FENCE = /^\s*(```+|~~~+)\s*([\w+#.-]*)/;
  const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
  const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
  const indentOf = line => line.match(/^\s*/)[0].replace(/\t/g, "    ").length;

  function inline(text) {
    let codes = [];
    text = text.replace(/`([^`]+)`/g, (_, code) => `\u0000${codes.push(code) - 1}\u0000`);
    text = escapeHtml(text);
    text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;(.*?)&quot;)?\)/g,
      (_, alt, src, title) => `<img src="${safeUrl(src)}" alt="${alt}"${title ? ` title="${title}"` : ""}>`);
    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;(.*?)&quot;)?\)/g,
      (_, label, href, title) => `<a href="${safeUrl(href)}"${title ? ` title="${title}"` : ""}>${label}</a>`);
    text = text.replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, '<a href="$1">$1</a>');
    // Bare URLs, outside tags and existing links.
    let inLink = false;
    text = text.split(/(<[^>]+>)/).map(chunk => {
      if (chunk.startsWith("<")) {
        inLink = /^<a\b/.test(chunk) ? true : /^<\/a>/.test(chunk) ? false : inLink;
        return chunk;
      }
      return inLink ? chunk : chunk.replace(/(^|[\s(])(https?:\/\/[^\s<]*[^\s<.,;:!?)\]])/g, '$1<a href="$2">$2</a>');
    }).join("");
    text = text.replace(/\*\*(?=\S)(.+?)\*\*|__(?=\S)(.+?)__/g, (_, a, b) => `<strong>${a ?? b}</strong>`);
    text = text.replace(/(^|[^*\w])\*(?=\S)(.+?)\*(?!\w)/g, "$1<em>$2</em>");
    text = text.replace(/(^|[^_\w])_(?=\S)(.+?)_(?!\w)/g, "$1<em>$2</em>");
    text = text.replace(/~~(?=\S)(.+?)~~/g, "<del>$1</del>");
    return text.replace(/\u0000(\d+)\u0000/g, (_, n) => `<code>${escapeHtml(codes[n])}</code>`);
  }

  function dedent(lines) {
    let min = Math.min(...lines.filter(l => l.trim()).map(indentOf));
    return lines.map(l => l.replace(/\t/g, "    ").slice(Number.isFinite(min) ? min : 0));
  }

  const startsBlock = line => FENCE.test(line) || /^#{1,6}\s/.test(line) || HR.test(line) ||
    /^\s*>/.test(line) || LIST_ITEM.test(line);

  function list(lines, i) {
    let indent = indentOf(lines[i]);
    let ordered = /^\s*\d/.test(lines[i]);
    let start = ordered ? parseInt(lines[i], 10) : 1;
    let items = [];
    while (i < lines.length) {
      let line = lines[i];
      let m = line.match(LIST_ITEM);
      if (m && indentOf(line) == indent) {
        if (/^\d/.test(m[2]) != ordered) {
          break; // a bullet list right after a numbered one (or the reverse) is a new list
        }
        items.push([m[3]]);
      } else if (!line.trim()) {
        let next = lines[i + 1];
        let nextItem = next?.match(LIST_ITEM);
        let sameList = nextItem && indentOf(next) == indent && /^\d/.test(nextItem[2]) == ordered;
        if (!next || (indentOf(next) <= indent && !sameList)) {
          break;
        }
        items[items.length - 1].push("");
      } else if (indentOf(line) > indent || !startsBlock(line)) {
        items[items.length - 1].push(line); // nested content or a wrapped line
      } else {
        break;
      }
      i++;
    }
    let html = items.map(([first, ...rest]) => {
      let task = first.match(/^\[([ xX])\]\s+(.*)$/);
      let head = task
        ? `<input type="checkbox" disabled${task[1] != " " ? " checked" : ""}> ${inline(task[2])}`
        : inline(first);
      let body = rest.some(l => l.trim()) ? render(dedent(rest).join("\n")) : "";
      return `<li${task ? ' class="task"' : ""}>${head}${body}</li>`;
    }).join("");
    let tag = ordered ? "ol" : "ul";
    return [`<${tag}${ordered && start != 1 ? ` start="${start}"` : ""}>${html}</${tag}>`, i];
  }

  function table(lines, i) {
    let cells = line => line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map(c => c.trim());
    let head = cells(lines[i]);
    let align = cells(lines[i + 1]).map(c =>
      c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : "");
    let cell = (tag, text, n) => `<${tag}${align[n] ? ` style="text-align:${align[n]}"` : ""}>${inline(text)}</${tag}>`;
    let rows = [];
    i += 2;
    while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
      rows.push(`<tr>${cells(lines[i]).map((c, n) => cell("td", c, n)).join("")}</tr>`);
      i++;
    }
    return [`<table><thead><tr>${head.map((c, n) => cell("th", c, n)).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`, i];
  }

  function render(md) {
    let lines = md.replace(/\r\n?/g, "\n").split("\n");
    let out = [];
    let i = 0;
    while (i < lines.length) {
      let line = lines[i];
      let m;
      if (!line.trim()) {
        i++;
      } else if ((m = line.match(FENCE))) {
        let code = [];
        for (i++; i < lines.length && !lines[i].trim().startsWith(m[1]); i++) {
          code.push(lines[i]);
        }
        i++;
        out.push(`<pre><code${m[2] ? ` class="language-${escapeHtml(m[2])}"` : ""}>${escapeHtml(code.join("\n"))}</code></pre>`);
      } else if ((m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) {
        let html = inline(m[2]);
        out.push(`<h${m[1].length} id="${slug(html)}">${html}</h${m[1].length}>`);
        i++;
      } else if (HR.test(line)) {
        out.push("<hr>");
        i++;
      } else if (line.includes("|") && TABLE_SEP.test(lines[i + 1] ?? "")) {
        let html;
        [html, i] = table(lines, i);
        out.push(html);
      } else if (/^\s*>/.test(line)) {
        let quote = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          quote.push(lines[i++].replace(/^\s*>\s?/, ""));
        }
        out.push(`<blockquote>${render(quote.join("\n"))}</blockquote>`);
      } else if (LIST_ITEM.test(line)) {
        let html;
        [html, i] = list(lines, i);
        out.push(html);
      } else {
        let para = [];
        while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
          para.push(lines[i++]);
        }
        // "Title" over a line of === or --- is a heading.
        let setext = lines[i]?.match(/^\s*(=+|-+)\s*$/);
        if (setext && para.length) {
          let level = setext[1][0] == "=" ? 1 : 2;
          let html = inline(para.join(" ").trim());
          out.push(`<h${level} id="${slug(html)}">${html}</h${level}>`);
          i++;
          continue;
        }
        if (!para.length) {
          para.push(lines[i++]); // something no rule took; keep it as text
        }
        out.push(`<p>${para.map((l, n) => inline(l.trim()) + (/ {2,}$/.test(l) && n < para.length - 1 ? "<br>" : "")).join("\n")}</p>`);
      }
    }
    return out.join("\n");
  }

  if (document.readyState == "loading") {
    win.addEventListener("DOMContentLoaded", show, { once: true });
  } else {
    show();
  }

  function show() {
    let raw = document.querySelector("pre") ?? document.body;
    let article = document.createElement("article");
    article.className = "custom-markdown-body";
    article.innerHTML = render(raw.textContent);
    let toggle = document.createElement("button");
    toggle.className = "custom-markdown-toggle";
    toggle.textContent = "Raw";
    toggle.addEventListener("click", () => {
      let showRaw = document.documentElement.classList.toggle("custom-markdown-raw");
      toggle.textContent = showRaw ? "Rendered" : "Raw";
    });
    document.documentElement.classList.add("custom-markdown");
    document.body.append(article, toggle);
    document.title = article.querySelector("h1")?.textContent || decodeURIComponent(location.pathname.split("/").pop());
  }
})();
