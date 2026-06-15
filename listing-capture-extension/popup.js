const mainScreen = document.getElementById("mainScreen");
const appraiseScreen = document.getElementById("appraiseScreen");
const appraiseButton = document.getElementById("appraiseButton");
const captureButton = document.getElementById("captureButton");
const settingsButton = document.getElementById("settingsButton");
const backButton = document.getElementById("backButton");
const siteStatus = document.getElementById("siteStatus");
const summary = document.getElementById("summary");
const addressValue = document.getElementById("addressValue");
const priceValue = document.getElementById("priceValue");
const imageCountValue = document.getElementById("imageCountValue");
const appraiseStatus = document.getElementById("appraiseStatus");
const metadataList = document.getElementById("metadataList");
const imageGrid = document.getElementById("imageGrid");
const selectedImageCount = document.getElementById("selectedImageCount");
const apiKeyStatus = document.getElementById("apiKeyStatus");
const modelSelect = document.getElementById("modelSelect");
const effortLevelSelect = document.getElementById("effortLevel");
const promptPreview = document.getElementById("promptPreview");
const message = document.getElementById("message");

let lastCapture = null;
let selectedImageIds = new Set();
let currentSettings = null;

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
  selectedImageCount.textContent = `${selectedImageIds.size} selected`;
}

function renderImages(images) {
  imageGrid.replaceChildren();
  selectedImageIds = new Set();
  (images || []).slice(0, 48).forEach((image, index) => {
    const imageId = `${index}:${image.url}`;
    selectedImageIds.add(imageId);
    const label = document.createElement("label");
    label.className = "imageChoice";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selectedImageIds.has(imageId);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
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
}

function showMainScreen() {
  appraiseScreen.hidden = true;
  mainScreen.hidden = false;
}

appraiseButton.addEventListener("click", async () => {
  message.textContent = "";
  appraiseButton.disabled = true;
  showAppraiseScreen();
  appraiseStatus.textContent = "Extracting listing...";
  try {
    const [data, settings] = await Promise.all([captureListingFromActiveTab(), getSettings()]);
    currentSettings = settings;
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

backButton.addEventListener("click", () => {
  showMainScreen();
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

getActiveTab().then((tab) => {
  if (tab && isSupportedUrl(tab.url)) {
    siteStatus.textContent = new URL(tab.url).hostname;
  }
});
