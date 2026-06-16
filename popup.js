const mainScreen = document.getElementById("mainScreen");
const appraiseScreen = document.getElementById("appraiseScreen");
const responseScreen = document.getElementById("responseScreen");
const historyScreen = document.getElementById("historyScreen");
const historyDetailScreen = document.getElementById("historyDetailScreen");
const appraiseButton = document.getElementById("appraiseButton");
const captureButton = document.getElementById("captureButton");
const historyButton = document.getElementById("historyButton");
const settingsButton = document.getElementById("settingsButton");
const backButton = document.getElementById("backButton");
const responseBackButton = document.getElementById("responseBackButton");
const historyBackButton = document.getElementById("historyBackButton");
const historyDetailBackButton = document.getElementById("historyDetailBackButton");
const siteStatus = document.getElementById("siteStatus");
const summary = document.getElementById("summary");
const addressValue = document.getElementById("addressValue");
const priceValue = document.getElementById("priceValue");
const imageCountValue = document.getElementById("imageCountValue");
const appraiseStatus = document.getElementById("appraiseStatus");
const metadataList = document.getElementById("metadataList");
const imageGrid = document.getElementById("imageGrid");
const selectedImageCount = document.getElementById("selectedImageCount");
const toggleImagesButton = document.getElementById("toggleImagesButton");
const apiKeyStatus = document.getElementById("apiKeyStatus");
const modelSelect = document.getElementById("modelSelect");
const effortLevelSelect = document.getElementById("effortLevel");
const promptPreview = document.getElementById("promptPreview");
const submitAppraisalButton = document.getElementById("submitAppraisalButton");
const responseStatus = document.getElementById("responseStatus");
const responseOutput = document.getElementById("responseOutput");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");
const sendChatButton = document.getElementById("sendChatButton");
const historyStatus = document.getElementById("historyStatus");
const historyList = document.getElementById("historyList");
const historyDetailStatus = document.getElementById("historyDetailStatus");
const historyDetailOutput = document.getElementById("historyDetailOutput");
const message = document.getElementById("message");
const MAX_SELECTED_IMAGES = 100;

let lastCapture = null;
let selectedImageIds = new Set();
let imageItemsById = new Map();
let imageCheckboxesById = new Map();
let currentSettings = null;
let activeChatSession = null;
let responseBackTarget = "appraise";

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isSupportedUrl(url) {
  try {
    const host = new URL(url).hostname;
    return host === "www.realtor.com" || host === "www.zillow.com";
  } catch {
    return false;
  }
}

function safeFilename(value) {
  return String(value || "listing")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90) || "listing";
}

function preferredAddress(data) {
  const address = data.details?.address;
  if (typeof address === "string") {
    return address;
  }
  if (address && typeof address === "object") {
    return [
      address.streetAddress,
      address.addressLocality,
      address.addressRegion,
      address.postalCode
    ].filter(Boolean).join(", ");
  }
  return data.details?.title || data.title || "";
}

function listingLocation(data) {
  const address = data.details?.address;
  if (address && typeof address === "object") {
    return [
      address.addressLocality,
      address.addressRegion,
      address.postalCode
    ].filter(Boolean).join(", ");
  }
  const fullAddress = preferredAddress(data);
  return fullAddress.split(",").slice(-3).join(", ").trim() || fullAddress || "this market";
}

function modelLabel(model) {
  return model.display_name || model.name || model.id;
}

function populateModels(models, selectedModel) {
  const seen = new Set();
  modelSelect.replaceChildren();
  models
    .filter((model) => model.id && !seen.has(model.id) && seen.add(model.id))
    .sort((a, b) => modelLabel(a).localeCompare(modelLabel(b), undefined, { sensitivity: "base" }))
    .forEach((model) => {
      const option = document.createElement("option");
      option.value = model.id;
      option.textContent = `${modelLabel(model)} (${model.id})`;
      modelSelect.append(option);
    });

  if (selectedModel && !seen.has(selectedModel)) {
    const option = document.createElement("option");
    option.value = selectedModel;
    option.textContent = `Saved model (${selectedModel})`;
    modelSelect.append(option);
  }
  modelSelect.value = selectedModel || DEFAULT_MODEL;
}

