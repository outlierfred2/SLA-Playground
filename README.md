# SLA Playground

A zero-dependency, local-first rubric CSV editor and JSON comparison tool. Open `index.html` directly or serve the folder using any static web server (for example, `python3 -m http.server 8000`).

## Usage

- Import or drag in an SLA rubric CSV.
- Each nonblank `id` begins a criterion; following rows with blank IDs are its rating options.
- Search and edit criteria, add/remove rating options, or create/delete criteria.
- Export the CSV with the original header order, IDs and continuation-row convention. Unedited exports retain the original file text; edited exports quote all cells and retain original line-ending style and BOM.
- All data is processed in the browser, with no external requests or backend. Export before closing the page; changes are not automatically saved.

## Compare JSON rubrics

- Select **Compare JSON**, then upload or paste the before and after JSON (click **Use pasted JSON** for each pasted side). You can mix uploads and pasted input. Both must have the same structure: a criteria array, an object containing `criteria`, or an object containing `rubric.criteria`.
- Criteria are matched by unique string IDs, so moving a criterion does not turn it into a deletion and addition. Changes are highlighted side by side; unchanged fields are hidden by default.
- Choose **Keep before** or **Keep after** for each changed field, including the complete rating-options array. Added or removed criteria are selected as a whole. Metadata and relative criterion order changes can also be resolved.
- Use the per-criterion or global buttons to resolve multiple changes at once. The unresolved-only filter helps locate remaining decisions.
- Export the merged JSON once every change is resolved. The original JSON structure and unmodified values are preserved; mixed selections follow the chosen shared criterion order, with retained additions/removals inserted near their original neighbors.
- Switch back to the CSV editor without losing comparison selections during the session. All files stay local.

## GitHub Pages

Push this folder to a GitHub repository. In the repository settings, under **Pages**, choose **Deploy from a branch**, then select your default branch and the root folder. The site needs no build step or dependencies. Make sure you are comfortable with the repository's visibility; do not commit real rubric CSV data.

## Tests

Run `node --test` for the CSV and JSON comparison model tests. To test a particular rubric file, run `node --test` with the `SLA_TEST_CSV` environment variable pointing to that file.
