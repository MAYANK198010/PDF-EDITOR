export const seoTools = [
  {
    "slug": "increase-pdf-image-size",
    "id": "increase",
    "title": "Increase PDF or Image File Size",
    "description": "Increase PDF, PNG, JPEG or WebP file storage size to a larger target without modifying page content or pixels. Original bytes are preserved, and non-visual padding is added in a format-aware way.",
    "steps": "Choose a PDF or image, enter a target size in KB or MB that is greater than the original, then download the size-increased copy. Digital signatures and file checksums may be invalidated."
  },
  {
    "slug": "merge-pdf",
    "id": "merge",
    "title": "Merge PDF",
    "description": "Combine multiple PDF files into one document. Arrange files before merging to control the final page order.",
    "steps": "Choose two or more PDFs, arrange the files using the arrows, then process and download the merged document."
  },
  {
    "slug": "split-pdf",
    "id": "split",
    "title": "Split PDF",
    "description": "Separate a PDF into smaller documents by page ranges or a fixed number of pages.",
    "steps": "Upload a PDF, select pages per file or custom ranges, then download the resulting parts."
  },
  {
    "slug": "compress-pdf",
    "id": "compress",
    "title": "Compress PDF",
    "description": "Optimize PDF structure and selectively recompress compatible JPEG images without reducing pixel dimensions or rasterizing text. Savings vary by document.",
    "steps": "Choose a PDF and preserve quality or enter a best-effort target size. Download the optimized file; if no reduction is possible, the original is returned."
  },
  {
    "slug": "rotate-pdf",
    "id": "rotate",
    "title": "Rotate PDF",
    "description": "Correct sideways or upside-down pages without changing the rest of the document.",
    "steps": "Upload a PDF, select all pages or a range, choose 90, 180 or 270 degrees, then download."
  },
  {
    "slug": "images-to-pdf",
    "id": "images",
    "title": "Images to PDF",
    "description": "Combine JPG and PNG images into a PDF in your chosen order.",
    "steps": "Select images, arrange them, then create and download your PDF."
  },
  {
    "slug": "pdf-to-images",
    "id": "toimages",
    "title": "PDF to Images",
    "description": "Export PDF pages as PNG or JPEG images.",
    "steps": "Choose a PDF and image format, then download the rendered pages."
  },
  {
    "slug": "reorder-pdf",
    "id": "reorder",
    "title": "Reorder PDF Pages",
    "description": "Arrange pages using visual thumbnails or a custom page sequence.",
    "steps": "Upload a PDF, move pages using arrows or drag and drop, then export."
  },
  {
    "slug": "protect-pdf",
    "id": "protect",
    "title": "Protect PDF",
    "description": "Add an opening password to a PDF using browser-based encryption.",
    "steps": "Choose a PDF, enter and confirm a password of at least eight characters, then download the protected file."
  }
] as const;
