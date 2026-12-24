# 参与 AI公寓

提交前请说明改动解决的具体问题、复现步骤与验证结果。界面、动画或模型调整请附未含个人信息的实拍。只提交你有权分享的内容。

## 开发入口

| 文件 | 负责的内容 |
| --- | --- |
| `desktop/shell.cjs`、`preload.cjs`、`companion.cjs` | 窗口、数据目录、受限 IPC 和透明桌宠 |
| `desktop/source-hub.mjs` | 已启用来源、任务身份与父子关系 |
| `desktop/src/main.js`、`life.js` | 摄像机、房间内移动、工位和日程 |
| `desktop/src/cast.js`、`reactionFace.js`、`deskNap.js` | 骨骼、面部材质、打盹姿势和水泡 |
| `desktop/src/napController.js` | 触发、叫醒状态和 zZZ 按钮 |
| `desktop/src/banter.js`、`dialogue.js` | 图鉴与日常对话 |
| `tests/` | 仅使用合成任务的自动化测试 |

## 增加来源

优先试用 [JSON 文件接入](desktop/任务接入.md)。需要内置读取器时，请保持默认关闭，限制扫描量，支持结束、取消、长时间静默后恢复和来源不可用的情形。不要把命令、完整路径、会话正文或真实用户标识发给界面。请用自己构造的最小记录编写测试，不要上传真实日志、数据库、配置、账号或密钥。

## 替换角色

角色顺序由 `desktop/residents.json` 和 `desktop/src/cast.js` 共同确定。每位成员的 `assets/<ID>/` 包含全屋用的 `room.glb.enc` 与 `room.bin.enc`，以及近景用的 `close.glb.enc` 与 `close.bin.enc`。正常构建只需仓库内的加密资源。修改内置模型时，在仓库外按 `<ID>/` 保存四个去掉 `.enc` 后缀的文件，使用 `node tools/seal-models.mjs <素材根目录>` 重新封装。不要提交明文或模型工程。

每份 GLB 使用单个网格、内嵌纹理、脚底原点、朝向 +Z，项目角色高度约 1.8 个场景单位。每份权重文件按顶点顺序存放四个 8 位关节索引和四个 8 位归一化权重。重新拓扑后必须一同更新权重、顶点修正、面部定位和打盹锚点，并检查全屋、近景和桌宠三种显示。一般的成品 GLB 无法只靠重命名完成适配。

成员列表和闲聊共用 `desktop/avatars/0.png` 到 `7.png`。替换头像时，按成员顺序提供带透明通道的正方形小头像。不要提交用于生成模型的底稿、个人照片、账号标识或未授权文件。

## 验证

1. 使用 Node.js 24，运行 `npm ci` 和 `npm test`。
2. 在可用 WebGL 2 的桌面上运行 `npm run test:desktop`。测试使用隔离目录和合成记录。
3. 用「公寓设置 → 打盹演示」检查两种唤醒方式。切到小窗、置顶与桌宠，核对气泡遮挡、点击和返回主窗口。
4. 若有打包改动，运行 `npm run package`，从独立目录启动便携版。在发布包中保留程序和美术许可，以及 Electron、Chromium、Three.js 的声明。

程序贡献沿用 [MIT](LICENSE)。美术贡献请在提交中单独说明来源、允许的使用范围和修改情况，参阅 [美术许可](ASSETS-LICENSE.md)。
