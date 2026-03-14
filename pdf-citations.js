// PDF citation extraction — runs in the side panel context
// Uses bundled pdf.js to extract text and parse references

pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.min.js');

async function extractPdfCitations(pdfUrl) {
  try {
    const pdf = await pdfjsLib.getDocument({ url: pdfUrl }).promise;
    const numPages = pdf.numPages;
    let fullText = '';

    for (let i = 1; i <= numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items.map(item => item.str).join(' ');
      fullText += pageText + '\n';
    }

    const references = parseReferencesFromText(fullText);
    const refCount = Object.keys(references).length;

    if (refCount === 0) {
      return { success: false, error: 'No references section found in this PDF.' };
    }

    return { success: true, references, refCount };
  } catch (error) {
    console.error('PDF parsing error:', error);
    return { success: false, error: 'Failed to parse PDF: ' + error.message };
  }
}

function parseReferencesFromText(fullText) {
  const refs = {};

  const refIdx = findReferenceSectionIndex(fullText);
  if (refIdx === -1) return refs;

  const refText = fullText.substring(refIdx);

  // Strategy 1: [N] bracket references
  const bracketRegex = /\[(\d+)\]\s*([\s\S]*?)(?=\[\d+\]|\n\s*\n\s*$|$)/g;
  let match;
  while ((match = bracketRegex.exec(refText)) !== null) {
    const num = match[1];
    const body = cleanRefBody(match[2]);
    if (body.length > 15) {
      refs[num] = {
        text: body,
        title: extractTitleFromRefText(body),
        link: extractLinkFromRefText(body)
      };
    }
  }

  if (Object.keys(refs).length > 0) return refs;

  // Strategy 2: numbered "1." style references
  const numberedRegex = /(?:^|\n)\s*(\d+)\.\s+([\s\S]*?)(?=\n\s*\d+\.\s|\n\s*\n|$)/g;
  while ((match = numberedRegex.exec(refText)) !== null) {
    const num = match[1];
    const body = cleanRefBody(match[2]);
    if (body.length > 15) {
      refs[num] = {
        text: body,
        title: extractTitleFromRefText(body),
        link: extractLinkFromRefText(body)
      };
    }
  }

  return refs;
}

function findReferenceSectionIndex(text) {
  const patterns = [
    /\n\s*References\s*\n/i,
    /\n\s*REFERENCES\s*\n/,
    /\n\s*Bibliography\s*\n/i,
    /\n\s*Works?\s+Cited\s*\n/i,
    /References\s+\[1\]/i,
  ];

  for (const pattern of patterns) {
    const m = text.match(pattern);
    if (m) return m.index + m[0].length;
  }

  // Fallback: find a cluster of [N] entries near the end
  const lastThird = text.substring(Math.floor(text.length * 0.6));
  const bracketTest = lastThird.match(/\[\d+\]/g);
  if (bracketTest && bracketTest.length > 5) {
    const firstBracket = lastThird.match(/\[1\]\s/);
    if (firstBracket) {
      return Math.floor(text.length * 0.6) + firstBracket.index;
    }
  }

  return -1;
}

function cleanRefBody(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function extractTitleFromRefText(text) {
  // Quoted title: "Title here"
  const quoted = text.match(/"([^"]{10,})"/);
  if (quoted) return quoted[1];

  // Unicode quotes
  const uniQuoted = text.match(/\u201c([^\u201d]{10,})\u201d/);
  if (uniQuoted) return uniQuoted[1];

  // Period-delimited: Author(s). Title. Journal...
  // Skip short segments (likely author initials like "A. B.")
  const segments = text.split(/\.\s+/);
  for (let i = 0; i < segments.length && i < 4; i++) {
    const seg = segments[i].trim();
    if (seg.length > 20 && !/^\d+$/.test(seg)) {
      return seg;
    }
  }

  return text.substring(0, 120) + (text.length > 120 ? '...' : '');
}

function extractLinkFromRefText(text) {
  // DOI
  const doiMatch = text.match(/(?:doi[:\s]*)?(?:https?:\/\/doi\.org\/)?(10\.\d{4,}\/[^\s,;)\]]+)/i);
  if (doiMatch) {
    const doi = doiMatch[1].replace(/\.$/, '');
    return `https://doi.org/${doi}`;
  }

  // arXiv
  const arxivMatch = text.match(/arxiv[:\s./]*(\d{4}\.\d{4,})/i);
  if (arxivMatch) return `https://arxiv.org/abs/${arxivMatch[1]}`;

  // Direct URL
  const urlMatch = text.match(/https?:\/\/\S+/);
  if (urlMatch) return urlMatch[0].replace(/[.,;)\]]+$/, '');

  // Fallback: construct a Google Scholar search from the title
  const title = extractTitleFromRefText(text);
  if (title && title.length > 20) {
    return `https://scholar.google.com/scholar?q=${encodeURIComponent(title.substring(0, 100))}`;
  }

  return null;
}
