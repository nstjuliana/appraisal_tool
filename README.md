# Listing Scraper CLI

Small Python CLI for ingesting a text file of real-estate listing URLs and
extracting public listing metadata plus image URLs/files.

## Usage

```powershell
python scrape_listings.py links.txt
```

Useful options:

```powershell
python scrape_listings.py links.txt --no-download-images
python scrape_listings.py links.txt --output scraped_listings --max-images 25 --delay 3
python scrape_listings.py links.txt --fetcher selenium --browser chrome --no-download-images
```

The Selenium fetcher renders pages in Chrome or Edge before parsing:

```powershell
python scrape_listings.py links.txt --fetcher selenium --browser chrome --headed
```

Headless mode is the default. Use `--headed` if you want to watch the browser
and manually inspect a challenge page. The scraper still records CAPTCHA,
bot-management, and rate-limit responses as `blocked`.

To reuse browser session state without exporting raw cookies, launch Selenium
with a persistent profile directory:

```powershell
python scrape_listings.py links.txt --fetcher selenium --browser chrome --headed --user-data-dir .\selenium-chrome-profile
```

You can also point at an existing Chrome profile, but Chrome must be closed and
that gives Selenium access to the signed-in browser session:

```powershell
python scrape_listings.py links.txt --fetcher selenium --browser chrome --headed --user-data-dir "$env:LOCALAPPDATA\Google\Chrome\User Data" --profile-directory Default
```

The input file should contain one URL per line. Blank lines and lines starting
with `#` are ignored.

## Chrome extension

This repo also includes an unpacked Chrome extension at
`listing-capture-extension/`. It captures listing data and image URLs from a
Zillow or Realtor.com page already open in your normal Chrome browser, then
downloads a JSON file. The extension also has a settings page for Anthropic
Claude API configuration, including API key testing, model selection, and a
custom system prompt. It also stores a thinking effort preference for supported
Claude models.

Install it from `chrome://extensions` with **Developer mode** enabled, using
**Load unpacked** and selecting:

```text
C:\Users\Noah\Documents\Zillow\listing-capture-extension
```

## Output

The default output directory is `scraped_listings`.

- `index.json`: batch-level result summary.
- `<listing-slug>/metadata.json`: extracted details and scrape status for each URL.
- `<listing-slug>/images/`: downloaded listing images, when accessible.

Each listing result has a `status`:

- `ok`: page was fetched and parsed.
- `blocked`: site returned an authentication, rate-limit, CAPTCHA, or bot-detection response.
- `error`: network or parsing failure before a normal page response.

## Notes

Zillow and Realtor.com commonly block direct scripted access with HTTP `403`,
`429`, login, JavaScript, or CAPTCHA pages. This tool records those outcomes
rather than attempting to bypass access controls. For reliable production use,
prefer an approved listing-data provider, partner feed, or site-sanctioned API.