function chatFontFamily(fontId) {
  return CHAT_FONT_OPTIONS.find((font) => font.id === effectiveChatFont(fontId)).css;
}

function applyChatFont(fontId) {
  const family = chatFontFamily(fontId);
  responseOutput.style.setProperty("--chat-font-family", family);
  historyDetailOutput.style.setProperty("--chat-font-family", family);
}

async function sendCaptureMessage(tab) {
  try {
    return await chrome.tabs.sendMessage(tab.id, { type: "CAPTURE_LISTING" });
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"]
    });
    return chrome.tabs.sendMessage(tab.id, { type: "CAPTURE_LISTING" });
  }
}

async function captureListingFromActiveTab() {
  const tab = await getActiveTab();
  if (!tab || !isSupportedUrl(tab.url)) {
    throw new Error("Open a Zillow or Realtor.com listing page first.");
  }
  const data = await sendCaptureMessage(tab);
  if (!data || data.error) {
    throw new Error(data?.error || "The page did not return listing data.");
  }
  lastCapture = data;
  return data;
}

function updateSummary(data) {
  const address = preferredAddress(data);
  addressValue.textContent = address || "Not found";
  priceValue.textContent = data.details?.price || "Not found";
  imageCountValue.textContent = String(data.images?.length || 0);
  summary.hidden = false;
}

async function downloadJson(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const blobUrl = URL.createObjectURL(blob);
  const filenameBase = safeFilename(preferredAddress(data) || data.slug || data.title);
  await chrome.downloads.download({
    url: blobUrl,
    filename: `listing-captures/${filenameBase}.json`,
    saveAs: true
  });
  setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
}

function setApiKeyStatus(messageText, state) {
  apiKeyStatus.textContent = messageText;
  apiKeyStatus.dataset.state = state;
}

function renderMetadata(data) {
  const details = data.details || {};
  const fields = [
    ["Location", preferredAddress(data)],
    ["Price", details.price],
    ["Beds", details.beds],
    ["Baths", details.baths],
    ["Sqft", details.sqft],
    ["Lot", details.lot_size],
    ["Year", details.year_built],
    ["MLS", details.mls_id],
    ["Site", data.site]
  ].filter(([, value]) => value !== undefined && value !== null && value !== "");

  metadataList.replaceChildren();
  fields.forEach(([label, value]) => {
    const wrapper = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = String(value);
    wrapper.append(dt, dd);
    metadataList.append(wrapper);
  });
}

function updateSelectedImageCount() {
  selectedImageCount.textContent = `${selectedImageIds.size} / ${MAX_SELECTED_IMAGES} selected`;
  toggleImagesButton.textContent = selectedImageIds.size ? "Deselect all" : `Select first ${MAX_SELECTED_IMAGES}`;
  toggleImagesButton.disabled = imageItemsById.size === 0;
}

function renderImages(images) {
  imageGrid.replaceChildren();
  selectedImageIds = new Set();
  imageItemsById = new Map();
  imageCheckboxesById = new Map();
  (images || []).slice(0, 48).forEach((image, index) => {
    const imageId = `${index}:${image.url}`;
    if (selectedImageIds.size < MAX_SELECTED_IMAGES) {
      selectedImageIds.add(imageId);
    }
    imageItemsById.set(imageId, image);
    const label = document.createElement("label");
    label.className = "imageChoice";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selectedImageIds.has(imageId);
    imageCheckboxesById.set(imageId, checkbox);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        if (selectedImageIds.size >= MAX_SELECTED_IMAGES) {
          checkbox.checked = false;
          appraiseStatus.textContent = `Select up to ${MAX_SELECTED_IMAGES} photos for one Claude request.`;
          return;
        }
        selectedImageIds.add(imageId);
      } else {
        selectedImageIds.delete(imageId);
      }
      updateSelectedImageCount();
    });

    const img = document.createElement("img");
    img.src = image.url;
    img.alt = image.alt || `Listing image ${index + 1}`;
    img.loading = "lazy";

    const caption = document.createElement("span");
    caption.textContent = image.alt || `Image ${index + 1}`;

    label.append(checkbox, img, caption);
    imageGrid.append(label);
  });
  updateSelectedImageCount();
}

