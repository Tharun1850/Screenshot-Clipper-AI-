chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch (error) {
    console.error('Error opening side panel:', error);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('Background received message:', message);

  if (message.action === 'captureScreen') {
    (async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        if (!tab || !tab.id) {
          sendResponse({ error: 'No active tab found' });
          return;
        }

        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        });

        const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
          format: 'png',
          quality: 100
        });

        await chrome.tabs.sendMessage(tab.id, {
          action: 'showOverlay',
          screenshot: dataUrl
        });

        sendResponse({ success: true });
      } catch (error) {
        console.error('Capture error:', error);
        sendResponse({ error: error.message });
      }
    })();
    return true;
  }

  if (message.action === 'fetchCitations' || message.action === 'clearCitations') {
    (async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab || !tab.id) {
          sendResponse({ error: 'No active tab found' });
          return;
        }

        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['citation-tooltip.js']
        });

        const response = await chrome.tabs.sendMessage(tab.id, { action: message.action });
        sendResponse(response);
      } catch (error) {
        console.error('Citation error:', error);
        sendResponse({ error: error.message });
      }
    })();
    return true;
  }

  if (message.action === 'getApiKey') {
    chrome.storage.local.get('apiKey').then(result => {
      sendResponse({ apiKey: result.apiKey });
    });
    return true;
  }
});
