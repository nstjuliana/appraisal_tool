const SETTINGS_KEYS = {
  apiKey: "anthropicApiKey",
  model: "anthropicModel",
  effortLevel: "anthropicEffortLevel",
  downscaleImages: "downscaleImages",
  downscaleWidth: "downscaleWidth",
  downscaleHeight: "downscaleHeight",
  chatFont: "chatFont",
  systemPrompt: "anthropicSystemPrompt"
};

const DEFAULT_MODEL = "claude-opus-4-8";
const DEFAULT_EFFORT_LEVEL = "default";
const DEFAULT_DOWNSCALE_IMAGES = false;
const DEFAULT_DOWNSCALE_WIDTH = 800;
const DEFAULT_DOWNSCALE_HEIGHT = 600;
const DEFAULT_CHAT_FONT = "system";

const CHAT_FONT_OPTIONS = [
  {
    id: "system",
    label: "System UI",
    css: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  },
  {
    id: "inter",
    label: "Inter-style Sans",
    css: '"Inter", "Segoe UI", Roboto, Arial, sans-serif'
  },
  {
    id: "arial",
    label: "Arial",
    css: 'Arial, "Helvetica Neue", sans-serif'
  },
  {
    id: "verdana",
    label: "Verdana",
    css: 'Verdana, Geneva, sans-serif'
  },
  {
    id: "georgia",
    label: "Georgia",
    css: 'Georgia, "Times New Roman", serif'
  },
  {
    id: "monospace",
    label: "Monospace",
    css: '"Cascadia Mono", "Consolas", "Courier New", monospace'
  }
];

const FALLBACK_MODELS = [
  { id: "claude-opus-4-8", display_name: "Claude Opus 4.8" },
  { id: "claude-sonnet-4-6", display_name: "Claude Sonnet 4.6" },
  { id: "claude-haiku-4-5", display_name: "Claude Haiku 4.5" },
  { id: "claude-opus-4-7", display_name: "Claude Opus 4.7" },
  { id: "claude-sonnet-4-5", display_name: "Claude Sonnet 4.5" },
  { id: "claude-3-5-haiku-latest", display_name: "Claude 3.5 Haiku" },
  { id: "claude-fable-5", display_name: "Claude Fable 5" }
];

const DEFAULT_SYSTEM_PROMPT = `You are a careful residential renovation and appraisal assistant.

Use the captured listing data, photos, and any user-provided context to answer: "What would the renovation cost be to bring this house up to standards for a house in {listing_location}?"

Focus on condition, finishes, layout, mechanical systems, exterior, deferred maintenance, and market-appropriate upgrades for the listing location. Break the renovation estimate into practical categories with low/base/high cost ranges, note assumptions and missing information, and call out issues that require inspection by licensed professionals. Do not present the output as a licensed appraisal or contractor bid.`;

const OLD_DEFAULT_SYSTEM_PROMPT = `You are a careful residential real-estate appraisal assistant.

Use the captured listing data, photos, and any user-provided context to estimate fair market value. Be explicit about assumptions, comparable-property gaps, confidence, and factors that could materially change the estimate. Do not present the output as a licensed appraisal.`;

function effectiveSystemPrompt(savedPrompt) {
  if (!savedPrompt || savedPrompt === OLD_DEFAULT_SYSTEM_PROMPT) {
    return DEFAULT_SYSTEM_PROMPT;
  }
  return savedPrompt;
}

function effectiveChatFont(savedFont) {
  return CHAT_FONT_OPTIONS.some((font) => font.id === savedFont) ? savedFont : DEFAULT_CHAT_FONT;
}

function storageGet(keys) {
  return chrome.storage.sync.get(keys);
}

function storageSet(values) {
  return chrome.storage.sync.set(values);
}

function localStorageGet(keys) {
  return chrome.storage.local.get(keys);
}

function localStorageSet(values) {
  return chrome.storage.local.set(values);
}

async function getSettings() {
  const values = await storageGet(Object.values(SETTINGS_KEYS));
  return {
    apiKey: values[SETTINGS_KEYS.apiKey] || "",
    model: values[SETTINGS_KEYS.model] || DEFAULT_MODEL,
    effortLevel: values[SETTINGS_KEYS.effortLevel] || DEFAULT_EFFORT_LEVEL,
    downscaleImages: values[SETTINGS_KEYS.downscaleImages] ?? DEFAULT_DOWNSCALE_IMAGES,
    downscaleWidth: values[SETTINGS_KEYS.downscaleWidth] || DEFAULT_DOWNSCALE_WIDTH,
    downscaleHeight: values[SETTINGS_KEYS.downscaleHeight] || DEFAULT_DOWNSCALE_HEIGHT,
    chatFont: effectiveChatFont(values[SETTINGS_KEYS.chatFont]),
    systemPrompt: effectiveSystemPrompt(values[SETTINGS_KEYS.systemPrompt])
  };
}

async function saveSettings(settings) {
  await storageSet({
    [SETTINGS_KEYS.apiKey]: settings.apiKey || "",
    [SETTINGS_KEYS.model]: settings.model || DEFAULT_MODEL,
    [SETTINGS_KEYS.effortLevel]: settings.effortLevel || DEFAULT_EFFORT_LEVEL,
    [SETTINGS_KEYS.downscaleImages]: Boolean(settings.downscaleImages),
    [SETTINGS_KEYS.downscaleWidth]: Number(settings.downscaleWidth) || DEFAULT_DOWNSCALE_WIDTH,
    [SETTINGS_KEYS.downscaleHeight]: Number(settings.downscaleHeight) || DEFAULT_DOWNSCALE_HEIGHT,
    [SETTINGS_KEYS.chatFont]: effectiveChatFont(settings.chatFont),
    [SETTINGS_KEYS.systemPrompt]: effectiveSystemPrompt(settings.systemPrompt)
  });
}

async function getAppraisalHistory() {
  const values = await localStorageGet(["appraisalHistory"]);
  return Array.isArray(values.appraisalHistory) ? values.appraisalHistory : [];
}

async function saveAppraisalHistoryEntry(entry) {
  const history = await getAppraisalHistory();
  const nextHistory = [entry, ...history].slice(0, 100);
  await localStorageSet({ appraisalHistory: nextHistory });
  return nextHistory;
}

async function updateAppraisalHistoryEntry(entryId, updates) {
  const history = await getAppraisalHistory();
  const nextHistory = history.map((entry) => (
    entry.id === entryId
      ? { ...entry, ...updates, updatedAt: new Date().toISOString() }
      : entry
  ));
  await localStorageSet({ appraisalHistory: nextHistory });
  return nextHistory;
}

function anthropicThinkingConfig(effortLevel) {
  if (!effortLevel || effortLevel === "default") {
    return {};
  }
  return {
    thinking: { type: "adaptive" },
    output_config: { effort: effortLevel }
  };
}

async function fetchAnthropicModels(apiKey) {
  const response = await fetch("https://api.anthropic.com/v1/models", {
    method: "GET",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body?.error?.message || `Anthropic API returned HTTP ${response.status}`;
    throw new Error(message);
  }
  return Array.isArray(body.data) ? body.data : [];
}