function renderPrompt(settings, data) {
  const location = listingLocation(data);
  promptPreview.value = settings.systemPrompt.replaceAll("{listing_location}", location);
}

async function testApiKey(settings) {
  if (!settings.apiKey) {
    setApiKeyStatus("No API key saved", "error");
    return;
  }
  setApiKeyStatus("Checking key...", "pending");
  try {
    const models = await fetchAnthropicModels(settings.apiKey);
    setApiKeyStatus("API key valid", "success");
    populateModels(models, settings.model);
  } catch (error) {
    setApiKeyStatus(error.message || "API key check failed", "error");
    populateModels(FALLBACK_MODELS, settings.model);
  }
}

function showAppraiseScreen() {
  mainScreen.hidden = true;
  appraiseScreen.hidden = false;
  responseScreen.hidden = true;
  historyScreen.hidden = true;
  historyDetailScreen.hidden = true;
}

function showMainScreen() {
  appraiseScreen.hidden = true;
  responseScreen.hidden = true;
  historyScreen.hidden = true;
  historyDetailScreen.hidden = true;
  mainScreen.hidden = false;
}

function showResponseScreen() {
  mainScreen.hidden = true;
  appraiseScreen.hidden = true;
  responseScreen.hidden = false;
  historyScreen.hidden = true;
  historyDetailScreen.hidden = true;
}

function showHistoryScreen() {
  mainScreen.hidden = true;
  appraiseScreen.hidden = true;
  responseScreen.hidden = true;
  historyScreen.hidden = false;
  historyDetailScreen.hidden = true;
}

function showHistoryDetailScreen() {
  mainScreen.hidden = true;
  appraiseScreen.hidden = true;
  responseScreen.hidden = true;
  historyScreen.hidden = true;
  historyDetailScreen.hidden = false;
}

function selectedImages() {
  return [...selectedImageIds]
    .map((imageId) => imageItemsById.get(imageId))
    .filter(Boolean);
}

function appraisalUserText(data, images, userPrompt) {
  const listingForPrompt = {
    url: data.url,
    site: data.site,
    title: data.title,
    details: data.details,
    selected_images: images.map((image, index) => ({
      number: index + 1,
      url: image.url,
      alt: image.alt || "",
      original_width: image.original_width || image.width || null,
      original_height: image.original_height || image.height || null,
      sent_width: image.sent_width || image.width || null,
      sent_height: image.sent_height || image.height || null,
      sent_media_type: image.sent_media_type || null,
      sent_bytes: image.sent_bytes || null,
      downscaled: Boolean(image.downscaled)
    }))
  };

  return [
    userPrompt,
    "",
    "Context from the captured listing JSON:",
    JSON.stringify(listingForPrompt, null, 2)
  ].join("\n");
}

function mediaTypeForImage(image, blob) {
  if (blob.type) {
    return blob.type;
  }
  const path = new URL(image.url).pathname.toLowerCase();
  if (path.endsWith(".png")) {
    return "image/png";
  }
  if (path.endsWith(".gif")) {
    return "image/gif";
  }
  if (path.endsWith(".webp")) {
    return "image/webp";
  }
  return "image/jpeg";
}

async function blobToBase64(blob) {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

async function prepareImageBlob(blob, settings) {
  const maxWidth = Number(settings.downscaleWidth) || DEFAULT_DOWNSCALE_WIDTH;
  const maxHeight = Number(settings.downscaleHeight) || DEFAULT_DOWNSCALE_HEIGHT;
  const bitmap = await createImageBitmap(blob);
  const scale = settings.downscaleImages ? Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height) : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  if (scale === 1) {
    const result = {
      blob,
      width: bitmap.width,
      height: bitmap.height,
      downscaled: false
    };
    bitmap.close();
    return result;
  }

  const canvas = typeof OffscreenCanvas === "function"
    ? new OffscreenCanvas(width, height)
    : document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const outputType = blob.type === "image/png" ? "image/png" : "image/webp";
  if (typeof canvas.convertToBlob === "function") {
    const resizedBlob = await canvas.convertToBlob({ type: outputType, quality: 0.86 });
    return {
      blob: resizedBlob,
      width,
      height,
      downscaled: true
    };
  }
  const resizedBlob = await new Promise((resolve, reject) => {
    canvas.toBlob((resizedBlob) => {
      if (resizedBlob) {
        resolve(resizedBlob);
      } else {
        reject(new Error("Could not downscale selected image."));
      }
    }, outputType, 0.86);
  });
  return {
    blob: resizedBlob,
    width,
    height,
    downscaled: true
  };
}

