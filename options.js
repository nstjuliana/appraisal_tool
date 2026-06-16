const apiKeyInput = document.getElementById("apiKey");
const toggleKeyButton = document.getElementById("toggleKeyButton");
const testKeyButton = document.getElementById("testKeyButton");
const loadModelsButton = document.getElementById("loadModelsButton");
const apiKeyStatus = document.getElementById("apiKeyStatus");
const modelSelect = document.getElementById("modelSelect");
const customModelInput = document.getElementById("customModel");
const effortLevelSelect = document.getElementById("effortLevel");
const chatFontSelect = document.getElementById("chatFont");
const downscaleImagesInput = document.getElementById("downscaleImages");
const downscaleWidthInput = document.getElementById("downscaleWidth");
const downscaleHeightInput = document.getElementById("downscaleHeight");
const systemPromptInput = document.getElementById("systemPrompt");
const saveButton = document.getElementById("saveButton");
const resetPromptButton = document.getElementById("resetPromptButton");
const statusText = document.getElementById("status");

function setStatus(message) {
  statusText.textContent = message;
}

function setApiKeyStatus(message, state = "pending") {
  apiKeyStatus.textContent = message;
  apiKeyStatus.dataset.state = state;
}

function setBusy(isBusy) {
  testKeyButton.disabled = isBusy;
  loadModelsButton.disabled = isBusy;
  saveButton.disabled = isBusy;
}

function modelLabel(model) {
  return model.display_name || model.name || model.id;
}

function populateModels(models, selectedModel, includeFallback = false) {
  const seen = new Set();
  const mergedModels = [];
  modelSelect.replaceChildren();

  [...models, ...(includeFallback ? FALLBACK_MODELS : [])].forEach((model) => {
    const id = model.id;
    if (!id || seen.has(id)) {
      return;
    }
    seen.add(id);
    mergedModels.push(model);
  });

  mergedModels
    .sort((a, b) => modelLabel(a).localeCompare(modelLabel(b), undefined, { sensitivity: "base" }))
    .forEach((model) => {
      const id = model.id;
      const option = document.createElement("option");
      option.value = id;
      option.textContent = `${modelLabel(model)} (${id})`;
      modelSelect.append(option);
    });

  if (selectedModel && !seen.has(selectedModel)) {
    const option = document.createElement("option");
    option.value = selectedModel;
    option.textContent = `Saved custom model (${selectedModel})`;
    modelSelect.append(option);
  }

  modelSelect.value = selectedModel || DEFAULT_MODEL;
}

function selectedModel() {
  return customModelInput.value.trim() || modelSelect.value || DEFAULT_MODEL;
}

function populateChatFonts(selectedFont) {
  chatFontSelect.replaceChildren();
  CHAT_FONT_OPTIONS.forEach((font) => {
    const option = document.createElement("option");
    option.value = font.id;
    option.textContent = font.label;
    chatFontSelect.append(option);
  });
  chatFontSelect.value = effectiveChatFont(selectedFont);
}

function updateDownscaleInputs() {
  const enabled = downscaleImagesInput.checked;
  downscaleWidthInput.disabled = !enabled;
  downscaleHeightInput.disabled = !enabled;
}

async function saveFromForm() {
  await saveSettings({
    apiKey: apiKeyInput.value.trim(),
    model: selectedModel(),
    effortLevel: effortLevelSelect.value,
    chatFont: chatFontSelect.value,
    downscaleImages: downscaleImagesInput.checked,
    downscaleWidth: downscaleWidthInput.valueAsNumber || DEFAULT_DOWNSCALE_WIDTH,
    downscaleHeight: downscaleHeightInput.valueAsNumber || DEFAULT_DOWNSCALE_HEIGHT,
    systemPrompt: systemPromptInput.value.trim() || DEFAULT_SYSTEM_PROMPT
  });
}

async function loadRemoteModels() {
  const apiKey = apiKeyInput.value.trim();
  if (!apiKey) {
    throw new Error("Add an Anthropic API key first.");
  }
  const models = await fetchAnthropicModels(apiKey);
  populateModels(models, selectedModel(), false);
  return models;
}

toggleKeyButton.addEventListener("click", () => {
  const showing = apiKeyInput.type === "text";
  apiKeyInput.type = showing ? "password" : "text";
  toggleKeyButton.textContent = showing ? "Show" : "Hide";
});

testKeyButton.addEventListener("click", async () => {
  setBusy(true);
  setStatus("Testing key...");
  setApiKeyStatus("Testing Anthropic API key...", "pending");
  try {
    const models = await loadRemoteModels();
    await saveFromForm();
    const message = `Key is valid. Loaded ${models.length} model${models.length === 1 ? "" : "s"} and saved settings.`;
    setApiKeyStatus(message, "success");
    setStatus(message);
  } catch (error) {
    const message = error.message || String(error);
    setApiKeyStatus(`Key test failed: ${message}`, "error");
    setStatus(message);
  } finally {
    setBusy(false);
  }
});

loadModelsButton.addEventListener("click", async () => {
  setBusy(true);
  setStatus("Loading models...");
  setApiKeyStatus("Loading Anthropic models...", "pending");
  try {
    const models = await loadRemoteModels();
    const message = `Loaded ${models.length} model${models.length === 1 ? "" : "s"}.`;
    setApiKeyStatus(message, "success");
    setStatus(message);
  } catch (error) {
    const message = error.message || String(error);
    setApiKeyStatus(`Could not load models: ${message}`, "error");
    setStatus(message);
  } finally {
    setBusy(false);
  }
});

saveButton.addEventListener("click", async () => {
  setBusy(true);
  setStatus("Saving...");
  try {
    await saveFromForm();
    setStatus("Settings saved.");
  } catch (error) {
    setStatus(error.message || String(error));
  } finally {
    setBusy(false);
  }
});

resetPromptButton.addEventListener("click", () => {
  systemPromptInput.value = DEFAULT_SYSTEM_PROMPT;
  setStatus("Prompt reset. Save settings to keep this prompt.");
});

downscaleImagesInput.addEventListener("change", updateDownscaleInputs);

getSettings().then((settings) => {
  apiKeyInput.value = settings.apiKey;
  systemPromptInput.value = settings.systemPrompt;
  effortLevelSelect.value = settings.effortLevel || DEFAULT_EFFORT_LEVEL;
  populateChatFonts(settings.chatFont);
  downscaleImagesInput.checked = settings.downscaleImages;
  downscaleWidthInput.value = settings.downscaleWidth || DEFAULT_DOWNSCALE_WIDTH;
  downscaleHeightInput.value = settings.downscaleHeight || DEFAULT_DOWNSCALE_HEIGHT;
  updateDownscaleInputs();
  populateModels(FALLBACK_MODELS, settings.model, false);
});
