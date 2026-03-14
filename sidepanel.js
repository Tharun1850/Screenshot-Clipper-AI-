// Side panel script for Screenshot Clipper AI
// Handles settings, capture, and AI interactions

let currentImage = null;
let apiKey = null;

// DOM Elements
const settingsSection = document.getElementById('settings-section');
const captureSection = document.getElementById('capture-section');
const apiKeyInput = document.getElementById('api-key');
const saveBtn = document.getElementById('save-btn');
const settingsMessage = document.getElementById('settings-message');
const captureBtn = document.getElementById('capture-btn');
const capturedImage = document.getElementById('captured-image');
const actionButtons = document.getElementById('action-buttons');
const explainBtn = document.getElementById('explain-btn');
const annotateBtn = document.getElementById('annotate-btn');
const resultContent = document.getElementById('result-content');
const backLink = document.getElementById('back-link');
const fetchCitationsBtn = document.getElementById('fetch-citations-btn');
const clearCitationsBtn = document.getElementById('clear-citations-btn');
const citationsStatus = document.getElementById('citations-status');

document.addEventListener('DOMContentLoaded', async () => {
  // Load API key
  const result = await chrome.storage.local.get('apiKey');
  apiKey = result.apiKey;

  if (apiKey) {
    apiKeyInput.value = apiKey;
    showCaptureSection();
  }

  // Event listeners
  saveBtn.addEventListener('click', saveApiKey);
  apiKeyInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') saveApiKey();
  });
  captureBtn.addEventListener('click', startCapture);
  explainBtn.addEventListener('click', () => processImage('explain'));
  annotateBtn.addEventListener('click', () => processImage('annotate'));
  backLink.addEventListener('click', (e) => {
    e.preventDefault();
    showSettingsSection();
  });
  fetchCitationsBtn.addEventListener('click', handleFetchCitations);
  clearCitationsBtn.addEventListener('click', handleClearCitations);
});

function showCaptureSection() {
  settingsSection.style.display = 'none';
  captureSection.style.display = 'block';
  loadCapturedImage();
}

function showSettingsSection() {
  captureSection.style.display = 'none';
  settingsSection.style.display = 'block';
}

async function loadCapturedImage() {
  const result = await chrome.storage.local.get('capturedImage');
  if (result.capturedImage) {
    currentImage = result.capturedImage;
    capturedImage.src = currentImage;
    capturedImage.style.display = 'block';
    actionButtons.style.display = 'flex';
    resultContent.innerHTML = '<div class="no-image"><p>Select an action below to process the image.</p></div>';
  } else {
    capturedImage.style.display = 'none';
    actionButtons.style.display = 'none';
    resultContent.innerHTML = '<div class="no-image"><p>Click "Capture Screenshot" to start.</p></div>';
  }
}

async function saveApiKey() {
  const key = apiKeyInput.value.trim();

  if (!key) {
    showMessage('Please enter an API key', 'error');
    return;
  }

  if (!key.startsWith('AIza')) {
    showMessage('Invalid API key format. Google API keys start with AIza', 'error');
    return;
  }

  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving...';

  try {
    await chrome.storage.local.set({ apiKey: key });
    apiKey = key;
    showMessage('API key saved!', 'success');
    setTimeout(() => {
      showCaptureSection();
    }, 1000);
  } catch (error) {
    showMessage('Error saving: ' + error.message, 'error');
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Save API Key';
  }
}

function showMessage(text, type) {
  settingsMessage.textContent = text;
  settingsMessage.className = 'message ' + type;
}

async function startCapture() {
  try {
    captureBtn.textContent = 'Capturing...';
    captureBtn.disabled = true;

    // Send message to background to capture the screen
    const response = await chrome.runtime.sendMessage({ action: 'captureScreen' });

    captureBtn.textContent = '📸 Capture Screenshot';
    captureBtn.disabled = false;

    if (response && response.error) {
      showError('Failed to capture: ' + response.error);
    }
  } catch (error) {
    console.error('Error starting capture:', error);
    captureBtn.textContent = '📸 Capture Screenshot';
    captureBtn.disabled = false;
    showError('Failed to start capture: ' + error.message);
  }
}

