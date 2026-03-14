(() => {
  if (window.__citationTooltipInjected) return;
  window.__citationTooltipInjected = true;

  let tooltipEl = null;
  let styleEl = null;
  let references = {};
  let wrappedNodes = [];

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'fetchCitations') {
      const result = processCitations();
      sendResponse(result);
    }
    if (message.action === 'clearCitations') {
      clearCitations();
      sendResponse({ success: true });
    }
  });

  function processCitations() {
    clearCitations();

    references = findAndParseReferences();
    const refCount = Object.keys(references).length;

    if (refCount === 0) {
      return { success: false, error: 'No references section found on this page.' };
    }

    const citationCount = wrapCitationMarkers();
    injectTooltipUI();

    return { success: true, refCount, citationCount, references };
  }

  // --- Reference Detection ---

  function findAndParseReferences() {
    const refs = {};

    const refContainer = findRefContainer();
    if (refContainer) {
      parseRefContainer(refContainer, refs);
    }

    if (Object.keys(refs).length === 0) {
      parseByBracketPattern(refs);
    }

    return refs;
  }

  function findRefContainer() {
    const headings = document.querySelectorAll(
      'h1, h2, h3, h4, h5, h6, [role="heading"], .section-title, .ltx_title_bibliography'
    );
    for (const h of headings) {
      if (/^\s*(references|bibliography|works?\s*cited|citations)\s*$/i.test(h.textContent.trim())) {
        return h.parentElement;
      }
    }

    const byId = document.querySelector(
      '#references, #bibliography, #refs, [data-section="references"], .references, .bibliography'
    );
    if (byId) return byId;

    return null;
  }

  function parseRefContainer(container, refs) {
    const items = container.querySelectorAll(
      'li, .reference, .bib-entry, .citation, [data-reference], .ltx_bibitem, .ltx_bib_listed, p'
    );

    for (const item of items) {
      const text = item.textContent.trim();
      const match = text.match(/^\[(\d+)\]\s*/);
      if (match && text.length > 20) {
        const num = match[1];
        const body = text.substring(match[0].length).trim();
        const link = findBestLink(item);
        refs[num] = {
          text: body,
          title: extractTitle(body),
          link
        };
        continue;
      }

      const numMatch = text.match(/^(\d+)\.\s+/);
      if (numMatch && text.length > 20) {
        const num = numMatch[1];
        const body = text.substring(numMatch[0].length).trim();
        const link = findBestLink(item);
        refs[num] = {
          text: body,
          title: extractTitle(body),
          link
        };
      }
    }
  }

  function parseByBracketPattern(refs) {
    const candidates = document.querySelectorAll('li, p, div, span, td');
    const seen = new Set();

    for (const el of candidates) {
      if (el.closest('script, style, nav, header, footer')) continue;
      const text = el.textContent.trim();
      const match = text.match(/^\[(\d+)\]\s*/);
      if (match && text.length > 30 && !seen.has(match[1])) {
        seen.add(match[1]);
        const body = text.substring(match[0].length).trim();
        refs[match[1]] = {
          text: body,
          title: extractTitle(body),
          link: findBestLink(el)
        };
      }
    }
  }

  function findBestLink(el) {
    const anchors = el.querySelectorAll('a[href]');
    for (const a of anchors) {
      const href = a.href;
      if (/doi\.org|arxiv\.org|semanticscholar|acm\.org|ieee\.org|springer|wiley/.test(href)) {
        return href;
      }
    }
    if (anchors.length > 0) return anchors[0].href;
    return null;
  }

  function extractTitle(text) {
    const quoted = text.match(/"([^"]{10,})"/);
    if (quoted) return quoted[1];

    const doubleQuoted = text.match(/\u201c([^\u201d]{10,})\u201d/);
    if (doubleQuoted) return doubleQuoted[1];

    const parts = text.split(/\.\s+/);
    if (parts.length >= 2 && parts[1].length > 10) {
      return parts[1].replace(/\.$/, '');
    }
    if (parts[0].length > 10) {
      return parts[0].replace(/\.$/, '');
    }

    return text.substring(0, 120) + (text.length > 120 ? '...' : '');
  }

  // --- Citation Marker Wrapping ---

  function getRefSectionElement() {
    const headings = document.querySelectorAll('h1, h2, h3, h4, h5, h6');
    for (const h of headings) {
      if (/^\s*(references|bibliography|works?\s*cited)\s*$/i.test(h.textContent.trim())) {
        return h.parentElement;
      }
    }
    return document.querySelector('#references, #bibliography, .references, .bibliography');
  }

  function wrapCitationMarkers() {
    let count = 0;
    const refSection = getRefSectionElement();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (refSection && refSection.contains(node)) return NodeFilter.FILTER_REJECT;
        if (parent.closest('script, style, .sc-citation-wrap, #screenshot-clipper-overlay, #sc-citation-tooltip'))
          return NodeFilter.FILTER_REJECT;
        return /\[\d+\]/.test(node.textContent) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });

    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    for (const textNode of textNodes) {
      const result = replaceInTextNode(textNode);
      count += result;
    }

    return count;
  }

  function replaceInTextNode(textNode) {
    const text = textNode.textContent;
    const regex = /\[(\d+(?:\s*[,;\-–]\s*\d+)*)\]/g;
    let match;
    const parts = [];
    let lastIndex = 0;
    let matchCount = 0;

    while ((match = regex.exec(text)) !== null) {
      const nums = parseCitationNums(match[1]);
      const hasAnyRef = nums.some(n => references[n]);
      if (!hasAnyRef) continue;

      if (match.index > lastIndex) {
        parts.push(document.createTextNode(text.slice(lastIndex, match.index)));
      }

      const span = document.createElement('span');
      span.className = 'sc-citation-wrap';
      span.textContent = match[0];
      span.dataset.citations = JSON.stringify(nums);
      span.addEventListener('mouseenter', onCitationEnter);
      span.addEventListener('mouseleave', onCitationLeave);
      span.addEventListener('click', onCitationClick);
      parts.push(span);
      wrappedNodes.push(span);
      matchCount++;

      lastIndex = regex.lastIndex;
    }

    if (parts.length > 0) {
      if (lastIndex < text.length) {
        parts.push(document.createTextNode(text.slice(lastIndex)));
      }
      const parent = textNode.parentNode;
      for (const p of parts) parent.insertBefore(p, textNode);
      parent.removeChild(textNode);
    }

    return matchCount;
  }

  function parseCitationNums(str) {
    const nums = [];
    for (const part of str.split(/\s*[,;]\s*/)) {
      const range = part.split(/\s*[-–]\s*/);
      if (range.length === 2) {
        const s = parseInt(range[0]), e = parseInt(range[1]);
        for (let i = s; i <= e; i++) nums.push(String(i));
      } else {
        nums.push(part.trim());
      }
    }
    return nums;
  }

  // --- Tooltip UI ---

  function injectTooltipUI() {
    if (tooltipEl) return;

    styleEl = document.createElement('style');
    styleEl.id = 'sc-citation-styles';
    styleEl.textContent = `
      .sc-citation-wrap {
        cursor: pointer;
        color: #1a73e8;
        background: rgba(26,115,232,0.08);
        border-radius: 3px;
        padding: 0 1px;
        transition: background 0.15s;
      }
      .sc-citation-wrap:hover {
        background: rgba(26,115,232,0.18);
      }
      #sc-citation-tooltip {
        position: fixed;
        z-index: 2147483646;
        background: #ffffff;
        border: 1px solid #e0e0e0;
        border-radius: 10px;
        padding: 14px 16px;
        max-width: 420px;
        min-width: 240px;
        box-shadow: 0 8px 24px rgba(0,0,0,0.14);
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        font-size: 13px;
        line-height: 1.5;
        color: #333;
        display: none;
        pointer-events: auto;
      }
      #sc-citation-tooltip .ct-ref {
        margin-bottom: 10px;
        padding-bottom: 10px;
        border-bottom: 1px solid #f0f0f0;
      }
      #sc-citation-tooltip .ct-ref:last-child {
        margin-bottom: 0;
        padding-bottom: 0;
        border-bottom: none;
      }
      #sc-citation-tooltip .ct-num {
        display: inline-block;
        background: #1a73e8;
        color: #fff;
        border-radius: 4px;
        padding: 0 6px;
        font-size: 11px;
        font-weight: 600;
        margin-right: 6px;
        vertical-align: middle;
      }
      #sc-citation-tooltip .ct-title {
        font-weight: 600;
        color: #1a1a1a;
        display: inline;
      }
      #sc-citation-tooltip .ct-body {
        color: #666;
        font-size: 12px;
        margin-top: 4px;
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      #sc-citation-tooltip .ct-link {
        display: inline-block;
        margin-top: 6px;
        color: #1a73e8;
        font-size: 12px;
        font-weight: 500;
        text-decoration: none;
      }
      #sc-citation-tooltip .ct-link:hover {
        text-decoration: underline;
      }
    `;
    document.head.appendChild(styleEl);

    tooltipEl = document.createElement('div');
    tooltipEl.id = 'sc-citation-tooltip';
    tooltipEl.addEventListener('mouseenter', () => { tooltipEl._hovered = true; });
    tooltipEl.addEventListener('mouseleave', () => {
      tooltipEl._hovered = false;
      tooltipEl.style.display = 'none';
    });
    document.body.appendChild(tooltipEl);
  }

  function onCitationEnter(e) {
    if (!tooltipEl) return;
    const span = e.currentTarget;
    const nums = JSON.parse(span.dataset.citations);

    let html = '';
    for (const num of nums) {
      const ref = references[num];
      html += '<div class="ct-ref">';
      html += `<span class="ct-num">${num}</span>`;
      if (ref) {
        html += `<span class="ct-title">${escapeHtml(ref.title)}</span>`;
        if (ref.text !== ref.title) {
          html += `<div class="ct-body">${escapeHtml(ref.text.substring(0, 250))}</div>`;
        }
        if (ref.link) {
          html += `<a class="ct-link" href="${escapeHtml(ref.link)}" target="_blank" rel="noopener">Open paper &rarr;</a>`;
        }
      } else {
        html += '<span class="ct-title" style="color:#999">Reference not found</span>';
      }
      html += '</div>';
    }

    tooltipEl.innerHTML = html;
    tooltipEl.style.display = 'block';

    const rect = span.getBoundingClientRect();
    const tt = tooltipEl.getBoundingClientRect();

    let top = rect.bottom + 8;
    let left = rect.left;

    if (top + tt.height > window.innerHeight) {
      top = rect.top - tt.height - 8;
    }
    if (left + tt.width > window.innerWidth) {
      left = window.innerWidth - tt.width - 8;
    }

    tooltipEl.style.top = Math.max(4, top) + 'px';
    tooltipEl.style.left = Math.max(4, left) + 'px';
  }

  function onCitationLeave() {
    setTimeout(() => {
      if (tooltipEl && !tooltipEl._hovered) {
        tooltipEl.style.display = 'none';
      }
    }, 250);
  }

  function onCitationClick(e) {
    const nums = JSON.parse(e.currentTarget.dataset.citations);
    const ref = references[nums[0]];
    if (ref && ref.link) {
      window.open(ref.link, '_blank', 'noopener');
    }
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // --- Cleanup ---

  function clearCitations() {
    for (const span of wrappedNodes) {
      if (span.parentNode) {
        const text = document.createTextNode(span.textContent);
        span.parentNode.replaceChild(text, span);
      }
    }
    wrappedNodes = [];
    references = {};

    if (tooltipEl) {
      tooltipEl.remove();
      tooltipEl = null;
    }
    if (styleEl) {
      styleEl.remove();
      styleEl = null;
    }
  }
})();
