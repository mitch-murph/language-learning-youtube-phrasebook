import { defineManifest } from "@crxjs/vite-plugin";
import pkg from "./package.json";

export default defineManifest({
  manifest_version: 3,
  name: "YouTube Pause & Consider",
  version: pkg.version,
  description:
    "Interrupts YouTube with a quick language drill so you consciously choose to keep watching.",
  icons: {
    16: "public/icons/icon16.png",
    32: "public/icons/icon32.png",
    48: "public/icons/icon48.png",
    128: "public/icons/icon128.png",
  },
  background: {
    service_worker: "src/background/index.ts",
    type: "module",
  },
  content_scripts: [
    {
      matches: ["https://www.youtube.com/*"],
      js: ["src/content/index.tsx"],
      run_at: "document_idle",
    },
  ],
  action: {
    default_popup: "src/popup/index.html",
  },
  permissions: ["storage"],
  host_permissions: [
    "https://www.youtube.com/*",
    "https://pdoy2joppjutiod7ipogu4xr7i0pldxm.lambda-url.ap-southeast-2.on.aws/*",
  ],
});