async function imageContentBlock(image, settings) {
  const response = await fetch(image.url);
  if (!response.ok) {
    throw new Error(`Could not fetch selected image: HTTP ${response.status}`);
  }
  const originalBlob = await response.blob();
  const prepared = await prepareImageBlob(originalBlob, settings);
  const mediaType = mediaTypeForImage(image, prepared.blob);
  return {
    contentBlock: {
      type: "image",
      source: {
        type: "base64",
        media_type: mediaType,
        data: await blobToBase64(prepared.blob)
      }
    },
    sentImage: {
      ...image,
      original_width: image.width || null,
      original_height: image.height || null,
      sent_width: prepared.width,
      sent_height: prepared.height,
      sent_media_type: mediaType,
      sent_bytes: prepared.blob.size,
      downscaled: prepared.downscaled
    }
  };
}

async function buildInitialUserContent(data, settings, userPrompt, images = selectedImages()) {
  const content = [];
  const sentImages = [];

  for (const image of images) {
    const preparedImage = await imageContentBlock(image, settings);
    content.push(preparedImage.contentBlock);
    sentImages.push(preparedImage.sentImage);
  }

  content.push({
    type: "text",
    text: appraisalUserText(data, sentImages, userPrompt)
  });

  return { content, sentImages };
}

function buildClaudeRequest(messages, settings) {
  return {
    ...anthropicThinkingConfig(settings.effortLevel),
    model: settings.model,
    max_tokens: 4096,
    stream: true,
    messages
  };
}

async function streamClaudeResponse(requestBody, settings, outputElement) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": settings.apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    },
    body: JSON.stringify(requestBody)
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const messageText = body?.error?.message || `Anthropic API returned HTTP ${response.status}`;
    throw new Error(messageText);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let generatedText = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() || "";

    events.forEach((eventText) => {
      const dataLine = eventText.split("\n").find((line) => line.startsWith("data: "));
      if (!dataLine) {
        return;
      }
      const data = dataLine.slice(6);
      if (data === "[DONE]") {
        return;
      }
      try {
        const event = JSON.parse(data);
        const delta = event.delta;
        if (delta?.type === "text_delta" && delta.text) {
          generatedText += delta.text;
          outputElement.textContent += delta.text;
          responseOutput.scrollTop = responseOutput.scrollHeight;
        } else if (event.type === "error") {
          const errorText = `\n\n[Error] ${event.error?.message || "Stream error"}`;
          generatedText += errorText;
          outputElement.textContent += errorText;
          responseOutput.scrollTop = responseOutput.scrollHeight;
        }
      } catch {
        // Ignore malformed keepalive chunks.
      }
    });
  }
  return generatedText;
}

function formatDate(value) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function groupHistoryByAddress(history) {
  return history.reduce((groups, entry) => {
    const key = entry.address || "Unknown address";
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(entry);
    return groups;
  }, new Map());
}

function sessionSettingsFromEntry(entry, apiKey = "") {
  return {
    apiKey,
    model: entry.model || DEFAULT_MODEL,
    effortLevel: entry.effortLevel || DEFAULT_EFFORT_LEVEL,
    downscaleImages: Boolean(entry.downscaleImages),
    downscaleWidth: entry.downscaleWidth || DEFAULT_DOWNSCALE_WIDTH,
    downscaleHeight: entry.downscaleHeight || DEFAULT_DOWNSCALE_HEIGHT,
    chatFont: entry.chatFont || DEFAULT_CHAT_FONT
  };
}

