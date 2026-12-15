OCR prometne (Mobilna 0.3.38)

eng.traineddata: tesseract-ocr/tessdata_fast (Apache License 2.0), https://github.com/tesseract-ocr/tessdata_fast
worker.min.js i tesseract-core-*-lstm.wasm.js: tesseract.js 7.0.0 / tesseract.js-core 6.1.2 (Apache License 2.0); kopiraju se iz node_modules u dist/ocr/ pri buildu (vite.config.js).
Sve se poslužuje s istog izvora, bez CDN-a; slika prometne ne napušta mobitel.
