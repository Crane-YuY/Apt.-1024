![Eight residents working, reading and dozing in AI Apartment](docs/banner.png)

<h1 align="center">AI Apartment</h1>

<p align="center"><strong>See what your coding agents are up to in a shared 3D apartment.</strong></p>

<p align="center">Windows x64 · Electron · Three.js · Chinese interface</p>

<p align="center"><a href="https://github.com/Crane-YuY/Apt.-1024/releases/latest">Download for Windows</a> · <a href="README.md">简体中文</a> · <a href="https://github.com/Crane-YuY/Apt.-1024/raw/refs/heads/main/docs/Apartment.mp4">30-second demo</a> · <a href="#run-from-source">Run from source</a></p>

Open three coding sessions and start two subagents. Five residents get to work. Watch them search the archives, sketch ideas and run tests. Click a speech bubble to find out who needs your input.

These are unofficial, fan-made character designs. If you own rights to any of the artwork and want it removed, please [contact the maintainers](https://github.com/Crane-YuY/Apt.-1024/issues).

![Apartment overview with simulated tasks](docs/room.png)

## Start in a minute

1. On the [Releases page](https://github.com/Crane-YuY/Apt.-1024/releases), choose the file ending in `win-x64.zip`. Extract the entire archive, keep the folders together and open `应用/AI公寓.exe`. The portable build includes its own runtime.
2. Leave **自动联动** (Auto) on and start a task in Codex on this PC. For a quick demo without a coding tool, click **工作** (Work) or **休息** (Rest), then switch back to Auto.
3. Open **工作动态 → 任务来源** (Activity → Sources) to select any combination of Codex, Claude Code, Antigravity, DSH, WorkBuddy and ZCode. Codex is the only source enabled by default. Clear all selections to pause monitoring.

To connect another tool, enable **自定义** (Custom) and open its local folder. Write a JSON snapshot there with a short task ID, status and fresh timestamp. The [integration guide](desktop/任务接入.md) includes a working Node.js example. Keep prompts, code and credentials out of the snapshot.

## Follow the work

- **实时 · Live** shows elapsed time, task stage and known parent–child relationships. A task waiting for approval or reporting an error takes priority. When all eight residents are busy, extra tasks appear on the waiting board. Their agents continue running independently.
- **指派 · Assign** lets you choose a preferred resident per source. ChatGPT takes Codex and Claude takes Claude Code by default. Others cover busy residents. Sustained changes in task stage can move a resident to a new workspace.
- **打开原会话 · Open conversation** returns to a supported Codex session when available. Approve requests, reply, cancel and retry in the original tool. In-app interactions only affect the animation.
- **最近 · Recent** lists the last 20 outcomes. **日报 · Daily** shows activity, completed tasks, failures and naps. Overlapping tasks count once toward apartment work time. Each resident also has an individual total.
- **周报 · Weekly** shows this week or last week, starting Monday. Save a PNG with the residents, dates, counts and awards. Night shifts run from 10 pm to 6 am local time.

If nobody moves, check Auto mode and each source's status. The app needs recent, readable records under the same local user account. Remote-only sessions and changes in a tool's file format can affect detection.

## Explore the apartment

| Action | Controls |
| --- | --- |
| Move the camera | Drag to orbit, right-drag to pan, scroll to zoom or double-click the floor to move closer. |
| Follow a resident | Click a resident or choose one under **成员**. Click **摸摸** to interact. Press Esc to leave the close-up. |
| Keep the app beside your editor | With the window focused, press Ctrl + Shift + M for compact mode or Ctrl + Shift + P for always on top. |
| Bring residents onto the desktop | Click **桌宠**, then **•••** for up to four companions, walking or sitting. Drag the name to move, scroll to resize and use the house icon to return. |
| Turn off click-through | Click the yellow **关闭穿透** button at the top right of the pet window. You can also right-click the tray icon and uncheck **鼠标穿透**. |
| Wake a sleepy coworker | Click the floating zZZ, then choose **叫醒** (Wake) or **鞭策** (Nudge). Try **公寓设置 → 打盹演示** for a preview. |

Residents follow the local clock for meals and rest. The apartment simulates weather locally. Off duty, residents chat, make coffee and act out short scenes. **公寓闲聊 → 梗图鉴** collects 192 lines across the eight residents. [Dialogue references](desktop/同人梗出处.md)

![A resident nods off at work and wakes up](docs/desk-nap.gif)

## Keep resource use down

**自动** (Auto) is the default for new installations. Existing manual choices are preserved. Change the quality under **公寓设置 → 自定义与系统 → 桌面**. Try **省电** (Power saver) on battery or switch to a pinned compact window while coding.

With a stationary camera, Three.js reuses the shaded apartment and depth buffer. Residents, weather and computer screens update separately. Minimizing, hiding to the tray or entering pet mode stops rendering the main room. Large graphics buffers are released after about six seconds. Local task monitoring and reports keep running. Restoring the window may briefly reload graphics resources.

![Compact view with an approval pending](docs/mini.png)

## Customize your setup

Under **公寓设置 → 自定义与系统** (Settings → Customization & System), open the following sections.

- **住户造型** imports your own character. Use an uncompressed GLB 2.0 file up to 32 MiB, 180,000 vertices and 250,000 triangles, with up to 12 embedded PNG or JPEG textures. Use +Y up and +Z forward. The app adapts scale and rigging. Imported models lack the built-in cast's custom expressions. You can restore the original at any time.
- **家具布置** lets you choose furniture at designated spots in each room or load a JSON decoration pack.
- **桌面** controls optional Windows notifications, closing to the tray, launch at sign-in on packaged Windows builds, and update checks.

## Privacy and storage

Task monitoring reads local records without an API key or an AI service request. The app processes some text locally. Codex titles, agent names and progress summaries are hidden by default. Check **隐藏内容** before sharing screenshots. The screenshots here use simulated tasks.

Local statistics keep 14 days of totals and the last 20 results. Results include a source category, resident, task type, time and outcome. They omit titles, summaries, paths and session IDs. Use **清空本机统计** under Recent or Daily to clear them.

The default data folder is `%APPDATA%\AI Apartment`. Portable builds use a writable `数据` folder next to `应用` if one exists. Set `AI_APARTMENT_HOME` to an absolute path to choose a different location. Keep this folder private when sharing the app.

Update checks are optional and disabled by default. In **公寓设置 → 自定义与系统 → 桌面**, check GitHub Releases and approve the signed download. Unchanged files are reused. Apply dialogue live, refresh the view, or install a program update on restart or exit. The helper attempts rollback if the new room fails to render. Use the ZIP for the first upgrade from an older client or if no signed update is available. Built-in models and weights are encrypted for offline distribution. Clients can still extract runtime data and historical releases are unaffected. Each coding tool handles its own network access.

## Run from source

Use Windows x64 with WebGL 2, Node.js 24 and npm 11. The first install downloads dependencies and the Electron runtime. From the repository root, run these commands.

```powershell
npm ci
npm start
```

| Command | Purpose |
| --- | --- |
| `npm test` | Run the automated checks with synthetic data. |
| `npm run test:desktop` | Exercise the desktop app with isolated fixtures. Requires a graphical desktop. |
| `npm run test:perf` | Measure frame rate, draw calls, CPU and private memory with synthetic tasks. See the [benchmark notes](docs/performance.md). |
| `npm run test:drag` | Test drag stability, frame coverage and resizing at 125%, 150% and 175% display scaling. |
| `npm run build` | Build the app into `dist/app`. |
| `npm run package` | Create an unsigned Windows x64 portable build in `dist/AI公寓`. |

The repository includes the runtime models, textures and small portrait icons. Original character reference sheets are excluded. See the [contributing guide](CONTRIBUTING.md) before submitting changes.

## Licenses

The [MIT license](LICENSE) covers the code. The [AI Apartment Art License 1.0](ASSETS-LICENSE.md) covers the bundled artwork, models, textures and icons. It permits noncommercial sharing and adaptation with attribution and requires redistribution of adapted artwork under the same terms. Replace the art or obtain separate permission before commercial distribution.

Fan art, jokes and ordinary remixes are welcome. The art license prohibits impersonation, targeted abuse, sexualized adaptations and hate propaganda. See [third-party notices](THIRD_PARTY_NOTICES.md) for dependencies and other rights. The project is independent of the companies represented in the apartment.
