# Listing Capture Chrome Extension

Unpacked Chrome extension for capturing listing data and image URLs from
Realtor.com and Zillow pages you open in your normal browser.

## Install

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this folder:

   ```text
   C:\Users\Noah\Documents\Zillow
   ```

## Use

1. Open a Realtor.com or Zillow listing page in Chrome.
2. Click the **Listing Capture** extension icon.
3. Click **Extract listing JSON**.
4. Save the JSON file when Chrome prompts.

## Claude settings

Open **Settings** from the extension popup, or use the extension details page in
`chrome://extensions`.

The settings page lets you:

- Save an Anthropic API key.
- Test the key by calling Anthropic's Models API.
- Load available models into the model selector.
- Select a model or enter a custom model ID.
- Select a thinking effort level for supported Claude models.
- Optionally downscale images before sending them to Claude.
- Edit the default prompt used for renovation/appraisal workflows.

If an effort level is selected, renovation/appraisal API calls should include
adaptive thinking and `output_config.effort`. Leaving effort as **Model
default** omits those fields and lets Anthropic choose the default for the
selected model.

The API key is stored with `chrome.storage.sync`, which is convenient for a
local extension but not a hardened secret store. Do not share exported browser
profiles or extension storage.

Image downscaling is optional and defaults to fitting images within 800x600
when enabled. Downscaling preserves aspect ratio and happens in the extension
before images are encoded for Claude.

The JSON includes normalized listing fields when found, the current page URL,
metadata, and discovered listing image URLs. The extension does not export raw
cookies or make separate scraping requests; it reads the page already loaded in
your browser tab.

For Realtor.com `ap.rdcpix.com` images, captured URLs are normalized to request
the `w1280_h960` variant while preserving the existing `rd`/`od` URL flavor.
Image entries are kept when the page provides an `alt` field, even an empty
one, plus `width` and `height`; script-only image URLs are ignored.

For Zillow `photos.zillowstatic.com/fp/` images, captured listing-photo URLs are
normalized to `-uncropped_scaled_within_1536_1152.webp`. Suggested-home
thumbnails, agent photos, logos, and MLS badges are excluded.

Listing fields are read from structured page data first. Visible text is only
used as a fallback, with small price-cut/payment amounts ignored for price.

The **Appraise** flow fetches selected images inside the extension and sends
them to Claude as base64 image blocks. Claude supports WebP images, so Zillow
and Realtor WebP images do not need conversion before submission. The prompt
shown in the Appraise screen is sent as the user instruction, with captured
listing JSON appended as context.

Completed appraisal responses are saved to `chrome.storage.local` and are
available from **History** on the main popup screen, grouped by listing address.
The response screen also supports follow-up chat with the selected Claude model.
Saved history entries preserve the prompt, listing context, selected image
metadata, and chat turns so historical appraisals can be reopened and continued.
