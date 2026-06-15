const captureButton = document.getElementById("captureButton");
const copyImagesButton = document.getElementById("copyImagesButton");
const settingsButton = document.getElementById("settingsButton");
const siteStatus = document.getElementById("siteStatus");
const summary = document.getElementById("summary");
const addressValue = document.getElementById("addressValue");
const priceValue = document.getElementById("priceValue");
const imageCountValue = document.getElementById("imageCountValue");
const message = document.getElementById("message");

let lastCapture = null;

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

function updateSummary(data) {
  const address = preferredAddress(data);
  addressValue.textContent = address || "Not found";
  priceValue.textContent = data.details?.price || "Not found";
  imageCountValue.textContent = String(data.images?.length || 0);
  summary.hidden = false;
  copyImagesButton.disabled = !(data.images && data.images.length);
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

captureButton.addEventListener("click", async () => {
  message.textContent = "Extracting...";
  captureButton.disabled = true;
  try {
    const tab = await getActiveTab();
    if (!tab || !isSupportedUrl(tab.url)) {
      throw new Error("Open a Zillow or Realtor.com listing page first.");
    }
    const data = await sendCaptureMessage(tab);
    if (!data || data.error) {
      throw new Error(data?.error || "The page did not return listing data.");
    }
    lastCapture = data;
    updateSummary(data);
    await downloadJson(data);
    message.textContent = "JSON capture downloaded.";
  } catch (error) {
    message.textContent = error.message || String(error);
  } finally {
    captureButton.disabled = false;
  }
});

copyImagesButton.addEventListener("click", async () => {
  if (!lastCapture?.images?.length) {
    return;
  }
  const urls = lastCapture.images.map((image) => image.url).join("\n");
  await navigator.clipboard.writeText(urls);
  message.textContent = "Image URLs copied.";
});

settingsButton.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

getActiveTab().then((tab) => {
  if (tab && isSupportedUrl(tab.url)) {
    siteStatus.textContent = new URL(tab.url).hostname;
  }
});