function renderChatTranscript(session) {
  responseOutput.replaceChildren();
  if (session.responseText) {
    appendChatBubble("assistant", session.responseText);
  }
  (session.chatTurns || []).forEach((turn) => {
    appendChatBubble("user", turn.user);
    appendChatBubble("assistant", turn.assistant);
  });
}

function appendChatBubble(role, text = "") {
  const wrapper = document.createElement("article");
  wrapper.className = `chatBubble ${role === "user" ? "userBubble" : "assistantBubble"}`;

  const label = document.createElement("div");
  label.className = "chatRole";
  label.textContent = role === "user" ? "You" : "Claude";

  const body = document.createElement("div");
  body.className = "chatText";
  body.textContent = text;

  wrapper.append(label, body);
  responseOutput.append(wrapper);
  responseOutput.scrollTop = responseOutput.scrollHeight;
  return body;
}

function appendSystemBubble(text) {
  const body = appendChatBubble("assistant", text);
  body.parentElement.classList.add("systemBubble");
  return body;
}

async function createActiveSessionFromHistory(entry) {
  const settings = await getSettings();
  applyChatFont(settings.chatFont);
  const sessionSettings = sessionSettingsFromEntry(entry, settings.apiKey);
  sessionSettings.chatFont = settings.chatFont;
  const session = {
    id: entry.id,
    address: entry.address,
    settings: sessionSettings,
    listingData: entry.listingData || null,
    selectedImages: entry.selectedImages || [],
    prompt: entry.prompt || "",
    responseText: entry.responseText || "",
    chatTurns: entry.chatTurns || [],
    messages: []
  };

  if (session.listingData) {
    responseStatus.textContent = "Preparing saved context...";
    const initial = await buildInitialUserContent(
      session.listingData,
      sessionSettings,
      session.prompt,
      session.selectedImages
    );
    session.messages.push({ role: "user", content: initial.content });
  } else {
    session.messages.push({
      role: "user",
      content: session.prompt || "Continue discussing this saved appraisal."
    });
  }

  session.messages.push({ role: "assistant", content: session.responseText });
  session.chatTurns.forEach((turn) => {
    session.messages.push({ role: "user", content: turn.user });
    session.messages.push({ role: "assistant", content: turn.assistant });
  });
  return session;
}

async function persistActiveChatSession() {
  if (!activeChatSession?.id) {
    return;
  }
  await updateAppraisalHistoryEntry(activeChatSession.id, {
    responseText: activeChatSession.responseText,
    chatTurns: activeChatSession.chatTurns,
    listingData: activeChatSession.listingData,
    selectedImages: activeChatSession.selectedImages,
    chatFont: activeChatSession.settings.chatFont,
    prompt: activeChatSession.prompt
  });
}

async function renderHistory() {
  const history = await getAppraisalHistory();
  historyList.replaceChildren();
  historyStatus.textContent = history.length ? `${history.length} saved appraisal${history.length === 1 ? "" : "s"}.` : "No saved appraisals yet.";

  if (!history.length) {
    const empty = document.createElement("p");
    empty.className = "emptyState";
    empty.textContent = "Completed Claude appraisal responses will appear here.";
    historyList.append(empty);
    return;
  }

  for (const [address, entries] of groupHistoryByAddress(history)) {
    const group = document.createElement("section");
    group.className = "historyGroup";

    const title = document.createElement("h2");
    title.textContent = address;
    group.append(title);

    entries.forEach((entry) => {
      const button = document.createElement("button");
      button.className = "historyItem";
      button.type = "button";
      button.innerHTML = `<span>${formatDate(entry.createdAt)}</span><strong>${entry.model}</strong>`;
      button.addEventListener("click", async () => {
        responseBackTarget = "history";
        responseStatus.textContent = `${address} • ${formatDate(entry.createdAt)} • ${entry.model}`;
        responseOutput.replaceChildren();
        appendSystemBubble("Loading saved conversation...");
        showHistoryDetailScreen();
        try {
          activeChatSession = await createActiveSessionFromHistory(entry);
        } catch (error) {
          const latestSettings = await getSettings();
          applyChatFont(latestSettings.chatFont);
          activeChatSession = {
            id: entry.id,
            address: entry.address,
            settings: { ...sessionSettingsFromEntry(entry, latestSettings.apiKey), chatFont: latestSettings.chatFont },
            listingData: entry.listingData || null,
            selectedImages: [],
            prompt: entry.prompt || "",
            responseText: entry.responseText || "",
            chatTurns: entry.chatTurns || [],
            messages: [
              { role: "user", content: entry.prompt || "Continue discussing this saved appraisal." },
              { role: "assistant", content: entry.responseText || "" }
            ]
          };
          activeChatSession.chatTurns.forEach((turn) => {
            activeChatSession.messages.push({ role: "user", content: turn.user });
            activeChatSession.messages.push({ role: "assistant", content: turn.assistant });
          });
          responseStatus.textContent = `Loaded saved response without image context: ${error.message || error}`;
        }
        renderChatTranscript(activeChatSession);
        if (!responseStatus.textContent.startsWith("Loaded saved response")) {
          responseStatus.textContent = `${address} • ${formatDate(entry.createdAt)} • ${entry.model}`;
        }
        showResponseScreen();
      });
      group.append(button);
    });

    historyList.append(group);
  }
}

