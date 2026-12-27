import * as esbuild from "esbuild"
import { createWriteStream, rmSync } from "node:fs"
import {
  cp,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import archiver from "archiver"
import chokidar from "chokidar"
import { config } from "dotenv"
import manifest, { browser, port } from "./src/manifest"

config()
const __DEV__ = process.env.NODE_ENV === "development"
const __FIREFOX__ = process.env.BROWSER === "firefox"

const isWatch = __DEV__ || process.argv.includes("--watch")
const workingDir = resolve(dirname(fileURLToPath(import.meta.url)))
const outdir = `./dist/${browser}`

if (!isWatch && process.argv.includes("--zip")) {
  await zipBuild()
  process.exit(0)
}

rmSync(outdir, { recursive: true, force: true })

const ctx = await esbuild.context({
  absWorkingDir: workingDir,
  entryPoints: {
    "js/bg": "./src/bg/index.ts",
    "js/content-main": "./src/content/main.ts",
    "js/content": "./src/content/index.tsx",
    "js/oauth-relay": "./src/content/oauthRelay.ts",
  },
  bundle: true,
  metafile: true,
  minify: __FIREFOX__ || __DEV__ ? false : true,
  format: "iife",
  outdir,
  alias: {
    "@": "./src/",
  },
  define: {
    __DEV__: JSON.stringify(__DEV__),
    "process.env.NODE_ENV": JSON.stringify(
      process.env.NODE_ENV || "development",
    ),
    "process.env.BROWSER": JSON.stringify(process.env.BROWSER || "chrome"),
    "process.env.GA_MEASUREMENT_ID": JSON.stringify(
      process.env.GA_MEASUREMENT_ID || "",
    ),
    "process.env.GA_API_SECRET": JSON.stringify(
      process.env.GA_API_SECRET || "",
    ),
  },
  pure: __DEV__ ? [] : ["console.log"],
})

if (isWatch) {
  await generateManifest(manifest)
  await copyPublic()
  await stubHtml()
  await ctx.watch()

  chokidar.watch("./public/**").on("change", async () => {
    console.log("Public files changed, copying...")
    await copyPublic()
  })

  chokidar.watch(["./src/manifest.ts", "./package.json"]).on("change", () => {
    console.log("Manifest changed, generating...")
    void generateManifest()
  })

  chokidar.watch("./*.html").on("change", () => {
    console.log("HTML changed, stubbing...")
    void stubHtml()
  })

  console.log("Esbuild watching...")
} else {
  console.log("Building...")
  await generateManifest(manifest)
  const result = await ctx.rebuild()
  ctx.dispose()

  if (result.metafile) {
    await mkdir("./dist", { recursive: true })
    await writeFile(
      "./dist/report.meta.json",
      JSON.stringify(result.metafile, null, 2),
    )
  }
}

async function generateManifest(nextManifest?: unknown) {
  if (!nextManifest) {
    try {
      nextManifest = await import(
        `./src/manifest.ts?update=${Date.now()}`
      ).then((m) => m.default)
    } catch (error) {
      console.error("Error loading manifest:", error)
      return
    }
  }

  await mkdir(outdir, { recursive: true })
  await writeFile(`${outdir}/manifest.json`, JSON.stringify(nextManifest, null, 2))
}

async function copyPublic() {
  await cp("./public/", outdir, { recursive: true })
}

async function stubHtml() {
  const files = await readdir("./")
  const htmlFiles = files.filter((file) => file.endsWith(".html"))
  const base = `http://localhost:${port}`
  const preamble = `<script type="module" src="${base}/scripts/hmr.js"></script>`

  for (const htmlFile of htmlFiles) {
    let html = await readFile(`./${htmlFile}`, "utf-8")
    html = html
      .replace("<head>", `<head>\n${preamble}`)
      .replaceAll(
        /src="\.?\/(.+?)"/g,
        (_, path) => `src="${base}/${path}?t=${Date.now()}"`,
      )
      .replace(
        '<div id="app"></div>',
        '<div id="app">Vite server did not start</div>',
      )

    await writeFile(`${outdir}/${htmlFile}`, html)
  }

  console.log(`Stubbed ${htmlFiles.length} HTML files: ${htmlFiles.join(", ")}`)
}

async function zipBuild() {
  console.log("Zipping...")
  const outputDir = resolve(workingDir, "dist")
  await mkdir(outputDir, { recursive: true })

  const manifestPath = join(outdir, "manifest.json")
  const manifestContent = await readFile(manifestPath, "utf-8")
  const manifestJson = JSON.parse(manifestContent)
  const fileName = `web-mcp-${browser}-${manifestJson.version}.zip`
  const outputPath = join(outputDir, fileName)
  const output = createWriteStream(outputPath)
  const archive = archiver("zip", {
    zlib: { level: 9 },
  })

  return new Promise<void>((resolve, reject) => {
    output.on("close", () => {
      console.log(`${archive.pointer()} total bytes`)
      console.log(`Zip file created: ${outputPath}`)
      resolve()
    })

    archive.on("error", reject)
    archive.pipe(output)
    archive.directory(outdir, false)
    archive.finalize()
  })
}
