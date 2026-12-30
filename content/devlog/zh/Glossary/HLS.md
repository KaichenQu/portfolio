---
type: glossary
tags: [glossary]
---
# HLS

**全称**：HTTP Live Streaming
**中文**：HTTP 实时流传输

苹果的流媒体协议，把视频按短分段写进 `.m3u8` 播放列表（或者用字节范围指向同一个 `.m4s` 文件）。Safari 和 iOS WebKit 拿到第一段就能开播，不用像普通 MP4 那样先等一大段开头下完。

