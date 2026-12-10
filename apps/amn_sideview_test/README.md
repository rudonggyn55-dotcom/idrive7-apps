# Side View Vehicle Test

独立应用 `amn_sideview_test`，手动启动，使用独立的 `amn-sideview-cam-test` 视频解码器和车机已有 renderer。应用直接通过 renderer 的 video API 绘制测试解码器生成的帧，不安装 overlay 或 renderer 服务。

摄像头控制使用 BMW ICAM2Proxy。开始测试前需退出原 Side View 应用，避免两个应用同时请求同一摄像头视角。独立解码器使用专用控制 Socket、状态文件和视频帧文件，不连接原 camera 控制 Socket，也不会把视频发送到仪表盘 map/HUD。中控视频显示受现有 renderer 对普通应用的前台排序管理，系统切换到其他应用或弹窗时可能被遮挡。

ENET 安装、卸载和配置步骤见[安装说明](../../docs/sideview-enet-install.md)，上车预检、逐项测试和日志定位见[车机测试计划](../../docs/sideview-vehicle-test-plan.md)。
