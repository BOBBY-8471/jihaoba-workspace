# 工作台 AI 接入

- 现有及后续 AI 功能只用 DeepSeek。共用服务端 `server/deepSeek.ts` 和 `server/deepSeekConfig.ts`，不得探测、调用或回退到本机模型。
- 项目根目录 `.env` 中的 `DEEPSEEK_API_KEY` 供各部门共用。密钥只在服务端读取，不写入前端、日志、数据库、仓库或交付包。
- 保留付费确认、权限和预算检查。旧本机任务不得自动转为付费请求。自动化测试使用模拟服务。
