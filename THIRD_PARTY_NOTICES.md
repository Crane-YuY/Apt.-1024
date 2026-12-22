# 依赖与素材说明

本项目是独立的同人桌面应用。AI 品牌与工具名称用于辨识角色和兼容的本地任务来源。项目没有获得这些厂商的官方背书。

## 运行时与开发工具

| 组件 | 用途 | 许可文件或链接 |
| --- | --- | --- |
| [Three.js](https://github.com/mrdoob/three.js) | 三维渲染、模型加载 | MIT，构建时附带 THREE-LICENSE.txt |
| [Electron](https://github.com/electron/electron) | 桌面运行时 | 便携包应用目录内的 LICENSE 和 LICENSES.chromium.html |
| [esbuild](https://github.com/evanw/esbuild) | 打包源码 | MIT |
| [Playwright](https://github.com/microsoft/playwright) | 界面测试和图标导出 | Apache-2.0 |

版本以 package-lock.json 为准。发布二进制包时，请保留随运行时与依赖提供的许可声明。

## 美术与创作

- 角色模型根据项目提供的同人形象，通过混元 3D 生成后修整与减面。项目附带运行所需的全景、近景网格及小尺寸头像。原始设定、名称及商标中属于第三方的部分保留各自权利。
- README 横幅、场景纹理及角色合照图标由项目结合生成式图像工具制作。具体使用条件见 ASSETS-LICENSE.md。
- 闲聊为根据社区常见设定创作的场景对白。构建时附带《同人梗出处.md》，不需要联网播放原视频。
