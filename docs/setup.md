# Clipper: Setup on a fresh PC

Clipper cuts clips from a video, or stacks two videos into a split-screen clip, with optional logo and captions. It is a Next.js app that uses **FFmpeg** on the server to render videos, so FFmpeg must be installed on the machine that runs it.

## What you need

| Requirement | Version | Why |
| --- | --- | --- |
| Node.js (includes npm) | 20.9 or newer (22 or 24 LTS recommended) | Runs Next.js 16 |
| FFmpeg (includes ffprobe) | 5 or newer (a "full" build is fine) | Cuts, crops, overlays and encodes video |
| Git | any recent | Gets the code (skip if you copy the folder) |
| A modern browser | Chrome, Edge, Firefox or Safari | The editor UI |

No database is needed. A Gemini API key is needed only for AI titles and captions (see below); clipping works without it.

### Gemini API key (for titles and captions)

1. Create a key at https://aistudio.google.com/apikey.
2. Create a file named `.env` in the project folder with this line:
   ```
   GEMINI_API_KEY=your-key-here
   ```
3. Restart the server.

The default model is `gemini-3.8-flash`. To use another one, add `GEMINI_MODEL=model-name` to `.env`. Never commit `.env` (git already ignores it).

### Meta app (for scheduling on Facebook)

You need a Facebook Page that you manage.

1. Go to https://developers.facebook.com/apps and press **Create app**. Choose the use case for managing your Page.
2. In the app's permissions, add `pages_show_list`, `pages_read_engagement` and `pages_manage_posts`.
3. Open **App settings > Basic** and copy the **App ID** and **App secret**.
4. Add them to `.env`:
   ```
   META_APP_ID=your-app-id
   META_APP_SECRET=your-app-secret
   ```
5. Restart the server. Open Clipper at `http://localhost:3000` (not the network IP), create a clip, and press **Schedule on Facebook > Connect Facebook**.

Good to know:

- **While the app is in Development mode, posts are visible only to people with a role on the app.** To make them public, switch the app to **Live** in the Meta dashboard. Meta may ask for a privacy policy URL and App Review.
- `localhost` sign-in works in Development mode. For another address, add `<address>/api/facebook/callback` to the app's valid OAuth redirect URIs and set `META_REDIRECT_URI` to the same value.
- If your app uses "Facebook Login for Business", create a configuration with the three permissions and set `META_LOGIN_CONFIG_ID`.
- **A Page is missing?** Press **Disconnect**, then **Connect Facebook** again. In the Facebook window choose to edit access and tick the Page. Your account needs full control (or content access) on that Page.
- The Page login is saved in your user folder, in `.clipper/facebook.json`. **Disconnect** deletes it.
- Clipper has no password, so anyone who can open it on your network can post to your Page. Don't expose it to others.

## 1. Install Node.js

**Windows**
```powershell
winget install OpenJS.NodeJS.LTS
```
Or download the LTS installer from https://nodejs.org.

**macOS**
```bash
brew install node
```

**Linux (Debian/Ubuntu)**
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
```

Close and reopen your terminal, then check:
```bash
node -v    # v20.9.0 or higher
npm -v
```

## 2. Install FFmpeg

**Windows**
```powershell
winget install Gyan.FFmpeg
```
Or download a "full" build from https://www.gyan.dev/ffmpeg/builds/, unzip it, and add its `bin` folder to your PATH.

**macOS**
```bash
brew install ffmpeg
```

**Linux (Debian/Ubuntu)**
```bash
sudo apt-get update
sudo apt-get install -y ffmpeg
```

Close and reopen your terminal, then check that **both** commands work:
```bash
ffmpeg -version
ffprobe -version
```

If they say "not found", the `bin` folder is not on your PATH. Either fix the PATH, or tell the app where they are (see Troubleshooting).

## 3. Install Git (optional)

```powershell
winget install Git.Git        # Windows
brew install git              # macOS
sudo apt-get install -y git   # Linux
```

## 4. Get the code and install dependencies

```bash
git clone https://github.com/fabcode-dev/clipper
cd clipper
npm install
```

If you copied the project folder instead, skip the clone, delete any old `node_modules` and `.next` folders, and run `npm install` inside it.

## 5. Run it

**Development** (auto-reloads when you edit code):
```bash
npm run dev
```

**Production** (faster, for real use):
```bash
npm run build
npm run start
```

Open http://localhost:3000.

To use another port: `npm run dev -- -p 4000` or `npm run start -- -p 4000`.

To use it from another device on your network, open `http://<this-pc-ip>:3000`. You may need to allow Node through the firewall.

## 6. Check that it works

1. Open http://localhost:3000.
2. Upload any short video in **Clip a video**.
3. Press an auto-create button (for example 15s) and click **Create clips**.
4. You should see the elapsed timer count up, then a player and a Download button for each clip.

If a render fails, the error from FFmpeg appears in the progress panel.

Next: [how-to-use.md](how-to-use.md) explains each step in the editor, and [features.md](features.md) lists everything the tool can do.

## Optional settings

Set these environment variables only if the tools are not on your PATH.

| Variable | Example |
| --- | --- |
| `FFMPEG_PATH` | `C:\tools\ffmpeg\bin\ffmpeg.exe` |
| `FFPROBE_PATH` | `C:\tools\ffmpeg\bin\ffprobe.exe` |

Put them in a `.env.local` file in the project root:
```
FFMPEG_PATH=C:\tools\ffmpeg\bin\ffmpeg.exe
FFPROBE_PATH=C:\tools\ffmpeg\bin\ffprobe.exe
```
Restart the server after changing it.

## Where files are stored

Uploads and finished clips are kept in your system temp folder under `clipper-data` (on Windows, `%TEMP%\clipper-data`). Files older than 24 hours are deleted automatically. **Download the clips you want to keep.**

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `ffprobe not found` or `ffmpeg not found` | Install FFmpeg (step 2), reopen the terminal, and run `ffmpeg -version`. Or set `FFMPEG_PATH` and `FFPROBE_PATH`. |
| `npm` or `node` not recognized | Reopen the terminal after installing Node. On Windows, make sure Node was added to PATH. |
| `npm install` fails on an old Node | Run `node -v`. It must be 20.9 or newer. |
| Port 3000 already in use | Run on another port (`npm run dev -- -p 4000`), or stop the other program. |
| Captions use a different font than expected | The chosen font is not installed on the server. On Linux install some: `sudo apt-get install -y fonts-dejavu-core fonts-noto-core`. |
| Captions show boxes instead of letters | The chosen font lacks that script. For Hindi or Punjabi pick **Nirmala UI** in the Captions panel. |
| Upload says "Not a readable media file" | The file is corrupted or not a video. Try another file, or convert it to MP4. |
| Rendering is slow | Long or high-resolution source videos take longer. Rendering uses the CPU, so close other heavy programs. |

## Notes for deploying on a server

- Use a host where you control the machine (a VPS or your own PC) and can install FFmpeg. Serverless hosts such as Vercel cannot run FFmpeg and do not allow large uploads.
- Run with `npm run build` and `npm run start`, and put a reverse proxy such as nginx in front of it. Raise the proxy's upload size limit (nginx: `client_max_body_size 5g;`) and its timeouts.
- There is no login. Anyone who can open the site can upload and render, so keep it on a private network or add authentication before exposing it publicly.
- Jobs are tracked in server memory, so a restart cancels any render in progress.
