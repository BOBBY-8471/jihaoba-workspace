# 工作台 AI 接入 · V3.2 Harness

- 本分支三个部门的 L1 研究用项目内的 Codex CLI，一次业务任务启动一次非交互研究。默认用 DeepSeek Flash。管理员可以明确选择 Pro、项目独立 GPT 订阅、官方 API 或已配置的 Responses 中转。不得自动换供应商或回退到本机模型、旧编排。
- DeepSeek 认证沿用服务端 `server/deepSeekConfig.ts` 和 `server/ideaWebKeys.ts`，检索沿用 `server/ideaTools.ts`。模型密钥只在工作台服务端读取，不写入前端、日志、数据库、仓库、CLI 参数或交付包。不得修改全局 Codex 配置。
- 研究工具只在当前空间、当前任务范围内读数据，候选只在内存中暂存。权限、预算、库存版本、证据与业务校验以及最终事务入库由工作台负责。
- 保留付费确认。旧任务及未经确认的新计划不得自动转为付费调用。自动化测试使用模拟模型与网络服务。
