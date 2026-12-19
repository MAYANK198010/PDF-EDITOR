# PDF EDITOR

A privacy-minded PDF utility workspace built with Next.js, TypeScript, Tailwind CSS and PDF-lib.

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Browser-side tools

- **Increase PDF / image size** — enter a target size in decimal KB or MB and create a larger PDF, PNG, JPEG or WebP without re-encoding any image pixels or rewriting existing PDF page content. PDF uses whitespace before its final EOF marker, PNG uses CRC-protected private ancillary chunks, JPEG uses comment segments, and WebP uses RIFF JUNK chunks. The original bytes remain present (except the WebP RIFF size field). Targets must exceed the input size; maximum increase is 128 MiB. Small exact size increments may not be representable by an image format. A changed file hash or invalidated digital signature is expected. This feature changes file storage length, not visual fidelity or resolution.

- **Merge PDF** — combines multiple PDFs in a user-controlled order. Use the up/down controls to reorder files before merging.
- **Split PDF** — split by pages per file or custom page groups.
- **Extract pages** — creates a new PDF from page selections such as `1, 3-5, 8`.
- **Reorder pages** — rebuilds the PDF in a custom sequence; list every page once, such as `3, 1, 2`.
- **Duplicate pages** — appends copies of selected pages to the end of the document.
- **PDF to images** — renders each PDF page locally as a PNG or JPEG image at 1.5× scale.
- **Add blank pages** — inserts 1–20 blank pages at the start or end, using the first page dimensions.
- **Delete pages** — removes selected pages while requiring at least one page to remain.
- **Rotate PDF** — rotate the whole document or selected pages by 90°, 180° or 270°.
- **Page numbers** — adds sequential page numbers at the bottom center.
- **Watermark PDF** — stamp custom text on all pages or selected page ranges.
- **Remove watermark** — removes standard PDF `/Watermark` annotations from all pages or selected page ranges. It cannot erase watermarks flattened into page content, images or scans.
- **Edit metadata** — updates title, author, subject and keywords.
- **Compress PDF** — optimize PDF structure, deduplicate identical streams and selectively recompress compatible embedded images without rasterizing PDF pages. Choose JPEG 2000 (recommended for small, image-heavy scans) to use local OpenJPEG WebAssembly wavelet encoding with adaptive per-image byte budgets, or Standard JPEG for wider reader compatibility. JPEG 2000 keeps original image dimensions in both presets and target mode and applies a minimum per-image byte budget to avoid extreme compression; Standard JPEG target mode searches quality across the original streams. Target size uses decimal KB/MB and preserves page sizes, text and vector content. Optional grayscale fallback is never applied without approval. It verifies the serialized size of each candidate and reports the actual result, including when the target cannot be met. Color is preserved by default. Standard JPEG quality presets may resize large images; JPEG 2000 does not. JPEG 2000 currently re-encodes compatible 8-bit RGB/grayscale JPEG or simple Flate images up to 8 megapixels, not existing JPX images or complex/masked resources. Older readers and some upload systems may require Standard JPEG. JPEG compression is lossy; inspect scanned text, stamps and QR codes. Digital signatures may be invalidated by rewriting.
- **Images to PDF** — combines JPG and PNG images in a user-controlled order.
- **PDF details** — reads page count, file size and title metadata.
- **Visual page manager** — preview page thumbnails, drag or move pages, mark pages for removal and export the result.

- **Protect PDF** — adds AES-256 password encryption locally in the browser. Keep the password safe; it cannot be recovered if lost.
- **Reorder pages** — preview page thumbnails and drag or move them into the required order.

## SEO and site identity

- Descriptive page title, meta description, relevant search terms, canonical URL, robots directives and SoftwareApplication structured data.
- Open Graph and Twitter preview images generated locally at build time.
- XML sitemap at `/PDF-EDITOR/sitemap.xml` and crawler rules at `/PDF-EDITOR/robots.txt`.
- Custom SVG favicon, Apple touch icon and web app manifest.

## Privacy

PDF inputs are read through the browser File API and processed in the page. This app does not define an upload endpoint or send documents to a processing server. PDF.js worker code and the pinned OpenJPEG encoder assets are copied from npm packages into the local static output at build time. JPEG 2000 encoding runs in a dedicated browser worker. No PDF-processing CDN or remote conversion API is used. The interface uses system fonts and does not request Google Fonts.

## Current limitations

- A full visual text editor, OCR and Word/Excel/PowerPoint conversions are not included yet. Complex or unsupported image streams are left unchanged; exact compression targets cannot be guaranteed. The visual page manager handles page order and removal, not text or image content editing.
- Browser memory limits depend on the user's device and the size of input documents.
- Some encrypted, malformed, or unusual PDFs may not be supported by PDF-lib or PDF.js.

## Stack

- Next.js 14 / React 18 / TypeScript
- Tailwind CSS
- pdf-lib for document structure and drawing operations
- Lucide React icons

## Install FREE EDITOR

Use Install app in the header on supported browsers. On iOS use Safari Share > Add to Home Screen. Production builds generate PNG icons and a versioned service worker that precaches static application assets, including the local PDF worker. Offline use requires a successful initial cache installation. PDF inputs and passwords are not cached by the service worker. The PWA targets the custom domain root.