// Listen for storage changes (when capture happens)
chrome.storage.onChanged.addListener((changes, area) => {
  if (changes.capturedImage) {
    currentImage = changes.capturedImage.newValue;
    if (currentImage && captureSection.style.display === 'block') {
      capturedImage.src = currentImage;
      capturedImage.style.display = 'block';
      actionButtons.style.display = 'flex';
      resultContent.innerHTML = '<div class="no-image"><p>Select an action below to process the image.</p></div>';
    }
  }
});

// Listen for messages from content script
chrome.runtime.onMessage.addListener((message) => {
  if (message.action === 'captureComplete') {
    // Reload captured image
    loadCapturedImage();
  }
});

async function processImage(mode) {
  if (!currentImage) {
    showError('No image captured');
    return;
  }

  showLoading();

  try {
    const response = await callGeminiAPI(currentImage, mode);
    showResult(response);
  } catch (error) {
    showError(error.message);
  }
}

let annotatedImageData = null; // Store annotated image for saving
let imageLabel = 'image'; // Store AI-generated label for filename

async function callGeminiAPI(imageData, mode) {
  const model = 'gemini-3.1-flash-image-preview';

  const prompt = mode === 'explain'
    ? `Analyze this image and provide a **concise explanation**. Focus on:
- **What**: Identify the main subject and key elements
- **Why**: Explain the purpose or significance of each element

Keep it brief and only explain what's necessary. Use **bold** for headings.`
    : `Enhance this figure by adding professional, high-contrast annotations. Maintain the exact original layout, colors, and content.

- Use simple, everyday language in labels (avoid technical jargon)
- Make labels short and clear so anyone can understand
- Use clean callout boxes with light backgrounds for readability
- Use thin lines or small dots to point to parts of the figure

IMPORTANT: Also provide a very short label (1-3 words max, like "transformer", "circuit", "graph") that describes what this image is about. Format it as: LABEL: [word] at the end of your response. Generate and return the annotated image as output.`;

  // Get base64 image data
  const base64Image = imageData.split(',')[1];

  const requestBody = {
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: 'image/png',
              data: base64Image
            }
          }
        ]
      }
    ],
    generation_config: {
      response_modalities: ["TEXT", "IMAGE"]
    }
  };

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(requestBody)
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error?.message || `API error: ${response.status}`);
  }

  const data = await response.json();
  let resultText = '';

  if (data.candidates && data.candidates[0] && data.candidates[0].content) {
    const parts = data.candidates[0].content.parts;

    for (const part of parts) {
      if (part.text) {
        resultText += part.text + '\n';
        // Extract label from text (format: LABEL: word)
        const labelMatch = part.text.match(/LABEL:\s*(\S+)/i);
        if (labelMatch) {
          imageLabel = labelMatch[1].toLowerCase().replace(/[^a-z0-9]/g, '');
        }
      }
      if (part.inlineData) {
        // Display the annotated image
        const annotatedData = part.inlineData.data;
        const mimeType = part.inlineData.mime_type;
        annotatedImageData = { data: annotatedData, mimeType: mimeType };

        const imgElement = document.createElement('img');
        imgElement.src = `data:${mimeType};base64,${annotatedData}`;
        imgElement.style.maxWidth = '100%';
        imgElement.style.marginTop = '12px';
        imgElement.id = 'annotated-image';

        // Hide original and show annotated
        capturedImage.style.display = 'none';
        const container = capturedImage.parentElement;
        const existing = container.querySelector('#annotated-image');
        if (existing) existing.remove();
        container.appendChild(imgElement);

        // Add save button if not already present
        addSaveButton(container);
      }
    }
  }

  return resultText.trim() || 'Image processed successfully!';
}

function showLoading() {
  resultContent.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
}

function showResult(text) {
  resultContent.textContent = text;
}

function showError(message) {
  resultContent.innerHTML = `<div class="error">${message}</div>`;
}

function addSaveButton(container) {
  // Remove existing save button if any
  const existingBtn = container.querySelector('#save-annotated-btn');
  if (existingBtn) existingBtn.remove();

  const saveBtn = document.createElement('button');
  saveBtn.id = 'save-annotated-btn';
  saveBtn.className = 'btn btn-primary';
  saveBtn.textContent = '💾 Save Annotated Image as PNG';
  saveBtn.style.marginTop = '12px';
  saveBtn.style.width = '100%';
  saveBtn.onclick = saveAnnotatedImage;
  container.appendChild(saveBtn);
}