appraiseButton.addEventListener("click", async () => {
  message.textContent = "";
  appraiseButton.disabled = true;
  showAppraiseScreen();
  appraiseStatus.textContent = "Extracting listing...";
  try {
    const [data, settings] = await Promise.all([captureListingFromActiveTab(), getSettings()]);
    currentSettings = settings;
    applyChatFont(settings.chatFont);
    renderMetadata(data);
    renderImages(data.images || []);
    populateModels(FALLBACK_MODELS, settings.model);
    effortLevelSelect.value = settings.effortLevel || DEFAULT_EFFORT_LEVEL;
    renderPrompt(settings, data);
    appraiseStatus.textContent = "Review listing data and photos before sending to Claude.";
    await testApiKey(settings);
  } catch (error) {
    appraiseStatus.textContent = error.message || String(error);
  } finally {
    appraiseButton.disabled = false;
  }
});

captureButton.addEventListener("click", async () => {
  message.textContent = "Extracting...";
  captureButton.disabled = true;
  try {
    const data = await captureListingFromActiveTab();
    updateSummary(data);
    await downloadJson(data);
    message.textContent = "JSON capture downloaded.";
  } catch (error) {
    message.textContent = error.message || String(error);
  } finally {
    captureButton.disabled = false;
  }
});

settingsButton.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

historyButton.addEventListener("click", async () => {
  showHistoryScreen();
  await renderHistory();
});

backButton.addEventListener("click", () => {
  showMainScreen();
});

responseBackButton.addEventListener("click", async () => {
  if (responseBackTarget === "history") {
    showHistoryScreen();
    await renderHistory();
  } else {
    showAppraiseScreen();
  }
});

chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = chatInput.value.trim();
  if (!question) {
    return;
  }
  if (!activeChatSession) {
    responseStatus.textContent = "No active appraisal chat is loaded.";
    return;
  }

  sendChatButton.disabled = true;
  chatInput.disabled = true;
  chatInput.value = "";
  appendChatBubble("user", question);
  const assistantBubble = appendChatBubble("assistant", "");
  responseStatus.textContent = "Streaming follow-up...";

  try {
    const latestSettings = await getSettings();
    activeChatSession.settings.apiKey = latestSettings.apiKey;
    activeChatSession.settings.chatFont = latestSettings.chatFont;
    applyChatFont(latestSettings.chatFont);
    if (!activeChatSession.settings.apiKey) {
      throw new Error("Add an Anthropic API key in Settings first.");
    }

    activeChatSession.messages.push({ role: "user", content: question });
    const requestBody = buildClaudeRequest(activeChatSession.messages, activeChatSession.settings);
    const assistantText = await streamClaudeResponse(requestBody, activeChatSession.settings, assistantBubble);
    activeChatSession.messages.push({ role: "assistant", content: assistantText });
    activeChatSession.chatTurns.push({ user: question, assistant: assistantText, createdAt: new Date().toISOString() });
    await persistActiveChatSession();
    responseStatus.textContent = "Follow-up complete.";
  } catch (error) {
    responseStatus.textContent = "Follow-up failed.";
    assistantBubble.textContent += `${assistantBubble.textContent ? "\n" : ""}${error.message || String(error)}`;
    activeChatSession.messages.pop();
  } finally {
    chatInput.disabled = false;
    sendChatButton.disabled = false;
    chatInput.focus();
  }
});

