# Screenshot Clipper AI

A Chrome extension that captures screen regions and provides AI-powered explanations and annotations using Google Gemini API.

## Features

- **One-click capture**: Click the extension icon to trigger screen capture
- **Region selection**: Draw a box to select the exact area you want to capture
- **Side panel results**: View captured image in a side panel
- **Explain**: Get AI-powered explanation of the captured content
- **Annotate**: Enhance images with professional annotations using Gemini

## Installation

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable "Developer mode" in the top right corner
3. Click "Load unpacked"
4. Select the `chrome_extension` folder
5. Pin the extension to your toolbar

## Setup

1. Click the extension icon
2. If no API key is configured, you'll be prompted to enter your Google Gemini API key
3. Enter your API key in the settings popup
4. Click "Save"

## Usage

1. **Capture**: Click the extension icon in your toolbar
2. **Select region**: Click and drag to select the area you want to capture
3. **View**: The captured image appears in the side panel
4. **Choose action**:
   - Click "Explain" to get an AI description of the image
   - Click "Annotate" to enhance the figure with professional annotations

## Annotation Style Guide

When using the "Annotate" feature, the following style is applied:

- **Callout boxes**: Clean, minimalist with soft white or semi-transparent charcoal backgrounds
- **Typography**: Modern sans-serif font (Helvetica or Inter)
- **Pointers**: Thin, tapered lines or subtle glowing dots
- **Objective**: High-end textbook illustration quality without altering source image

## Files

```
chrome_extension/
├── manifest.json       # Extension manifest (MV3)
├── background.js       # Background script for capture
├── content.js         # Content script for overlay UI
├── sidepanel.html     # Side panel HTML
├── sidepanel.js       # Side panel logic
├── styles.css         # Shared styles
├── popup.html         # Settings popup (API key)
├── popup.js           # Settings logic
└── icon.png           # Extension icon
```

## Requirements

- Chrome browser (version 88+)
- Google Gemini API key

## Privacy

- API key is stored locally in your browser
- Images are sent to Google Gemini API for processing only when you explicitly request explanation or annotation
- No data is collected or transmitted elsewhere
