# GitHub LOC Analyst 

Ever looked at a massive repository and wondered, *"Is this actually active, or just a legacy codebase?"* or *"How much work was really done in the last sprint?"*

This Chrome extension transforms your GitHub experience by injecting a powerful analytics dashboard directly into the repository interface. It calculates **Total Lines of Code (LOC)**, tracks **lines written over specific periods**, and visualizes activity with a **custom curve graph**—all without leaving the page.

## Key Features

- ** Real-time Sidebar Widget:** Adds a sleek "Code Statistics" section to the repository sidebar, displaying total LOC estimates, period-specific growth, and a visual activity graph.
- ** Smart "Time Travel" Analysis:** Accurately calculates lines written between *any* two dates. It even detects if your start date predates the repository and automatically counts the initial commit (so you never get "0 lines" errors).
- ** Native Visualization:** Features a custom-built SVG graphing engine that renders a smooth, curved area chart of your coding frequency directly in the browser—no heavy external libraries required.
- ** Flexible Configuration:**
    - **Custom Exclusions:** Filter out `node_modules`, `dist`, images, or lock files to get the *true* source code count.
    - **Date Ranges:** Analyze specific sprints, quarters, or years.
- ** Privacy-First:** Works with Private Repositories using your Personal Access Token (stored securely in your local browser storage, never sent elsewhere).

## Installation

Since this extension is not yet on the Chrome Web Store, you can install it manually:

1.  **Download:** Clone this repository or download the ZIP file and extract it.
2.  **Open Chrome Extensions:** Open Google Chrome and navigate to `chrome://extensions`.
3.  **Enable Developer Mode:** Turn on the "Developer mode" switch in the top-right corner.
4.  **Load Unpacked:** Click the "Load unpacked" button and select the folder containing the extension files.
5.  **Done!** Go to any GitHub repository to see the new **"LOC Analyst"** tab and sidebar widget.

## How to Use

1.  **Open a Repository:** Navigate to any GitHub repository (public or private).
2.  **Check the Sidebar:** You will immediately see the "Code Statistics" box on the right side. It might show "..." until you run your first analysis.
3.  **Go to the "LOC Analyst" Tab:** Click the new tab in the navigation bar (next to *Settings* or *Insights*).
4.  **Setup (One-Time):**
    - **Add Token:** Paste a GitHub Personal Access Token (Classic) with `repo` scope. This is crucial for analyzing private repos and avoiding API rate limits.
    - **Set Dates:** Choose your Start Date and End Date.
    - **Configure Excludes:** Add file types you want to ignore (e.g., `.json, .lock`).
5.  **Analyze:** Click the **"Analyze Repository"** button. The extension will fetch the data, update the sidebar numbers, and draw the activity graph instantly.

## Technology Used

-   **Manifest V3:** Built on the latest Chrome Extension framework for security and performance.
-   **GitHub REST API:** Utilizes advanced endpoints including:
    -   `git/trees` for recursive file scanning.
    -   `commits` & `compare` for differential history analysis.
    -   `stats/code_frequency` for weekly historical data.
-   **Vanilla JavaScript (ES6+):** No frameworks or bloat. The logic handles complex tasks like:
    -   **SPA Navigation:** Uses `MutationObserver` to persist the UI even when GitHub performs "Turbo" page navigations.
    -   **SVG Engine:** A custom-written engine to draw Bezier-style curve graphs using raw SVG paths.
    -   **Local Storage:** Persists your settings and tokens per-repository for a seamless experience.

## Project Status

-   **Current Version:** 1.0 (V10 Core Logic)
-   **Status:** Fully functional.
-   **Last Update:** Wednesday, February 11, 2026.