historyBackButton.addEventListener("click", () => {
  showMainScreen();
});

historyDetailBackButton.addEventListener("click", async () => {
  showHistoryScreen();
  await renderHistory();
});

submitAppraisalButton.addEventListener("click", async () => {
  if (!lastCapture || !currentSettings) {
    appraiseStatus.textContent = "Prepare a listing before submitting.";
    return;
  }
  if (!currentSettings.apiKey) {
    appraiseStatus.textContent = "Add an Anthropic API key in Settings first.";
    return;
  }

  submitAppraisalButton.disabled = true;
  responseBackTarget = "appraise";
  responseOutput.replaceChildren();
  responseStatus.textContent = "Streaming response...";
  showResponseScreen();

  try {
    currentSettings.model = modelSelect.value;
    currentSettings.effortLevel = effortLevelSelect.value;
    currentSettings.systemPrompt = promptPreview.value;
    applyChatFont(currentSettings.chatFont);
    await saveSettings(currentSettings);
    responseStatus.textContent = "Preparing selected images...";
    const initial = await buildInitialUserContent(lastCapture, currentSettings, promptPreview.value);
    const messages = [{ role: "user", content: initial.content }];
    const requestBody = buildClaudeRequest(messages, currentSettings);
    responseStatus.textContent = "Streaming response...";
    const assistantBubble = appendChatBubble("assistant", "");
    const assistantText = await streamClaudeResponse(requestBody, currentSettings, assistantBubble);
    const historyEntry = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      address: preferredAddress(lastCapture),
      url: lastCapture.url,
      site: lastCapture.site,
      model: modelSelect.value,
      effortLevel: effortLevelSelect.value,
      prompt: promptPreview.value,
      imageCount: selectedImages().length,
      listingData: lastCapture,
      selectedImages: initial.sentImages,
      downscaleImages: currentSettings.downscaleImages,
      downscaleWidth: currentSettings.downscaleWidth,
      downscaleHeight: currentSettings.downscaleHeight,
      chatFont: currentSettings.chatFont,
      responseText: assistantText,
      chatTurns: []
    };
    messages.push({ role: "assistant", content: assistantText });
    activeChatSession = {
      id: historyEntry.id,
      address: historyEntry.address,
      settings: { ...currentSettings },
      listingData: lastCapture,
      selectedImages: initial.sentImages,
      prompt: promptPreview.value,
      responseText: assistantText,
      chatTurns: [],
      messages
    };
    await saveAppraisalHistoryEntry(historyEntry);
    responseStatus.textContent = "Response complete.";
  } catch (error) {
    responseStatus.textContent = "Request failed.";
    appendSystemBubble(error.message || String(error));
  } finally {
    submitAppraisalButton.disabled = false;
  }
});

modelSelect.addEventListener("change", async () => {
  if (!currentSettings) {
    return;
  }
  currentSettings.model = modelSelect.value;
  await saveSettings(currentSettings);
});

effortLevelSelect.addEventListener("change", async () => {
  if (!currentSettings) {
    return;
  }
  currentSettings.effortLevel = effortLevelSelect.value;
  await saveSettings(currentSettings);
});

toggleImagesButton.addEventListener("click", () => {
  const shouldSelectFirstBatch = selectedImageIds.size === 0;
  selectedImageIds = shouldSelectFirstBatch ? new Set([...imageItemsById.keys()].slice(0, MAX_SELECTED_IMAGES)) : new Set();
  imageCheckboxesById.forEach((checkbox, imageId) => {
    checkbox.checked = selectedImageIds.has(imageId);
  });
  updateSelectedImageCount();
});

getActiveTab().then((tab) => {
  if (tab && isSupportedUrl(tab.url)) {
    siteStatus.textContent = new URL(tab.url).hostname;
  }
});

getSettings().then((settings) => {
  applyChatFont(settings.chatFont);
});
