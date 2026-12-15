# Retail Insights

A private, local-first retail analytics dashboard. The interface is built with React Native Web (Expo), the local Python API validates and analyzes CSV files, Seaborn renders the charts, and a retrieval-augmented assistant answers questions using the active dataset.

## What it does

- Opens an interactive dashboard in your browser, with no Power BI or Tableau dependency.
- Shows sales, profit, margin, average order value, units, and six Seaborn charts.
- Filters the dashboard and chatbot by region, category, and customer segment.
- Accepts CSV uploads up to 25 MB and checks the required retail columns.
- Keeps uploaded records in API process memory only. They are not saved to disk and are cleared when the API stops.
- Uses local TF-IDF retrieval over the data dictionary, metric definitions, and aggregate summaries. Exact numeric answers are calculated from the data with Pandas.
- Optionally uses a local Ollama model to phrase grounded answers. No hosted AI service is called.

The included source dataset is synthetic. Review [the data dictionary](data/DATA_DICTIONARY.md) for column definitions.

## First-time setup (Windows)

Install Python 3.10+ and Node.js, then run these commands from the project folder:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt

Set-Location web
npm ci
npm run export:web
Set-Location ..
```

After setup, double-click `start_dashboard.bat`. It starts the API on `127.0.0.1:8000` and opens the dashboard in your browser. Leave its window running while using the dashboard; press **Ctrl+C** there to stop it. The API binds to loopback only—do not expose it on your network. You can also launch it with `python src\launch_dashboard.py`.

If PowerShell blocks activation, run the environment's Python directly:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

For an existing checkout, install the pinned JavaScript dependency tree with `npm ci` (from `web`) and rebuild it with `npm run export:web`. The committed `package-lock.json` is the source of truth for frontend dependencies.

## Development

For frontend development, start the API and Expo web server in separate PowerShell windows:

```powershell
# Window 1, from the project folder
.\.venv\Scripts\python.exe -m uvicorn src.dashboard_api:app --host 127.0.0.1 --port 8000
```

```powershell
# Window 2
Set-Location web
npm run web
```

Expo's web development server is allowed by the local API CORS configuration. To export a browser build for the launcher, run `npm run export:web` from `web`.

Run backend tests from the project folder:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

Frontend checks:

```powershell
Set-Location web
npm ci
npm run lint
npm run typecheck
npm run export:web
npm audit
```

## Optional local language model

The assistant works without a language model: it retrieves relevant local context and returns verified, calculated answers. To enable local Ollama phrasing, install Ollama, download a model, and set its name before launching:

```powershell
ollama pull qwen2.5:3b
$env:OLLAMA_MODEL = "qwen2.5:3b"
python src\launch_dashboard.py
```

The integration calls Ollama only at `127.0.0.1:11434`; it does not send CSV data to a hosted model. If the configured local model is unavailable, the chatbot reports that instead of silently switching modes.

## Data flow and privacy

1. The dashboard starts with the bundled synthetic CSV.
2. A selected CSV is posted to the loopback API, read in memory, validated against the required columns, and cleaned.
3. The API replaces its active in-memory dataset only after validation succeeds.
4. Dashboard filters request updated metrics and Seaborn-generated chart images.
5. Chat retrieves definitions and aggregate facts, then uses a restricted Pandas analysis function for numerical questions. The assistant does not execute model-written SQL or index customer-level rows.

The upload limit is 25 MB. Uploads are not persisted; stop/restart the API to clear them. The current version is intended for one user on the local computer, not shared/network hosting. Back up any source CSV yourself in a secure location if you need persistence.

## Project structure

```text
data/                   Synthetic source data and data dictionary
.github/workflows/      GitHub Actions checks for Python and React
src/
  analyze_retail_sales.py  CSV cleaning and existing batch-analysis helpers
  dashboard_api.py         Loopback API, validation, dashboard data, Seaborn charts
  rag_assistant.py         Local TF-IDF retrieval and grounded answers
  launch_dashboard.py      Starts the local API and opens the browser
web/                    Expo + React Native Web dashboard
tests/                  Data, API, upload, chart, and RAG tests
output/charts/           Existing batch-generated charts
```

The cleaned CSV, generated summaries, chart images, local virtual environment, Expo build, and dependency installation are excluded by `.gitignore`. The synthetic source CSV is included so a fresh clone can run immediately.

The charts are rendered as images by Seaborn, so dashboard filters refresh them; they do not have in-chart hover tooltips. The React Native Web setup keeps the frontend components and API layer reusable for a future mobile client. A phone would still need a separately secured API connection; the current server intentionally accepts loopback connections only.

## Publish to GitHub

Create an empty repository on GitHub, then run these commands from the project folder (replace the URL with your repository URL):

```powershell
git add .
git diff --cached --stat
git commit -m "Prepare Retail Insights dashboard"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
git push -u origin main
```

Review the staged file list before committing. `.gitignore` excludes generated analysis outputs, local environments, Expo build files, local config, and secrets; the included raw CSV is synthetic demo data. See [SECURITY.md](SECURITY.md) before considering any network deployment.
