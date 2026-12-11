# SLA Playground

A zero-dependency, local-first rubric CSV editor. Open `index.html` directly or serve the folder using any static web server (for example, `python3 -m http.server 8000`).

## Usage

- Import or drag in an SLA rubric CSV.
- Each nonblank `id` begins a criterion; following rows with blank IDs are its rating options.
- Search and edit criteria, add/remove rating options, or create/delete criteria.
- Export the CSV with the original header order, IDs and continuation-row convention. Unedited exports retain the original file text; edited exports quote all cells and retain original line-ending style and BOM.
- All data is processed in the browser, with no external requests or backend. Export before closing the page; changes are not automatically saved.

## GitHub Pages

Push this folder to a GitHub repository. In the repository settings, under **Pages**, choose **Deploy from a branch**, then select your default branch and the root folder. The site needs no build step or dependencies. Make sure you are comfortable with the repository's visibility; do not commit real rubric CSV data.

## Tests

Run `node --test` for the CSV/model tests. To test a particular rubric file, run `node --test` with the `SLA_TEST_CSV` environment variable pointing to that file.
