(() => {
  if (window.__listingCaptureInstalled) {
    return;
  }
  window.__listingCaptureInstalled = true;

  const FIELD_ALIASES = {
    price: new Set(["price", "unformattedPrice", "listPrice", "amount"]),
    beds: new Set(["beds", "bedrooms", "bedroomsTotal", "numberOfBedrooms"]),
    baths: new Set(["baths", "bathrooms", "bathroomsTotal", "numberOfBathroomsTotal"]),
    sqft: new Set(["sqft", "livingArea", "livingAreaValue", "floorSize"]),
    lot_size: new Set(["lotSize", "lotArea", "lotAreaValue"]),
    property_type: new Set(["homeType", "propertyType", "homeStatus", "residenceType"]),
    year_built: new Set(["yearBuilt"]),
    mls_id: new Set(["mlsId", "mlsNumber", "listingId"]),
    zpid: new Set(["zpid"]),
    days_on_market: new Set(["daysOnMarket", "daysOnZillow", "timeOnSite"])
  };

  function text(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function absoluteUrl(value) {
    if (!value) {
      return null;
    }
    try {
      const decoded = String(value).replace(/\\u002F/g, "/").replace(/&amp;/g, "&");
      const url = new URL(decoded, location.href);
      url.hash = "";
      if (!["http:", "https:"].includes(url.protocol)) {
        return null;
      }
      return url.href;
    } catch {
      return null;
    }
  }

  function meta(name) {
    const escaped = CSS.escape(name);
    const node = document.querySelector(
      `meta[property="${escaped}"], meta[name="${escaped}"], meta[itemprop="${escaped}"]`
    );
    return node ? text(node.getAttribute("content")) : "";
  }

  function parseSrcset(srcset) {
    return String(srcset || "")
      .split(",")
      .map((candidate) => candidate.trim().split(/\s+/)[0])
      .filter(Boolean);
  }

  function likelyListingImage(url) {
    const lowered = url.toLowerCase();
    if (!/\.(jpe?g|png|webp)(\?|$)/.test(lowered)) {
      return false;
    }
    if (/(logo|sprite|icon|favicon|avatar|badge|placeholder|map|staticmap)/.test(lowered)) {
      return false;
    }
    return true;
  }

  function isRdcPixUrl(url) {
    try {
      return new URL(url).hostname === "ap.rdcpix.com";
    } catch {
      return false;
    }
  }

  function isZillowPhotoUrl(url) {
    try {
      return new URL(url).hostname === "photos.zillowstatic.com";
    } catch {
      return false;
    }
  }

  function isZillowListingPhoto(url, extra) {
    if (!isZillowPhotoUrl(url)) {
      return false;
    }
    const parsed = new URL(url);
    const path = parsed.pathname.toLowerCase();
    const alt = text(extra.alt).toLowerCase();
    if (/-(p_c|h_g)\.(?:jpe?g|png|webp)$/i.test(path) || path.includes("zillow_web")) {
      return false;
    }
    if (/\b(agent image|mls logo|logo)\b/i.test(alt)) {
      return false;
    }
    return path.includes("-cc_ft_") || path.includes("-uncropped_scaled_within_") || /^\d+(st|nd|rd|th) image of\b/i.test(alt);
  }

  function normalizeZillowPhotoUrl(url) {
    if (!isZillowPhotoUrl(url)) {
      return url;
    }
    const parsed = new URL(url);
    parsed.pathname = parsed.pathname.replace(
      /\/fp\/([A-Za-z0-9]+)-[^/.]+\.(?:jpe?g|png|webp)$/i,
      "/fp/$1-uncropped_scaled_within_1536_1152.webp"
    );
    parsed.search = "";
    return parsed.href;
  }

  function normalizeRdcPixUrl(url) {
    if (!isRdcPixUrl(url)) {
      return url;
    }
    const parsed = new URL(url);
    parsed.pathname = parsed.pathname.replace(
      /(-m\d+)([a-z]*)(?:-w\d+_h\d+)?(\.(?:jpe?g|png|webp))$/i,
      "$1$2-w1280_h960$3"
    );
    return parsed.href;
  }

  function completeImageMetadata(extra) {
    return (
      Object.prototype.hasOwnProperty.call(extra, "alt") &&
      Number(extra.width) > 0 &&
      Number(extra.height) > 0
    );
  }

  function addImage(images, seen, rawUrl, source, extra = {}) {
    let url = absoluteUrl(rawUrl);
    if (!url || !completeImageMetadata(extra)) {
      return;
    }
    if (location.hostname.includes("zillow") && !isZillowListingPhoto(url, extra)) {
      return;
    }
    if (isZillowPhotoUrl(url)) {
      url = normalizeZillowPhotoUrl(url);
      extra.width = 1536;
      extra.height = 1152;
    }
    if (isRdcPixUrl(url)) {
      url = normalizeRdcPixUrl(url);
      extra.width = 1280;
      extra.height = 960;
    }
    const seenKey = [url, source, extra.alt || "", extra.width || "", extra.height || ""].join("|");
    if (!likelyListingImage(url) || seen.has(seenKey)) {
      return;
    }
    seen.add(seenKey);
    images.push({
      url,
      source,
      ...extra
    });
  }

  function collectImages() {
    const images = [];
    const seen = new Set();

    document.querySelectorAll("img").forEach((img) => {
      addImage(images, seen, img.currentSrc || img.src, "img", {
        alt: text(img.alt),
        width: img.naturalWidth || img.width || null,
        height: img.naturalHeight || img.height || null
      });
      ["data-src", "data-original", "data-lazy-src"].forEach((attr) => {
        addImage(images, seen, img.getAttribute(attr), `img:${attr}`, {
          alt: text(img.alt),
          width: img.naturalWidth || img.width || null,
          height: img.naturalHeight || img.height || null
        });
      });
      parseSrcset(img.getAttribute("srcset")).forEach((url) => addImage(images, seen, url, "img:srcset", {
        alt: text(img.alt),
        width: img.naturalWidth || img.width || null,
        height: img.naturalHeight || img.height || null
      }));
    });

    return images.slice(0, 250);
  }

  function parseJsonValues() {
    const values = [];
    document.querySelectorAll("script").forEach((script) => {
      const raw = (script.textContent || "").trim();
      const type = (script.type || "").toLowerCase();
      if (!raw || raw.length > 8_000_000) {
        return;
      }
      if (type.includes("json") || raw.startsWith("{") || raw.startsWith("[")) {
        try {
          values.push(JSON.parse(raw));
        } catch {
          // Some app-state scripts look JSON-like but are JavaScript assignments.
        }
      }
    });
    return values;
  }

  function walk(value, visitor, depth = 0) {
    if (depth > 30 || value == null) {
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item) => walk(item, visitor, depth + 1));
      return;
    }
    if (typeof value === "object") {
      visitor(value);
      Object.values(value).forEach((child) => walk(child, visitor, depth + 1));
    }
  }

  function firstScalar(value) {
    if (Array.isArray(value)) {
      const found = value.find((item) => item !== null && item !== undefined && item !== "");
      return firstScalar(found);
    }
    if (value && typeof value === "object") {
      for (const key of ["value", "amount", "name", "text"]) {
        if (Object.prototype.hasOwnProperty.call(value, key)) {
          return firstScalar(value[key]);
        }
      }
      return value;
    }
    return value;
  }

  function extractAddress(jsonValues) {
    for (const root of jsonValues) {
      let found;
      walk(root, (node) => {
        if (found || !Object.prototype.hasOwnProperty.call(node, "address")) {
          return;
        }
        const address = node.address;
        if (typeof address === "string") {
          found = text(address);
        } else if (address && typeof address === "object") {
          found = {
            streetAddress: text(address.streetAddress),
            addressLocality: text(address.addressLocality),
            addressRegion: text(address.addressRegion),
            postalCode: text(address.postalCode),
            addressCountry: text(address.addressCountry)
          };
          Object.keys(found).forEach((key) => {
            if (!found[key]) {
              delete found[key];
            }
          });
        }
      });
      if (found) {
        return found;
      }
    }
    return meta("og:title") || document.title;
  }

  function visibleTextDetails() {
    const bodyText = text(document.body?.innerText || "");
    const details = {};
    const priceMatches = [...bodyText.matchAll(/\$[\d,]+(?:\.\d+)?\s*K?/gi)]
      .map((match) => {
        const raw = text(match[0]);
        const start = Math.max(0, match.index - 40);
        const end = Math.min(bodyText.length, match.index + raw.length + 40);
        const context = bodyText.slice(start, end).toLowerCase();
        const numeric = Number(raw.replace(/[$,\sK]/gi, ""));
        const value = /k$/i.test(raw) ? numeric * 1000 : numeric;
        return { raw, value, context };
      })
      .filter((candidate) => candidate.value >= 100000)
      .filter((candidate) => !/\b(price cut|price drop|reduction|reduced|payment|\/mo|per month|down payment)\b/i.test(candidate.context));
    if (priceMatches.length) {
      details.price = priceMatches[0].raw.replace(/\s+/g, "");
    }
    const beds = bodyText.match(/(\d+(?:\.\d+)?)\s*bed\b/i);
    if (beds) {
      details.beds = beds[1];
    }
    const baths = bodyText.match(/(\d+(?:\.\d+)?)\s*bath\b/i);
    if (baths) {
      details.baths = baths[1];
    }
    const sqft = bodyText.match(/([\d,]+)\s*(?:square feet|sqft|sq ft)\b/i);
    if (sqft) {
      details.sqft = sqft[1].replace(/,/g, "");
    }
    const yearBuilt = bodyText.match(/Year built\s+(\d{4})/i);
    if (yearBuilt) {
      details.year_built = yearBuilt[1];
    }
    const mls = bodyText.match(/\bMLS\s*#\s*([A-Za-z0-9-]+)/i);
    if (mls) {
      details.mls_id = mls[1];
    }
    return details;
  }

  function extractDetails(jsonValues) {
    const details = {
      title: meta("og:title") || document.title,
      description: meta("og:description") || meta("description") || meta("twitter:description"),
      canonical_url: meta("og:url") || document.querySelector('link[rel="canonical"]')?.href || location.href,
      address: extractAddress(jsonValues)
    };

    for (const [publicName, aliases] of Object.entries(FIELD_ALIASES)) {
      for (const root of jsonValues) {
        let found;
        walk(root, (node) => {
          if (found) {
            return;
          }
          for (const [key, value] of Object.entries(node)) {
            if (aliases.has(key) && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0)) {
              found = firstScalar(value);
              return;
            }
          }
        });
        if (found !== undefined && found !== null && found !== "") {
          details[publicName] = found;
          break;
        }
      }
    }

    const fallbackDetails = visibleTextDetails();
    for (const [key, value] of Object.entries(fallbackDetails)) {
      if (!details[key] && value !== undefined && value !== null && value !== "") {
        details[key] = value;
      }
    }

    Object.keys(details).forEach((key) => {
      if (details[key] === "" || details[key] === null || details[key] === undefined) {
        delete details[key];
      }
    });
    return details;
  }

  function captureListing() {
    const jsonValues = parseJsonValues();
    const images = collectImages();
    const details = extractDetails(jsonValues);
    const host = location.hostname;

    return {
      schema_version: "listing-capture.v1",
      captured_at: new Date().toISOString(),
      site: host.includes("zillow") ? "zillow" : host.includes("realtor") ? "realtor" : host,
      url: location.href,
      title: document.title,
      details,
      images,
      meta: {
        og_title: meta("og:title"),
        og_description: meta("og:description"),
        og_url: meta("og:url"),
        canonical_url: document.querySelector('link[rel="canonical"]')?.href || ""
      }
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "CAPTURE_LISTING") {
      return false;
    }
    try {
      sendResponse(captureListing());
    } catch (error) {
      sendResponse({ error: error.message || String(error) });
    }
    return true;
  });
})();
