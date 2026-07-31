# PassionFruit Pectin Extractor - Front-End Development Specification

**Target Audience:** AI Coding Assistant / Front-End Engineer
**Objective:** Build a clean, responsive, single-page local desktop web application interface for the "PassionFruit Pectin Extractor".

## 1. Core Technology Stack & Aesthetic Guidelines
- **Framework:** Use a modern Single Page Application (SPA) approach. Vanilla JS/HTML/CSS or a lightweight framework like React/Vue/Vite is acceptable based on your setup.
- **Styling:** Use **Tailwind CSS**. 
- **Aesthetics:** The UI must be clean, modern, and feel like a premium desktop application.
  - Implement smooth hover transitions and micro-animations.
  - Use clear, well-styled modal dialogs with backdrops.
  - Ensure clear typography and adequate spacing (padding/margins).

## 2. Global Navigation & State Management Rules
- **Header:** A global header must display **"PassionFruit Pectin Extractor"** at the top center of all main views.
- **Global Back Button:** Every sub-screen (any screen other than the Main Screen) must feature a **"← Back"** button in the top-left corner. This button must reliably return the user to the previous logical screen, all the way back to the Main Screen.
- **State Management:** Implement mock local state for all forms, inputs, and sensor streams. The UI must be fully testable as a stand-alone interface before any real Python backend integration occurs.

---

## 3. Screen Specifications

### Screen 1: Main Screen
- **Layout:** Centered content.
- **Primary Action:** A prominent, large primary button labeled **"New Run"** in the center of the screen.
- **Secondary Action:** A secondary, medium-sized button labeled **"Past Runs"** positioned in the Top Right of the screen.

### Screen 2: New Run Selection Screen
- **Layout:** Displays two large card buttons side-by-side, centered on the screen.
- **Cards:**
  1. **"Experiment"**
  2. **"Optimized Extraction"**
- **Interactive Hover Effects (Crucial):**
  - When hovering over a card, it should expand slightly while the sibling card shrinks slightly.
  - On hover, reveal a subtle description text inside or below the card:
    - *Experiment Hover Text:* "Manually customize temperature, pH, time, solid:liquid ratio, and ripeness."
    - *Optimized Extraction Hover Text:* "Select ripeness and let the DSD algorithm automatically set ideal extraction conditions."

### Screen 3: Run Configuration Screen
*Note: This screen handles the parameter setup based on the selection from Screen 2.*

#### Step 3A: Peel Mass Input
- Hide the mode selection buttons.
- Immediately ask the user how much peel mass they are going to use.
- **Input & Validation:** Provide a numeric input field. The value **cannot be above 50 g**.
- This value will be stored and must be displayed in the first column of the Estimated Values table in later screens.

#### Step 3B: Run Naming
- Display a centered text input field with the title: **"Name Your Run"**.

#### Step 3C: Parameter Setup
- **If "Experiment" Mode was chosen:**
  - Render editable input fields for: **Extraction Time, pH, Temperature, Solid:Liquid Ratio, and Fruit Ripeness**.
  - *Defaults:* Set Fruit Ripeness to its midpoint value. Populate other fields with mock model-suggested values.
- **If "Optimized Extraction" Mode was chosen:**
  - Display a single editable selector/slider for **Fruit Ripeness**.
  - Display **read-only** fields for Time, pH, Temp, and Ratio. These should visually update based on the chosen ripeness (using mock logic).

#### Step 3D: Confirmation Modal
- Provide a **"Set & Continue"** button at the bottom of the configuration view.
- Clicking it dynamically calculates the required water load:
  - **Calculation:** `Water Amount = Peel Mass * Solid:Liquid Ratio`
- It then triggers a Modal Popup instructing the user based on the calculation:
  - *"Please load the reactor with [Water Amount] of water. Is the reactor loaded?"*
- **Modal Controls:** 
  - `[Cancel Run]` (Closes the modal)
  - `[Ready / Start Run]` (Transitions to the Active Run Monitoring Screen)

### Screen 4: Active Run Monitoring Screen
- **Header Additions:**
  - **Top Left:** Active Timer displaying elapsed time in `HH:MM:SS` format.
  - **Top Right:** `[Stop Run]` button styled as a danger/destructive action.
- **Row 1:** A Summary Card displaying the **Estimated Values** (target parameters) for the current run. 
  - *Crucial:* **Peel Mass** must be the very first column in this table.
- **Below Row 1:** A centered medium title reading **"Sensor Readings"**.
- **Data Display:** A real-time data table displaying the **latest 5 sensor readings**. This table must continuously update/stream using mock interval data.

#### Intercept Modals & Events
1. **pH Meter Removal Alert:**
   - Implement a mock trigger (e.g., a state variable `ph_meter_remove_now` that toggles true after a few seconds).
   - Shows a modal: *"Please remove the pH meter from the reactor."*
   - **Modal Controls:** `[Cancel Run]` or `[pH Meter Removed]`.
   - Clicking `[pH Meter Removed]` dismisses the modal and resumes the active dashboard view.
2. **Stop Run Sequence:**
   - Clicking the `[Stop Run]` button transitions to a full-screen notification state displaying: *"Stopping Run... Please wait."*
   - Display a **2-minute countdown timer**.
   - Upon timer completion, automatically redirect the user to the Main Screen. (For testing purposes, you may want to add a hidden way to skip this timer).

### Screen 5: Past Runs Screen
- **Run History Table:**
  - Columns: **Date**, **Run ID**, **Run Name**.
  - **Filtering/Search:** Each column header must contain an inline Search/Filter control.
    - *Date Search:* Implement a popup/dropdown allowing Day, Month, Year inputs (allow partial inputs like Year-only).
  - **Search Feedback:** If a search yields no results, display a temporary toast/banner stating "No runs found", *without* clearing the user's active search query from the inputs.

#### Run Details Modal/View
*Triggered by clicking on any Run ID or Run Name in the table.*
1. **Estimated Parameters Card:** Shows the target conditions that were set for that specific run, with Peel Mass in the first column.
2. **Run Results Table:** Shows the actual outcome data.
   - **Columns:**
     1. **Peel Mass** *(Read-only; initial value given to the system)*
     2. **Pectin Mass** *(Editable; entered by user)*
     3. **Quality** *(Editable; entered by user)*
     4. **Yield** *(Read-only; auto-calculated as: Pectin Mass / Peel Mass)*
   - Include an **"Edit"** label in the top-right of this section.
   - **Interaction:** Double-clicking the "Edit" label toggles the Pectin Mass and Quality cells into an editable state and reveals `[Save]` and `[Cancel]` buttons in the bottom-right. Saving automatically recalculates the Yield.
3. **Sensor Log Button:** A button labeled **"View Sensor Readings"** located beneath the results table. Clicking this should open (or mock open) the full historic time-series sensor log for that run.

---

## 4. Implementation Steps for the AI
1. **Scaffold the App:** Set up the basic HTML structure, import Tailwind CSS, and establish the global layout (Header, content area).
2. **State & Routing Mockup:** Create a simple state machine (e.g., using a JS object or React State) to manage which screen is currently visible (`main`, `new_run_select`, `run_config`, `active_run`, `past_runs`).
3. **Build Screens Iteratively:** Build out each screen according to the specs above, ensuring the global "Back" button functions correctly. Pay special attention to the new Peel Mass validation and water amount calculation.
4. **Implement Mock Data:** Write mock functions to simulate the streaming sensor data and the DSD algorithm outputs for the Optimized mode.
5. **Refine UI/UX:** Apply Tailwind classes to ensure everything aligns with the premium, clean aesthetic requested. Test hover effects and modal z-indexes.
