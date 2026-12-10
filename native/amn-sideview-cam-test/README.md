# 独立中控视频解码组件

`amn-sideview-cam-test` 0.1.2 从 camera proxy 的 AVB stream 接收 H.264，解码并写入 `/dev/shm/mgu-video-amn-sideview-test`。测试应用通过现有 renderer 的 video API 显示该文件。

控制入口为 `/run/amn-sideview-cam-test-control.sock`，状态为 `/run/amn-sideview-cam-test/status.json`。systemd socket 按需启动服务。控制连接断开后关闭输出，无客户端约五秒后退出，service 清理自己的视频文件。监听 Socket 由 systemd 管理，service 停止时保留供下一次激活。

## 构建与打包

本组件需要编译后的 Linux x86-64 ELF 程序。Windows 上的 JS 应用包不包含该程序。可用两种不发布 Store source 的云端 CI 方式生成离线 tgz。

GitHub Actions 使用本项目的 `.github/workflows/sideview-cam.yml`。将项目源码提交到自己的 GitHub 仓库，在 **Actions → sideview-cam-test → Run workflow** 手动运行。这个 workflow 只构建测试 camera 组件。

GitLab CI 使用项目根目录的 `.gitlab-ci.yml`。将源码推送到 GitLab，在 **Build → Pipelines** 中启动 pipeline，再手动运行 `sideview-cam-test` job。Runner 必须允许 Docker-in-Docker 和 privileged service。

两种 CI 都在 Ubuntu 18.04 amd64 容器中构建并执行 ABI/import 检查，再由 `package.py` 生成 `native/amn-sideview-cam-test/artifacts/amn-sideview-cam-test@0.1.2.tgz`，同时输出 SHA256 文件。GitHub Actions 的 artifact 名为 `amn-sideview-cam-test`，GitLab job artifacts 与 job 同名。构建产物只用于下载和 ENET 离线安装，无需发布 Store source。

## 车机安装测试

车机已有组件不兼容或缺失时，经 ENET 上传此 tgz，使用车机部署器针对单包执行 `check --artifact` 和 `install --artifact`，再启动测试应用。现场按 [车机测试计划](../../docs/sideview-vehicle-test-plan.md) 检查 Socket、AVB、解码、帧状态和 renderer video 能力。

测试运行会使用摄像头与 GPU 资源，原 Side View app 应先正常退出。现有 renderer 必须支持 native video。当前组件源码尚未在车机验证。
