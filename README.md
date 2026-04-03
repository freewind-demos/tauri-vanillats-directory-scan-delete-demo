# Tauri 2 + TypeScript：目录浏览、逐级进入、删除文件（桌面 / 浏览器 / Android APK）

## 简介

同一套前端在多种环境工作：

- **Tauri 桌面**：系统选目录 + `fs` 插件列目录与删除文件。
- **Tauri Android APK**：与桌面相同交互，打包为可安装应用。
- **手机或电脑上的浏览器**：在支持 **File System Access API** 且允许 **readwrite** 权限的环境下（如 **Android Chrome 132+**、桌面 Chrome / Edge），用 `showDirectoryPicker({ mode: 'readwrite' })` 选目录，进入子目录、`removeEntry` 删除文件；删除前仍用 `confirm` 二次确认。

交互统一：只选**目录**；列表是当前目录下的**子文件夹和文件**；点文件夹进入；文件旁有**删除**按钮。

## 快速开始

### 环境要求

- Node.js、pnpm
- **桌面 / Android Tauri 构建**：Rust、`rustup`、已安装 Android SDK 与 NDK（`ANDROID_HOME`）、以及常见移动目标，例如：

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
```

### 安装

```bash
cd tauri-vanillats-directory-scan-delete-demo
pnpm install
```

### 首次缺少 Android 工程时

若克隆后没有 `src-tauri/gen/android`，在项目根执行（非交互）：

```bash
CI=1 pnpm exec tauri android init --ci
```

（本仓库若已包含 `gen/android`，可跳过。）

### 纯浏览器（桌面或手机）

```bash
pnpm dev
```

用手机 Chrome 打开电脑局域网地址（Vite 已配 `--host`），或把构建后的站点部署到 HTTPS。选目录时系统会询问读写权限；**无 API 的旧浏览器**会提示换 Chrome / Edge 或使用 APK。

### Tauri 桌面

```bash
pnpm tauri dev
# 或
pnpm exec tauri dev
```

### Android：开发调试

确保 `PATH` 含 `$HOME/.cargo/bin`，且已设置 `ANDROID_HOME`。可用：

```bash
pnpm run tauri:android:dev
```

### Android：生成 APK / AAB（ release ）

```bash
pnpm run tauri:android:build
```

本机构建成功后，常见产物路径为：

- **通用未签名 APK**：`src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk`
- **AAB**：`src-tauri/gen/android/app/build/outputs/bundle/universalRelease/app-universal-release.aab`

上架或 side load 前需按需配置签名（`key.properties` 等），见 Android 与 Tauri 官方文档。

## 概念讲解

### 第一部分：为什么浏览器要选 readwrite

仅 `read` 权限时，一般无法删除用户目录中的文件。`showDirectoryPicker({ mode: 'readwrite' })` 与系统授权对话框对应，Chromium 在 **Android** 上同样通过该 API 暴露可删除的目录句柄（需较新版本 Chrome）。

### 第二部分：手机浏览器与 Tauri APK 的分工

- **Chrome 等支持 FS Access 的移动浏览器**：无需安装 APK，直接打开网页即可在授权目录内浏览与删除（能力随浏览器版本变化，以实际提示为准）。
- **Tauri APK**：内置 WebView + 原生集成，选目录与文件系统由 Tauri 插件完成，不依赖移动浏览器是否实现该 Web API。

### 第三部分：动态 import Tauri 插件

`src/main.ts` 中对 `@tauri-apps/plugin-*` 使用动态 `import`，这样单独跑 `pnpm dev` 时不会因缺少 Tauri 注入而加载失败。

## 完整讲解（中文）

你希望「手机和电脑都能用网页完成选目录、进子目录、删文件」。在 **桌面**，Chrome / Edge 很早支持该 API；在 **Android**，Chromium 已逐步落地与桌面相近的目录访问与删除能力，因此本项目在网页分支里**显式请求 readwrite**，并在页面上写明需要 **Chrome 132+** 一类新版本。若用户浏览器太旧，页面会提示改用新 Chrome 或安装本 Demo 打出来的 **APK**。

`pnpm run tauri:android:build` 会在本机编译多个 ABI 并最终打出 **universal** APK；第一次编译会较久。未签名 APK 适合自测；正式发布请按 Google Play 或企业渠道要求签名。

## 注意事项

`tauri.conf.json` 里 `fs` 插件的 `scope` 设为 `**` 仅便于 Demo；正式应用请收紧可访问路径。
