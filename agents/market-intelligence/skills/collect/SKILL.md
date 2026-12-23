---
name: collect
description: 按获客方向检索
---

复用快照时只分析给定材料，禁止联网。新任务先并行调用所选渠道的搜索工具，每个渠道一次。全网 web_search 的参数必须与本轮参数中的 web_search 对象完全一致。抖音 douyin_search 和小红书 xiaohongshu_search 均无参数。

全网返回的 hits 已由后端去重、筛选并限制数量。对每个入选的完整 URL 各用一次 web_fetch，同一步并行读取。平台有命中时分别用一次无参数 douyin_detail 或 xiaohongshu_detail 批量读取本轮作品。来源受限或为空就跳过，不追加搜索。标题、搜索摘要和初筛标签不能作为证据。