function saveAnnotatedImage() {
  if (!annotatedImageData) {
    showError('No annotated image to save');
    return;
  }

  const link = document.createElement('a');
  link.href = `data:${annotatedImageData.mimeType};base64,${annotatedImageData.data}`;
  link.download = `annotated-${imageLabel}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// --- Citation Tooltips ---

const citationsList = document.getElementById('citations-list');
let isPdfMode = false;

function isPdfUrl(url) {
  if (!url) return false;
  try {
    const u = new URL(url);
    if (u.pathname.endsWith('.pdf')) return true;
    if (u.pathname.includes('/pdf/')) return true;
    if (u.searchParams.get('type') === 'pdf') return true;
    return false;
  } catch {
    return false;
  }
}

async function getActiveTabUrl() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.url || '';
}

async function handleFetchCitations() {
  fetchCitationsBtn.textContent = 'Scanning...';
  fetchCitationsBtn.disabled = true;
  citationsStatus.textContent = '';
  citationsStatus.className = '';
  citationsList.innerHTML = '';

  try {
    const tabUrl = await getActiveTabUrl();

    if (isPdfUrl(tabUrl)) {
      isPdfMode = true;
      citationsStatus.textContent = 'Extracting text from PDF...';
      const result = await extractPdfCitations(tabUrl);

      if (result.success) {
        citationsStatus.textContent = `Found ${result.refCount} references in PDF.`;
        citationsStatus.className = 'status-success';
        renderCitationList(result.references);
        clearCitationsBtn.style.display = 'block';
      } else {
        citationsStatus.textContent = result.error;
        citationsStatus.className = 'status-error';
      }
    } else {
      isPdfMode = false;
      const response = await chrome.runtime.sendMessage({ action: 'fetchCitations' });

      if (response && response.success) {
        citationsStatus.textContent = `Found ${response.refCount} references, linked ${response.citationCount} citation markers. Hover over citations on the page, or browse below.`;
        citationsStatus.className = 'status-success';
        clearCitationsBtn.style.display = 'block';
        if (response.references) {
          renderCitationList(response.references);
        }
      } else {
        citationsStatus.textContent = response?.error || 'No references found on this page.';
        citationsStatus.className = 'status-error';
      }
    }
  } catch (error) {
    console.error('Fetch citations error:', error);
    citationsStatus.textContent = 'Error: ' + error.message;
    citationsStatus.className = 'status-error';
  } finally {
    fetchCitationsBtn.textContent = '🔍 Fetch Citations';
    fetchCitationsBtn.disabled = false;
  }
}

function renderCitationList(references) {
  citationsList.innerHTML = '';

  const nums = Object.keys(references).sort((a, b) => parseInt(a) - parseInt(b));

  for (const num of nums) {
    const ref = references[num];
    const item = document.createElement('div');
    item.className = 'citation-item';

    let html = `<div class="ref-header">`;
    html += `<span class="ref-num">${num}</span>`;
    html += `<span class="ref-title">${escapeHtml(ref.title)}</span>`;
    html += `</div>`;

    if (ref.text !== ref.title) {
      html += `<div class="ref-body">${escapeHtml(ref.text.substring(0, 300))}</div>`;
    }

    if (ref.link) {
      const label = ref.link.includes('scholar.google') ? 'Search on Scholar' : 'Open paper';
      const shortUrl = ref.link.length > 60 ? ref.link.substring(0, 57) + '...' : ref.link;
      html += `<div class="ref-url">${escapeHtml(shortUrl)}</div>`;
      html += `<a class="ref-link" href="${escapeHtml(ref.link)}" target="_blank" rel="noopener">${label} &rarr;</a>`;
    }

    item.innerHTML = html;

    if (ref.link) {
      item.style.cursor = 'pointer';
      item.addEventListener('click', (e) => {
        if (e.target.tagName === 'A') return;
        window.open(ref.link, '_blank', 'noopener');
      });
    }

    citationsList.appendChild(item);
  }
}

function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

async function handleClearCitations() {
  if (!isPdfMode) {
    try {
      await chrome.runtime.sendMessage({ action: 'clearCitations' });
    } catch (e) {
      // Content script may not be reachable, that's ok
    }
  }

  citationsStatus.textContent = 'Citations cleared.';
  citationsStatus.className = '';
  citationsList.innerHTML = '';
  clearCitationsBtn.style.display = 'none';
}
