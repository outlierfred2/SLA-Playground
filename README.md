# SLA Playground

A zero-dependency, local-first rubric CSV editor, JSON comparison tool, and two-way rubric converter. Open `index.html` directly or serve the folder using any static web server (for example, `python3 -m http.server 8000`).

## Usage

- Import or drag in an SLA rubric CSV.
- Each nonblank `id` begins a criterion; following rows with blank IDs are its rating options.
- Search and edit criteria, add/remove rating options, or create/delete criteria.
- Export the CSV with the original header order, IDs and continuation-row convention. Unedited exports retain the original file text; edited exports quote all cells and retain original line-ending style and BOM.
- All data is processed in the browser, with no external requests or backend. Export before closing the page; changes are not automatically saved.

## Compare JSON rubrics

- Select **Compare JSON**, then paste, drop, or upload the before and after JSON. The comparison updates automatically, with inline validation and unchanged merge decisions preserved when an input is updated. Both must have the same structure: a criteria array, an object containing `criteria`, or an object containing `rubric.criteria`.
- Criteria are matched by unique string IDs, so moving a criterion does not turn it into a deletion and addition. Changes are highlighted side by side; unchanged fields are hidden by default.
- Choose **Keep before** or **Keep after** for each changed field, including the complete rating-options array. Added or removed criteria are selected as a whole. Metadata and relative criterion order changes can also be resolved.
- To keep most of the updated rubric, click **Keep all after**, then click **Edit after** on any field you want to adjust. Edit plain text directly or change individual rating option fields; complex values use JSON. Apply the edit to see a separate custom result while both original inputs stay intact. Added and removed criteria can also be edited (their IDs stay fixed).
- Turn off **Hide unchanged** to edit a field that did not change between versions. Custom edits stay visible and count as resolved. Click **Edit custom result** to revise one, or **Keep before** / **Keep after** to replace it.
- Bulk approval buttons preserve custom edits. The unresolved-only filter helps locate remaining decisions; turn it off to revisit approved changes. Reset choices clears approvals and custom edits.
- Export the merged JSON or CSV at any time once both inputs are valid. Unresolved changes keep Before (including removed criteria and the original shared criterion order); unapproved additions are omitted. Exporting does not mark unresolved changes as approved. JSON retains the original structure and unmodified values; mixed selections follow the chosen shared criterion order, with retained additions/removals inserted near their original neighbors. CSV uses the SLA editor's standard headers and continuation rows, with semicolon-separated step IDs and error categories. Use JSON to retain fields without a corresponding CSV column.
- Switch back to the CSV editor without losing comparison selections during the session. All files stay local.

## Convert JSON and CSV

- Select **JSON ↔ CSV Converter**, then choose a direction. Paste, upload, or drop a file; the output updates automatically and uploaded file extensions select the direction.
- JSON input accepts a criteria array, `{criteria: [...]}`, or `{rubric: {criteria: [...]}}`. CSV output uses the editor's standard 13 columns, with one row per rating option and blank criterion fields on continuation rows.
- CSV input produces `{criteria: [...]}` JSON with nested rating options, numeric scores, boolean flags, and arrays for semicolon-separated step IDs and error categories.
- Copy or download the output. Each direction retains its draft while you switch modes. Unsupported metadata is flagged with a warning. Rating error categories are reconstructed only when the leading rating label uniquely matches a criterion error category; ambiguous or unrepresentable assignments are flagged. The standard CSV cannot preserve every JSON field; keep the original JSON for a complete record.

## GitHub Pages

Push this folder to a GitHub repository. In the repository settings, under **Pages**, choose **Deploy from a branch**, then select your default branch and the root folder. The site needs no build step or dependencies. Make sure you are comfortable with the repository's visibility; do not commit real rubric CSV data.

## Tests

Run `node --test` for the CSV, JSON comparison, and conversion tests. To test a particular rubric file, run `node --test` with the `SLA_TEST_CSV` environment variable pointing to that file.
