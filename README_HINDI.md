# ClearCut Background Remover

Minimal browser-based background remover. No Python, no Java, no API key, and no paid API is required by this app.

## Features
- Minimal responsive UI for desktop and mobile browsers.
- Select or drop up to 40 images per batch.
- AI processing runs in the browser using Transformers.js and the `Xenova/modnet` model.
- Download each result separately as:
  - PNG with transparent background.
  - JPG with the selected solid background colour.
- No ZIP export.

## Important model limitation
This starter uses **MODNet**, which is primarily designed for portrait/person foreground matting. It may not remove the background accurately from every kind of object, product, pet, or landscape photo. For general-purpose object cutouts, replace the model with a suitable general segmentation/matting model after verifying its model-weight license and browser compatibility.

The model files are downloaded from Hugging Face the first time the app is used and may be cached by the browser. An internet connection is needed for the initial download. Processing speed and memory use depend on the device. Processing 40 large photos can take a long time; process smaller batches on phones.

## Run locally
1. Install Node.js (LTS).
2. Extract this ZIP.
3. Open a terminal in this folder.
4. Run:

   ```bash
   npm install
   npm run dev
   ```

5. Open the local URL printed by Vite.

## Build for static hosting
Run:

```bash
npm install
npm run build
```

Upload the generated `dist` folder to a static host such as GitHub Pages (configure the base path if deploying to a project subpath).

## License notes
- This project code is provided under the MIT License (see `LICENSE`).
- The `@huggingface/transformers` package has its own license.
- The `Xenova/modnet` model weights have their own model-card terms. Review them before public/commercial deployment. "Free to download" does not mean "no license or conditions".
- The GLM/Gemini/GPT model IDs discussed separately are text/chat models, not background-removal engines, so this app does not call them.

## Privacy
Selected images are processed in the browser and are not uploaded to an application server by this code. The browser downloads the AI model from Hugging Face on first use.
