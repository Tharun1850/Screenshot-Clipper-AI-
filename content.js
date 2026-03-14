(() => {
  if (window.__screenshotClipperInjected) return;
  window.__screenshotClipperInjected = true;

  let overlay = null;
  let screenshotData = null;
  let isSelecting = false;
  let startX, startY;

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'showOverlay') {
      screenshotData = message.screenshot;
      createOverlay();
    }
  });

  function createOverlay() {
    if (overlay) overlay.remove();
    if (!screenshotData) return;

    overlay = document.createElement('div');
    overlay.id = 'screenshot-clipper-overlay';
    overlay.innerHTML = `
      <img id="sc-screenshot-image" src="${screenshotData}" />
      <div id="sc-selection-box"></div>
      <div id="sc-instructions">Click and drag to select a region. Press Escape to cancel.</div>
    `;

    const style = document.createElement('style');
    style.textContent = `
      #screenshot-clipper-overlay {
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        z-index: 2147483647;
        cursor: crosshair;
      }
      #sc-screenshot-image {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
      }
      #sc-selection-box {
        position: fixed;
        border: 2px solid #4CAF50;
        background: rgba(76, 175, 80, 0.15);
        display: none;
        pointer-events: none;
        z-index: 2147483647;
      }
      #sc-instructions {
        position: fixed;
        bottom: 20px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(0, 0, 0, 0.8);
        color: white;
        padding: 12px 24px;
        border-radius: 8px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        font-size: 14px;
        z-index: 2147483647;
        pointer-events: none;
        white-space: nowrap;
      }
    `;
    overlay.appendChild(style);
    document.body.appendChild(overlay);

    const selectionBoxEl = overlay.querySelector('#sc-selection-box');

    overlay.addEventListener('mousedown', onMouseDown);
    overlay.addEventListener('mousemove', onMouseMove);
    overlay.addEventListener('mouseup', onMouseUp);
    document.addEventListener('keydown', onKeyDown);

    function onMouseDown(e) {
      e.preventDefault();
      isSelecting = true;
      startX = e.clientX;
      startY = e.clientY;

      selectionBoxEl.style.left = startX + 'px';
      selectionBoxEl.style.top = startY + 'px';
      selectionBoxEl.style.width = '0px';
      selectionBoxEl.style.height = '0px';
      selectionBoxEl.style.display = 'block';
    }

    function onMouseMove(e) {
      if (!isSelecting) return;
      e.preventDefault();

      const left = Math.min(startX, e.clientX);
      const top = Math.min(startY, e.clientY);
      const width = Math.abs(e.clientX - startX);
      const height = Math.abs(e.clientY - startY);

      selectionBoxEl.style.left = left + 'px';
      selectionBoxEl.style.top = top + 'px';
      selectionBoxEl.style.width = width + 'px';
      selectionBoxEl.style.height = height + 'px';
    }

    function onMouseUp(e) {
      if (!isSelecting) return;
      isSelecting = false;

      const imgEl = overlay.querySelector('#sc-screenshot-image');
      const rect = imgEl.getBoundingClientRect();
      const scaleX = imgEl.naturalWidth / rect.width;
      const scaleY = imgEl.naturalHeight / rect.height;

      const left = Math.min(startX, e.clientX);
      const top = Math.min(startY, e.clientY);
      const width = Math.abs(e.clientX - startX);
      const height = Math.abs(e.clientY - startY);

      if (width < 5 || height < 5) return;

      const cropData = {
        left: left * scaleX,
        top: top * scaleY,
        width: width * scaleX,
        height: height * scaleY
      };

      cropImage(cropData);
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') cleanup();
    }

    function cleanup() {
      if (overlay) {
        overlay.remove();
        overlay = null;
      }
      document.removeEventListener('keydown', onKeyDown);
    }

    function cropImage(cropData) {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = cropData.width;
        canvas.height = cropData.height;
        const ctx = canvas.getContext('2d');

        ctx.drawImage(
          img,
          cropData.left, cropData.top, cropData.width, cropData.height,
          0, 0, cropData.width, cropData.height
        );

        const croppedData = canvas.toDataURL('image/png');
        chrome.storage.local.set({ capturedImage: croppedData });
        cleanup();
        chrome.runtime.sendMessage({ action: 'captureComplete' });
      };
      img.src = screenshotData;
    }
  }
})();
